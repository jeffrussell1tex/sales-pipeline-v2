// settings/catalogue.js
//
// DISPLAY ORDER IS NOT THIS FILE'S ORDER. AdminView alphabetizes the tab row
// (with 'All' pinned first) and the cards within every tab at render time
// (Jeff's call, 2 Sep) — keep this file grouped by category for editing and
// add new items to their category block; they sort themselves on screen.

export const SETTINGS_ITEMS = [
    // Personal
    // Company
    { id:'company-profile',  scope:'workspace', category:'Company', name:'Company profile',        desc:'Logo, address, phone, and default quote header',              status:'ok',      statusDetail:null },
    { id:'fiscal-year',      scope:'workspace', category:'Company', name:'Fiscal year',            desc:'Quarter starts and fiscal year alignment',                    status:'ok',      statusDetail:null },
    { id:'company-calendar', scope:'workspace', category:'Company', name:'Company calendar',       desc:'Shared org-wide holidays and events',                         status:'ok',      statusDetail:null },
    // Sales process
    { id:'pipelines',        scope:'workspace', category:'Sales process', name:'Pipelines',       desc:'Add, rename and order pipelines, and move their deals',       status:'ok',      statusDetail:null },
    { id:'funnel-stages',    scope:'workspace', category:'Sales process', name:'Funnel stages',   desc:'Stage names and default win probability',                     status:'ok',      statusDetail:null },
    { id:'custom-fields',    scope:'workspace', category:'Sales process', name:'Custom fields',   desc:'Custom fields on Accounts, Contacts, Leads, Opportunities',   status:'ok',      statusDetail:null },
    { id:'kpi-settings',     scope:'workspace', category:'Sales process', name:'KPI thresholds',  desc:'Good, ok and poor targets for your KPIs — a list for reference; no dashboard reads them yet', status:'ok',      statusDetail:null },
    { id:'lead-conv-benchmarks', scope:'workspace', category:'Sales process', name:'Lead conversion benchmarks', desc:'Good / average / poor conversion rate targets by lead source', status:'ok', statusDetail:null },
    { id:'pain-points',      scope:'workspace', category:'Sales process', name:'Pain points library', desc:'Reusable customer pain point templates',                  status:'ok',      statusDetail:null },
    { id:'email-templates',  scope:'workspace', category:'Sales process', name:'Email templates', desc:'Reusable emails reps send from a contact — merge fields fill in the names; opens in the rep\'s own mail client', status:'ok', statusDetail:null },
    { id:'customer-types',   scope:'workspace', category:'Sales process', name:'Customer types',  desc:'Account classification tags (SMB, Mid-market, Enterprise…)', status:'ok',      statusDetail:null },
    { id:'lead-scoring', scope:'workspace', category:'Sales process', name:'Lead scoring', desc:'Rule-based Fit + Engagement scoring for leads (sources, deal size, status, recency)', status:'ok', statusDetail:'Fit + Engagement' },
    { id:'lead-routing', scope:'workspace', category:'Sales process', name:'Lead routing', desc:'Who a new lead goes to when an Admin or Manager creates it — round-robin, whoever creates it, or unassigned', status:'ok', statusDetail:null },
    { id:'deal-scoring', scope:'workspace', category:'Sales process', name:'Deal scoring', desc:'Each open deal\'s chance of winning — its stage, its health, and what this workspace has won and lost', status:'ok', statusDetail:null },
    { id:'lead-visibility', scope:'workspace', category:'Sales process', name:'Lead & deal visibility', desc:'Whether sales reps can see unassigned leads and deals — Admins and Managers always see all', status:'ok', statusDetail:null },
    { id:'account-segments', scope:'workspace', category:'Sales process', name:'Account segments', desc:'Account segment tiers (SMB, Mid-market, Enterprise…)', status:'ok', statusDetail:null },
    { id:'buyer-personas',    scope:'workspace', category:'Sales process', name:'Buyer personas',  desc:'Contact persona tags used in the contact form (e.g. Champion, Economic Buyer, End User)', status:'ok', statusDetail:null },
    { id:'competitors',      scope:'workspace', category:'Sales process', name:'Competitors',     desc:'The competitor names your team keeps — a list for reference; deals don’t hold a competitor yet', status:'ok', statusDetail:null },
    { id:'reasons-won',      scope:'workspace', category:'Sales process', name:'Reasons won',     desc:'Win reason options shown when a deal is marked Closed Won',    status:'ok',      statusDetail:null },
    { id:'reasons-lost',     scope:'workspace', category:'Sales process', name:'Reasons lost',    desc:'Loss reason options shown when a deal is marked Closed Lost',  status:'ok',      statusDetail:null },
    { id:'industries',       scope:'workspace', category:'Sales process', name:'Industries',      desc:'Primary and sub-industry taxonomy',                           status:'ok',      statusDetail:null },
    // Dispatch — field-service config (shown only when dispatchEnabled)
    { id:'dsp-skills',    scope:'workspace', category:'Dispatch', name:'Skills & certifications', desc:'Skills your techs hold, certs that gate work, and ordered license levels.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-vehicles',  scope:'workspace', category:'Dispatch', name:'Vehicles & equipment',    desc:'Fleet vehicles, tools, and shared assets that techs draw from when assigned.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-jobtypes', scope:'workspace', category:'Dispatch', name:'Job categories & types', desc:'Trades your team works (HVAC, Electrical…) and the specific job types within each.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-blocktypes', scope:'workspace', category:'Dispatch', name:'Time off & availability', desc:'Reasons a tech is unavailable — PTO, sick, training, jury duty.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-crews',     scope:'workspace', category:'Dispatch', name:'Crews',           desc:'Named groups of techs who work together — coverage area, default vehicle, crew lead.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-proptypes', scope:'workspace', category:'Dispatch', name:'Property types',  desc:'What kind of premises a service customer is — commercial, residential, industrial and any you add.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-plans',     scope:'workspace', category:'Dispatch', name:'Service plans',   desc:'Maintenance and service agreements — coverage, visit cadence, SLA, and pricing.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-customer-notify', scope:'workspace', category:'Dispatch', name:'Customer notifications', desc:'What your service customers are told — appointment confirmations, "technician on the way", and a private job-status link. Off until you turn it on.', status:'ok', statusDetail:'Admin-defined' },
    { id:'dsp-templates', scope:'workspace', category:'Dispatch', name:'Job templates',   desc:"The defaults a won deal's job is filled in with — crew size, duration, required skills and licence level.", status:'ok', statusDetail:'Admin-defined' },
    // Quoting
    { id:'price-book',       scope:'workspace', category:'Quoting', name:'Price book',            desc:'The products and services your quotes draw from — opens Quotes → Price Book', status:'linked',  statusDetail:null,   link:true },
    { id:'approval-tiers',   scope:'workspace', category:'Quoting', name:'Approval tiers',        desc:'Discount thresholds that need approval, and who approves each',     status:'ok',      statusDetail:null },
    { id:'quote-templates',  scope:'workspace', category:'Quoting', name:'Quote templates & branding', desc:'Templates, PDF header, terms, signature blocks',         status:'ok',      statusDetail:null },
    { id:'product-types',    scope:'workspace', category:'Quoting', name:'Product & service types', desc:'What a price-book item is, and the job line kind (labor, part, material, fee, discount) it becomes when an accepted quote turns into a job', status:'ok', statusDetail:null },
    // People & Teams
    { id:'users',            scope:'workspace', category:'People & Teams', name:'Users',           desc:'Invite, deactivate, and assign roles & permissions',         status:'ok',      statusDetail:null },
    { id:'teams',            scope:'workspace', category:'People & Teams', name:'Teams & managers', desc:'Team structure, managers, and reporting hierarchy',          status:'ok',      statusDetail:null },
    { id:'territories',      scope:'workspace', category:'People & Teams', name:'Territories',     desc:'Sales territory definitions and rep assignments',             status:'ok',      statusDetail:null },
    { id:'roles',            scope:'workspace', category:'People & Teams', name:'Roles & permissions', desc:'The six roles, and what each can see and change — enforced by the server', status:'ok', statusDetail:null },
    // Integrations
    { id:'apps',             scope:'workspace', category:'Integrations', name:'Connected apps',    desc:'Slack, Google and Microsoft 365 calendars, email logging — and requests for the rest',             status:'none',    statusDetail:null },
    { id:'api-keys',         scope:'workspace', category:'Integrations', name:'API keys',          desc:'Workspace REST API credentials',                              status:'ok',      statusDetail:null },
    { id:'webhooks',         scope:'workspace', category:'Integrations', name:'Webhooks',          desc:'Subscribe to CRM events and push to endpoints',               status:'none',    statusDetail:null },
    { id:'automations',      scope:'workspace', category:'Integrations', name:'Automations',       desc:'Rules, triggers, and scheduled jobs',                         status:'ok',      statusDetail:null },
    // Security
    { id:'sso',              scope:'workspace', category:'Security', name:'Single sign-on (SSO)',  desc:'SAML 2.0 / OIDC through Clerk · configured in the Clerk Dashboard', status:'none', statusDetail:null, managedIn:'Clerk' },
    { id:'mfa',              scope:'workspace', category:'Security', name:'Multi-factor auth',     desc:'A second factor on sign-in · policy and factors set in Clerk', status:'none', statusDetail:null, managedIn:'Clerk', attention:false },
    { id:'session',          scope:'workspace', category:'Security', name:'Session & password',    desc:'Sessions, passwords and lockout · set in Clerk',              status:'none',    statusDetail:null, managedIn:'Clerk' },
    { id:'field-visibility', scope:'workspace', category:'Security', name:'Field-level security', desc:'Not available — access is set by role and by record', status:'none', statusDetail:'Not available' },
    { id:'audit-log',        scope:'workspace', category:'Security', name:'Audit log',             desc:'Change history across all records and settings',               status:'ok',      statusDetail:null },
    // Data
    { id:'import',           scope:'workspace', category:'Data', name:'Import',                    desc:'Open the CSV importers for accounts, contacts, opportunities and leads', status:'none', statusDetail:null },
    { id:'export',           scope:'workspace', category:'Data', name:'Export',                    desc:'Scheduled and ad-hoc exports; GDPR data requests',            status:'none',    statusDetail:null },
    { id:'duplicates',       scope:'workspace', category:'Data', name:'Find & merge duplicate accounts',    desc:'Scan accounts for likely duplicates and merge them — and undo a merge', status:'ok',      statusDetail:'Scan on demand' },
    { id:'contact-duplicates', scope:'workspace', category:'Data', name:'Find & merge duplicate contacts', desc:'Scan contacts for likely duplicates and merge them — and undo a merge', status:'ok',      statusDetail:'Scan on demand' },
    { id:'backup',           scope:'workspace', category:'Data', name:'Backup & restore',           desc:'Scheduled snapshots of your records; a restore adds back what is missing',           status:'ok',      statusDetail:null },
    { id:'features',         scope:'workspace', category:'Data', name:'Features & AI',              desc:'Enable app features and AI (deal scoring, writing assist)',   status:'ok',      statusDetail:null },
];

export const WORKSPACE_TABS_BASE = ['All', 'Company', 'Sales process', 'Quoting', 'People & Teams', 'Integrations', 'Security', 'Data'];
