// Who each request lets in, as the house rules have it (tests/gate-matrix.test.mjs, state §0.288). A line's eight answers
// are, in order: Admin, Manager, User (a Sales Rep), Dispatcher, Technician, ReadOnly, a role no rule knows, signed out.
//   plain   each method, asked with nothing but an id: `.` is let past every 401 and 403 (whatever it then answers); `x` is a method
//           it does not take
//   aimed   a request of tests/gates/requests-*.mjs, in their order: the status it answers (a redirect's or inbound
//           email's reason beside it)
//   also    a shape of a request (a query value, a body field, a list) that answers other roles than its method's line;
//           every other shape the source looks at answers as the plain line of its method
//   else    a refusal, by its code in SAID: its status and its exact words
// A change here is a change of who may do what: read it against the rule, never to make the test pass.
export const SAID = {
    out: "401 Unauthorized: no token",
    ro: "403 Forbidden: read-only role",
    tech: "403 Forbidden: technicians may only update their own assigned jobs",
    disp: "403 Forbidden: a Dispatcher can view CRM records but not change them",
    unk: "403 Forbidden: unrecognised role. Ask an administrator to reset your role.",
    role: "403 Forbidden: insufficient role",
    off: "403 Dispatch is not enabled for this workspace. Turn it on under Settings → Features & AI first.",
    reps: "403 Forbidden: Dispatch is not open to sales reps in this workspace",
    dunk: "403 Forbidden: unrecognised role for Dispatch",
    nolink: "403 No technician record is linked to your account.",
    tcd: "403 Technicians cannot create or delete jobs.",
    tfield: "403 Technicians may only update: status, techNotes, completionNotes, photosCount, customerSignature. Rejected: title",
    tcrew: "403 Technicians may only update: status, techNotes, completionNotes, photosCount, customerSignature. Rejected: assignedTechId",
    tmove: "403 Technicians may set status to: en_route, on_site, paused, completed",
    tinv: "403 Technicians cannot view invoices.",
    tquote: "403 Technicians cannot convert quotes.",
    hook: "403 Fire webhook (action 1): only an Admin can set or change a webhook's endpoint URL.",   // §0.346
    mrg: "403 Only admins and managers can merge records.",
    sig: "401 Invalid webhook signature",
    tkey: "403 Forbidden: not a tick this site signed (no key)",   // §0.341 D: the backup job's background run
    tjob: "403 Forbidden: not a tick this site signed (another job's tick)",   // §0.342: a tick signed with another job's header and key
    tnosig: "403 Forbidden: not a tick this site signed (no signature)",
    tsig: "403 Forbidden: not a tick this site signed (bad signature)",
    tbody: "403 Forbidden: not a tick this site signed (bad body)",
    tsite: "403 Forbidden: not a tick this site signed (wrong site)",
    tstale: "403 Forbidden: not a tick this site signed (stale)",
    no: "403 Forbidden",
    own: "403 Forbidden: you can only modify your own or unassigned records",
    roster: "403 Your account is not in this organization's roster.",
    team: "403 Your account is not on this organization's team list.",
    nokey: "401 Missing or malformed API key. Use: Authorization: Bearer spt_live_<key>",
    badkey: "401 Invalid API key.",
    revoked: "401 API key has been revoked.",
    entry: "403 Forbidden: only the app's own entries are recorded here; the server records the rest as the work happens",
    cal: "403 You can only disconnect your own calendar",
    calco: "403 Only Admins can disconnect the company calendar",
    calnew: "403 Only Admins can connect a company calendar",
    turned: "403 Your access to this organization has been turned off. Ask an Admin of the organization to restore it.",
    prof: "403 Forbidden: cannot update another user's profile",
    rep: "403 Forbidden: you can only modify your own saved reports",
    stats: "403 Forbidden: approval statistics are for an Admin or a Manager",
    ai1: "403 AI in this workspace is open to Admins.",
    ai2: "403 AI in this workspace is open to Admins and Managers.",
    who: "403 Only the document's owner or an Admin can change who sees it.",
    del: "403 Only the document's owner or an Admin can delete it.",
    appr: "403 Only an Admin or a Manager approves a quote.",
    back: "403 Only an Admin or a Manager sends back a quote waiting for approval.",
    tier: "403 Forbidden: Mgr approval is decided by Olive Other, or an Admin.",
    quote: "403 Forbidden: you can only quote your own or unassigned deals",
    qsend: "403 Forbidden: you can only send quotes on your own or unassigned deals",
    qchange: "403 Forbidden: you can only change quotes on your own or unassigned deals",
    note: "403 Only the note's author or an Admin can delete it.",
    cancel: "403 You can only cancel your own request.",
    assign: "403 Only managers and admins can assign leads to someone else. Leave the assignment blank to own the lead yourself.",
    reassign: "403 Only managers and admins can change lead assignment. You can request an unassigned lead instead.",
    dgrows: "403 Only managers and admins can give a deal to someone else or take its owner off. Nothing was saved. The rows that do: \"Acme renewal\".",   // §0.365: the bulk save, its rows named (F1)
    dgate: "403 Only managers and admins can give a deal to someone else or take its owner off. Name yourself, or leave the Sales Rep as it is.",   // §0.365
    dnew: "403 Only managers and admins can give a deal to someone else or take its owner off. Nothing was saved. The rows that do: \"New\".",   // §0.369: an import's rows, by the single saves' rule
    lgrows: "403 Only managers and admins can assign leads to someone else; leave the assignee blank to own a lead yourself. Nothing was saved. The rows that do: \"Acme\".",   // §0.369
    anone: "403 Only managers and admins can add accounts with no owner. Nothing was saved. The rows that do: \"New Co\".",   // §0.369: the accounts import's Unassigned
    cnone: "403 Only managers and admins can add contacts with no owner. Nothing was saved. The rows that do: \"Bo Chen\".",   // §0.369: the contacts import's Unassigned
    claim: "403 You can only edit your own claims.",
    pending: "403 A claim can only be edited while it is pending.",
    cdel: "403 Only managers and admins can delete claims",
    cappr: "403 Only managers and admins can approve or reject claims",
    mydeal: "403 You can claim a SPIFF only on a deal that is yours — a manager can file this claim for you.",
    member: "403 That user is not a member of this organization.",
    urem: "403 Only an Admin can remove a member.",
    uinv: "403 Only an Admin can see the pending invitations.",
    useat: "403 Only an Admin can see the membership limit.",
    urev: "403 Only an Admin can revoke an invitation.",
    uask: "403 Only an Admin can invite someone with a role other than Sales Rep.",
    uadd: "403 Only an Admin can add someone with a role other than Sales Rep.",
    uchg: "403 Only an Admin can change a member who is not a Sales Rep.",
    uoff: "403 Only an Admin can deactivate or reactivate a member.",
    qadm: "403 Only an Admin can set the quota of a member who is not a Sales Rep — nothing was saved. (Other Member)",
};

export const ANSWERS = {
    'netlify/functions/accounts.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". role role disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a rep saves only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep saves only their own or an unassigned record: their own", "200 200 200 disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: another rep's", "200 role own disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: their own (an account: an Admin alone)", "200 role role disp tech ro unk out"],
            ["the org-wide wipe is an Admin's alone", "200 role role disp tech ro unk out"],
            ["a save naming a name no member holds (§0.365)", "400 400 400 disp tech ro unk out"],
            ["a create naming a name no member holds", "400 400 400 disp tech ro unk out"],
            ["a save naming a deactivated member", "400 400 400 disp tech ro unk out"],
            // §0.366 review: the accounts PUT answers a from too (step 5b, shared) — a rep's ownership refusal first, naming no one.
            ["a pick of the owner the record has now, from one it no longer has — no move, taken (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a pick taking the owner off the caller's record, from an owner it no longer has (§0.366)", "409 409 409 disp tech ro unk out"],
            ["a pick from an owner the record no longer has, the record another's (§0.366)", "409 409 own disp tech ro unk out"],
            ["a pick taking the owner off the caller's record, from the owner it has (§0.366)", "200 200 200 disp tech ro unk out"],
            // §0.369 (PLAN step 31): the import's owners checked whole by ?check=owners before anything is made — the single
            // saves' rule, no gate; a name two members hold a 409; one record, not a list, no check (400).
            ["a check of a bulk create's owners naming a deactivated member (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a check of a bulk create's owners naming another member by id (§0.369)", "200 200 200 disp tech ro unk out"],
            ["a check of a bulk create's owners naming a name two members hold (§0.369)", "409 409 409 disp tech ro unk out"],
            ["a check of one record, not a list (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a whole-file check of a bulk create, refused (the review of §0.369)", "400 400 400 disp tech ro unk out"],
            ["a bulk create naming a deactivated member — the write the check asks (§0.369)", "400 400 400 disp tech ro unk out"],
            // §0.369 (Jeff, 18 Dec: "offer the same choice on contacts and accounts imports"): "Rows with no … go to: Unassigned" —
            // a null owner id beside a blank owner — an Admin's or a Manager's alone, its check answering alike.
            ["a bulk create with Unassigned for its blank owner (§0.369)", "201 201 anone disp tech ro unk out"],
            ["a check of a bulk create's owners with Unassigned for its blank owner (§0.369)", "200 200 anone disp tech ro unk out"],
            // One account of a name (§0.378): every role that may write is asked it alike — a name taken is a 409 to each.
            ["a rep's create naming a name no live account has (§0.378)", "201 201 201 disp tech ro unk out"],
            ["a rep's create naming a name another live account has (§0.378)", "409 409 409 disp tech ro unk out"],
            ["a rep's rename of their own account to a name no live account has (§0.378)", "200 200 200 disp tech ro unk out"],
            // An import's names (§0.447): a taken one's row is refused in the answer, never the request — a rep's as an Admin's; lost
            // twice to a name taken as it wrote, a 409.
            ["an import one of whose rows has another rep's account's name (§0.447)", "201 201 201 disp tech ro unk out"],
            ["a check of an import one of whose rows has another rep's account's name (§0.447)", "200 200 200 disp tech ro unk out"],
            ["an import whose name was taken as it wrote, judged again (§0.447)", "201 201 201 disp tech ro unk out"],
            ["an import whose name was taken as it wrote, twice (§0.447)", "409 409 409 disp tech ro unk out"],
            // The twin a delete was let go by (§0.383): an Admin's delete alone, as every account delete.
            ["a delete an open deal lets go because a twin of its name stands holds the twin in its batch (§0.383)", "200 role role disp tech ro unk out"],
            ["a delete whose twin changed meanwhile is refused in words, nothing deleted (§0.383)", "409 role role disp tech ro unk out"],
            // A record merged away (§0.389): its save refused to every role that may write, its Overwrite leaves it out; its Undo an Admin's —
            // anyone else's marked POST a plain create, here of a taken name.
            ["a stale tab's save of a record merged away (§0.389)", "409 409 409 disp tech ro unk out"],
            ["a stale tab's save of a record merged into another rep's (§0.389)", "409 409 409 disp tech ro unk out"],
            ["an Overwrite naming a record merged away (§0.389)", "200 200 200 disp tech ro unk out"],
            ["an Overwrite's row the write itself skipped, read again (§0.389)", "200 200 200 disp tech ro unk out"],
            ["a delete's Undo of a record merged away (§0.389)", "201 409 409 disp tech ro unk out"],
            // A place judged on accounts that changed twice meanwhile (§0.395): refused in words, whoever sent it.
            ['a move whose accounts changed meanwhile (§0.395)', "409 409 409 disp tech ro unk out"],
            ['a create under an account that changed meanwhile (§0.395)', "409 409 409 disp tech ro unk out"],
            ['an import under an account that changed meanwhile (§0.395)', "409 409 409 disp tech ro unk out"],
        ],
        also: {
            "DELETE no query": ". . . disp tech ro unk out",
        },
    },
    'netlify/functions/activities.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . . disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a rep saves only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep saves only their own or an unassigned record: their own", "200 200 200 disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: their own (an account: an Admin alone)", "200 200 200 disp tech ro unk out"],
            ["the org-wide wipe is an Admin's alone", "200 role role disp tech ro unk out"],
            // §0.369: who logged it is the caller, by id — another member named is a 400, as is an edit naming another owner;
            // a delete's Undo keeps the stored owner by id, any status.
            ["a create naming another member as who logged it (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a create naming the caller by id (§0.369)", "201 201 201 disp tech ro unk out"],
            ["an edit naming another owner than the stored one (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a delete's Undo of an activity whose author is deactivated (§0.369)", "201 201 201 disp tech ro unk out"],
        ],
        also: {
            "DELETE ?clear=true": ". role role disp tech ro unk out",
        },
    },
    'netlify/functions/ai-models.mjs': {
        plain: { GET: ". role role role role role role out", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/ai-score.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". . . disp tech ro unk out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["another rep's deal - the rep refused, Admin and Manager pass", "503 503 own disp tech ro unk out"],
            ["your own deal passes, open to All roles", "503 503 503 disp tech ro unk out"],
            ["AI open to Admins and Managers: the rep refused on their own deal", "503 503 ai2 disp tech ro unk out"],
            ["AI open to Admins: a Manager refused too", "503 ai1 ai1 disp tech ro unk out"],
            ["a stored choice the list does not hold reads as Admins only", "503 ai1 ai1 disp tech ro unk out"],
            ["an unassigned deal the org hides from reps", "503 503 404 disp tech ro unk out"],   // §0.365: the read rule
            ["an unassigned deal the org shows to reps", "503 503 503 disp tech ro unk out"],
        ],
    },
    'netlify/functions/api-keys.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: "x role role role role role role out", PATCH: "x role role role role role role out", DELETE: ". role role role role role role out", HEAD: "x role role role role role role out" },
    },
    'netlify/functions/audit-log.mjs': {
        plain: { GET: ". . role role role role role out", POST: ". . . . . . . out", PUT: "x x x x x x x out", PATCH: "x x x x x x x out", DELETE: "x x x x x x x out", HEAD: "x x x x x x x out" },
        aimed: [
            ["the trail: Admin and Manager read it", "200 200 role role role role role out"],
            ["a CRM entry: the server's own, refused everyone (§0.416)", "entry entry entry entry entry entry entry out"],
            ["a Dispatch entry: the Dispatch gate (a Dispatcher in, a rep out)", "201 201 reps 201 tech ro dunk out"],
            ["a Dispatch entry: Dispatch open to reps", "201 201 201 201 tech ro dunk out"],
            ["a Dispatch entry about a technician, the tenth failure of a stream destination: paused, and said (§0.416)", "201 201 reps 201 tech ro dunk out"],
            ["an entry of no screen of the app: refused everyone", "entry entry entry entry entry entry entry out"],
            ["an export record of the Accounts tab: every role that reads the CRM", "201 201 201 201 role 201 role out"],
            ["an export record of the Pipeline tab: an Admin or a Manager (§0.338)", "201 201 role role role role role out"],
            ["an export record of Settings → Users: the Admin", "201 role role role role role role out"],
            ["an export record of the Audit log: the trail's readers", "201 201 role role role role role out"],
            ["an export record naming text of its own: refused everyone, nothing written", "400 400 400 400 400 400 400 out"],
        ],
    },
    'netlify/functions/audit-stream.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: ". role role role role role role out", PATCH: "x role role role role role role out", DELETE: ". role role role role role role out", HEAD: "x role role role role role role out" },
    },
    'netlify/functions/automations.mjs': {
        plain: { GET: ". . role role role role role out", POST: ". . role role role role role out", PUT: ". . role role role role role out", PATCH: "x x role role role role role out", DELETE: ". . role role role role role out", HEAD: "x x role role role role role out" },
        aimed: [   // §0.346: a webhook's address named anew, an Admin's alone (Jeff, 9 Dec: "Admin-only when named")
            ["a rule naming a webhook's endpoint anew: an Admin's alone", "201 hook role role role role role out"],
            ["an edit sending back the rule's webhook endpoint as shown: a Manager's too", "200 200 role role role role role out"],
            ["an edit changing the rule's webhook endpoint: an Admin's alone", "200 hook role role role role role out"],
            ["a Manager's edit of a rule changed since it was read: stale, nothing written", "409 409 role role role role role out"],
        ],
    },
    'netlify/functions/backup.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: ". role role role role role role out", PATCH: ". role role role role role role out", DELETE: "x role role role role role role out", HEAD: "x role role role role role role out" },
        aimed: [
            ["a restore of a dispatch customer reads the org's customers first", "200 role role role role role role out"],   // §0.318
            ["a restore of a technician and a job reads their licence levels against the org's list", "200 role role role role role role out"],   // §0.326
            ["a restore of a member reads the teams list to pair their team", "200 role role role role role role out"],   // §0.340
            ["a restore whose chunk is not answered goes row by row", "200 role role role role role role out"],   // §0.340
            ["a restore under a completed erasure reads what it leaves out first", "200 role role role role role role out"],   // §0.341
            ["a restore of rows naming records merged away since", "200 role role role role role role out"],   // §0.435
            ["a restore of a settings list naming a member by their Clerk id", "200 role role role role role role out"],
            ["a restore of a service plan, a plan visit and time off", "200 role role role role role role out"],   // §0.436
            ["a restore of a renamed member's records and a quote", "200 role role role role role role out"],
            ["a restore of another workspace's file is refused", "400 role role role role role role out"],   // §0.341 C5
            ["a restore of a file naming no workspace is refused", "400 role role role role role role out"],
            ["a restore of a file that is null is refused", "400 role role role role role role out"],
            ["a restore of a file that is a list is refused", "400 role role role role role role out"],
            ["a restore of a file that is text is refused", "400 role role role role role role out"],
        ],
    },
    'netlify/functions/backup-runs.mjs': {   // §0.340: scheduled, no caller — off on a site whose JOBS_ENABLED is not "true"
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
        aimed: [
            ["the jobs on and no URL to call: the run was not started, stamped", "500 500 500 500 500 500 500 500"],   // §0.341 D: it signs a tick for its background run
        ],
    },
    'netlify/functions/backup-runs-background.mjs': {   // §0.341 D: no caller but its own trigger — a tick this site signed, else a 403 naming why
        plain: { GET: "tkey tkey tkey tkey tkey tkey tkey tkey", POST: "tkey tkey tkey tkey tkey tkey tkey tkey", PUT: "tkey tkey tkey tkey tkey tkey tkey tkey", PATCH: "tkey tkey tkey tkey tkey tkey tkey tkey", DELETE: "tkey tkey tkey tkey tkey tkey tkey tkey", HEAD: "tkey tkey tkey tkey tkey tkey tkey tkey" },
        aimed: [
            ["a tick this site signed runs, the lease taken and given back", "200 200 200 200 200 200 200 200"],
            ["a tick whose lease another run holds is skipped", "200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran"],
            ["a signed tick on a site whose jobs are off is skipped", "200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site"],
            ["no signature", "tnosig tnosig tnosig tnosig tnosig tnosig tnosig tnosig"],
            ["a signature over other bytes", "tsig tsig tsig tsig tsig tsig tsig tsig"],
            ["a signed body that is not a tick", "tbody tbody tbody tbody tbody tbody tbody tbody"],
            ["a signed tick of another site", "tsite tsite tsite tsite tsite tsite tsite tsite"],
            ["a signed tick ten minutes old", "tstale tstale tstale tstale tstale tstale tstale tstale"],
            ["a signed tick ten minutes ahead", "tstale tstale tstale tstale tstale tstale tstale tstale"],
            ["an export job's tick", "tjob tjob tjob tjob tjob tjob tjob tjob"],   // §0.342
            ["an alerts job's tick", "tjob tjob tjob tjob tjob tjob tjob tjob"],   // §0.348
        ],
    },
    'netlify/functions/export-schedule-runs.mjs': {   // §0.342: scheduled, no caller — as backup-runs: it signs a tick for its background run
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
        aimed: [
            ["the jobs on and no URL to call: the run was not started, stamped", "500 500 500 500 500 500 500 500"],
        ],
    },
    'netlify/functions/export-schedule-runs-background.mjs': {   // §0.342: no caller but its own trigger — a tick this site signed for THIS job
        plain: { GET: "tkey tkey tkey tkey tkey tkey tkey tkey", POST: "tkey tkey tkey tkey tkey tkey tkey tkey", PUT: "tkey tkey tkey tkey tkey tkey tkey tkey", PATCH: "tkey tkey tkey tkey tkey tkey tkey tkey", DELETE: "tkey tkey tkey tkey tkey tkey tkey tkey", HEAD: "tkey tkey tkey tkey tkey tkey tkey tkey" },
        aimed: [
            ["a tick this site signed runs, the lease taken and given back", "200 200 200 200 200 200 200 200"],
            ["a tick whose lease another run holds is skipped", "200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran"],
            ["a signed tick on a site whose jobs are off is skipped", "200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site"],
            ["no signature", "tnosig tnosig tnosig tnosig tnosig tnosig tnosig tnosig"],
            ["a signature over other bytes", "tsig tsig tsig tsig tsig tsig tsig tsig"],
            ["a signed body that is not a tick", "tbody tbody tbody tbody tbody tbody tbody tbody"],
            ["a signed tick of another site", "tsite tsite tsite tsite tsite tsite tsite tsite"],
            ["a signed tick ten minutes old", "tstale tstale tstale tstale tstale tstale tstale tstale"],
            ["a signed tick ten minutes ahead", "tstale tstale tstale tstale tstale tstale tstale tstale"],
            ["a backup job's tick", "tjob tjob tjob tjob tjob tjob tjob tjob"],
            ["an alerts job's tick", "tjob tjob tjob tjob tjob tjob tjob tjob"],   // §0.348
            ["a due schedule run through its mail and settled; a file the store keeps past 7 days fails the org", "500 500 500 500 500 500 500 500"],
            ["a due schedule whose slot a run of its own already claimed: skipped; a file the store keeps past 7 days fails the org", "500 500 500 500 500 500 500 500"],
        ],
    },
    'netlify/functions/calendar-add-event.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". . . . . . . out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/calendar-connections.mjs': {
        plain: { GET: ". . . . . . . out", POST: "x x x x x x x out", PUT: "x x x x x x x out", PATCH: "x x x x x x x out", DELETE: ". . . . . . . out", HEAD: "x x x x x x x out" },
        aimed: [
            ["disconnect another member's own calendar", "cal cal cal cal cal cal cal out"],
            ["disconnect your own calendar passes", "200 200 200 200 200 200 200 out"],
            ["disconnect the company calendar - an Admin alone", "200 calco calco calco calco calco calco out"],
        ],
        also: {
            "DELETE ?scope=org": ". calco calco calco calco calco calco out",
        },
    },
    'netlify/functions/calendar-events.mjs': {
        plain: { GET: ". . . . . . . out", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/calendar-oauth-callback.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
        aimed: [
            ["a state signed here, in this browser, passes (server_error: the exchange is faked)", "302_server_error 302_server_error 302_server_error 302_server_error 302_server_error 302_server_error 302_server_error 302_server_error"],
            ["a company calendar by a state signed for Manager (not_admin)", "302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin"],
            ["a company calendar by a state signed for User (not_admin)", "302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin"],
            ["a company calendar by a state signed for Dispatcher (not_admin)", "302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin"],
            ["a company calendar by a state signed for Technician (not_admin)", "302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin"],
            ["a company calendar by a state signed for ReadOnly (not_admin)", "302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin"],
            ["a company calendar by a state signed for Nonsense (not_admin)", "302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin 302_not_admin"],
            ["your own calendar by a state signed for a rep passes (server_error)", "302_server_error 302_server_error 302_server_error 302_server_error 302_server_error 302_server_error 302_server_error 302_server_error"],
            ["a state signed with another key (bad_state)", "302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state"],
            ["a state started in another browser (bad_state)", "302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state"],
            ["a state past its ten minutes (bad_state)", "302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state"],
            ["no signing key on the site (bad_state)", "302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state 302_bad_state"],
        ],
    },
    'netlify/functions/calendar-oauth-start.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["connect a company calendar - an Admin alone", "200 calnew calnew calnew calnew calnew calnew out"],
            ["connect your own calendar passes", "200 200 200 200 200 200 200 out"],
            ["connect your own calendar on a site with no Google sign-in", "503 503 503 503 503 503 503 out"],
        ],
    },
    'netlify/functions/clerk-mfa-status.mjs': {
        plain: { GET: ". role role role role role role out", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/coaching-notes.mjs': {
        plain: { GET: ". . . . . . . out", POST: "roster roster role disp tech ro unk out", PUT: ". . . . . . unk out", PATCH: "x x x disp tech ro unk out", DELETE: "roster roster roster disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a team’s coaching note is a manager’s to write", "201 201 role disp tech ro unk out"],
            ["a member who is neither its author nor its recipient marks no note read (an Admin may)", "200 404 404 404 404 404 unk out"],
            ["a team’s note is marked read by its members, whatever their role", "200 200 200 200 200 200 unk out"],
            ["a note deleted since the read is marked by no one", "404 404 404 404 404 404 unk out"],
            ["a caller with no roster row marks no note read", "roster roster roster roster roster roster unk out"],
            ["a recipient marks their note read", "200 200 200 200 200 200 unk out"],
            ["a note is deleted by its author or an Admin", "200 note note disp tech ro unk out"],
            ["a note’s author deletes it", "200 200 200 disp tech ro unk out"],
        ],
        also: {
            "DELETE no query": ". . . disp tech ro unk out",
            "PUT { action: 'read' }": "roster roster roster roster roster roster unk out",
        },
    },
    'netlify/functions/contacts.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . . disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a rep saves only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep saves only their own or an unassigned record: their own", "200 200 200 disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: their own (an account: an Admin alone)", "200 200 200 disp tech ro unk out"],
            ["the org-wide wipe is an Admin's alone", "200 role role disp tech ro unk out"],
            ["a save naming a name no member holds (§0.365)", "400 400 400 disp tech ro unk out"],
            ["a create naming a name no member holds", "400 400 400 disp tech ro unk out"],
            ["a save naming a deactivated member", "400 400 400 disp tech ro unk out"],
            // §0.366 (Q1 "Keep edits, name owner"): a pick names the owner its window opened on — a move from one the record no
            // longer has is a 409 `stale` naming who has it now; a rep's refusal of another's record comes first, naming no one.
            ["a pick of the owner the record has now, from one it no longer has — no move, taken (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a pick taking the owner off the caller's record, from an owner it no longer has (§0.366)", "409 409 409 disp tech ro unk out"],
            ["a pick from an owner the record no longer has, the record another's (§0.366)", "409 409 own disp tech ro unk out"],
            ["a pick taking the owner off the caller's record, from the owner it has (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a rep naming a name two members hold on another rep's contact", "409 409 own disp tech ro unk out"],
            // §0.391: their new name on their deals, whoever may save them.
            ['a save that gives a contact another name (§0.391)', "200 200 200 disp tech ro unk out"],
            ['an Overwrite that gives a contact another name (§0.391)', "200 200 200 disp tech ro unk out"],
            // §0.369: as the accounts import's.
            ["a check of a bulk create's owners naming a deactivated member (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a check of a bulk create's owners naming another member by id (§0.369)", "200 200 200 disp tech ro unk out"],
            ["a check of a bulk create's owners naming a name two members hold (§0.369)", "409 409 409 disp tech ro unk out"],
            ["a check of one record, not a list (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a whole-file check of a bulk create, refused (the review of §0.369)", "400 400 400 disp tech ro unk out"],
            ["a bulk create naming a deactivated member — the write the check asks (§0.369)", "400 400 400 disp tech ro unk out"],
            // §0.369 (Jeff, 18 Dec: "offer the same choice on contacts and accounts imports"): "Rows with no … go to: Unassigned" —
            // a null owner id beside a blank owner — an Admin's or a Manager's alone, its check answering alike.
            ["a bulk create with Unassigned for its blank owner (§0.369)", "201 201 cnone disp tech ro unk out"],
            ["a check of a bulk create's owners with Unassigned for its blank owner (§0.369)", "200 200 cnone disp tech ro unk out"],
            // A record merged away (§0.389): its save refused to every role that may write, its Overwrite leaves it out; its Undo any that may delete.
            ["a stale tab's save of a record merged away (§0.389)", "409 409 409 disp tech ro unk out"],
            ["a stale tab's save of a record merged into another rep's (§0.389)", "409 409 409 disp tech ro unk out"],
            ["an Overwrite naming a record merged away (§0.389)", "200 200 200 disp tech ro unk out"],
            ["an Overwrite's row the write itself skipped, read again (§0.389)", "200 200 200 disp tech ro unk out"],
            ["a delete's Undo of a record merged away (§0.389)", "201 201 201 disp tech ro unk out"],
            // An open deal a merge hands a contact as they are deleted (§0.395): whoever may delete them is refused.
            ['a delete of a contact a merge handed an open deal meanwhile (§0.395)', "409 409 409 disp tech ro unk out"],
        ],
        also: {
            "DELETE ?clear=true": ". role role disp tech ro unk out",
        },
    },
    'netlify/functions/dashboard-configs.mjs': {
        plain: { GET: ". . . . . . . out", POST: "x x x x x x x out", PUT: ". . . . . . . out", PATCH: "x x x x x x x out", DELETE: "x x x x x x x out", HEAD: "x x x x x x x out" },
    },
    'netlify/functions/digest.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
    },
    'netlify/functions/dispatch-customers.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . tech ro dunk out", PUT: ". . reps . tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x nolink x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["customers: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["customers: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["customers: Dispatch on - changes", "200 200 reps 200 tech ro dunk out"],
            ["customers: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["customers: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["locations: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["customers: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
            ["customers: a delete of one a job names (409, §0.439)", "409 409 reps 409 tech ro dunk out"],
            ["locations: a delete of one a job names (409, §0.439)", "409 409 reps 409 tech ro dunk out"],
            ["customers: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["customers: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
            ["locations: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["locations: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["locations: a create for a customer the org does not hold (404)", "404 404 reps 404 tech ro dunk out"],
            ["locations: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["locations: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
        ],
    },
    'netlify/functions/dispatch-equipment.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . tech ro dunk out", PUT: ". . reps . tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x x x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["equipment: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["equipment: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["equipment: Dispatch on - changes", "200 200 reps 200 tech ro dunk out"],
            ["equipment: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["equipment: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["equipment: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
            ["equipment: a delete of a unit still out (409, §0.439)", "409 409 reps 409 tech ro dunk out"],
            ["equipment: a delete of a unit an open job reserved (409, §0.446)", "409 409 reps 409 tech ro dunk out"],
            ["equipment: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["equipment: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
        ],
    },
    'netlify/functions/dispatch-jobs.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . nolink ro dunk out", PUT: ". . reps . nolink ro dunk out", PATCH: "x x reps x nolink ro dunk out", DELETE: ". . reps . nolink ro dunk out", HEAD: "x x reps x nolink x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["jobs: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["jobs: Dispatch on - creates", "201 201 reps 201 tcd ro dunk out"],
            ["jobs: Dispatch on - changes", "200 200 reps 200 tfield ro dunk out"],
            ["jobs: Dispatch on - deletes", "200 200 reps 200 tcd ro dunk out"],
            ["jobs: Dispatch open to reps - a rep in", "201 201 201 201 tcd ro dunk out"],
            ["jobs: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
            ["a delete of a job its invoice keeps (409, §0.439)", "409 409 reps 409 nolink ro dunk out"],
            ["a job's part asked by a method it lacks (405, §0.439)", "405 405 reps 405 405 ro dunk out"],
            ["a Technician signs a job already finished (409, §0.439)", "200 200 reps 200 409 ro dunk out"],
            ["a create whose id the org holds (409)", "409 409 reps 409 tcd ro dunk out"],
            ["a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tcd ro dunk out"],
            ["a job for a deal two customers stand for, naming neither (409)", "409 409 reps 409 tcd ro dunk out"],   // §0.319
            // §0.444: New Job as one request.
            ["a job with a new customer and address: Dispatch on", "201 201 reps 201 tcd ro dunk out"],
            ["a job with a new customer and address: Dispatch open to reps", "201 201 201 201 tcd ro dunk out"],
            ["a job whose new customer names a number of its own (400)", "400 400 reps 400 tcd ro dunk out"],
            ["a job for another rep's deal: a rep does not find it", "201 201 404 201 tcd ro dunk out"],
            ["a job moved to another rep's deal: a rep does not find it", "200 200 404 200 404 ro dunk out"],
            ["a deal's hold, asked before New Job makes any customer", "200 200 reps 200 tcd 200 dunk out"],   // §0.319
            ["a Technician reads no job they are not on (404)", "200 200 reps 200 404 200 dunk out"],
            ["a Technician reads a job they are on", "200 200 reps 200 200 200 dunk out"],
            ["line items: a Technician reads none of a job they are not on", "200 200 reps 200 404 200 dunk out"],
            ["history: a Technician reads none of a job they are not on", "200 200 reps 200 404 200 dunk out"],
            ["line items: a Technician adds none", "201 201 reps 201 tcd ro dunk out"],
            ["line items: a Technician deletes none", "200 200 reps 200 tcd ro dunk out"],
            ["a Technician sends no crew field on their own job", "200 200 reps 200 tcrew ro dunk out"],
            ["a Technician cannot cancel their own job", "200 200 reps 200 tmove ro dunk out"],
            ["a Technician moves their own job on (en route)", "200 200 reps 200 200 ro dunk out"],
            ["a Technician writes notes on their own job", "200 200 reps 200 200 ro dunk out"],
            ["a Technician not on the job: 404, before its fields are read", "200 200 reps 200 404 ro dunk out"],
        ],
        also: {
            "POST ?resource=history": "x x reps x nolink ro dunk out",   // since §0.439 a part answers its own methods alone: a PUT to its line items edited the job
            "PUT ?resource=history": "x x reps x nolink ro dunk out",
            "DELETE ?resource=history": "x x reps x nolink ro dunk out",
            "PUT ?resource=lineitems": "x x reps x nolink ro dunk out",
        },
    },
    'netlify/functions/dispatch-plan-visits.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . tech ro dunk out", PUT: "x x reps x tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x x x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["plan visits: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["plan visits: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["plan visits: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["plan visits: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["plan visits: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
        ],
    },
    'netlify/functions/dispatch-schedule-blocks.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . tech ro dunk out", PUT: ". . reps . tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x x x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["time off: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["time off: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["time off: Dispatch on - changes", "200 200 reps 200 tech ro dunk out"],
            ["time off: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["time off: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["time off: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
            ["time off: a change to a block changed meanwhile (409, §0.439)", "409 409 reps 409 tech ro dunk out"],
            ["time off: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["time off: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
        ],
    },
    'netlify/functions/dispatch-service-plans.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . tech ro dunk out", PUT: ". . reps . tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x x x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["service plans: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["service plans: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["service plans: Dispatch on - changes", "200 200 reps 200 tech ro dunk out"],
            ["service plans: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["service plans: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["service plans: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
            ["service plans: a delete of one a customer is on (409, §0.446)", "409 409 reps 409 tech ro dunk out"],
            ["service plans: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["service plans: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
        ],
    },
    'netlify/functions/dispatch-status.mjs': {
        plain: { GET: ". . . . . . . .", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["the page opens by its token", "200 200 200 200 200 200 200 200"],
            ["the page of an org with Dispatch off (§0.439)", "404 404 404 404 404 404 404 404"],
            ["a token no job holds", "404 404 404 404 404 404 404 404"],
            ["what is not a token", "404 404 404 404 404 404 404 404"],
            ["a visit finished more than two weeks ago", "404 404 404 404 404 404 404 404"],
            ["a visit finished yesterday still opens", "200 200 200 200 200 200 200 200"],
        ],
    },
    'netlify/functions/dispatch-technicians.mjs': {
        plain: { GET: ". . reps . . . dunk out", POST: ". . reps . tech ro dunk out", PUT: ". . reps . tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x x x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["technicians: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["technicians: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["technicians: Dispatch on - changes", "200 200 reps 200 tech ro dunk out"],
            ["technicians: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["technicians: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["technicians: a delete of one a job names (409, §0.446)", "409 409 reps 409 tech ro dunk out"],
            ["technicians: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["technicians: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
        ],
    },
    'netlify/functions/dispatch-vehicles.mjs': {
        plain: { GET: ". . reps . nolink . dunk out", POST: ". . reps . tech ro dunk out", PUT: ". . reps . tech ro dunk out", PATCH: "x x reps x tech ro dunk out", DELETE: ". . reps . tech ro dunk out", HEAD: "x x reps x x x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off off off off out"],
            ["vehicles: Dispatch on - reads", "200 200 reps 200 200 200 dunk out"],
            ["vehicles: Dispatch on - creates", "201 201 reps 201 tech ro dunk out"],
            ["vehicles: Dispatch on - changes", "200 200 reps 200 tech ro dunk out"],
            ["vehicles: Dispatch on - deletes", "200 200 reps 200 tech ro dunk out"],
            ["vehicles: Dispatch open to reps - a rep in", "201 201 201 201 tech ro dunk out"],
            ["vehicles: a Technician with no technician row linked reads nothing", "200 200 reps 200 nolink 200 dunk out"],
            ["vehicles: a delete of one a technician has (409, §0.446)", "409 409 reps 409 tech ro dunk out"],
            ["vehicles: a create whose id the org holds (409)", "409 409 reps 409 tech ro dunk out"],
            ["vehicles: a create whose id the org holds (409), Dispatch open to reps", "409 409 409 409 tech ro dunk out"],
        ],
    },
    'netlify/functions/documents.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . . disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["download: another's private document - everyone refused, an Admin too", "no no no no no no no out"],
            ["download: your own private document passes", "200 200 200 200 200 200 200 out"],
            ["download: another's document shared with other people only", "no no no no no no no out"],
            ["download: another's document shared with you passes", "200 200 200 200 200 200 200 out"],
            ["download: a team document passes", "200 200 200 200 200 200 200 out"],
            ["versions: another's private document", "no no no no no no no out"],
            ["versions: your own private document passes", "200 200 200 200 200 200 200 out"],
            ["a new version's upload url: another's private document", "no no no disp tech ro unk out"],
            ["a new version's upload url: your own private document passes", "200 200 200 disp tech ro unk out"],
            ["new version: another's private document", "no no no disp tech ro unk out"],
            ["new version: your own private document passes", "200 200 200 disp tech ro unk out"],
            ["restore a version: another's private document", "no no no disp tech ro unk out"],
            ["restore a version: your own private document passes", "200 200 200 disp tech ro unk out"],
            ["link: another's private document", "no no no disp tech ro unk out"],
            ["link: your own private document passes", "200 200 200 disp tech ro unk out"],
            ["link your own document to another rep's deal - a rep's is 404, Admin and Manager pass", "200 200 404 disp tech ro unk out"],
            ["link your own document to another rep's account - a rep's is 404, Admin and Manager pass", "200 200 404 disp tech ro unk out"],
            ["a new document linked to another rep's deal - a rep's is 404, Admin and Manager pass", "201 201 404 disp tech ro unk out"],
            ["edit: another's private document", "no no no disp tech ro unk out"],
            ["edit: another's team document passes (its name is any writer's)", "200 200 200 disp tech ro unk out"],
            ["who sees it: another's team document - an Admin alone", "200 who who disp tech ro unk out"],
            ["who sees it, by its list alone: another's document shared with you - an Admin alone", "200 who who disp tech ro unk out"],
            ["who sees it: your own document passes", "200 200 200 disp tech ro unk out"],
            ["unlink: another's private document", "no no no disp tech ro unk out"],
            ["unlink: your own private document passes", "200 200 200 disp tech ro unk out"],
            ["delete: another's private document - everyone, an Admin too", "no no no disp tech ro unk out"],
            ["delete: another's team document - an Admin alone", "200 del del disp tech ro unk out"],
            ["delete: your own document passes", "200 200 200 disp tech ro unk out"],
        ],
    },
    'netlify/functions/duplicates.mjs': {
        plain: { GET: ". . role role role role role out", POST: "x x x x x x x out", PUT: "x x x x x x x out", PATCH: "x x x x x x x out", DELETE: "x x x x x x x out", HEAD: "x x x x x x x out" },
        aimed: [
            ["the on-create look is for those who may read the CRM (a Technician, none)", "200 200 200 200 no 200 200 out"],
        ],
        also: {
            "GET ?mode=create": ". . . . no . . out",
        },
    },
    'netlify/functions/email-inbound.mjs': {
        plain: { GET: ". . . role role role role out", POST: "sig sig sig sig sig sig sig sig", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["a webhook signed by its secret passes", "200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient"],
            ["a webhook signed by another secret", "sig sig sig sig sig sig sig sig"],
            ["a signature over another body", "sig sig sig sig sig sig sig sig"],
            ["a signed webhook older than five minutes", "sig sig sig sig sig sig sig sig"],
            ["a site with no webhook secret refuses every signature", "sig sig sig sig sig sig sig sig"],
            ["the shared secret in the query passes", "200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient"],
            ["the wrong shared secret", "sig sig sig sig sig sig sig sig"],
            ["no shared secret set: a query without one is no match", "sig sig sig sig sig sig sig sig"],
            ["a signed webhook while no dropbox secret is set (503)", "503 503 503 503 503 503 503 503"],
            ["a personal address with its own signature is taken", "200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants"],
            ["a personal address signed as an org's is not", "200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient"],
            ["a deactivated member's personal address is not", "200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient"],
            ["an org's address with its own signature is taken", "200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants 200_no_contact_matched_participants"],
            ["an org's address with another org's signature is not", "200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient 200_no_valid_dropbox_recipient"],
        ],
    },
    'netlify/functions/export-dsr.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: ". role role role role role role out", PATCH: "x role role role role role role out", DELETE: ". role role role role role role out", HEAD: "x role role role role role role out" },
        aimed: [   // §0.341 C6
            ['an erasure marked completed reads who holds its address, and a missed save reads the request again', '409 role role role role role role out'],
            ['a completed erasure reopened without saying why', '400 role role role role role role out'],   // §0.433
            ['a completed erasure reopened, and one that was not as read', '409 role role role role role role out'],
            ['a completed erasure is not deleted, said', '409 role role role role role role out'],
        ],
    },
    'netlify/functions/export-runs.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: "x role role role role role role out", PATCH: "x role role role role role role out", DELETE: "x role role role role role role out", HEAD: "x role role role role role role out" },
        aimed: [   // §0.342
            ["a scheduled run's file: recorded, then a short link", "200 role role role role role role out"],
            ["a scheduled run's file past 7 days", "410 role role role role role role out"],
            ["a scheduled run's file after an erasure was completed: refused, no record", "410 role role role role role role out"],
            ["a run's file in a time zone that cannot be read", "400 role role role role role role out"],
            ["a Download whose record is not written: the run failed, no file", "500 role role role role role role out"],
            ["a Download naming a scheduled run's id", "400 role role role role role role out"],
        ],
    },
    'netlify/functions/export-schedules.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: ". role role role role role role out", PATCH: "x role role role role role role out", DELETE: ". role role role role role role out", HEAD: "x role role role role role role out" },
        aimed: [   // §0.342
            ["a Run now of a schedule this org holds: stored, recorded, then its mail (refused: no mail key here), the presser skipped", "200 role role role role role role out"],
            ["a Run now of a schedule this org does not hold", "404 role role role role role role out"],
            ["a Run now of a schedule its maker no longer runs: stopped, said", "409 role role role role role role out"],
            ["a Run now naming more than its schedule and run id", "400 role role role role role role out"],
            ["a Run now whose id this org's run holds: an earlier press that landed", "409 role role role role role role out"],
            ["a Run now whose record's answer was lost: read back, marked, then its mail", "200 role role role role role role out"],
            ["a create: checked, its maker the caller", "201 role role role role role role out"],
            ["a create on a frequency it does not run", "400 role role role role role role out"],
            ["a save naming a field the runs set", "400 role role role role role role out"],
            ["a save of a schedule whose maker left: taken over, over the maker it read", "200 role role role role role role out"],
        ],
    },
    'netlify/functions/holidays.mjs': {
        plain: { GET: ". . . . . . . out", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/integration-requests.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". role role role role role role out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/invoices.mjs': {
        plain: { GET: ". . reps . tinv . dunk out", POST: ". . reps . tinv ro dunk out", PUT: ". . reps . tinv ro dunk out", PATCH: "x x reps x tinv ro dunk out", DELETE: ". role reps role tinv ro dunk out", HEAD: "x x reps x tinv x dunk out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off tinv off off out"],
            ["invoices: Dispatch on - reads", "200 200 reps 200 tinv 200 dunk out"],
            ["invoices: Dispatch on - changes", "200 200 reps 200 tinv ro dunk out"],
            ["invoices: Dispatch open to reps - a rep in", "200 200 200 200 tinv 200 dunk out"],
            ["invoices: Dispatch on - creates", "201 201 reps 201 tinv ro dunk out"],
            ["invoices: a change to one changed meanwhile (409, §0.439)", "409 409 reps 409 tinv ro dunk out"],
            ["invoices: a create beaten by another (409, §0.439)", "409 409 reps 409 tinv ro dunk out"],
            ["invoices: only an Admin deletes a draft", "200 role reps role tinv ro dunk out"],
        ],
    },
    'netlify/functions/job-status.mjs': {
        plain: { GET: ". role role role role role role out", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/lead-intake.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["the form opens by its token", "200 200 200 200 200 200 200 200"],
            ["a token no org holds", "404 404 404 404 404 404 404 404"],
            ["a token two orgs hold answers for neither", "404 404 404 404 404 404 404 404"],
            ["a form turned off", "404 404 404 404 404 404 404 404"],
            ["a row holding another token", "404 404 404 404 404 404 404 404"],
            ["what is not a token", "404 404 404 404 404 404 404 404"],
            ["a submission by its token passes (the honeypot: thanked, not stored)", "201 201 201 201 201 201 201 201"],
            ["a submission to a form turned off", "404 404 404 404 404 404 404 404"],
            ["a submission stored (§0.430)", "201 201 201 201 201 201 201 201"],
            ["past the org's limit, a press whose lead is here (§0.430)", "201 201 201 201 201 201 201 201"],
        ],
    },
    'netlify/functions/lead-requests.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . role disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . . disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a request by a caller on no roster", "roster roster roster disp tech ro unk out"],
            ["a request by a member for an unassigned lead", "201 201 201 disp tech ro unk out"],
            ["a cancel of another rep's request", "200 200 cancel disp tech ro unk out"],
            ["a cancel of the caller's own request", "200 200 200 disp tech ro unk out"],
            ["a cancel by a caller on no roster", "200 200 cancel disp tech ro unk out"],
            ["an approve of a request whose requester was deactivated since (§0.365, F7(a))", "409 409 role disp tech ro unk out"],
            ["an approve of a request whose requester has not joined (an invitation)", "409 409 role disp tech ro unk out"],
        ],
        also: {
            "POST { leadId: 'x' }": "roster roster roster disp tech ro unk out",
        },
    },
    'netlify/functions/leads.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". role role disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a create naming another member is a manager's", "201 201 assign disp tech ro unk out"],
            ["a create naming a name nobody holds, by a caller on no roster (none is not none)", "400 400 assign disp tech ro unk out"],   // §0.365: a name no member holds is refused in words (Q12 A)
            ["a create naming the caller is theirs to make", "201 201 201 disp tech ro unk out"],
            ["a save of another rep's lead", "200 200 own disp tech ro unk out"],
            ["a save of the caller's own lead, its owner sent unchanged", "200 200 200 disp tech ro unk out"],
            ["a rep converting their own lead — its first conversion, claimed in the write's batch (state §0.343)", "200 200 200 disp tech ro unk out"],
            ["a rep giving up their own lead (the owner changes)", "200 200 reassign disp tech ro unk out"],
            ["a rep naming a name nobody holds on an unassigned lead (only the name changes)", "400 400 reassign disp tech ro unk out"],   // §0.365: refused in words, never written as a label
            ["the org-wide wipe is an Admin's", "200 role role disp tech ro unk out"],
            ["a delete of another rep's lead (the owner words)", "200 role own disp tech ro unk out"],
            ["a delete of the caller's own lead is still an Admin's (the role words)", "200 role role disp tech ro unk out"],
            ["a create naming a deactivated member (§0.365)", "400 400 assign disp tech ro unk out"],
            // §0.366: a move from an owner the lead no longer has is a 409 `stale` naming who has it now; a rep's reassignment
            // and ownership refusals come first. Auto-assign's from none: a lead assigned since is refused, never handed on.
            ["a pick of the owner the lead has now, from one it no longer has — no move, taken (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a pick taking the caller's lead off, from an owner it no longer has (§0.366)", "409 409 reassign disp tech ro unk out"],
            ["an assign from none, the lead assigned since to another (§0.366, Auto-assign)", "409 409 own disp tech ro unk out"],
            ["an assign from none, the lead still unassigned (§0.366)", "200 200 reassign disp tech ro unk out"],
            // §0.369 (PLAN step 31): the leads import on the single saves' rule, checked whole by ?check=true first — a rep's
            // row naming another refused whole (lgrows), an invitation refused (400; a rep's gate first); a blank a rep's own,
            // an Admin's or a Manager's unassigned.
            ["a check of a bulk create naming another member (§0.369)", "200 200 lgrows disp tech ro unk out"],
            ["a check of one lead, not a list (§0.369)", "400 400 400 disp tech ro unk out"],
            ["a check of a bulk create with a blank owner (§0.369)", "200 200 200 disp tech ro unk out"],
            ["a bulk create naming another member — the write the check asks (§0.369)", "201 201 lgrows disp tech ro unk out"],
            ["a bulk create with a blank owner (§0.369)", "201 201 201 disp tech ro unk out"],
            ["a bulk create naming an invitation (§0.369)", "400 400 lgrows disp tech ro unk out"],
        ],
        also: {
            "DELETE no query": ". . . disp tech ro unk out",
        },
    },
    'netlify/functions/merge.mjs': {
        plain: { GET: ". . mrg mrg mrg mrg mrg out", POST: ". . mrg mrg mrg mrg mrg out", PUT: "x x mrg mrg mrg mrg mrg out", PATCH: "x x mrg mrg mrg mrg mrg out", DELETE: "x x mrg mrg mrg mrg mrg out", HEAD: "x x mrg mrg mrg mrg mrg out" },
        aimed: [
            ['an account merge: each link moved by the ids read (state §0.391)', '200 200 mrg mrg mrg mrg mrg out'],
            ["a contact merge that moves an activity of a deal: the deal's score made again (state §0.376)", '200 200 mrg mrg mrg mrg mrg out'],
            ["a contact merge's Undo: a task, a deal and a colleague put back, the kept contact's name with them (state §0.391)", '200 200 mrg mrg mrg mrg mrg out'],
            ['an account merge that would leave the survivor two dispatch customers - refused in words', '409 409 mrg mrg mrg mrg mrg out'],   // §0.318
        ],
    },
    'netlify/functions/opportunities.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". role role disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a save of another rep's deal", "200 200 own disp tech ro unk out"],
            ["a save of the caller's own deal", "200 200 200 disp tech ro unk out"],
            ["a save of an unassigned deal", "200 200 404 disp tech ro unk out"],   // §0.365: the org hides unassigned deals (no switch stored) — not found to a rep
            ["a team note on another rep's deal", "200 200 own disp tech ro unk out"],
            ["a contact taken off another rep's deal", "200 200 own disp tech ro unk out"],
            ["a contact taken off a deal reassigned since the check", "409 409 own disp tech ro unk out"],
            ["a create in a stage of the org's own", "201 201 201 disp tech ro unk out"],
            ["a create an earlier press made: the caller's own, as stored (state §0.376)", "409 409 409 disp tech ro unk out"],
            ["a create in a stage the org has not", "400 400 400 disp tech ro unk out"],
            ["a save onto a stage the org has not", "400 400 400 disp tech ro unk out"],
            ["a team note on a deal reassigned since the check", "409 409 own disp tech ro unk out"],
            ["a save of an owned deal by a caller on no roster", "200 200 own disp tech ro unk out"],
            ["another rep's deal moved: its owner's text (§0.423)", "200 200 own disp tech ro unk out"],
            ["the org-wide wipe is an Admin's", "200 role role disp tech ro unk out"],
            ["a delete of another rep's deal (the owner words)", "200 role own disp tech ro unk out"],
            ["a delete of the caller's own deal is still an Admin's (the role words)", "200 role role disp tech ro unk out"],
            ["a save of an unassigned deal the org shows to reps", "200 200 200 disp tech ro unk out"],
            ["a team note on an unassigned deal the org hides from reps", "200 200 404 disp tech ro unk out"],
            ["a rep hands their own deal to another member", "200 200 dgate disp tech ro unk out"],
            ["a rep takes the owner off their own deal", "200 200 dgate disp tech ro unk out"],
            ["a rep names themselves on an unassigned deal they can see", "200 200 200 disp tech ro unk out"],
            ["a create naming another member", "201 201 dgate disp tech ro unk out"],
            ["a bulk save handing a deal on", "200 200 dgrows disp tech ro unk out"],
            ["a save naming an id no member here holds (another org's)", "400 400 dgate disp tech ro unk out"],
            ["a save naming a deactivated member", "400 400 dgate disp tech ro unk out"],
            ["a save naming an invited member by id", "400 400 dgate disp tech ro unk out"],
            ["a save naming a name no member holds", "400 400 dgate disp tech ro unk out"],
            ["a bulk save naming a name no member holds", "400 400 dgrows disp tech ro unk out"],
            ["a save keeping a name no member holds, the deal unowned (the 33)", "200 200 200 disp tech ro unk out"],
            ["a save naming one member's id and another's name (a stale window)", "409 409 dgate disp tech ro unk out"],
            ["a bulk save naming herself on an unassigned deal the org hides (not found)", "200 200 200 disp tech ro unk out"],
            // §0.365's review: the read rule in the write's own filter. An Admin's and a Manager's write names no owner — here
            // the fake's write answers no row whatever it names, so theirs reads as a missed write (the save) or a busy one.
            ["a save of the caller's own deal whose owner is taken off before its write, where the org hides unassigned deals", "own own 404 disp tech ro unk out"],
            ["a team note on the caller's own deal whose owner is taken off before its write, where the org hides unassigned deals", "409 409 404 disp tech ro unk out"],
            ["a contact taken off the caller's own deal whose owner is taken off before its write, where the org hides unassigned deals", "409 409 404 disp tech ro unk out"],
            // §0.366 (Q1): a move from an owner the deal no longer has is a 409 `stale` with who has it now — a rep's own gate
            // (dgate) and the ownership refusal first, so a rep is never handed `current`.
            ["a pick of the owner the deal has now, from one it no longer has — no move, taken (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a pick handing the caller's deal on, from an owner it no longer has (§0.366)", "409 409 dgate disp tech ro unk out"],
            ["a pick from an owner the deal no longer has, the deal another's (§0.366)", "409 409 own disp tech ro unk out"],
            ["a pick handing the caller's deal on, from the owner it has (§0.366)", "200 200 dgate disp tech ro unk out"],
            // §0.366 (Q2 "Check whole file"): ?check=true answers what the bulk write would — the same refusals, a 200
            // { checked } where it would be taken, nothing written; one deal, not a list, is no check (400).
            ["a check of a bulk save handing a deal on (§0.366)", "200 200 dgrows disp tech ro unk out"],
            ["a check of a bulk save that would be taken (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a check of one deal, not a list (§0.366)", "400 400 400 disp tech ro unk out"],
            // REVERSED §0.369 for a Sales Rep (was 200): the bulk create is the single saves' rule — her row naming another refused whole.
            ["a check of a bulk create naming another member (§0.366)", "200 200 dnew disp tech ro unk out"],
            ["a check of a bulk create of the caller's own (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a check of one create, not a list (§0.366)", "400 400 400 disp tech ro unk out"],
            ["a bulk create naming another member — the write the check asks (§0.366)", "201 201 dnew disp tech ro unk out"],   // REVERSED §0.369 (was 201)
            // §0.369: "Rows with no Sales Rep go to:" Unassigned an Admin's or a Manager's; a member by id the same; a name for a
            // deactivated member refused (400; a rep's gate first).
            ["a bulk create with Unassigned for its blank Sales Rep (§0.369)", "201 201 dnew disp tech ro unk out"],
            ["a check of a bulk create with Unassigned for its blank Sales Rep (§0.369)", "200 200 dnew disp tech ro unk out"],
            ["a bulk create naming another member by id (§0.369)", "201 201 dnew disp tech ro unk out"],
            ["a bulk create naming the caller by id (§0.369)", "201 201 201 disp tech ro unk out"],
            ["a check of a bulk create naming a deactivated member (§0.369)", "400 400 dnew disp tech ro unk out"],
        ],
        also: {
            "DELETE no query": ". . . disp tech ro unk out",
            "POST { salesRep: 'x' }": ". . dgate disp tech ro unk out",   // §0.365: a rep's create names only themselves
        },
    },
    'netlify/functions/pipeline-alerts.mjs': {   // §0.348: scheduled, no caller — as backup-runs and export-schedule-runs: it signs a tick for its background run
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
        aimed: [
            ["the jobs on and no URL to call: the run was not started, stamped", "500 500 500 500 500 500 500 500"],
        ],
    },
    'netlify/functions/pipeline-alerts-background.mjs': {   // §0.348: no caller but its own trigger — a tick this site signed for THIS job
        plain: { GET: "tkey tkey tkey tkey tkey tkey tkey tkey", POST: "tkey tkey tkey tkey tkey tkey tkey tkey", PUT: "tkey tkey tkey tkey tkey tkey tkey tkey", PATCH: "tkey tkey tkey tkey tkey tkey tkey tkey", DELETE: "tkey tkey tkey tkey tkey tkey tkey tkey", HEAD: "tkey tkey tkey tkey tkey tkey tkey tkey" },
        aimed: [
            ["a tick this site signed runs, the lease taken and given back", "200 200 200 200 200 200 200 200"],
            ["a tick whose lease another run holds is skipped", "200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran 200_another_run_holds_the_lease,_or_this_tick_ran"],
            ["a signed tick on a site whose jobs are off is skipped", "200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site 200_JOBS_ENABLED_is_not_\"true\"_on_this_site"],
            ["no signature", "tnosig tnosig tnosig tnosig tnosig tnosig tnosig tnosig"],
            ["a signature over other bytes", "tsig tsig tsig tsig tsig tsig tsig tsig"],
            ["a signed body that is not a tick", "tbody tbody tbody tbody tbody tbody tbody tbody"],
            ["a signed tick of another site", "tsite tsite tsite tsite tsite tsite tsite tsite"],
            ["a signed tick ten minutes old", "tstale tstale tstale tstale tstale tstale tstale tstale"],
            ["a signed tick ten minutes ahead", "tstale tstale tstale tstale tstale tstale tstale tstale"],
            ["a backup job's tick", "tjob tjob tjob tjob tjob tjob tjob tjob"],
            ["an export job's tick", "tjob tjob tjob tjob tjob tjob tjob tjob"],
            ["an hour with a lapsed deal and an overdue task of this org, its member due at the tick's hour: each read again in the org's turn, the ledger asked and written, the rules run", "200 200 200 200 200 200 200 200"],
        ],
    },
    'netlify/functions/products.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". role role role role role role out", PUT: ". role role role role role role out", PATCH: "x x x x x x x out", DELETE: "x x x x x x x out", HEAD: "x x x x x x x out" },
    },
    'netlify/functions/public-api.mjs': {
        plain: { GET: "nokey nokey nokey nokey nokey nokey nokey nokey", POST: "x x x x x x x x", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["a key no row holds", "badkey badkey badkey badkey badkey badkey badkey badkey"],
            ["a revoked key", "revoked revoked revoked revoked revoked revoked revoked revoked"],
            ["a live key reads", "200 200 200 200 200 200 200 200"],
        ],
    },
    'netlify/functions/quote-email.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". . . disp tech ro unk out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["your own deal's quote passes to the send (here: no customer email, a 422)", "422 422 422 disp tech ro unk out"],
            ["a member whose roster id is not one of the app's sends no quote", "422 422 qsend disp tech ro unk out"],
            ["a rep finds no quote of another rep's deal", "422 422 404 disp tech ro unk out"],
        ],
    },
    'netlify/functions/quote-pdf.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". . . . . . . out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["the PDF of a quote on your own deal", "200 200 200 200 404 200 200 out"],
            ["the PDF of a quote on another rep's deal: not found", "200 200 404 200 404 404 404 out"],
        ],
    },
    'netlify/functions/quote-reminders.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
    },
    'netlify/functions/quote-to-job.mjs': {
        plain: { GET: ". . . . tquote . . out", POST: ". . reps . tquote ro dunk out", PUT: "x x x x tquote x x out", PATCH: "x x x x tquote x x out", DELETE: "x x x x tquote x x out", HEAD: "x x x x tquote x x out" },
        aimed: [
            ["Dispatch off: everyone refused, an Admin too", "off off off off tquote off off out"],
            ["a job made from an accepted quote: Dispatch on", "201 201 reps 201 tquote ro dunk out"],
            ["a job made from a quote of the rep: Dispatch open to reps", "201 201 201 201 tquote ro dunk out"],
            ["the job of another rep's quote: a rep does not find it", "200 200 404 200 tquote 404 404 out"],
            ["a job made from another rep's quote, Dispatch open to reps: a rep does not find it", "201 201 404 201 tquote ro dunk out"],
            ["the job of a quote: read by whoever sees its deal, Dispatch closed to reps", "200 200 200 200 tquote 200 200 out"],
        ],
    },
    'netlify/functions/quotes.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". role role disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["approval statistics are for an Admin or a Manager", "200 200 stats stats stats stats stats out"],
            ["a quote on your own deal is made", "201 201 201 disp tech ro unk out"],
            ["a rep makes no quote on another rep's deal", "201 201 404 disp tech ro unk out"],
            ["a create whose deal claim aborts (the deal handed away since the check, back by the answer) is refused; an Admin's carries no claim", "201 201 quote disp tech ro unk out"],
            ["a member whose roster id is not one of the app's reads their deal and makes no quote on it", "201 201 quote disp tech ro unk out"],
            ["a member whose roster id is not one of the app's changes no quote", "200 200 qchange disp tech ro unk out"],
            ["your own deal's quote is changed", "200 200 200 disp tech ro unk out"],
            ["a rep changes no quote of another rep's deal", "200 200 404 disp tech ro unk out"],
            ["only an Admin or a Manager approves", "200 200 appr disp tech ro unk out"],
            ["only an Admin or a Manager sends back", "200 200 back disp tech ro unk out"],
            ["the tier's approver is another Manager: only they or an Admin approves", "200 tier appr disp tech ro unk out"],
            ["the tier's approver is another Manager: only they or an Admin sends back", "200 tier back disp tech ro unk out"],
            ["the tier's approver is the caller: a Manager approves; a rep named as approver is still refused", "200 200 appr disp tech ro unk out"],
        ],
        also: {
            "GET ?approvalStats=true": ". . stats stats stats stats stats out",
        },
    },
    'netlify/functions/recommendation-log.mjs': {
        plain: { GET: ". . . . . . . out", POST: "x x x x x x x out", PUT: "x x x x x x x out", PATCH: "x x x x x x x out", DELETE: "x x x x x x x out", HEAD: "x x x x x x x out" },
    },
    'netlify/functions/report-deliveries.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
    },
    'netlify/functions/report-prompt.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". . . . . . . out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["a report by prompt: the roles AI is open to (the rest: reason role, in a 200)", "200_no_key 200_no_key 200_no_key 200_role 200_role 200_role 200_role out"],
            ["a report by prompt, AI open to Admins: the rest refused in words", "200_no_key 200_role 200_role 200_role 200_role 200_role 200_role out"],
        ],
    },
    'netlify/functions/saved-reports.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . . disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["sending another member's report", "400 rep rep disp tech ro unk out"],
            ["sending the caller's own report (here: it has no schedule, a 400)", "400 400 400 disp tech ro unk out"],
            ["sending the caller's own scheduled report (here: no mail service, a 400)", "400 400 400 disp tech ro unk out"],
            ["the same, its owner an Admin on the roster: the whole org read", "400 400 400 disp tech ro unk out"],
            ["a schedule turned on for a template", "400 400 400 disp tech ro unk out"],
            ["a template made with a schedule", "400 400 400 disp tech ro unk out"],
            ["a save of another member's report", "200 rep rep disp tech ro unk out"],
            ["a save of the caller's own report", "200 200 200 disp tech ro unk out"],
            ["a delete of another member's report", "200 rep rep disp tech ro unk out"],
            ["a delete of the caller's own report", "200 200 200 disp tech ro unk out"],
        ],
    },
    'netlify/functions/score-deals-batch.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
    },
    'netlify/functions/score-leads-batch.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
    },
    'netlify/functions/send-slack.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". role role role role role role out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/settings.mjs': {
        plain: { GET: ". . . . . . . out", POST: "x x x x x x x out", PUT: ". role role role role role role out", PATCH: "x x x x x x x out", DELETE: "x x x x x x x out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a pipelines list without one an open deal is in", "409 role role role role role role out"],
            ["a stages list without the one a deal is in", "409 role role role role role role out"],
            ["a stages list without one of the old column's", "409 role role role role role role out"],
            ["a stage renamed, its deals with it", "200 role role role role role role out"],
            ["a rename of a stage not saved", "400 role role role role role role out"],
            ["a stages list with no open stage", "400 role role role role role role out"],
            ["a licence level renamed, its holders with it", "200 role role role role role role out"],
            ["a licence level dropped while a technician and an open job hold it", "409 role role role role role role out"],
            ["a job category dropped while an open job is on it", "409 role role role role role role out"],
            ["a job template with a skill that is not the org's", "404 role role role role role role out"],
        ],
    },
    'netlify/functions/spiff-claims.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . cdel disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a rep with no roster row files no claim", "201 201 team disp tech ro unk out"],
            ["a rep files their own claim", "201 201 201 disp tech ro unk out"],
            ["an Admin or a Manager names the member a claim is for", "400 400 201 disp tech ro unk out"],
            ["a rep files no claim on a deal that is not hers", "201 201 mydeal disp tech ro unk out"],
            ["a rep files no claim on another member’s deal that is not won, its stage unsaid", "400 400 mydeal disp tech ro unk out"],
            ["approving a claim is a manager’s", "200 200 cappr disp tech ro unk out"],
            ["a rep edits no other rep’s claim", "200 200 claim disp tech ro unk out"],
            ["a rep edits no other rep’s claim filed before rep_id", "200 200 claim disp tech ro unk out"],
            ["a rep edits their own claim only while it is pending", "200 200 pending disp tech ro unk out"],
            ["a rep edits their own pending claim", "200 200 200 disp tech ro unk out"],
            ["a claim approved since the check read it is not the rep’s to edit", "409 409 pending disp tech ro unk out"],
            ["a claim moved to another rep since the check read it is not the rep’s to edit", "409 409 claim disp tech ro unk out"],
            ["a claim filed before rep_id, given another member’s id since the check, is not the rep’s to edit", "409 409 claim disp tech ro unk out"],
        ],
        also: {
            "POST { spiffId: 'x' }": ". . team disp tech ro unk out",
            "PUT { status: 'approved' }": ". . cappr disp tech ro unk out",
            "PUT { status: 'rejected' }": ". . cappr disp tech ro unk out",
            "PUT { status: 'paid' }": ". . cappr disp tech ro unk out",
        },
    },
    'netlify/functions/task-reminders.mjs': {
        plain: { GET: ". . . . . . . .", POST: ". . . . . . . .", PUT: ". . . . . . . .", PATCH: ". . . . . . . .", DELETE: ". . . . . . . .", HEAD: ". . . . . . . ." },
    },
    'netlify/functions/tasks.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . . disp tech ro unk out", PUT: ". . . disp tech ro unk out", PATCH: "x x x disp tech ro unk out", DELETE: ". . . disp tech ro unk out", HEAD: "x x x x x x x out" },
        aimed: [
            ["a rep saves only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep saves only their own or an unassigned record: their own", "200 200 200 disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: another rep's", "200 200 own disp tech ro unk out"],
            ["a rep deletes only their own or an unassigned record: their own (an account: an Admin alone)", "200 200 200 disp tech ro unk out"],
            ["the org-wide wipe is an Admin's alone", "200 role role disp tech ro unk out"],
            ["a save naming a name no member holds (§0.365)", "400 400 400 disp tech ro unk out"],
            ["a create naming a name no member holds", "400 400 400 disp tech ro unk out"],
            ["a save naming a deactivated member", "400 400 400 disp tech ro unk out"],
            // §0.366 (Q1 "Keep edits, name owner"): a pick names the owner its window opened on — a move from one the record no
            // longer has is a 409 `stale` naming who has it now; a rep's refusal of another's record comes first, naming no one.
            ["a pick of the owner the record has now, from one it no longer has — no move, taken (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a pick taking the owner off the caller's record, from an owner it no longer has (§0.366)", "409 409 409 disp tech ro unk out"],
            ["a pick from an owner the record no longer has, the record another's (§0.366)", "409 409 own disp tech ro unk out"],
            ["a pick taking the owner off the caller's record, from the owner it has (§0.366)", "200 200 200 disp tech ro unk out"],
            ["a task done for the first time (§0.396)", "200 200 200 disp tech ro unk out"],
            ["a delete's Undo of a task whose owner is deactivated", "201 201 201 disp tech ro unk out"],
        ],
        also: {
            "DELETE ?clear=true": ". role role disp tech ro unk out",
        },
    },
    'netlify/functions/train-deal-model.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". role role role role role role out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/train-lead-model.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". role role role role role role out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["a model whose write failed: training failed, the leads scored by the rules that stand", "200_training-failed role role role role role role out"],
        ],
    },
    'netlify/functions/user-role.mjs': {
        plain: { GET: "x x x x x x x x", POST: "x x x x x x x x", PUT: ". role role role role role role out", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
        aimed: [
            ["a linked row’s person who is no member of this organization in Clerk keeps their role", "member role role role role role role out"],
            ["an Admin sets the role of a linked member of this organization", "200 role role role role role role out"],
            ["a linked person who is a member of another organization alone keeps their role", "member role role role role role role out"],
            ["an Admin sets an invited row’s role", "200 role role role role role role out"],
        ],
    },
    'netlify/functions/users.mjs': {
        plain: { GET: ". . . . . . . out", POST: ". . role role role role role out", PUT: ". . role role role role role out", PATCH: "x x role role role role role out", DELETE: ". urem role role role role role out", HEAD: "x x role role role role role out" },
        aimed: [
            ["a first sign-in whose row an Admin turned off (linked since the first read) is refused", "turned turned turned turned turned turned turned out"],
            ["a first sign-in whose row is on gets its own profile", "200 200 200 200 200 200 200 out"],
            ["a member saves no other member through ?me", "prof prof prof prof prof prof prof out"],
            ["a member saves their own row through ?me", "200 200 200 200 200 200 200 out"],
            ["a member's own First + Last over 255 is refused, the stored row read for a name it holds", "400 400 400 400 400 400 400 out"],
            ["the pending invitations are an Admin’s: every other role refused alike (§0.406)", "200 uinv uinv uinv uinv uinv uinv out"],
            ["the membership limit is an Admin’s: every other role refused alike (§0.406)", "200 useat useat useat useat useat useat out"],
            ["revoking an invitation is an Admin’s", "200 urev role role role role role out"],
            ["inviting above a Sales Rep is an Admin’s", "201 uask role role role role role out"],
            ["a Manager invites a Sales Rep", "201 201 role role role role role out"],
            ["adding a member above a Sales Rep is an Admin’s", "201 uadd role role role role role out"],
            ["a Manager adds a Sales Rep", "201 201 role role role role role out"],
            ["a Manager’s save reaches only a Sales Rep", "200 uchg role role role role role out"],
            ["a Manager’s save reaches no Admin", "200 uchg role role role role role out"],
            ["a Manager’s save reaches no Dispatcher", "200 uchg role role role role role out"],
            ["a Manager’s save reaches no Technician", "200 uchg role role role role role out"],
            ["a Manager’s save reaches no ReadOnly", "200 uchg role role role role role out"],
            ["a Manager’s save reaches a Sales Rep", "200 200 role role role role role out"],
            ["deactivating a member is an Admin’s", "200 uoff role role role role role out"],
            ["reactivating a member is an Admin’s", "200 uoff role role role role role out"],
            ["a forecast call is an Admin’s or a Manager’s, one figure for a Sales Rep", "200 200 role role role role role out"],
            ["a forecast call whose rep was removed since the read is said gone", "404 404 role role role role role out"],
            ["the quota of a member who is no Sales Rep is an Admin’s to set", "200 qadm role role role role role out"],
            ["a forecast call for a member who is no Sales Rep and owns a deal", "200 200 role role role role role out"],
            ["clearing the roster is an Admin’s", "200 role role role role role role out"],
        ],
        also: {
            "DELETE no query": ". . role role role role role out",
            "DELETE ?clear=true": ". role role role role role role out",
            "GET ?invitations=pending": ". uinv uinv uinv uinv uinv uinv out",
            "PUT ?me=true": "prof prof prof prof prof prof prof out",
            "GET ?seats=true": ". useat useat useat useat useat useat out",
            "POST { action: 'revoke-invite' }": ". urev role role role role role out",
        },
    },
    'netlify/functions/users-sync.mjs': {
        plain: { GET: "x x x x x x x x", POST: ". role role role role role role out", PUT: "x x x x x x x x", PATCH: "x x x x x x x x", DELETE: "x x x x x x x x", HEAD: "x x x x x x x x" },
    },
    'netlify/functions/webhooks.mjs': {
        plain: { GET: ". role role role role role role out", POST: ". role role role role role role out", PUT: ". role role role role role role out", PATCH: "x role role role role role role out", DELETE: ". role role role role role role out", HEAD: "x role role role role role role out" },
        aimed: [   // §0.431: an Admin's alone, as every other request of it
            ["an endpoint made at the same moment as another: nothing saved", "409 role role role role role role out"],
            ["an endpoint moved to an address taken at the same moment: nothing saved", "409 role role role role role role out"],
            ["an edit of an endpoint changed since it was read: stale, nothing written", "409 role role role role role role out"],
        ],
    },
};
