# Accelerep — Claude Coding Guide

**Updated:** December 21, 2026 · rules current through **§18b222** (it read §18b153 from 2 Dec; the line read §18b38 while §18b39 and §18b40 stood in the body, §18b62 through §18b63 and §18b64, and §18b133 through §18b147 — set right with §18b148, 1 Dec; the header has lagged four times; the body is the record).
A missing date line here is why a reader once judged this file stale from its
header while the body was current — check the highest §18b number, not the date.

Upload this file at the start of every new conversation to give Claude full context on the Accelerep project architecture, conventions, and known pitfalls.

---

## 1. Project Overview

**Accelerep** is a B2B SaaS CRM web application for managing sales pipelines, leads, opportunities, tasks, activities, accounts, contacts, and team quotas. It is deployed at `salespipelinetracker.com` via Git push to Netlify.

**Owner:** Jeff Russell  
**Workflow:** Jeff uploads relevant files → Claude makes changes → Claude delivers fixed files for download. Claude should always ask Jeff to upload the relevant files rather than asking him to make manual edits.

---

## 2. Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React (JSX), Vite |
| Styling | Plain CSS (`index.css`) + inline styles |
| Auth | Clerk (`@clerk/clerk-react`) |
| Backend | Netlify serverless functions (`.mjs`) |
| Database | Neon (PostgreSQL) via Drizzle ORM |
| Deployment | Netlify (Git push deploys) |
| Email | Resend |
| Calendar | Google Calendar API (OAuth2 with refresh token) |

---

## 3. File Structure

```
/
├── src/
│   ├── App.jsx                          # Root component, wires all hooks into AppContext
│   ├── AppContext.jsx                   # createContext / useApp / AppProvider
│   ├── main.jsx                         # ReactDOM.createRoot, ClerkProvider wrapper
│   ├── index.css                        # Global styles, CSS variables
│   ├── Tabs/                            # One file per main tab
│   │   ├── HomeTab.jsx
│   │   ├── PipelineTab.jsx
│   │   ├── OpportunitiesTab.jsx
│   │   ├── AccountsTab.jsx
│   │   ├── ContactsTab.jsx
│   │   ├── TasksTab.jsx
│   │   ├── LeadsTab.jsx
│   │   ├── ReportsTab.jsx
│   │   ├── SalesManagerTab.jsx
│   │   ├── SettingsTab.jsx               # 43-line role-gating SHELL → AdminView / PersonalView
│   │   ├── AdminView.jsx                 # Settings router + V2Card; imports all ~40 panels
│   │   ├── PersonalView.jsx              # Non-admin settings view + Personal* panels
│   │   └── settings/                     # Decomposed SettingsTab (see Settings Module section)
│   │       ├── catalogue.js              # SETTINGS_ITEMS + WORKSPACE_TABS_BASE
│   │       ├── shared/                   # tokens.js · ui.jsx · form.jsx · CategoryDetailChrome.jsx
│   │       ├── company/  salesProcess/  quoting/  people/
│   │       └── integrations/  security/  audit/  data/  dispatch/
│   ├── hooks/                           # Custom hooks — one per entity/concern
│   │   ├── useAccounts.js
│   │   ├── useActivities.js
│   │   ├── useCalendarState.js
│   │   ├── useContacts.js
│   │   ├── useModalState.js
│   │   ├── useOpportunities.js
│   │   ├── useSettings.js
│   │   ├── useTasks.js
│   │   ├── useUIState.js
│   │   └── useUserHandlers.js
│   ├── components/
│   │   ├── layout/
│   │   │   ├── AppHeader.jsx
│   │   │   ├── ModalLayer.jsx           # ALL modal renders live here
│   │   │   └── QuickLogFab.jsx
│   │   ├── modals/
│   │   │   ├── AccountModal.jsx
│   │   │   ├── ActivityModal.jsx
│   │   │   ├── CsvImportModal.jsx
│   │   │   ├── LeadImportModal.jsx
│   │   │   ├── LostReasonModal.jsx
│   │   │   ├── OpportunityModal.jsx
│   │   │   ├── PipelinesSettingsPanel.jsx
│   │   │   ├── TaskModal.jsx
│   │   │   └── UserModal.jsx
│   │   ├── panels/
│   │   │   ├── ViewingAccountPanel.jsx
│   │   │   ├── ViewingContactPanel.jsx
│   │   │   └── ViewingTaskPanel.jsx
│   │   ├── ui/
│   │   │   ├── AnalyticsDashboard.jsx
│   │   │   ├── TaskItem.jsx
│   │   │   └── TimePicker.jsx
│   │   ├── FunnelView.jsx
│   │   ├── KanbanView.jsx
│   │   └── LeadForm.jsx
│   └── utils/
│       ├── storage.js                   # safeStorage, dbFetch, waitForToken
│       └── constants.js                 # initialOpportunities, stages, productOptions
├── netlify/functions/                   # Serverless functions (ESM .mjs)
│   ├── auth.mjs                         # verifyAuth() — used by ALL functions
│   ├── _lib.mjs                         # shared helpers: serverErrorBody(), allowOrigin()
│   ├── accounts.mjs
│   ├── activities.mjs
│   ├── ai-score.mjs
│   ├── audit-log.mjs
│   ├── calendar-add-event.js
│   ├── calendar-events.js
│   ├── contacts.mjs
│   ├── digest.mjs
│   ├── leads.mjs                        # CRUD + write-triggered lead scoring
│   ├── score-lead.mjs                   # PURE lead-scoring engine (Fit/Engagement)
│   ├── score-leads-batch.mjs            # Nightly scheduled re-score (decay + rule changes)
│   ├── _lib.mjs                         # serverErrorBody(), allowOrigin() — shared helpers
│   ├── saved-reports.mjs
│   ├── send-sms.mjs
│   ├── quote-pdf.mjs
│   ├── opportunities.mjs
│   ├── pipeline-alerts.mjs
│   ├── recommendation-log.mjs
│   ├── send-email.mjs
│   ├── settings.mjs
│   ├── spiff-claims.mjs
│   ├── tasks.mjs
│   └── users.mjs
└── db/
    ├── index.ts                         # Drizzle + Neon client
    └── schema.ts                        # All table definitions
```

---

## 4. Data Flow

```
Browser
  └── dbFetch() [src/utils/storage.js]
        ├── Gets Clerk JWT from window.__getClerkToken()
        ├── Always injects: Content-Type: application/json + Authorization: Bearer <token>
        └── Calls /.netlify/functions/<entity>

Netlify Function
  └── verifyAuth(event) [netlify/functions/auth.mjs]
        ├── Extracts JWT from Authorization header
        ├── Verifies with Clerk verifyToken()
        ├── Extracts orgId from payload.o.id
        ├── Calls clerk.users.getUser() for role/metadata
        └── Returns { userId, orgId, userRole, managedReps }

  └── DB operation via Drizzle
        ├── All queries scoped to orgId (multi-tenant)
        └── Returns JSON response
```

**Critical:** `dbFetch` already injects `Content-Type: application/json` by default. Do NOT add it manually unless overriding — it merges headers with `{ 'Content-Type': 'application/json', ...(options?.headers || {}), ...authHeaders }`.

---

## 5. Authentication Architecture

- **Clerk** handles all user auth. Users log in with email/password.
- `window.__getClerkToken` is set by `App.jsx` after `useAuth()` initializes.
- `waitForToken()` in `storage.js` polls until the token getter is ready (up to 8 seconds), then resolves anyway with a console warning — every org-scoped load keys on `activeOrgId` (App.jsx), so that give-up is never reached (§18b38).
- All Netlify functions call `verifyAuth(event)` first. Auth failures return 401/403, not 500.
- `orgId` is extracted from the JWT payload at `payload.o.id` (Clerk compact format).
- **Every DB query must be scoped to `orgId`** — this is the multi-tenancy boundary.

### Auth rate limit issue (KNOWN BUG, FIXED)
`auth.mjs` originally called `clerk.users.getUser()` on every single request. During bulk imports (97 records × 3 concurrent), this hit Clerk's API rate limits and caused 500 errors. Fixed by adding a 60-second in-memory cache keyed by JWT token. **Note:** Netlify functions are stateless — the cache only helps within a single function instance's lifetime, not across cold starts.

### Authorized parties in auth.mjs
```js
authorizedParties: [
  'https://salespipelinetracker.com',
  'https://sales-pipeline-v2.netlify.app',
  'https://accelerep.netlify.app',
  'http://localhost:5173',
  'http://localhost:8888',
]
```

---

## 5b. Users table ↔ Clerk (source of truth)

Clerk is authoritative for identity, email and org membership. **The ROLE is the `users` row's, per org** (§0.163, §18b56) — the role the server enforces; the table also holds the in-app roster and the app-only fields (quota, team, territory, profile prefs). Consequences:
- **A record's owner is its `ownerId`** — the `usr_` app id on the six owned tables (§18b179) — and the display-name columns beside it (`salesRep`, `accountOwner`, `assignedTo`, `assignedRep`, `author`) are labels on each row, not FKs. A roster wipe leaves both on the rows; whether a member re-added keeps their old `usr_` id, and so their records, is unverified (docs/design/rep-deals/DESIGN.md §7 item 4; corrected §0.349 — this line said the ownership fields were the name strings, and named `repName` and `createdBy`, which no owned table has).
- **Re-adding an existing member via Invite fails** — Clerk rejects an org invitation for someone already in the org. To rebuild roster rows for existing members, use **Sync-from-Clerk**, not Invite.
- **`users-sync.mjs`** (Admin) reconciles roster ← Clerk: creates missing rows (as reps), never changes a role (§0.163), copies no team (§0.222) and no territory (§0.406), quota/profile untouched, leaves an open invitation to its person's first load (§0.406), reports (never deletes) DB-rows-not-in-Clerk and name drift (never applies it). Button in Settings → Users. Reuse this as the canonical "roster out of sync" fix.
- **`GET ?me=true`** links the caller's row — by the invited email, with its role, or by display name alone, as a rep (§0.163) — or, when nothing matches, provisions one (§0.108: a rep, or a fresh org's first Admin). **`PUT ?me=true`** is self-only and keeps the stored role.
- **Quota is DB-only** (not in Clerk metadata) — the one field Sync can't restore; needs manual re-key or Neon PITR.

## 6. State Management

All state lives in `App.jsx` and is distributed via `AppContext`. Components consume it with `useApp()`.

### Hook breakdown
| Hook | Owns |
|------|------|
| `useSettings` | settings object, loadSettings, saveSettings effect |
| `useOpportunities` | opportunities[], handleSave, handleDelete, completeLostSave |
| `useAccounts` | accounts[], handleSaveAccount, handleDeleteAccount |
| `useContacts` | contacts[], handleSaveContact, handleDeleteContact |
| `useTasks` | tasks[], handleSaveTask, handleDeleteTask, handleCompleteTask |
| `useActivities` | activities[], handleSaveActivity, handleDeleteActivity |
| `useUserHandlers` | handleSaveUser, handleDeleteUser, handleAddUser |
| `useModalState` | all modal show/hide booleans + editing state |
| `useUIState` | activeTab, viewingRep (a rep's app id — the Viewing slice, §0.354), sort state, etc. |
| `useCalendarState` | calendar events, cal view state, meeting prep |

### Settings architecture
- Settings are stored in the DB via `/.netlify/functions/settings` (PUT = upsert).
- **Users are NEVER stored in the settings blob** — they have their own `/users` endpoint.
- `useSettings` strips users before saving: `const { users: _stripUsers, ...settingsToSave } = settings`.
- On load, settings and users are loaded in parallel; each load is for ONE org and only the latest load's answers apply. The org whose settings are in state (`settingsOrgId`) is recorded only when its load succeeds; `settingsReady.current` and that org gate the save effect — nothing saves before the active org's load succeeds, or while another org is active (§18b55).
- Nothing is cached in localStorage: settings and users always load from the DB, and every load deletes the copies earlier builds kept (§0.162 — the cache was keyed by the first membership, and an unscoped copy seeded the first paint).

---

## 7. Modal System

**All modals are rendered in `src/components/layout/ModalLayer.jsx`** — not in `App.jsx` or individual tabs.

When a bug involves a modal, the fix almost always lives in `ModalLayer.jsx`.

State variables that control modals (from `useModalState`):
- `showModal` / `editingOpp` → OpportunityModal
- `showTaskModal` / `editingTask` → TaskModal
- `showActivityModal` / `editingActivity` → ActivityModal
- `showUserModal` / `editingUser` → UserModal
- `showCsvImportModal` / `csvImportType` → CsvImportModal
- `showLeadImportModal` → LeadImportModal
- `showSpiffClaimModal` / `spiffClaimContext` → SpiffClaimModal
- `confirmModal` → inline confirm dialog
- `lostReasonModal` → LostReasonModal

**When `showCsvImportModal` is triggered, `csvImportType` must be set first** (e.g. `'accounts'`, `'contacts'`, `'opportunities'`). Failure to destructure `csvImportType` from `useApp()` in `ModalLayer` caused a recurring `ReferenceError: csvImportType is not defined` crash.

---

## 8. Netlify Function Conventions

> **🚫 DATA-SAFETY RULE (hard):** Never run — or advise running — a destructive command (`DELETE`, `?clear=true`, drop, truncate, mass-delete) against **live/production data**, including as a "test." To verify a destructive-path gate or authz rule: read-only checks, a throwaway/non-admin test account, staging, or reason from the code. Origin: an Admin "test" of `users?clear=true` wiped the org roster (recovered via Sync-from-Clerk; assignments were unaffected because they're name-strings on each row, not FKs).



Every `.mjs` function follows this pattern:

```js
import { db } from '../../db/index.js';
import { tableName } from '../../db/schema.js';
import { eq, asc } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';

export const handler = async (event) => {
    const headers = { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', ... };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    
    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { userId, orgId, userRole, managedReps } = auth;

    try {
        if (event.httpMethod === 'GET') { ... }
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body);
            if (!data.id) return { statusCode: 400, ... }; // id is always required
            const [inserted] = await db.insert(table).values({ ...sanitize(data), orgId }).returning();
            return { statusCode: 201, headers, body: JSON.stringify({ entity: inserted }) };
        }
        if (event.httpMethod === 'PUT') {
            // Uses onConflictDoUpdate for upsert pattern
        }
        if (event.httpMethod === 'DELETE') { ... }
    } catch (err) {
        // serverErrorBody (from _lib.mjs) logs the real error + stack server-side
        // with a correlation id and returns ONLY a generic message to the client —
        // never leak err.message / err.stack in a response.
        return { statusCode: 500, headers, body: serverErrorBody(err, 'entity') };
    }
};
```

Key rules:
- Import shared helpers from `_lib.mjs`: `import { serverErrorBody, allowOrigin } from './_lib.mjs';`
- POST requires `id` in the body — generated client-side as `'<prefix>' + crypto.randomUUID()` (see §10)
- PUT uses `onConflictDoUpdate` for upsert, and **must** be org-scoped: `onConflictDoUpdate({ target: table.id, setWhere: eq(table.orgId, orgId), set: {...} })`. Without `setWhere`, a request carrying another org's id can overwrite that row (cross-tenant write). Conflict on `id` alone is unsafe.
- All queries include `.where(eq(table.orgId, orgId))` for multi-tenant scoping
- The `sanitize()` helper strips unknown fields before DB insert
- **Never return `err.message` / `err.stack` in a response.** Use `serverErrorBody(err, label)`; intentional 4xx messages (validation, conflicts) are fine.
- CORS: `allowOrigin(event)` (in `_lib.mjs`) echoes an allow-listed origin; currently most functions still send `'*'` (safe with bearer-token auth — tighten if moving to cookie auth or a new platform).
- **Role enforcement (core entity endpoints — see §17):** a ReadOnly mutation gate sits immediately after the auth destructure; `clear=true` branches are Admin-only via `requireRole()` + `writeAudit()`; rep-role PUT/DELETE-by-id run a name-based ownership check via `getCallerName()` (Admin/Manager skip it).
- **PUT is strictly an update:** unknown ids return **404** — never create via PUT. Creation is POST-only. Order inside PUT: existence check → ownership check → write. The upsert *write* form (`onConflictDoUpdate` + `setWhere`) is still used, but only after existence is proven.
- Shared security helpers: `requireRole`, `isReadOnly` (in `auth.mjs`); `writeAudit`, `getCallerName` (in `_lib.mjs`).

---

## 9. Database Schema Key Points

All tables have: `id` (text PK), `orgId` (text NOT NULL), `createdAt` (timestamp), `updatedAt` (timestamp).

**Indexes:** every tenant table has an `org_id` index (declared in `schema.ts` via the `(t) => [ index('...').on(t.orgId) ]` form), plus composites where queries filter on more than org (`opportunities (org_id, stage)`, `accounts (org_id, parent_account_id)`, `activities (org_id, opportunity_id)`, dispatch child tables by `job_id`/`customer_id`, calendar/dashboard by `user_id`) and `api_keys (key_hash)` for the public-API lookup. Apply index changes to prod with `CREATE INDEX CONCURRENTLY` in the Neon console — **not** `drizzle-kit push` against production (push diffs the whole schema and can act on unrelated drift).

Key relationships:
- `accounts.parentAccountId` → self-referential for sub-accounts
- `opportunities.pipelineId` → references pipelines (stored in settings.pipelines blob, not a DB table)
- `opportunities.contactIds` → jsonb array of contact IDs
- `users` table is separate from settings — quota fields (`annualQuota`, `q1Quota`–`q4Quota`) are stored on user rows
- `settings.extra` is a jsonb overflow blob for: quotaData, pipelines, teams, territories, verticals, commissionPlan, kpiConfig, logoUrl

---

## 10. ID Generation Patterns

Client-side ID generation (before DB insert) uses a prefix + `crypto.randomUUID()`:
```js
const newId = 'id_'  + crypto.randomUUID();   // standard entities
const newId = 'usr_' + crypto.randomUUID();   // users
const newId = 'q_'   + crypto.randomUUID();   // quotes, etc. — keep the per-entity prefix
```

IDs are always strings; the DB schema uses `text('id').primaryKey()`. `crypto.randomUUID()` is a browser global in secure contexts (prod HTTPS + localhost both qualify).

**Do not** use the old `Date.now() + Math.random().toString(36)` pattern — it is partially predictable and collision-prone under bulk insert / same-millisecond creates. All entity-creation sites were migrated to `crypto.randomUUID()`.

---

## 11. Save Handler Pattern

**Await-before-close rule.** Any handler that persists to the DB is `async` and MUST be awaited by callers that close a modal/rail or trigger a data reload afterward. A non-awaited persist followed by `closeRail()`/modal-close races the reload and silently drops the write — this was the task-completion bug (`TaskRail.handleConfirmComplete` fired `handleCompleteTask` without `await`, then `closeRail()` reloaded tasks over the in-flight PUT). For optimistic toggles (e.g. task complete), use: optimistic `setState` → `await dbFetch` PUT → reconcile from response → **roll back the row on failure** so local state can't drift from the DB.

All entity save handlers follow this async pattern:

```js
const handleSaveEntity = async (formData, context) => {
    setModalError(null);
    setModalSaving(true);
    try {
        const isEdit = !!editingEntity;
        const payload = isEdit
            ? { ...formData, id: editingEntity.id }
            : { ...formData, id: 'id_' + crypto.randomUUID() };
        const method = isEdit ? 'PUT' : 'POST';
        
        const res = await dbFetch('/.netlify/functions/entity', {
            method,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        
        if (!res.ok) {
            setModalError(data.error || 'Failed to save. Please try again.');
            return; // Modal stays open — user sees the error
        }
        
        // Optimistic update already done, or update from server response
        setEntities(prev => isEdit
            ? prev.map(e => e.id === payload.id ? (data.entity || payload) : e)
            : [...prev, data.entity || payload]
        );
        setShowModal(false);
        setModalError(null);
    } catch (err) {
        setModalError('Failed to save. Please check your connection and try again.');
    } finally {
        setModalSaving(false);
    }
};
```

Rules:
- Modal stays open on error (never close before confirming server success)
- Error message shown inside the modal, not as a toast
- `finally` always clears the saving spinner
- Always prefer the server's returned object (`data.entity`) over the local payload

---

## 12. Settings Persistence Rules

Since §0.224 (§18b114) every writer of the settings row writes **only its own keys, merged in SQL into the row as it stands, each with a new revision token** — never a whole row built from a read:

```js
// WRONG — overwrites everything
await db.update(settings).set(newData).where(eq(settings.orgId, orgId));

// WRONG too (the read-then-merge this section taught until §0.224) — a save landing between the read and the
// write is put back
const [existing] = await db.select().from(settings).where(eq(settings.orgId, orgId));
const merged = { ...existing, ...newData, orgId };
await db.insert(settings).values(merged).onConflictDoUpdate({ target: settings.id, set: merged });

// RIGHT — your keys alone, guarded on what you read, with their tokens; say whether it landed
const landed = await db.update(settings)
    .set({ extra: extraPatched(patch, revsMinted(Object.keys(patch), mintRev)) })   // _settingsRevs.mjs
    .where(and(eq(settings.orgId, orgId), /* your keys as read */))
    .returning({ id: settings.id });
```

and the new writer is named in tests/settings-revs.test.mjs R7 (THE GUARD fails on any write of the row it does not name). This is critical: a whole-row write from an older read put back teams, territories, verticals and pipelines (the original bug), and until §0.224 the PUT itself, the nightly scoring and integration requests did the same.

### Settings authorization

**`PUT /settings` is Admin-only.** First lines of the PUT branch:

```js
const forbidden = requireRole(auth, ['Admin'], headers);
if (forbidden) return forbidden;
```

Settings are org-wide (stages, field visibility, feature flags, fiscal year, the BYOK key). Gating only the secret field would leave SVR-2(b) open — any member could still rewrite shared config. **`GET /settings` stays open to all members** (the app needs stages/`fieldVisibility` to run) but must never contain a secret.

**Consequence:** a non-admin's settings PUT is a 403 — correct, and why **personal preferences must never live in the settings blob.** (Until §0.170 the `useSettings` autosave PUT on every `setSettings`, so a non-admin's view-state click came back 403 as "Settings not saved"; the autosave is gone — §18b63.) Per-user settings go to `PUT /users?me=true` (the profile panel's `saveProfile`, AppHeader.jsx, and the report library's Pin, ReportsTab.jsx). When sending a partial update there, **send only the keys that changed** (`{ id, ...updates }`, as the profile panel does since §0.196): the merge (`mergeForUpdate`) lays the body over the stored row before `sanitize()` rebuilds it, so every key `sanitize` builds that a body leaves out is kept — a key outside its list is dropped by every PUT, whole or partial. (Until §0.211 this line said to spread the whole profile, for a partial payload wiped every field it omitted — untrue since the merge.)

### Secrets in the settings blob — hard rules

- **A secret lives in exactly one place.** The org Anthropic key belongs only in `extra.anthropicApiKey`, as AES-256-GCM ciphertext (`crypto.mjs`, keyed by `SETTINGS_ENCRYPTION_KEY`). The SVR-2 leak was *not* that field — it was a second plaintext copy the AI panel wrote into `aiSettings.byokProvider`, a general blob GET returns to every member. **When auditing secret handling, grep the UI for where the value is actually bound**, not just the field the audit names.
- **The plaintext never leaves the server.** GET returns `anthropicApiKeySet` (boolean) to all members and `anthropicApiKeyLast4` to Admins only. There is no code path that returns the key.
- **Key inputs are write-only.** Always empty on load; track intent in state (`keyAction`) so an untouched field never clears a stored key. Omit the field from the PUT to preserve, send `null` to clear.
- **`scrubAiSettings()` runs on GET and PUT**, so any stray plaintext self-heals out of the DB on the next admin save. `extractLegacyKey()` migrates a pre-existing plaintext key into the encrypted field once.
- **Never mirror settings containing key material to localStorage** or echo them in a save of the whole object — since §0.162 the hook keeps no localStorage copy at all and deletes the old ones on every load, and since §0.170 it writes nothing (`stripKeyMaterial()` kept the key out of the autosave until the autosave went).
- **Never log the key or put it in error responses, audit rows, or exported config.** Audit records only *that* it changed: `settings.apikey.set|cleared|migrated` (plus `settings.updated`).
- Server-side consumers (`ai-score.mjs`) read the ciphertext from the DB row and decrypt in-process — never via the settings HTTP response.
- **An Anthropic key the app uses is scoped to one workspace** — since §0.293 an org's own is the only kind (§18b121 rule 11; the site's `ANTHROPIC_API_KEY` is read by nothing). Our calls send `x-api-key` and `anthropic-version`, never `anthropic-workspace-id`, and a personal or service-account key not scoped to a workspace draws 400 `invalid_request_error` on every call: "This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header…". A service account's "Workspaces" field is its membership; the key's own workspace is chosen when the key is made. To check an org's key: the Features panel's key check (the models list, §18b121 rule 9; on local `netlify dev` too, since §0.293 — the gateway's token replaces only the `ANTHROPIC_API_KEY` nothing reads) says a refused one; whether it shows an unscoped key was not read — a Messages request does ("Explain this deal"; its audit row keeps Anthropic's words). (Origin: 8 Oct 2026 — two key replacements failed alike, and the app kept only Anthropic's status, never its words.)

Apply this same pattern to any future stored secret.

---

## 12b. Operational Entities vs. CRM Records

Dispatch deliberately keeps its own tables rather than reusing `accounts` and `users`. Follow this pattern for any future operational module.

| Operational entity | CRM/identity record | Link |
|---|---|---|
| `dispatch_customers` | `accounts` | `dispatch_customers.accountId` (nullable FK) |
| `dispatch_technicians` | `users` | `dispatch_technicians.userId` (nullable FK) |

**Why they stay separate:**
- The operational table carries fields that have no business on the CRM record — `serviceAgreement`, `preferredTechId`, `doNotService`, `taxExempt`, `creditLimit`, `paymentMethod`, labour rates, service zones.
- Residential/field volume would wreck account segments, lead scoring, duplicate-merge, and every pipeline report.
- Dispatch is a **licensed module**. Core tables must not carry dispatch-only concepts for orgs that do not have it.

**The nullable FK is load-bearing.** A subcontractor is a technician with `userId = null` — schedulable without consuming a Clerk seat. An employee who needs app/mobile access gets a linked user. **Identity (can log in, has a role) and operational record (schedulable, has skills and rates) are separate concerns; never collapse "technician" into a user role.**

**Rules:**
- Link by FK; surface the linked record read-only with an explicit **copy** action. **No automatic bidirectional sync.**
- **Never gate a per-record feature on an org-wide flag.** `settings.dispatchEnabled` (org licensing) is not `user.dispatchEnabled` (this person).
- **No delete where the FK has no cascade.** `dispatch_jobs.customerId` / `.assignedTechId` would orphan. Ship a retire flag (`doNotService`, `status`) instead.
- One store per concept. Dispatch briefly had three for technicians; two were dead or non-persisting.

---

## 12b1. One Store Per Concept — and How to Tell Which One Wins

Vehicles and equipment each had **two** stores: a `settings.*` blob with a UI, and a DB table with an endpoint. Adding a van in Settings made it appear nowhere a dispatcher would look, because the board filter and the technician record both read the **table**.

**The test is not which list is bigger or older. It is: which store does the operational surface consume?** Whatever the board, the scorer, or the scheduler reads is the source of truth. Everything else is a parallel copy that will disagree.

**Configuration belongs in `settings`; records belong in tables.** The line is whether the thing has per-instance state:

| | Settings blob | DB table |
|---|---|---|
| Shape | Vocabulary, defaults, toggles | One row per real-world thing |
| Write pattern | Whole-object PUT, read-then-merge | Per-record POST/PUT |
| Fails when | Two people edit at once | — |
| Use for | Skills, licence levels, priorities, block types | Vehicles, equipment, technicians, customers, jobs |

A store whose state changes because someone *did* something in the field (checked a tool out, took a van off the road) is a table, not a blob. A whole-blob PUT clobbers concurrent edits.

**Retiring a blob: stop reading it, do not delete it.** Leave the key in place. It is usually the only way to translate legacy ids during migration, and deleting live data to tidy up is not worth the risk.

---

## 12b3. Batch Planners Need a Running Ledger

Anything that proposes multiple placements in one pass must make each placement visible to the ones after it. `planWeek` kept a running `busy` map for technicians but nothing for equipment, so the first two proposals in a run could each claim the last unit and both look valid in isolation.

**Shape the ledger entry like the real record** so the same availability function can consume it:

```js
placedSoFar.push({ id: 'plan_' + job.id, equipCategories, scheduledDate, start, durationHrs, status: 'scheduled' });
const conflicts = equipmentConflicts(job, [...jobs, ...placedSoFar], units, dateStr, probe);
```

Two related rules for crews:

- **Choose the slot first, then assemble the crew from whoever is free at it.** Ranking candidates and then hunting for a common time succeeds far less often — the best-scoring people are the busiest.
- **Never propose a partial crew.** A job that looks scheduled but is short-staffed is worse than one visibly still in the queue. Skip it, and give a reason that distinguishes "not enough people" from "no common slot" from "equipment busy" — they need different fixes.

---

## 12b2. Requirements vs. Assets (capacity modelling)

A job needs **a** pressure tester. Checkout binds **asset #A-1042**. These are different things and must not share a field.

- **Model the unit, not the count.** One equipment row per physical unit, grouped by `category`. A `qty: 2` cannot express "one of the two is in the shop", so any availability check built on a number over-reports the moment a unit goes out of service.
- **Requirements name the category; fulfilment names the row.** `dispatch_jobs.equipment_ids` stores categories. Asset-level checkout lives on `dispatch_equipment.checkedOutJobId`, pointing the other way.
- **Derive the vocabulary from the records.** A category exists exactly when a unit carries it; a requirable vehicle class exists exactly when the fleet contains one. Never keep a separate list to drift.
- **Only some statuses remove capacity.** `maintenance` / `out_of_service` do. `checked_out` does **not** — the overlap test decides whether it is free at that hour.

**Where a constraint is enforced follows what it attaches to:**

| Constraint | Attaches to | Enforced in | Why |
|---|---|---|---|
| Equipment | nothing — org-wide pool | `handleSchedule` (job-level gate) | In `scoreTech` it would stamp the identical blocker on every candidate |
| Vehicle class | the technician (`assignedTechId`) | `scoreTech` (per-tech blocker) | It filters *who can serve*, so it must be able to rank |

**One notion of "at the same time" per module.** Equipment concurrency reuses the same hour-overlap test as technician double-booking. **A job with no start time cannot be overlap-tested, so treat it as holding the resource all day** — assuming no clash is a fabrication.

---

## 12b4. User Content Bound for Someone Else's Inbox

An email signature is authored by one user and rendered in a customer's mail client. Three rules:

- **Plain text, not rich text.** A markup-capable field here is an injection path into every recipient's inbox.
- **Escape, THEN convert newlines.** Reversing the order turns the inserted `<br>` tags into literal text. Escape `&` first, or it double-encodes the entities produced by the later replacements.
- **Read the sender's attributes SERVER-SIDE from their own row.** Never accept them from the request body, or a client can send arbitrary content under another user's name.

The same reasoning applies to anything user-authored that leaves the app — quote notes, shared links, exported files.

---

## 12c. Human-Readable Record Numbers

`CUST-0001`, `JOB-2026-0042`. Rules, using `dispatch_customers.customerNumber` as the reference implementation:

- **Assigned server-side, always.** Two users creating records simultaneously would collide on a client-generated number.
- **Immutable once set.** POST is a create only — an id the org holds is answered with its row, its number untouched (§0.290); the PUT whitelist omits the field; the client save handler strips it too.
- **Sequential per org** — each tenant gets its own clean sequence. Numbers repeating across orgs is expected, not a collision.
- Backfill existing rows with one additive, re-runnable `UPDATE` guarded by `WHERE <col> IS NULL`, ordered by `created_at`.

---

### Generating the next number: extract the integer, never `MAX` the text

The generators originally selected every row in the org and found the maximum in JS. The obvious fix — `MAX(customer_number)` — is one indexed lookup and **is wrong**, because zero-padding only preserves ordering while the digit count is constant:

```
rows: CUST-9999, CUST-10000, CUST-10001
MAX(text)    -> CUST-9999    <- reissues numbers already in use
MAX(numeric) -> CUST-10001   <- correct
```

Extract the numeric part and aggregate that:

```js
const [row] = await db
    .select({ max: sql`MAX(CAST(SUBSTRING(TRIM(${table.col}) FROM '^CUST-([0-9]+)$') AS INTEGER))` })
    .from(table)
    .where(and(eq(table.orgId, orgId), sql`TRIM(${table.col}) ~ '^CUST-[0-9]+$'`));
const max = parseInt(row?.max, 10) || 0;
```

Three details that are not optional:

- **`TRIM` in both the filter and the extraction.** A hand-edited value stored with surrounding whitespace must still COUNT, or its number gets reissued to somebody else.
- **The `WHERE` regex** replaces the old JS pattern test, so malformed and NULL values are ignored exactly as before.
- **A year prefix narrows the scan** to that year's rows — use it where the format has one.

**A unique index does not rescue a bad generator.** It catches the collision, but every retry proposes the same losing number. Constraints protect data; they do not fix logic.

**When replacing an implementation, diff the SEMANTICS.** Running the old JS against the new SQL over a table of edge cases — gaps, NULLs, hand-edited junk, values past the padding width, whitespace — is what surfaced the `TRIM` divergence. Validate the emitted SQL with a real parser (`pglast`) rather than trusting the query builder.

### The three rules, and where they are broken

1. **Generate server-side, never client-side.** Two users creating a record at the same moment will read the same list and produce the same number. `nextCustomerNumber` (`dispatch-customers.mjs`) and `nextJobNumber` (`dispatch-jobs.mjs`) are the reference implementations.
2. **Immutable once assigned.** Keep the column out of the PUT allowlist, and make the POST a create that writes nothing over an id the org holds.
3. **Guarantee uniqueness in the DATABASE, not in application code.** Read-max-then-add-one is two statements with a gap between them. Without a unique index on `(org_id, <number>)` plus a retry on conflict, concurrent writes silently produce duplicates. *(Currently outstanding on both dispatch tables — see state doc §9.)*

**Known violation: `quotes.quote_number`.** Generated client-side in `useQuotes.js` from the quotes currently loaded, and present in the quotes PUT allowlist — so it is both collision-prone and editable. Do not copy this pattern; it predates the rule.

**Yearly prefixes are not sortable.** `JOB-2026-0042` restarts each January, so ordering by the number breaks across a year boundary. Sort by `createdAt` when chronology matters.

## 13. Quota / User Fields

A Sales Rep's quota is a **plan per fiscal year on their member row**: `profile.quotaPlans`, keyed by the year as text —
`{ "2026": { annual, quarters: [q1, q2, q3, q4], months: [12 figures] | null } }` (state §0.203; the rule is §18b96).
Whole dollars; the quarters add up to the year, and where the company plans by month each quarter is its three
months' sum. Whether a company enters quarters or months is `settings.extra.quotaPeriods` ('quarters' when absent),
chosen on Settings → Company → Fiscal year. The pure rules are `src/utils/quotaPlan.js`.

```js
// the Sales Manager tab's board — one request for the whole save (sendQuotas)
dbFetch('/.netlify/functions/users?quotas=true', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fiscalYear: planYear, breakdown: quotaBreakdown, members }),   // members: [{ id, annual, periods }]
});
```

- **One writer:** `PUT /users?quotas=true` — Admins and Managers, Sales Reps (since §0.359 any other member who owns a deal of the org too, an Admin alone: §18b183), the company's own breakdown, a year
  within two of this one; the whole save refused when any rep's figures do not add up; one year merged into the
  stored plans; the rows as written answered.
- **Every other save keeps the plans as stored:** since §0.406 it writes no key it did not change (`memberSet`, `profileWith`); the create's conflict path, at write time, by `keepQuotaPlans`
  (`_lib.mjs`) on every write of a member's whole profile.
- **Every reader names the year:** `userQuotaFor(u, period, fiscalYear)` and `teamQuotaFor(users, period, slice,
  fiscalYear)` (`pipelineReport.js`), `quotaPlanOf(member, fy)`. A year with no plan reads 0 — said as "No quota
  set" or a dash, never "0%" or "of $0".
- **A member's own plans:** a non-Admin's copy of the member list carries none, so Home and Reports read the member's
  own row (`myProfileHere`, `withOwnPlans`).
- The old keys (`annualQuota`, `q1Quota`…`q4Quota`, `quotaType`) are read by no screen; every save keeps them as
  stored. Never read a quota from the `settings.quotaData` blob — it caused $0 remaining-quota bugs.

---

## 14. CSV Import Architecture

Import callbacks are defined in `ModalLayer.jsx`; the wizard is
`CsvImportModal.jsx`; header matching is `src/utils/csvAutoMap.js`.

Flow: trigger sets `csvImportType` ('accounts' | 'contacts' | 'opportunities')
and `showCsvImportModal` -> upload -> mapping -> preview -> conflicts (only when
duplicates are found) -> results.

### Two write paths, two different shapes

| Path | Method | Batching |
|---|---|---|
| New records | `POST` array | one statement, **unbatched -- see the ceiling in 18b8** |
| Overwrites | `PUT` array | `bulkUpsert` in `_lib.mjs`, 400 rows per request |

**Overwrites** go through `saveBulk` (module scope in `ModalLayer.jsx`) -> the
array branch of `PUT` -> `bulkUpsert`. This was previously one PUT per record at
CONCURRENCY 3: a 1,504-row re-import meant ~500 sequential round-trips, 75s-2.5min
with the tab unresponsive. Now 4 requests.

**New records** still POST the entire array as a single INSERT, which breaks above
the bind-parameter ceiling. **Not yet fixed.**

### Auto-mapping (`src/utils/csvAutoMap.js`)

Weighted aliases + per-field deny rules + a global one-to-one assignment. Pure and
dependency-free; tested in `tests/csv-automap.test.mjs` against real Outlook and
Google Contacts header rows.

The matcher it replaced was `headers.findIndex()` over a flat `||` chain. Against a
real Outlook export it produced four wrong mappings, from three structural faults:

1. **First match wins.** `"Company Main Phone"` beat `"Company"`; `"E-mail Address"`
   beat `"Business Street"`; `"Home Phone"` beat `"Business Phone"`. Outlook's
   `"Title"` column is the *honorific* (Mr./Dr.) and it beat `"Job Title"`.
2. **No one-to-one constraint.** `"E-mail Address"` was assigned to both `email`
   and `address`.
3. **Dishonest confidence.** The score came from *how* the match was made, not how
   good it was. A buried substring scored 0.85 -- at the warn threshold -- so wrong
   mappings rendered **green**. The one signal that could have caught this reported
   everything as fine. (See 18b7: wiring is not a feature. A confidence bar that
   cannot report low confidence is decoration.)

Rules when editing:
- An exact label/key match must always outrank a substring match.
- An explicit `ALIASES` entry **overrides** the implicit key/label alias. Without
  that precedence the implicit `title` (weight 1) defeats the deliberate
  `['title', 0.7]`, `"Title"` ties with `"Job Title"`, and the winner falls back to
  column order -- reintroducing the exact bug. This was caught by the
  "column ORDER does not change the result" test, not by review.
- `DENY` exists for when the *right* column is absent. No mapping beats a wrong
  one: a blank cell is visible, a phone number in a Company column reads as data.

### Conflicts step

- Every conflict is created with `action: 'skip'`. The bulk control is a segmented
  toggle deriving its state from the conflicts themselves, reporting `mixed` once
  any row is set by hand. It was two plain buttons, and "Skip all" set skip -> skip
  and appeared dead.
- Paged at `CONFLICTS_PER_PAGE = 100`. Each row owns a `<select>`; unpaged, a
  same-file re-import rendered 1,504 of them and froze the tab on every state change.
- A same-file re-import flags every record and defaults them all to Skip, so the
  button reads "Import 0" and the default outcome is nothing. The step says so
  explicitly rather than looking broken.

### Still open in this area

- Accounts/contacts POST is unbatched (18b8).
- ~~`onConflictDoNothing()` in the POST bulk branch~~ — **removed, not replaced**
  (§0.3 of the bulk-insert batch). It could never fire: the only unique constraint
  is the `id` primary key and every id is a fresh `crypto.randomUUID()` from
  `ModalLayer`. Name-based dedupe stays with the smart-merge tooling; nothing
  dedupes by name at insert time, deliberately.
- `ModalLayer` calls `setAccounts` / `setContacts` **before** the write. On a 500 the
  UI shows records that were never saved. Violates the no-local-only-state rule in
  12. Note the `res.ok` check is correct -- this is not a swallowed write, it is a
  write applied optimistically and never rolled back.

---

## 15. Sub-Tab Pattern

Sub-tabs within a main tab use this consistent pattern (used in SalesManagerTab and ReportsTab):

```jsx
const [subTab, setSubTab] = React.useState('performance');

const subTabStyle = (tab) => ({
    padding: '0.5rem 1.25rem',
    border: 'none',
    borderBottom: subTab === tab ? '2px solid #2563eb' : '2px solid transparent',
    background: 'transparent',
    color: subTab === tab ? '#2563eb' : '#64748b',
    fontWeight: subTab === tab ? '700' : '500',
    fontSize: '0.875rem',
    cursor: 'pointer',
    fontFamily: 'inherit',
    transition: 'all 0.15s',
    whiteSpace: 'nowrap',
});

// In JSX:
<div style={{ display:'flex', borderBottom:'1px solid #e2e8f0', marginBottom:'1.5rem' }}>
    <button style={subTabStyle('performance')} onClick={() => setSubTab('performance')}>Performance</button>
    <button style={subTabStyle('administration')} onClick={() => setSubTab('administration')}>Administration</button>
</div>
```

---

## 16. Styling Conventions

- **No CSS frameworks** — all styles are inline or in `index.css`
- CSS variables defined in `index.css`: `--bg-primary`, `--bg-secondary`, `--bg-tertiary`, `--text-primary`, `--text-secondary`, `--border-color`, `--accent-primary`, `--accent-danger`
- Inline style objects are defined at the top of component scope (e.g. `smCard`, `smHdr`, `smTitle` in SalesManagerTab)
- Button class names: `btn`, `btn-secondary`, `action-btn`, `action-btn delete`
- Tab pages use `className="tab-page"` wrapper with `className="tab-page-header"` inside
- Mobile-responsive: `isMobile` flag from `useUIState`, 44px tap targets, safe-area insets, full-screen modals on mobile

---



### The actual design system (warm "stone / ink")

The app does **not** use a CSS framework or the `index.css` button classes for new work. Styles are inline, and every file reads the design tokens from the ONE token object, `src/tokens.js` (§18b39):

```js
import { T } from '../tokens.js';   // the only declaration is src/tokens.js:
const T = {
  bg:'#f0ece4', surface:'#fbf8f3', surface2:'#f5efe3',
  border:'#e6ddd0', borderStrong:'#d4c8b4',
  ink:'#2a2622', inkMid:'#5a544c', inkMuted:'#8a8378',
  gold:'#c8b99a', goldInk:'#7a6a48',
  danger:'#9c3a2e', warn:'#b87333', ok:'#4d6b3d', info:'#3a5a7a',
  sans:'"Plus Jakarta Sans", system-ui, sans-serif', r:3,
};
```

(Since 14 Sep 2026 — state §0.130 — `src/tokens.js` is the only token literal in the tree. The Settings panels reach it through `settings/shared/tokens.js` and the Documents surfaces through `documents/atoms.jsx`, both re-exports. `DispatchTab` derives `const T = { ...TOKENS, r: 4 }` — the one recorded divergence. `tests/single-token-file.test.mjs` fails on any new local copy, any read of a key the object lacks, and any second override. **A new file never declares `T`; it imports it.** The object also carries `stages`, `mono`, `tint`, `surfaceInk`/`surfaceInkFg` and the radii `rSm`/`rMd`/`rLg` — the union of what the copies had.)

**Hard rules:**
- **No generic colors.** `#2563eb` and other off-brand blues/grays are forbidden — use `T.info`, `T.ink`, etc. (The old sub-tab style in §15 with `#2563eb` is off-brand; new tabs use `T.*`.) The sweep that moved the six blue-era modal files onto the tokens is `scripts/migrate-blue-era.mjs` (state §0.136): add a file to its list, read the dry run, apply — it decides a blue by ROLE (a background is the ink button, a text or border is `T.info`), keeps data palettes by what the line says, and `tests/blue-era-sweep.test.mjs` keeps a swept file clean.
- **Inline styles only.** No `btn` / `btn-secondary` / `action-btn` / `modal-actions` classes in new/edited components.
- Pills: `borderRadius: 999`. Dark drag-handle headers: `#1c1917`. Base radius `T.r` (3).

### JSX does not process `\u` escapes

`\u2014` inside JSX **text** or an **attribute value** renders as the literal characters, not an em dash. Only string and template literals interpret it:

```jsx
<span>Completed \u2014 contact dispatch</span>        {/* renders "\u2014" */}
<input placeholder="Notes\u2026"/>                    {/* renders "\u2026" */}
<span>{`Completed \u2014 contact dispatch`}</span>     {/* correct */}
```

Use the actual character in JSX. Babel accepts all three, so this only shows up on screen.

### Derive nothing the user is meant to enter

`normaliseTech` fabricated a technician's licence level from employment type and skill count because the column did not exist. The dispatch board then matched **job eligibility** against that invented value — promoting a tech with one skill and blocking a real Master with none. Store the field, default to unset, and make unset **fail safe** (block, don't pass). A plausible-looking default is worse than a visible gap.

### Check the schema before building — it is ahead of the UI

Repeatedly this session a "new" feature needed **no schema change** because the column or table already existed and nothing referenced it: `dispatch_jobs.trade` / `.jobType`, `dispatch_technicians.workingHours`, and the entire `dispatch_schedule_blocks` table (which had no endpoint at all). Before designing a migration, grep `schema.ts` for the concept and then grep the codebase for the column name — a declared-but-unreferenced field is a feature that was designed and never wired.

### Views over the same data must agree

The week board renders jobs inside technician rows; the month grid renders every job on a date. A job with a date but no crew was therefore invisible in one view and present in the other. When two views read the same dataset through different groupings, work out what each grouping drops and give it somewhere to go (the week board gained a "Needs a crew" row).

### Advisory state is not enforcement

The crew builder computed `blockers` (missing skill, expired cert, licence too low, over-hours, double-booked), rendered them in red, and then gated its Add button on `score >= 70` — so a high-scoring blocked technician was assignable. When a rule is displayed, check that the control which performs the action reads the same rule. Provide an explicit override path (confirmation naming the blockers) rather than leaving the gate open.

### A field in the save payload must also be in the load

`mobile` was sent by Save Profile and never seeded into the form state, so it rendered blank and **every save overwrote the stored value with `''`**. Nobody reports this — it looks like the field was simply never filled in.

**Whenever you add a field to a form, add it to both sides in the same change**: the save payload AND whatever seeds the form from the record. `check-tdz.mjs` does not find this; only reading both halves together does.

### An affordance gated on OFF disappears once it is ON

The only calendar control in the app was a Home prompt gated on `!calendarConnected`. Connecting removed it — and since meetings are folded into another list rather than shown as a calendar, a connected calendar with no events produced nothing anywhere. No confirmation, no way to reconnect.

**Whenever a control is gated on a status, represent the opposite status too.** Either branch of the condition should render something. The user must always be able to tell which state they are in.

Related: **do not ship controls that do not do anything.** A deleted settings panel had a Connect button with no `onClick` and four sync toggles held in local state, saved nowhere and read by nothing. Worse, it displayed invented statistics as if they were the user's own data. An honest empty state beats a convincing mock.

### A `<select>` with an unmatched value silently shows the first option

A stored id that resolves to nothing does not render blank — the browser shows **option one**, which usually reads as "None". The user sees a correct-looking field, and the next save writes that "None" over a real setting.

**Always emit an explicit escape option for an unresolved value:**

```jsx
{isMissing && <option value={draft.fieldId} disabled>Unknown technician ({draft.fieldId})</option>}
```

This bit three separate fields in one session: preferred technician, crew default vehicle, and template vehicle class. Pair it with a visible note saying what happened. Draw it **disabled** — seen, never picked anew; an untouched Save still keeps it (§18b24.3, §18b153 — the example had no `disabled` until §0.320). Its test asks the options the select draws, never a wider list (§18b153 rule 2).

### Never coerce a controlled input inside `onChange`

`parseInt(e.target.value) || 1` rewrites the field to `1` the instant the user backspaces to empty, so it can never be cleared and therefore never be replaced. Worse, a value derived as `` `${hrs} hours` `` re-formats on every keystroke and pins the caret — the field is completely uneditable.

**Hold raw text while typing, coerce on blur, and sanitise again at save** in case the field never blurred:

```jsx
value={draft.crew ?? ''}
onChange={e => update('crew', e.target.value)}
onBlur={e => { const v = commitNumber(e.target.value, BOUNDS); if (v !== draft.crew) update('crew', v); }}
```

### Resolve display names at render, not inside a mount-only effect

A loader `useEffect` with `[]` deps captures `settings` as it was at mount. Names resolved in there are frozen — if settings arrive a tick later, the UI shows "unknown item" permanently. **Store ids on the record; resolve to names where they are displayed.**

### Filter counts must be independent of the other active filters

A count computed against every active filter collapses to zero the moment two are combined, so the number stops answering the only question it is there to answer: *what would I get if I clicked this?* Compute each chip's count against the search plus its own predicate, ignoring the other chips.

### Derive history; never denormalise it

A stored `jobCount` or `lastServed` on a customer needs maintaining on every job write and is wrong the moment one is deleted. Derive at render and memoise on both inputs. Exclude cancelled records — a cancelled job is not service rendered.

### Report what was skipped; never drop it silently

Unmatched legacy values, licence levels no longer in the vocabulary, template fields that could not be applied — all surfaced to the user. **A dropped requirement is invisible; a reported one gets fixed.**

### No inline sub-components (critical)

Never define a component inside another component's render: `const Row = () => …` placed inside `Panel()` makes React see a **new type every render** → full unmount/remount → focus loss, scroll jumps, stale closures. Define sub-components at **module scope** and pass data as props. (Tabs still to audit: `TasksTab`, `LeadsTab`, `PipelineTab`.)

### Popovers / menus must portal out of scroll containers

A kebab/dropdown menu inside a scrollable or `overflow:hidden` container (and any ancestor with a CSS `transform`, which traps `position:fixed`) will clip. Since §0.404 a menu is `AnchoredMenu` (§18b218), which holds all of this; one that cannot be renders via `ReactDOM.createPortal(…, document.body)` with `position:fixed`, coordinates from the trigger's `getBoundingClientRect()`, flip up/down by available viewport space, and a `maxHeight` + `overflowY:auto`. Close on outside-click / scroll / resize — **but ignore events whose target is inside the menu** (`menuRef.current.contains(e.target)`), or the menu's own scrollbar drag will dismiss it. **A resize's target is the window, not a node, and `contains` refuses it** (a TypeError — the handler throws before it closes anything, and the menu stays where its trigger was): a handler the resize shares reads its event's target only under `e.target instanceof Node` — `e && e.target instanceof Node && menuRef.current.contains(e.target)` — or the resize gets a handler of its own that closes outright. A search field's own scroll, as a query outgrows it, is no page move either: the Manager box leaves it alone (`e.target === fieldRef.current`). *(Origin: §0.212's browser check, 27 Oct 2026 — the Manager box's list, and the Users and Industries row menus, shipped, stayed open on a resize. THE GUARD: tests/resize-targets.test.mjs reads every handler under src that an event whose target is not always a node reaches, and fails on one that reads that target, or hands the event on, with no node check over it — fail closed: an alias of the target, a helper the event is handed to, a method or a property of the target each count.)*

### Portaled popovers: clear the host z-index, guard the open-mousedown

Two traps beyond the clipping rule above, both hit by `TimeDropdown` this session:
- **z-index must clear the host surface.** A portal at `zIndex:400` renders *behind* the task rail (`11003`) — opened but invisible. Check the host container's z-index; `TimeDropdown`'s menu sits at **12000**. Highest app z-indexes: create-modals/meeting-prep overlays at `99999` (unrelated).
- **Mousedown-race inside draggable containers.** A trigger opening on `onClick` (mouseup) can be closed by the *same gesture's* `mousedown` reaching the outside-close listener, because the draggable rail attaches its own document `mousedown` handlers. Fix: toggle the trigger on `onMouseDown` + `stopPropagation`, and guard the outside-close `useEffect` with a `justOpenedRef` that swallows the mousedown that opened it.

### A rounded box never scrolls itself

A box rounded 6 px or more that scrolls itself has the native scrollbar drawn square over the corners on its side (the New User window's right corners, state §0.213). **The rounded box clips (`overflow: 'hidden'`) and a box inside it scrolls**, fitting the box — in a flex column a scroller that can shrink, in a block one with a height or a max height of its own; a textarea rounded 6 px or more sits in a clipping box and has no border or radius of its own. A popover too: the menu rule's `maxHeight` + `overflowY:auto` go on a box inside a menu rounded 6 px or more. The rule, its shapes and its guard: §18b103.

### Accounts include sub-accounts

`accounts` from `useApp()` contains sub-account rows (`parentAccountId` set). For counts/distributions filter to **top-level** (`!a.parentAccountId`) — counting all rows over-inflates. Account industry = `account.verticalMarket || account.industry`.

---

## 17. Role System

| Role | Access |
|------|--------|
| Admin | Full access, all reps' data, settings, user management |
| Manager | View all data for their team, edit/delete |
| User (Sales Rep) | Own data only, create & edit |
| ReadOnly | View only, no changes |

The role is the one on the caller's row in the active org's roster (`users.role`), read by `auth.mjs` on every request (`_callerRole.mjs`, §0.163, §18b56). It flows into the app as `userRole` via context — the client takes it from `users?me=true` for the active org.

```js
const isAdmin = userRole === 'Admin';
const isManager = userRole === 'Manager';
const canSeeAll = isAdmin || isManager; // exposed on context
```

**`APP_ROLES` in `src/utils/roles.js` is the only list of role values** (re-exported
by `auth.mjs`, so every endpoint still imports it from there). Six strings,
`Object.freeze`d, with `isAppRole()` and `ROLE_OPTIONS` — the picker words, where
the stored value `'User'` reads "Sales Rep". Every path that writes a role — admin
create and invite in `users.mjs` (Admin-only above a rep, §0.163), `user-role.mjs`, the first-load link — validates
against it; the pickers (`UsersDetail`, `UserModal`), field-level security and
`scripts/check-clerk-roles.mjs` import it. There were **eight** lists before 26 Aug
(§18b24) and **five** again by 30 Sep (§0.151); each one that is not this one will
drift. (`invite-user.mjs`, which wrote a role WITHOUT `isAppRole` and which nothing
called, is deleted — §0.163.)

**Clerk carries a second vocabulary and it is not this one.** `org:admin` /
`org:member` are *organization membership* roles: they govern who administers the
Clerk org, not what anyone may do in Accelerep. `users-sync.mjs` used to fall
back to them, stripped of the `org:` prefix, which is where the `member` and
`admin` badges in the Users list came from. Since §0.163 the sync reads no role at
all — the role is the roster row's, per org — and a new row is a **rep**; the one
use of `org:admin` is a fresh org's first Admin (§18b56).

### Server-side enforcement (shipped — client-side `canEdit` is UX only, never security)

| Action | Admin | Manager | Sales Rep | ReadOnly | Dispatcher |
|---|---|---|---|---|---|
| GET (read) | whole org | whole org | own + unassigned | own + unassigned | whole org |
| POST (create) | ✅ | ✅ | ✅ | ❌ 403 | ❌ 403 |
| PUT (edit) | ✅ any | ✅ any | own + unassigned | ❌ 403 | ❌ 403 |
| DELETE by id — contact, task, activity | ✅ any | ✅ any | own + unassigned | ❌ 403 | ❌ 403 |
| DELETE by id — account, deal, lead | ✅ any | ❌ 403 | ❌ 403 | ❌ 403 | ❌ 403 |
| DELETE `?clear=true` | ✅ | ❌ | ❌ | ❌ | ❌ |

The GET row is `crmReadScope(role)` (§18b45); a Technician reads nothing (`'none'`).

The account, deal and lead deletes ask ownership first, then `requireRole(auth, ['Admin'])` — a non-owner reads the ownership 403, an owner the role 403 (state §0.16; §18b71 rule 4). A quote's DELETE is an Admin's too, by quotes.mjs's own `isAdmin`; no screen offers one. A Technician writes none of these (`requireWrite`).

### Technician (fifth role)

A **Technician** is a field/mobile user, not a general write role, and reads no CRM row (`crmReadScope` `'none'`, §0.151 — they used to receive the unassigned ones). Role values are `Admin | Manager | User | ReadOnly | Technician | Dispatcher` — `'User'` is the stored value for a sales rep; "Sales Rep" is a display label only.

- **`requireWrite` denies Technician by default.** Exactly one caller opts in:
  ```js
  requireWrite(auth, event, headers, { allowTechnician: true })   // dispatch-jobs.mjs only
  ```
  A new role must never gain write access simply by not being ReadOnly. When the role set changes, **grep every gate** — adding Technician revealed nine endpoints that checked `isReadOnly` directly (the six core CRM handlers) or through a local shadowing const (`quotes.mjs`).
- **Scope by the technician row, not the user.** `dispatch_jobs.assignedTechId` FKs `dispatch_technicians.id`, so resolve `userId → technicianId` first. A Technician with no linked technician row **fails closed** (403) — never fall back to showing everything.
- **Per-field whitelist, not a role check:** `status`, `techNotes`, `completionNotes`, `photosCount`, `customerSignature`, on their own jobs only; status limited to `en_route | on_site | paused | completed`. Reject illegal fields **by name** rather than dropping them silently.
- Return **404, not 403**, for a job they are not on, so job ids cannot be enumerated.

### Dispatcher (sixth role)

A **Dispatcher** runs field-service scheduling and reads the CRM to see what was sold; they change no CRM record (§0.151, Jeff: a read-only CRM).

- **Reads the whole org** on the six CRM GETs through `crmReadScope(role)` — `'all'` for Admin, Manager and Dispatcher, `'none'` for a Technician, `'own'` for everyone else. **Never through `canSeeAll`**, which stays the write authority (§18b45).
- **Writes no CRM record.** `requireWrite` (`_roleGate.mjs`) refuses a Dispatcher by name — "a Dispatcher can view CRM records but not change them" — and there is no opt-in; the Technician's `allowTechnician` does not open it. The CRM tabs' `canEdit` is `canEditCrm(role)`, the same list as the gate.
- **The directory** (`GET /users` for anyone but Admin / Manager) carries `role`, `team` and `territory` for a whole-org reader — the Reports rosters count reps by role and slice by team and territory — and still no email, quota or profile. A rep's directory is names alone.
- **Reports** covers the whole org for a Dispatcher (`readsWholeOrg`), with the rep / team / territory slices; the rosters (`NON_REP_ROLES`) never count a Dispatcher or a Technician as a rep.
- **Runs Dispatch** — the one Dispatch gate (§0.152, §18b46) gives a Dispatcher full access: every `dispatch-*` endpoint, invoices (create, issue, mark paid, void — delete stays Admin-only), and quote → job. The quote card's "Create dispatch job" is theirs; "Customer accepted" is not (a CRM write). A Dispatcher lands on the Dispatch tab once per load, from Home.

### Roles live in Clerk, not the database

**`role` must never be taken from a request body into the `users` table.** It was, via `sanitize()`, on every write — so a self-service profile save that omitted `userType` silently demoted the caller to `'User'`, and admin role edits updated the roster while authorization kept reading the old Clerk value.

- `users.mjs` passes role explicitly through `withRole(clean, known)`; `roleOf(id)` preserves the stored value on update.
- The paths that set one: an Admin's **invite** or **create** (a Manager adds reps only), the **first-load link** (an invited row's role, by email), a **first sign-in's new row** (a rep, or a fresh org's first Admin), and **`user-role.mjs`** — the one path that changes an existing row's role. Clerk is not written (§0.163).
- **`users-sync?check=true`** is a dry run — same reconciliation, no writes, no audit row — used to show an out-of-sync banner on Settings → Users. Reconciling silently is not enough; drift needs to be *visible*, or it accumulates unnoticed.
- Deleting a roster row does **not** remove the Clerk account, so Sync — or the person's next sign-in — recreates it, as a rep. **Removing access is DEACTIVATE** (§0.164, §18b56.8): the row and its history stay, and every request in that org is refused; or remove the person from the organization in Clerk. An invitation not yet accepted is REVOKED, not deleted (§0.165, §18b58): DELETE refuses its row, because the Clerk invitation would stay live.

`auth.mjs` reads the role from the caller's row in the active org's roster on every request (`_callerRole.mjs`, §0.163) — the `users` table IS the role, per org. **Changing a role means changing that one row** — `user-role.mjs` (Admin-only) does it, counts the row it wrote, and audits `user.role.changed`; it confirms a linked person is still a member of the org first, and refuses self-demotion from Admin. It used to write Clerk's user-level `publicMetadata.role` — one value for every org — so a change in one org changed the person in every org (§0.153).

Before this existed, the Settings role selector wrote only the mirror and changed nothing the server enforced.

| `PUT /settings` (org config) | ✅ | ❌ 403 | ❌ 403 | ❌ 403 |

- Enforced in all six core entity endpoints (+ `users.mjs` clear is Admin-only; `quotes.mjs` had its own gates already).
- **`requireWrite(auth, event, headers)` (`auth.mjs`) is the shared write gate, and it is an ALLOWLIST.** `Admin | Manager | User` may write; `Technician` only through the single `allowTechnician` opt-in; **everything else is refused, loudly, including a value nobody recognises.** It read the other way until 26 Aug — denying exactly two strings and permitting all others — so `readonly`, `Read Only`, `technician`, `Sales Rep` or any typo carried full write access to ~28 endpoints (§18b24). Non-mutating methods pass through, so call it **once at the top of a handler**, not per branch — that also covers sub-resource branches (e.g. `dispatch-jobs?resource=lineitems`) that a per-branch gate would miss:
  ```js
  const forbidden = requireWrite(auth, event, headers);
  if (forbidden) return forbidden;
  ```
- **Every mutating function must have a gate.** As of the SVR-3 sweep: 29 of 29 covered — 28 by role check, plus `dashboard-configs.mjs`, which needs none because its PUT writes a self-scoped id (`'dash_' + userId + '_' + orgId`) and so can only ever touch the caller's own row. Self-scoping by construction is an acceptable substitute for a role gate; org-scoping alone is **not** (that was the `saved-reports` DELETE bug — any member could delete anyone's report).
- **Dispatch: ONE gate** (`_dispatchGate.mjs` → the pure `_dispatchDecision.mjs` → `dispatchAccessOf`, §0.152, §18b46) in front of the eight `dispatch-*` endpoints, `invoices.mjs` and `quote-to-job.mjs`'s POST. The module OFF (`settings.extra.dispatchEnabled`, absent = off) refuses everyone, an Admin included; Admin, Manager and Dispatcher run it; a sales rep only where the org turns on `settings.extra.repsCanUseDispatch` (Settings → Features & AI → "Sales reps can use Dispatch", OFF when absent — Jeff: reps "should not have dispatch power"); ReadOnly reads; a Technician reads and writes only through dispatch-jobs' `allowTechnician` opt-in. It replaced `requireWrite` there — under which "any non-ReadOnly role (Admin/Manager/Sales Rep) has full write access to all `dispatch-*` records", and a workspace with Dispatch OFF still answered every endpoint.
  `quote-to-job.mjs`'s GET stays outside the gate on purpose: it is the quote card's READ-ONLY job and invoice status, which a rep keeps on her own quote with Dispatch closed to her (Jeff's answer).
- **Audit rows are server-derived, never client-supplied.** `audit-log.mjs` POST ignores the client's `userId` / `userName` / `timestamp` and derives them from `auth` + `getCallerName()`. Accepting them from the body let any member forge entries attributing actions to another user — which would make the audit trail worthless as evidence for every other control. GET is Admin/Manager only.
- **Ownership keys on `ownerId`** — a `usr_<uuid>` app user id on all six Tier 1 tables (accounts, contacts, opportunities, tasks, leads, activities), stamped server-side on create from the caller's JWT and compared against `getCallerId(userId, orgId)` — which **fails closed** (null — no roster row — → the caller owns nothing assigned; unassigned records stay mutable by any writer; a read that failed throws, §18b138). `orgId` is REQUIRED and throws when absent (§18b20.3). The display-name columns (`salesRep` / `accountOwner` / `assignedRep` / `assignedTo` / `author`) are retained for RENDERING AND RESOLUTION ONLY (`OWNER_NAME_COLUMNS` in `_ownership.mjs`); a name can no longer confer ownership, and there is deliberately no name-based policy function. **No endpoint performs object-level authorization directly** — writes go through `assertOwnership()` / `mayMutate()` (§18b21), which assert the identity space and refuse a wrong-space value loudly (§18b22).
- **Read-side policy (GET scoping):** all six entity GETs are rep-scoped on `ownerId` — a rep receives their own rows plus unassigned ones (`!r.ownerId || r.ownerId === callerId`); Admin, Manager and a Dispatcher receive the whole org via `crmReadScope(role) === 'all'` — NOT `canSeeAll`, which stays the write authority (§18b45) — and a Technician receives nothing (`'none'`). `opportunities.mjs` and `leads.mjs` filtered first; `accounts`, `contacts`, `tasks` and `activities` gained the identical predicate on 28 Aug — they previously returned EVERY row in the org to every caller, with only the client filter in `App.jsx` narrowing them, and a client filter is not a boundary. Three narrow a Manager, none by the owner-id rule (§18b179; Jeff, 13 Dec, Q11 A: leave them; corrected §0.349 — this line said the branch existed only in `opportunities.mjs` and that client narrowing was the only Manager scoping): **the server's `managedReps` branch** (`dealVisibleTo`, src/utils/roles.js) narrows a Manager's deal reads — opportunities.mjs, quotes.mjs, documents.mjs and _dealAccess.mjs reach it through `dealReadContext` — inert while no roster row holds the list (none did, 13 Dec); **Reports** narrows a Manager to their team's member names, one on no team to themselves; **Sales Manager** narrows its reps to the Manager's team — each rep's own team id, the stored team name only where a rep holds none (Q9 A; since §0.351, §18b179 rule 8; the Monday team digest by the same rule, `teamRepsOf`). The first two decide by name. The client passes reads through for reps (`isRepVisible`'s rep branch returns `true` since 28 Aug — a name-based re-filter could only hide rows the server granted); its Manager branch narrows to `managedReps` and stays.
  Since 31 Aug the UNASSIGNED half of the rep predicate is an org policy on
  `leads.mjs`, and since 30 Sep on `opportunities.mjs` too — the other four keep
  the fixed predicate. DEALS read `settings.extra.unassignedDealsVisibleToReps`
  with the OPPOSITE default, `false` (§0.151, Jeff: "Reps should only see their
  own deals"): absent, a rep receives only the deals she owns; the same `!!`
  guard on the strict branch, the same throw-on-failed-read, the same
  visibility-only scope; both halves of `settings.mjs` and the `?? false` read
  are pinned in tests/ownership-registry.test.mjs. Admin UI: the one card,
  Settings → Sales process → Lead & deal visibility. For LEADS:
  `settings.extra.unassignedLeadsVisibleToReps`, default `true`, where an
  absent key reproduces the standing policy so a deploy changes nothing for
  any unconfigured org. Off, the strict branch is
  `!!l.ownerId && l.ownerId === callerId` — the `!!` guard is load-bearing:
  a bare `=== callerId` matches `null === null` and hands an UNRESOLVABLE
  caller exactly the unassigned rows the toggle hides (18b22); with the
  guard, a null caller under the strict policy receives nothing. The config
  read throws to the handler's 500 on a failure instead of silently picking
  a fail direction, because visibility is a boundary (the rule for
  every read that decides since §0.292 — §18b138; those left are OPEN_ITEMS §4.6).
  This is a VISIBILITY policy only — write policy is deliberately unchanged
  (an unassigned lead stays mutable by any writer who reaches it, recorded
  as a decision, not an oversight). Admin UI: Settings → Sales process →
  Lead visibility, with a live policy badge on the card. Every
  `x.ownerId === callerId` comparison in every endpoint must now decide the
  null-null collision explicitly (`!x.ownerId ||` or `!!x.ownerId &&`) —
  enforced by a shape guard in `tests/ownership-registry.test.mjs` that
  scans all six, so the next entity that grows a strict branch is covered
  before it is written.
- Manager writes are **org-wide in v1** (team-scoped writes = Phase 2).
- The 30s `verifyAuth` role cache means role changes take up to 30s to bite on these gates.
- Not yet swept: `documents.mjs`, `dispatch-*`, `products`, `saved-reports` (backlog).

---

## 18. Known Bugs Fixed (Reference)

| Bug | Root Cause | Fix |
|-----|-----------|-----|
| `csvImportType is not defined` crash | Not destructured from `useApp()` in `ModalLayer.jsx` | Add `csvImportType` to destructure in ModalLayer |
| CSV import 500 errors | `auth.mjs` calling `clerk.users.getUser()` per request → Clerk rate limit | Token cache in `auth.mjs` |
| Settings data loss (teams/territories/pipelines) | PUT handler overwrote entire settings row | Read-then-merge pattern in `settings.mjs` |
| Quota data loss on logout | `updateRepField` not writing to `/users` DB endpoint | Always persist quota changes to `/users` immediately |
| AnalyticsDashboard showing $0 quota | Reading from stale global `settings.quotaData` | Read from per-rep user fields instead |
| Users loading stale data | Users cached in localStorage | Always purge `salesUsers` localStorage key on load; users are authoritative from DB only |
| "Failed" shown on successful CSV import | `onImportAccounts` throws on partial save; catch block showed error even when all records saved | Distinguish total failure vs partial in catch block |
| Contacts importing using account importer | `appFields` captured via stale closure in `parseCSV` | Use `getAppFields()` helper that reads live `importType` at call time |
| Kebab popover clipped by panel frame | `position:absolute` inside an `overflow`/`transform` container | Portal the menu to `document.body`, `position:fixed`, viewport-aware flip + `maxHeight` |
| Popover closes when you scroll its own list | capture `scroll` close-handler fired on the menu's internal scrollbar | Ignore events where `e.target instanceof Node && menuRef.current.contains(e.target)` (the node check first — next row) |
| Popover stays open on a window resize (§0.212) | the close shared with the resize asked `menuRef.current.contains(e.target)`; a resize's target is the window, which `contains` refuses (TypeError) | `e.target instanceof Node &&` before any read of the target; tests/resize-targets.test.mjs scans every such handler |
| `importCSV is not defined` (PainPoints) | handler inserted one line early — landed *inside* `removeItem`, not component scope | Define handlers at component scope (Babel won't catch wrong-scope-but-valid) |
| Distribution counts wildly inflated (482 of "661" for ~83 accounts) | counted all account rows incl. sub-accounts | Count top-level only (`!a.parentAccountId`) |
| Roles/SSO edits lost on reload | `RolesDetail`/`SsoDetail` edited in-memory, no `dbFetch`, no settings key | Persist to `settings.extra.rolePermissions` / `ssoConfig` (added to GET+PUT) |
| Settings panel renders but a sub-component is undefined | extracting a section left a cross-section reuse behind (e.g. Audit used Security's `SecCrumb`) | Grep identifiers against ALL resident code before moving, not just the section |
| Cross-tenant write via upserts | `onConflictDoUpdate` keyed on `id` only — another org's id could overwrite a row | Added `setWhere: eq(table.orgId, orgId)` to every upsert (see §8) |
| Weak / collision-prone record IDs | `Date.now() + Math.random()` — predictable + collisions under bulk import | Migrated all client-side ID generation to `crypto.randomUUID()` (see §10) |
| Full table scans on every query | 37 tables, no indexes; all reads filter `org_id` | Declared `org_id` (+ composite) indexes in `schema.ts`; applied via `CREATE INDEX CONCURRENTLY` |
| Error responses leaked internals | 42 functions returned raw `err.message` / `err.stack` | `serverErrorBody()` in `_lib.mjs` — generic message + correlation id to client, full detail logged server-side |
| Any member could wipe org data (`?clear=true`) | Six entity DELETEs ran org-wide delete with only membership auth | Admin-only via `requireRole()` + `writeAudit` row + count; `users.mjs` tightened Manager→Admin; ContactsTab per-id fallback for non-admins |
| Plaintext API key sent to every member | `settings.mjs` GET decrypted and returned `anthropicApiKey`; localStorage cached it | GET returns presence boolean only (last-4 for Admins); whole PUT Admin-gated + audited; `useSettings` scrubs cache |
| Second, *unencrypted* copy of the API key | AI panel bound its key input to `aiSettings.byokProvider` — stored as plaintext JSONB in a blob GET returns to every member, rendered in card text, and written to exported config. BYOK was also non-functional: `ai-score.mjs` reads `extra.anthropicApiKey`, which that UI never set | Write-only key input → encrypted field; `scrubAiSettings()` on GET+PUT; `extractLegacyKey()` one-time migration; export scrubs key-shaped values |
| Personal prefs written to org-wide settings | `PersonalView` "Save preferences" PUT `{...settings}` to `/settings` from a non-admin view; the key wasn't in `settings.mjs` GET/PUT so it silently did nothing | Rerouted to `PUT /users?me=true` → `profile.notificationPrefs` |
| No server-side role enforcement on mutations | Client-side `canEdit` was the only gate — console-armed ReadOnly/reps could mutate anything | ReadOnly mutation gate + rep ownership checks (name-based, fail-closed) on all six entity endpoints |
| PUT silently created records on unknown ids | PUT used upsert — a probe with a fabricated id inserted a row | PUT strictly updates: unknown ids 404; creation is POST-only |
| Task completion lost on refresh (part 1) | `handleCompleteTask` was local-only (`setTasks`, no `dbFetch`) | Rewrote async: optimistic → PUT → reconcile → roll back on failure + audit |
| Task completion lost on refresh (part 2) | Rail fired the async completion without `await`, then `closeRail()` reloaded tasks and raced the in-flight PUT | `await handleCompleteTask` before `closeRail()`; see await-before-close rule in §11 |
| Deal couldn't be closed from the modal | `StageRibbon` hides `Closed*` stages; no other control existed | Won/Lost outcome buttons + closed band + Reopen in `OpportunityModal` (downstream already keyed on the stage names) |
| LostReasonModal actions unreachable | Fixed-height `overflow:hidden` clipped Save/Skip off-screen | Flex column: pinned footer + scroll body; added ×/Esc close |
| TimeDropdown opened invisibly / flashed shut | Portal z-index below the rail (400 vs 11003); mousedown-race in draggable rail | z-index 12000; toggle on mousedown + `justOpenedRef` guard (see §16) |
| Manager could wipe all users (`users?clear=true`) | Method-level gate was `ADMIN_ROLES=['Admin','Manager']`; no branch gate/audit | `requireRole(auth,['Admin'])` + `writeAudit('user.cleared')` + count on the clear branch |
| Branch drift: dev behind master | Late-session commits landed via master merges; dev tip stale, missing the users.mjs gate | Reset dev to master (`reset --hard origin/master` + `--force-with-lease`); keep strict dev→master flow |

---

## 18b. Validation Before Delivery

**Babel is stricter than the build.** `DispatchSkillsDetail.jsx` shipped to production with malformed JSX — two missing ternary heads — that `@babel/parser` rejects but Vite/esbuild happily builds (esbuild tolerates a stray `}` in JSX text where Babel errors). The only symptom was `) : (` and `)}` rendering as literal text on the page.

- Run `@babel/parser` with the `jsx` plugin over **every** file before delivery, and ideally across all of `src/` in CI — not just files under edit.
- A green `npm run build` does **not** mean the JSX is well-formed.

**Always check `res.ok` before parsing a response.** A 500 or 403 that parses to `{ error }` and falls through `|| []` renders as "no data yet" — making an endpoint failure indistinguishable from an empty table. This bit the dispatch load, and the settings panels still swallow save failures in a bare `catch(e) { console.error(...) }` that clears the dirty flag either way.

**A write to a key the server does not whitelist fails silently.** `PUT /settings { users: [...] }` was discarded for a full release because `settings.mjs` has no `users` key — users live in their own table. Confirm the field is in the server's whitelist before assuming a save works.

---

## 18b0. Hook Declaration Order (hard rule)

**Babel-validating a file proves it PARSES. It does not prove it RUNS. `vite build` succeeding does not either.** A temporal-dead-zone read is legal syntax and a runtime error, so rollup emits it happily. Both gates passed on code that killed the whole Dispatch tab in production.

**A `useMemo` / `useCallback` dependency array, and any plain expression initializer, evaluates during render.** Every `const` it closes over must be declared **above** it in the same scope:

```jsx
// WRONG — visitQueue evaluates now; servicePlans is declared 50 lines below
const visitQueue = useMemo(() => build(customers, servicePlans, jobs), [customers, servicePlans, jobs]);
...
const [servicePlans, setServicePlans] = useState([]);
```

Symptom in production: `ReferenceError: Cannot access 'Ve' before initialization`, where `Ve` is the minified name of the state variable, and the component never mounts. **Dev does not reproduce it** — Vite's unminified dev bundle does not reorder, so the tab works locally and dies on deploy.

The safe placement is immediately after the last dependency. When adding a block of derived state, put it below every `useState` and derived `const` it touches, and leave a comment saying so — the next edit will otherwise move it back up next to related code.

### Hoisting a component strands its closure reads

Moving a sub-component to module scope is the CORRECT fix for remount-on-keystroke (§16). But everything it read from the parent's scope must become a **prop**. Twice in one session a hoisted component kept reading parent variables — `linkedAccount`, `save`, `copyFromAccount` (which existed nowhere at all), and `sel`/`inp` in `AutomationsDetail` — and each threw `X is not defined` the moment it rendered. Babel parses it. `vite build` succeeds. Only the render fails.

`scripts/check-tdz.mjs` now detects this class as well as ordering. **Run it after every hoist.**

**Run the check before delivering any file with new hooks:**

```bash
node scripts/check-tdz.mjs src/Tabs/DispatchTab.jsx
```

It walks each function body plus module scope, finds initializers that evaluate at render time (deferred arrow bodies are skipped) and flags identifiers declared later in the same scope. This has now been hit twice; it is a script rather than a rule for that reason.

Related: `Cannot access 'X' before initialization` is *equally often* a **circular import** in the bundle. If the scan comes back clean, check the import graph before assuming the error is elsewhere.

---

## 18a9. Changing a Field Allowlist Is a Write-Path Change (hard rule)

Removing a field from `ALLOWED_FIELDS` (or `sanitize`) looks like a read concern. It is not. **Trace every path that WRITES the column** before removing it — and remember that **an upsert counts as an insert**:

```js
.insert(quotes).values({ ...payload, createdAt })   // <- NOT NULL checked HERE
.onConflictDoUpdate({ target: quotes.id, set: payload })
```

Postgres validates NOT NULL while building the tuple, **before `ON CONFLICT` can divert to the update**. So omitting a NOT NULL column fails the statement *even when the row already exists*. This broke every quote save in production — line items, status changes, everything — while Babel and `vite build` both passed.

The pattern for a server-assigned immutable field:

```js
const [existing] = await db.select({ n: quotes.quoteNumber })
    .from(quotes).where(and(eq(quotes.id, id), eq(quotes.orgId, orgId))).limit(1);
const quoteNumber = existing?.n || await issueNew(orgId);

await db.insert(quotes)
    .values({ ...payload, quoteNumber })            // insert half NEEDS it
    .onConflictDoUpdate({ target: quotes.id, set: payload });  // update half must NOT
```

**A client-supplied value for such a field is a REFERENCE TO VERIFY, never a value to store.** Look the row up and reuse what is there; anything unverifiable gets a freshly issued value.

---

## 18a10. A Failing Save Must Not Return Null

`handleSaveQuote` returned `null` on failure instead of throwing. The caller awaited it, ignored the result, and the editor closed as though the save had succeeded — a rejected write with no error visible anywhere.

**If a function can fail, make failure impossible to ignore**: throw, or have every caller check. A silent failure is worse than a loud one, and this codebase's own rule already says so — *controls that appear to work but are doing nothing*.

---

## 18a11. `setDirty(false)` Belongs INSIDE the `try` (hard rule)

The worst save shape in this codebase, found in four settings panels:

```js
try { await dbFetch('/.netlify/functions/settings', {...}); }
catch (e) { console.error('save x', e); }      // dbFetch never throws on 4xx anyway
setDirty(false);                                // runs regardless — reports success
```

Two failures compounding. `dbFetch` resolves for any status (§18b1), so a 403 never reaches the catch; and the flag clears whether or not the write landed. The user sees a saved panel and loses the change.

**The rule:** clear the dirty flag only on the success path, and only after a checked response.

```js
try {
    await putSettings(payload);   // throws on non-2xx
    setSaveError('');
    setDirty(false);              // success path ONLY
} catch (e) {
    setSaveError(e.message);
    setSaving(false);             // BEFORE the rethrow — the setSaving after the
    throw e;                      // try/catch is skipped by it
}
setSaving(false);
```

**A `catch` whose only body is `console.error` is never sufficient for a write.** If it can fail, the user must be able to see that it failed.

**Use `putSettings` (`settings/shared/saveSettings.js`), never a bare `dbFetch` PUT.** It exists specifically to check the response and throw a readable error. It was written for this bug class and four panels still had not adopted it a year later — when you introduce a helper for a known bug, audit every site of that class in the same change.

---

## 18b1. `dbFetch` Does Not Throw (hard rule)

**`dbFetch` resolves its promise for every response, including 4xx and 5xx.** A `try/catch` around it therefore catches network failures only — a 403 lands in the success path.

```js
// WRONG — a 403 never reaches the catch, and dirty is cleared regardless
try { await dbFetch('/.netlify/functions/settings', {...}); }
catch (e) { console.error('save', e); }
setSaving(false); setDirty(false);

// RIGHT — check res.ok, surface the message, keep the panel dirty on failure
try {
    await putSettings({ industries });   // throws on non-2xx
    setSaveError(''); setDirty(false);
} catch (e) {
    setSaveError(e.message);             // change is NOT saved — stay dirty
}
setSaving(false);
```

- Settings panels use **`putSettings()`** from `settings/shared/saveSettings.js`, and surface the message through `CategoryDetailChrome`'s `error` prop.
- Everywhere else use **`dbWrite()`** from `src/utils/storage.js`. It returns
  `{ ok, status, error }` and **never throws**, so a caller can roll back optimistic
  state in one place without a try/catch around every call. It also surfaces the
  `requestId` from `serverErrorBody`, which is what makes the Netlify function log
  line findable — the CSV import modal used to receive that id and discard it,
  leaving "Internal server error" with no way to trace it.
- **`.catch(console.error)` on a `dbFetch` write is always wrong.** It fires only on
  a network failure. Five such sites were live in the hooks; the worst wrote a deal
  to Closed Lost, called `addAudit()` unconditionally, and on a rejected save left
  the pipeline showing Closed Lost, **the audit log asserting it**, and the row in
  the database still open.
- Never clear a dirty flag outside the success path. A panel that clears it on failure tells the user the change was saved when it was not.
- This is the same failure as rendering a 500 as "no data yet" (§18b): an error path that looks identical to the happy path.

---

## 18b2. Patch Verification (hard rule)

**Re-read the file after every edit — not only after a reported failure.**

A patch script printed `ok` for two edits and then aborted on a third *before writing the file*. Both "successful" edits were silently lost. One of them (removing a duplicated view toggle) was later mis-diagnosed as a different bug entirely — "a second toggle the earlier patch missed" — when in fact the only toggle had never been removed.

- Scripts that apply several edits must write once at the end **and** be followed by a `grep` confirming the expected strings are present or absent in the file on disk.
- A tool reporting success is not evidence the file changed. The file is.
- The same applies to delivery: Babel-validating a file proves it parses, not that the intended edit is in it.

---

## 18c. Schema Change Ordering (hard rule)

**Additive columns are only safe in one direction: database first, then code.**

Drizzle's `db.select()` with no projection expands to an explicit column list built from `schema.ts`. So a column declared in `schema.ts` but missing from the database makes **every read of that table** fail with `column "x" does not exist` — a 500 on every GET, not a graceful degradation.

| Order | Result |
|---|---|
| DB column added, code not yet deployed | **Safe.** Nothing reads it. |
| `schema.ts` deployed, DB column missing | **Outage.** Every read of that table 500s. |

- Run the `ALTER TABLE ... ADD COLUMN IF NOT EXISTS` first, verify, then deploy.
- This is also why dev and production sharing one Neon branch is tolerable: production gets nullable columns before production code reads them.
- Symptom to recognise: a single endpoint 500ing immediately after a deploy that added a column. Check the DB before debugging the code.
- **A key change is not additive (§0.100, 8 Sep).** `job_heartbeats` was keyed by `job` alone on a database two sites share, so one row served dev and prod and said the job ran SOMEWHERE; the fix was `site` in the key. Swapping a live table's primary key is neither additive nor nullable: the moment a composite key replaces `(job)`, the OLD code still running on the other site has no `(job)` unique constraint left for its `ON CONFLICT (job)`, and its `UPDATE … WHERE job = x` writes every site's row — wrong data on both tiles until the ship. The additive move is a NEW table with the new key (`site_job_heartbeats`): the old code keeps its old table untouched until the ship, nothing overlaps, and the orphaned table is dropped later by hand — a read of its rows first, then Jeff's DROP, never a script's.

---

### Auto-select must never re-point while an editor is open

An effect that keeps a detail pane populated — "if nothing valid is selected, select the first row" — becomes destructive once the list it reads is **filtered**. Changing a facet drops the row being edited out of the list, the effect re-points the selection, and a second effect loads the new row over the in-progress edit. The user changed a filter and their form silently became someone else's record.

Guard on both *creating* and *editing*. Related: a `startNew` that clears the selected id will trip any effect keyed on that id — guard those on `draft._isNew` too, or "+ New" renders nothing at all.

### Model dependency arrays when reasoning about effects

A state model that runs effects after every transition will report failures React would never produce, because real effects only re-run when their deps change. When auditing a component by transcribing its state, transcribe the dep arrays too — otherwise the audit sends you rewriting correct code.

### Comparing a draft to its record

Compare **field-by-field, never by JSON string**. Drafts carry UI-only keys (`_isNew`) and records carry server keys (`updatedAt`), so a whole-object compare marks every open form as dirty. Treat `null` and `''` as equal, compare arrays by value, and let a brand-new form with only defaults filled count as clean.

### One guard function, not per-call-site confirms

Route every path that abandons a draft — switching rows, "+ New", Cancel — through a single `guarded(action)`. A confirm bolted onto each call site is how one path ends up missing it.

### Enumerate what a checker does NOT cover

`check-tdz.mjs` inspected only `const X = () => …` arrow components, so every file whose component is `export default function X()` — `HomeTab` among them — had **never been scanned**. The output said "0 issues" and meant "0 issues in the subset I look at". Widening it to function declarations found four crash bugs immediately.

When adding or extending a static check, write down the syntax forms it skips. A partial checker is useful; a partial checker believed to be complete is a liability.

Corollary from repeated experience: **every widening of this scanner has found real bugs, and every widening has also needed a correction first** — property keys, optional member expressions, nested scope, concise arrow bodies, missing browser globals. Verify against a known-good file before acting on new output.

### A new diagnostic is guilty until proven innocent

The first version of the TDZ scanner counted object property keys as variable references — `{ equipCategories: [] }` inside a form-state object read as a use of `equipCategories` — and confidently pointed at innocent code in the previous commit. **Before acting on a new checker's output, run it against a case where you already know the answer.** A tool that cries wolf sends you rewriting working code.

### Migrations an admin can run: make them idempotent

When data has to move between stores, prefer a **visible button in the UI** over a script run against live data. That is only safe if re-running is harmless, so **derive the new row ids from the source ids**, send only what the table does not hold (§18b125 rule 7), and rely on a create that writes nothing over an id the org holds (§18b134 rule 15). The import then states what it will create, deletes nothing, and cannot duplicate on a second click.

**Do not migrate against an asynchronously-loaded vocabulary before it arrives.** Gate the migration on the fetch completing — running it against an empty list files every value as unmatched and then persists that on the next save.

---

## 18d. Multi-Environment Gotchas

- **One database, two Clerk instances.** Dev and production share the Neon `main` branch but run **separate Clerk instances**, so org IDs differ. Data seeded under one org is correctly invisible to the other. Before concluding a feature is broken, confirm the caller's org — Clerk puts it at `payload.o.id`:
  ```js
  window.__getClerkToken().then(t => console.log(JSON.parse(atob(t.split('.')[1])).o.id));
  ```
- **Additive-only schema changes are what make the shared DB safe.** Adding nullable columns via the Neon SQL editor covers both environments at once, so production gets columns before production code reads them. That is fine *only* because they are nullable and additive. Never run a destructive or non-null migration this way.
- Some dispatch board cards are `auto_<opportunityId>` placeholders synthesised client-side from Closed Won opportunities — not database rows, and not editable. An empty table can still look populated.

---

## 19. Deployment

### Gates -- run all eight

```bash
npm run check:tdz      # reads before declaration
npm run check:inline   # components declared inline, used as a JSX element type
npm run check:dupes    # duplicate object keys / JSX attributes
npm run check:dbfetch  # discarded Response / Response read as JSON (18b1, 18b3)
npm run check:fnscope  # every name a function file reads is bound (18b33)
npm run check:handoff  # root and docs SESSION_HANDOFF.md byte-identical
npm run build          # vite build + the bundle guard (18b4)
npm test               # unit suites INCLUDING the function-import graph (18b11)
```

**`npm test` is load-bearing for the deploy, not just for correctness.**
`tests/function-imports.test.mjs` resolves the import edges between Netlify
functions, which nothing else in the gates job does — vite bundles `src/`,
esbuild bundles the functions at deploy time, and `check:fnscope` sees an
imported name as bound without resolving its import. A broken function import
graph passes the other seven and fails the Netlify build.

Then, outside the gates (`npm run test:int` also runs in CI's `integration` job; the harness never runs in CI):

```bash
npm run test:int                       # needs DATABASE_URL_TEST
node scripts/mutate-scope.mjs          # each batch: its scope; must print `Baseline: green.` first (18b23 parts 1, 4)
node scripts/mutate-import.mjs         # before each prod ship: every entry (18b23 part 4)
```

*(This section said "run all five" and omitted `npm test` entirely for two
sessions after the sixth gate landed — recorded here rather than silently
corrected, per §22.)*

*(Seventh gate added 31 Aug: `check:handoff` asserts the root and `docs/`
copies of `SESSION_HANDOFF.md` are byte-identical. The pair drifted twice
on 31 Aug alone — a FINAL rewrite committed to one copy only, then the
same drift falsely re-diagnosed during cleanup.)*

*(Eighth gate listed 18 Oct, §0.208: `check:fnscope` (§18b33) joined
CLAUDE.md's verification chain on 9 Sep (§0.107, `b02c3df`), but this list
still said "run all seven" and omitted it, and the CI `gates` job did not
run it as a step of its own — `npm test`, in the `unit` job, already runs
it over the whole tree (`tests/scanners.test.mjs`), beside its fixtures
(`tests/check-fnscope.test.mjs`). Found by the cleanup batch's maps
and flagged, not picked; Jeff, 18 Oct: "Approve; fix the list". The
`npm test` paragraph's "passes the other five", right with six gates, was
stale from the seventh (31 Aug); it says seven since §0.208. Recorded here
rather than silently corrected, per §22.)*

*(The harness line read `node scripts/mutate-import.mjs` here, under "not in
CI but before trusting a change to any guard", until §0.212 (27 Oct): Jeff
scoped the harness to each batch, the full run before each prod ship (§18b23
part 4). CLAUDE.md's chain changed with the rule; this list did not until
step B's docs check found it, and the lead-in — untrue for `npm run test:int`,
which CI's `integration` job runs — changed with it. Recorded here rather than
silently corrected, per §22.)*

**Use `npm run build`, not `npx vite build`** -- the latter bypasses the bundle
guard. `check:inline` should report **0 user-visible**.

All eight run in CI on every push and PR: the six scans and the build in
the `gates` job of `.github/workflows/test.yml` (`check:fnscope` since
§0.208), the unit suites in its `unit` job (`node --test`, what `npm test`
runs). Before that they ran only by hand, so anything pushed
without remembering them reached Netlify ungated.

**The CI `unit` job needs `npm install`** — it did not have one until 31 Aug
(`bd06bb2`). `node --test` itself needs no dependencies, but
`scanners.test.mjs` SPAWNS the gate scripts, which import `@babel/parser`,
so on a clean runner the job died ERR_MODULE_NOT_FOUND in ~8 seconds —
suspected red since the scanner suite landed (not verified against older
runs). The blind spot survived because the gates and integration jobs stayed
green and the per-job split was never read: an overall-red run whose
relevant job is green looks like noise. When CI is red, read the JOBS, not
the run badge — and when a job "needs no deps," ask what its tests spawn.

**A refused `git add` is one quiet hint in a noisy stream — read the commit
stat** (31 Aug). The four check-handoff fixtures were added, git printed
"ignored by .gitignore" between CRLF warnings, and the commit shipped 3 of
7 files; CI went red on the partial commit. Root cause: `.gitignore`'s
unanchored `fixtures/` (meant for the repo-root `fixtures/` directory,
which exists) also matched `tests/fixtures/`. Anchored to `/fixtures/`.
Two rules from one incident: gitignore patterns for a specific directory
are ANCHORED (`/fixtures/`, not `fixtures/`) — an unanchored directory
pattern matches at every depth; and `git show --stat HEAD` after any
multi-file commit is how you learn what actually shipped, because git
already told you and it scrolled past.

`scan-dbfetch.mjs` was a diagnostic until its accuracy was proven; it is now the
fifth gate (18b6).

### Netlify

- **Deploy:** Git push to `dev` → `accelerep.netlify.app`; smoke test, then merge `dev` → `master` → `salespipelinetracker.com` (production). Netlify auto-deploys both. There is no `main` branch.
- **Environment variables** (set in Netlify UI):
  - `VITE_CLERK_PUBLISHABLE_KEY`
  - `CLERK_SECRET_KEY`
  - `NETLIFY_DATABASE_URL` (auto-injected by Netlify Neon integration; the local `.env` uses the same name — this line said `NEON_DATABASE_URL` until 28 Aug, which was wrong)
  - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` (`GOOGLE_REFRESH_TOKEN`, still set on both projects, has been read by nothing since the early calendar work — state §9, 3 Oct)
  - `RESEND_API_KEY`
- **DB migrations:** `drizzle-kit push` (not `migrate`) — schema changes are pushed directly
- The `netlify.toml` configures redirects so all routes serve `index.html` (SPA routing)
- **Under `netlify dev`, a stale `dist/` can hijack serving even with the
  `[dev]` proxy block present** — the 31 Aug symptom: `/src/main.jsx` and
  `/@vite/client` returned 200 with Netlify headers and NO `Content-Type`,
  `nosniff` blocked them, React never mounted, and the static crawler
  landing in `index.html` just stayed on screen. Fix is the documented
  stale-build cleanup (`rm -rf node_modules/.vite dist`, restart). Diagnose
  with `curl -sI` on :8888 vs :5173: the port serving
  `Content-Type: text/javascript` is healthy; typeless on :8888 while :5173
  is fine means the CLI answered instead of proxying. Whether the toml
  catch-all also participates under dev was NOT isolated (the cleanup fixed
  it before a redirect-move experiment ran); if the symptom returns on a
  clean tree, that is the next variable to test.
  SECOND FACE of the same failure (31 Aug, later the same day): a stale
  `dist/` built with the WRONG Clerk key serves a bundle that signs into
  the other Clerk instance — the symptom is the login screen at
  `localhost:8888` REDIRECTING TO `salespipelinetracker.com` after sign-in,
  and an org switcher showing the wrong instance's orgs. Same cleanup
  fixes it. Recognition rule: before ANY browser verification, read the
  URL bar and count the orgs in the switcher — a wrong-surface or
  wrong-instance session produces observations that are internally
  consistent and entirely meaningless.
  THE TRAP IS SELF-ARMING (1 Sep): the verification chain's own
  `npm run build` writes `dist/`, so every gate run re-creates the exact
  condition — "stale" was never the point, POPULATED was. `localhost:8888`
  then serves the static crawler landing (it lives inline in `index.html`)
  instead of the mounted app. Two consequences now standing: `rm -rf dist`
  belongs immediately after any LOCAL gate build (Netlify builds remotely;
  the local `dist/` exists only for the bundle guard to read), and the
  landing's "Customer sign in" link is RELATIVE (`/`) — it was an absolute
  `https://salespipelinetracker.com/`, which teleported a localhost session
  onto prod with one click.
  THE FUNCTIONS-SIDE TWIN (2 Sep, trigger WIDENED same day): under a
  long-running `netlify dev`, individual functions land in a broken
  serve state — the `.netlify/functions-serve/` cache's CJS shim parses
  as ESM under the project's `"type": "module"`
  (`ReferenceError: module is not defined`) — and the client shows only
  its generic failure toast. The trigger is NOT just "function added
  while running": in one session the broken set was a NEW function
  (lead-requests), a MODIFIED one (clerk-mfa-status), and an UNTOUCHED
  one (user-role, which silently ate two role saves), while equally
  modified siblings (users, leads) served fine. Treat it as
  nondeterministic. Deleting a function's cache directory does NOT
  recover it — the running server keeps a dead registration and 500s
  ENOENT. The fix is a dev-server RESTART, full stop. Recognition rule:
  ANY function 500ing under `netlify dev` gets its URL probed FIRST
  (401 JSON = loaded and gated; ESM/ENOENT 500 = stale serve) before a
  single line of its source is read — and after a functions-side editing
  session, probe the endpoints you are about to exercise in the browser,
  because a broken one presents as "my change didn't save".

---

## 20. Settings Module Architecture

`SettingsTab.jsx` is a **43-line shell** that gates on role and renders `AdminView` (admins) or `PersonalView`. Both live at `src/Tabs/`; all panels live under `src/Tabs/settings/<category>/`.

```
SettingsTab.jsx  (shell, role gate)
   ├── AdminView.jsx       — router: id → panel; imports ~40 panels; V2Card grid
   └── PersonalView.jsx    — Personal* panels
settings/
   ├── catalogue.js        — SETTINGS_ITEMS (cards) + WORKSPACE_TABS_BASE
   ├── shared/             — tokens.js (T), ui.jsx, form.jsx (CSectionCard…), CategoryDetailChrome.jsx
   └── company/ salesProcess/ quoting/ people/ integrations/ security/ audit/ data/ dispatch/
```

**Shared detail chrome:** every detail panel wraps its body in `CategoryDetailChrome` (`settings/shared/`, formerly `SPDetailPageChrome`) with props `crumb`, `category`, `title`, `subtitle`, `onBack`, `dirty`, `onCancel`, `primaryAction`, `primaryLabel`, and optional `rightActions`.

**Import paths from inside a panel** (`settings/<category>/Panel.jsx`):
- shared: `../shared/tokens.js`, `../shared/form.jsx`, `../shared/CategoryDetailChrome.jsx`
- context/util: `../../../AppContext`, `../../../utils/storage`
- sibling panel: `./OtherPanel.jsx`

### Adding a new settings panel (the full wiring chain)

1. **Panel file** under the right `settings/<category>/` folder. Read settings from the `settings` prop (or `useApp()`), edit local state, and **save via `dbFetch` PUT `/.netlify/functions/settings`** + `setSettings` (no local-only state).
2. **`catalogue.js`** — add a `SETTINGS_ITEMS` entry (`id`, `scope`, `category`, `name`, `desc`, …).
3. **`AdminView.jsx`** — `import` the panel, add it to the id-map, and add a route line (`if (id === 'my-panel') return <MyPanel settings=… setSettings=… onBack=… />`).
4. **`settings.mjs`** — add the new `settings.extra` key to **both** the GET defaults and the PUT read-then-merge block, or it silently resets.

`setSettings` is available from `useApp()`, so panels can pull it directly rather than threading it through `AdminView` (e.g. `RolesDetail`/`SsoDetail` do this).

---

## 21. Lead Scoring Architecture

Rule-based, **server-side, persisted**, predictive-upgradeable. Scores the **Leads-tab lead** (`scoredEntity: 'lead'`) on two independent axes, each 0–100, bucketed cold/warm/hot.

- **`netlify/functions/score-lead.mjs`** — pure engine, no DB: `computeFit(lead, cfg)`, `computeEngagement(lead, cfg, now, events?)`, `bucketOf(fit, eng, buckets)`, `evalRule(actual, op, expected)`, `scoreLead(lead, cfg)` → `{ leadScoreFit, leadScoreEngagement, leadScoreBucket, scoreBreakdown, score }`, plus `DEFAULT_LEAD_SCORING`.
  - **Fit** reads lead fields: `title` (seniority via `matchesAny`), `estimatedARR` (`gte` tiers), `source` (`in`).
  - **Engagement (v1)** = `status` rules + a `recency` rule that decays on `firstTouchDate || createdAt` (half-life). The `activities` table has **no `leadId`**, so there are no behavioral events yet — v1.5 adds `leadId` and feeds events through the reserved `op:'event'` branch.
  - Rule ops: `equals`, `notEquals`, `in`, `gte`, `lte`, `contains`, `matchesAny`, `exists` (+ `recency`, `event`).
- **Persistence:** `leads` table has `lead_score_fit`, `lead_score_engagement`, `lead_score_bucket`, `score_breakdown (jsonb)`, `score_updated_at`, plus indexes on `(org_id, bucket)` and `(org_id, fit)`. Legacy `score` is kept and set to `max(fit, engagement)`.
- **Compute paths:** write-triggered in `leads.mjs` POST/PUT (same upsert, no extra round-trip) **and** nightly batch `score-leads-batch.mjs` (`netlify.toml`: `schedule = "0 6 * * *"`) for recency decay + rule-change pickup.
- **Config:** `settings.extra.leadScoring` (enabled, fit.rules, engagement.rules, buckets, predictive). Edited in **Settings → Sales process → Lead scoring** (`LeadScoringDetail.jsx`).
- **Display:** `LeadsTab` reads the stored columns and renders a bucket-colored Fit/Eng chip + a click "why this score" breakdown popover. Falls back to legacy `score` if unscored.
- **Phase 2 (future, license-gated):** per-org logistic regression once closed-deal volume is sufficient; source-disposition learning (won-conversion rate per source). `predictive` block already stubbed in the config.

---

---

## 18b3. A `Response` Is Not JSON (hard rule)

Distinct from 18b1, and **not caught by any scanner**. 18b1 is about a discarded
Response. This is about a Response that IS captured and then read as if it were
the parsed body:

```js
// WRONG — shipped in the SPIFF claim submit
const result = await dbFetch(url, { method: 'POST', body });
setClaims(prev => [...prev, result.spiffClaim || newClaim]);
```

`result` is a `Response`. `result.spiffClaim` is **always** `undefined`, so the
fallback ran on success too — and with no `res.ok` check, a 403 was
indistinguishable from a save.

```js
// RIGHT
const res = await dbFetch(url, { method: 'POST', body });
let payload = null;
try { payload = await res.json(); } catch { /* empty body */ }
if (!res.ok) { setError(payload?.error || `Failed (${res.status}).`); return; }
setClaims(prev => [...prev, payload?.spiffClaim || newClaim]);
```

**Never write an "optimistic fallback" in a catch block that applies the change
anyway.** That converts a failure into a silent lie.

---

## 18b4. A Green Build Can Contain No Application (hard rule)

`npx vite build` without `VITE_CLERK_PUBLISHABLE_KEY` exits 0, logs
`OK built in Ns`, and emits a bundle **with no app in it**.

`main.jsx` throws when the key is missing. Vite inlines the absent env var as
statically false, so Rollup marks everything after the `throw` unreachable and
tree-shakes `createRoot(...).render(<App/>)` away.

Measured on `dev` @ 63058cb:

| | JS emitted | Exit code |
|---|---|---|
| with the key | 2,505,905 B | 0 |
| without | 212,639 B | 0 |

**Nothing incidental catches it:**
- exit code is 0 either way
- `index.html` differs only by the entry chunk's content hash
- **the CSS asset is byte-identical** -- same content hash -- because
  `import './index.css'` sits above the `throw`. So "assets were emitted" and
  "CSS is present" both pass on a hollow build.
- `index.html` ships static crawler-readable marketing copy inside `#root`, so a
  hollow deploy renders a plausible landing page rather than a white screen.

### There is now a guard. Use `npm run build`.

```bash
npm run build     # vite build && node scripts/check-bundle.mjs
```

**`npx vite build` bypasses the guard entirely.** The guard is chained into the
npm script, and `netlify.toml` runs `npm run build`, so a hollow bundle now fails
the deploy and Netlify keeps the last good one.

`scripts/check-bundle.mjs` asserts markers first, size last. String literals
survive minification, so a needle from deep in the graph (`/.netlify/functions/`,
`Bearer `) is present iff that graph was bundled. Size is only a backstop and it
churns the moment anyone code-splits. It also asserts the bootstrap-abort string
is *absent*, which names the root cause instead of reporting "bundle too small".

### This is unreproducible locally by construction

The local `.env` guarantees a real build on this machine. Netlify has no `.env`,
only the site's environment-variable UI. The failure can therefore only occur in
the one environment nobody was watching -- which is why the guard belongs in
`npm run build` rather than staying a manual step.

To see it fail on demand:

```bash
mv .env .env.bak && rm -rf dist && npm run build ; mv .env.bak .env
```

The `;` before the restore matters -- it runs even though the build fails. Expect
`BUILD GUARD FAILED - 5 problem(s)` with the abort marker listed first. Clean up
with `rm -rf dist` so `netlify dev` is never handed a hollow bundle.

Corollary, unchanged: **"the build passed" is not evidence a file compiles**
unless you have confirmed the file is actually in the bundle.

---

## 18b5. Scanner Dependencies Must Be Declared

`check:tdz`, `check:inline` and `check:dupes` all import `@babel/parser`. It was in **neither**
`dependencies` nor `devDependencies` and resolved only transitively through
`@vitejs/plugin-react → @babel/core`. A plugin bump could have broken both gates
silently, mid-deploy. It is now explicit.

Note the majors diverge: the gates parse with `@babel/parser` 8.x while Vite
compiles with `@babel/core` 7.x. Verified byte-identical scanner output across
both. Pin to `^7.29.0` if you want the gate reading exactly what the build
compiles.

---

## 18b6. A Diagnostic Must Fail Loudly on a File It Cannot Read

`check-tdz` prints `PARSE FAIL <file>`; `check-inline` throws outright. Neither
silently skips. **Any new scanner must match that bar** — a `catch { continue; }`
means a file quietly drops out of coverage, which is exactly how four crashes
stayed hidden in files "the scanner had not been covering".

And verify a new diagnostic against a case whose answer you already know before
acting on its output. The first `dbFetch` scanner reported 78 findings, and its
false-positive rate turned out to be far worse than first recorded: **59% on the
hooks — 10 of 17**. It peeled `.then(r => { if (!r.ok) … })` off to find the
`dbFetch` underneath and called the Response discarded. Acting on that list
unreviewed would have meant rewriting the working data-loading layer.

**RESOLVED.** `scan-dbfetch.mjs` now reads the callbacks instead of unwrapping
past them, all 78 original sites are closed, and its behaviour is pinned by
fixtures in `tests/scanners.test.mjs`. It is a gate: **`npm run check:dbfetch`**,
exit non-zero on any finding, wired into CI.

Deliberate fire-and-forget opts out at the call site, so exceptions are explicit
and reviewable rather than permanent noise in the report:

```js
// dbfetch-ignore: an SMS notification must never block or fail the save
dbFetch('/.netlify/functions/mention-sms', { … });
```

Three sites qualify and no more should without discussion: `addAudit` (mirrors the
server's `writeAudit`, best-effort by design so an audit failure cannot roll back
the operation it records) and the two `fireMentionSms` calls.

The scanner also reports a second class now — **a Response read as if it were
JSON** (18b3). That found `ReportsTab`'s saved-reports list, which called
`.then(data => data?.reports)` on a Response with no `.json()` in the chain: always
undefined, so the list had never loaded.

The general lesson stands even though this instance is closed: a diagnostic's
accuracy is a claim to be tested, not assumed. The original scanner could not even
be pointed at a file — it ignored its arguments and always walked `src/` — which is
why a 59% error rate went unmeasured for two sessions.

---

## 18b7. Wiring Is Not a Feature

The SPIFF claim modal had complete state plumbing — `useModalState` → `App.jsx` →
`appContextValue` → destructured by three components — and **no code path that
opened it**. `setSpiffClaimContext` was never called; both `setShowSpiffClaimModal`
calls passed `false`.

Before building on top of an existing feature, grep for the call site that
*starts* it, not just the state that supports it:

```bash
grep -rn "setShowSomeModal(" src/ --include=*.jsx   # any call with `true`?
```

A comment describing UI (e.g. the `[⋯]` column in `PipelineTab.jsx:613`) is not
evidence the UI exists.

**The mirror image (3 Sep 2026, state §0.90):** a catalogue that promises a
Connect nothing performs. The Connected Apps panel listed fifteen apps with a
modal — an account row, a scope list, an Authorize — behind every one, and
three of them existed. A third-party integration is real only when there is a
developer app under the owner's account, an OAuth flow, token storage and a
feature that reads the data; a modal is none of those. The honest shape for an
app that does not exist yet is a **request**: recorded on the org, audited,
mailed to the owner, never a Connect. One catalogue module
(`src/utils/integrationCatalog.js`) is imported by the panel and by the
endpoint, so what the UI can show is exactly what the server accepts — and a
real integration (Slack, the calendars) is never in it.

---

## 18b8. Bulk Writes Must Chunk (hard rule)

Both extremes are wrong, and this codebase shipped both at once.

**One statement per row** overruns Netlify's 10s function timeout. At ~30ms per
Neon HTTP round-trip, 200 rows is ~6s server-side before any client overhead.

**One statement for all rows** breaks the Postgres ceiling of **65,535 bind
parameters per statement**. Drizzle binds one per column per row, and it projects
the full column list (see 18c):

| Table | Columns | Max rows per INSERT |
|---|---|---|
| `accounts` | 35 | 1,872 |
| `contacts` | 37 | 1,771 |
| `opportunities` | 37 | 1,771 |

Above that the statement fails outright -- and because it is one statement, one bad
row kills the whole batch with no per-row isolation.

**Use `bulkUpsert` for updates and `bulkInsert` for inserts.** Both chunk at 400
rows: 400 x ~37 = ~14,800 parameters, leaving room for the schema to roughly
quadruple before it needs revisiting.

### The INSERT half was fixed a session later than the UPDATE half

`bulkUpsert` landed for PUT while POST stayed a single statement for every row --
in **three** endpoints, not the two the handoff named (`opportunities.mjs` was
missed by the audit). Fix both halves at once, or the one left behind reads as
covered.

`bulkInsert` lives in `netlify/functions/_bulk.mjs`, NOT `_lib.mjs`, and takes an
injected `client`. `_lib.mjs` imports `../../db/index.js`, which is TypeScript, so
anything defined there loads only under `tsx` -- `npm run test:int`, which needs a
real database and does not run in the gates job. **Chunk size, bisection depth and
the deadline are all properties of the traffic, invisible in the return value:** a
single statement and four chunked ones produce an identical response. If they
cannot be asserted in CI they are not enforced.

### Isolate by bisection, never row by row

A failed chunk is split in half and each half retried, recursing to a single row.
One bad row in 400 costs ~9 extra statements instead of 400 -- and 400 round-trips
at ~30ms is 12s against a 10s function timeout, so the "safe" fallback would itself
have been the outage.

Every path is bounded by a wall-clock budget (7.5s, leaving headroom under the 10s
kill). Whatever landed is reported, and the remainder comes back as
failed-not-attempted. **A truthful partial result beats a 502 that says nothing
about what was written.**

### `onConflictDoNothing()` on a fresh UUID is decoration

All three endpoints carried it with a comment claiming it "skips duplicates instead
of erroring". The only unique constraint is the `id` primary key and every id is a
fresh `crypto.randomUUID()` from the client, so it **could never fire**. It was
removed rather than replaced: name-based dedupe at insert time would fight the
smart-merge tooling that already owns that decision, and a clause that cannot fire
is worse than none -- it reads as protection that was never there.

### Return `insertedIds`, not just a count

The client needs to know WHICH rows landed, not how many. With ids it applies state
from the server's answer after the write; with a count it can only guess, and on a
partial failure it cannot know what to roll back. See 18b15.

### A multi-row upsert needs `excluded.<col>`

```js
// WRONG -- every row in the chunk gets the FIRST row's values
.onConflictDoUpdate({ target: t.id, set: { ...row } })

// RIGHT -- each row updates with its own values
const set = Object.fromEntries(
    cols.map(k => [k, sql`excluded.${sql.identifier(t[k].name)}`])
);
set.updatedAt = sql`now()`;
```

### Safety properties, all of which must hold

- ids are filtered against rows that already exist **in this org**, so the insert
  half can never create a record. PUT stays strictly an update, matching the
  single-record 404-on-unknown-id contract.
- `setWhere` pins `org_id`, so another tenant's id is not updated even if guessed.
- ownership is resolved once for the batch, not per row.
- `id`, `orgId` and `createdAt` are never in the `set` clause.

Verify SQL generation with `.toSQL()` before trusting a new bulk path -- it proves
the `excluded` refs and the org guard without touching a database:

```js
const { sql: text, params } = q.toSQL();
// assert: excluded refs not literals, org guard present, id/orgId not overwritten
```

That proves generation, **not execution**. Run it against dev with five rows and
confirm the values actually changed after a hard refresh before pointing it at
1,500.

---

## 18b9. A Key Written Twice Renders as Nothing (hard rule)

```jsx
// the first value is DEAD -- the last wins
<div style={{ fontWeight: 700, fontStyle: 'italic', fontWeight: 300 }}>

// React does NOT merge style objects -- priBtn is discarded ENTIRELY
<button style={priBtn} style={{ display: 'flex' }}>
```

Nine of these were live. Four were duplicate `style` attributes on buttons in
`CsvImportModal`, which therefore rendered as raw unstyled browser buttons -- both
primary CTAs and both bulk actions in the CSV import flow.

esbuild warns on every one of these on every build. Nobody saw them: they scroll
past above a 2,500 kB build summary and the build exits 0.

**`npm run check:dupes`** (`scripts/check-dupes.mjs`) is now a gate. Unlike the
`dbFetch` scanner (18b6), this class has no judgement call in it -- a key written
twice is either a bug or dead code, with no third reading -- so it gates
immediately rather than needing hand-triage first. Computed keys, spreads and
ternaries are excluded, so conditional-styling patterns do not collide with it.

**When fixing, delete the dead value and keep the winner.** The winner is what has
actually been rendering and has been visually accepted; switching to the dead value
smuggles a visual change into a cleanup commit. Verify the winner independently
against the convention elsewhere in the codebase before assuming it.

Exception: when the discarded half is a base style object (the `priBtn` case), the
current behaviour *is* the bug -- merge with a spread instead.

---

## 18b10. Mutation-Test Every New Test (hard rule)

A test that has never failed is not evidence. Break the thing it is supposed to
catch and confirm it fails, before believing a passing result.

This caught two real defects in one session:

- **In the implementation.** The auto-mapper's implicit key alias overrode a
  deliberate weighted alias, so `"Title"` and `"Job Title"` tied and the winner
  fell back to column order -- reintroducing the exact bug being fixed.
- **In the test.** The "one header is never claimed by two fields" assertion passed
  with the one-to-one constraint *deleted*, because no two fields competed for a
  header in that fixture. It was replaced with a case that creates a real collision.

The second is the important one. A toothless test is worse than no test, because it
reports safety that does not exist.

```
one-to-one removed        -> 1 fail
deny rules removed        -> 2 fails
alias precedence removed  -> 4 fails
score ranking removed     -> 3 fails
restored                  -> 13 pass
```

---

## 18b11. A Gate Is Not Infrastructure (hard rule)

The scanners are ordinary code with ordinary bugs. **A green result from a scanner
with a blind spot is worse than no scanner** — it converts "unknown" into
"verified", and the thing it failed to see stops being looked for.

Three of the four had a false-negative class, and every one was found by a bug
reaching production first. Never by reading the scanner.

| Gate | Blind spot | What shipped |
|---|---|---|
| `check-tdz` | `/^[A-Z_]+$/` treated `T` as an imported SCREAMING_CASE constant | `EntitySelector` read `T` from a scope it lost on hoist; whole Reports tab down. Gate printed "No render-time TDZ issues in 135 file(s)". |
| `check-inline` | `riskOf()` inspects only a component's own body, so a wrapper rendering `{children}` scored harmless | `FL` remounted the caller's `<input>`; focus lost per keystroke, and the escaped keypress opened the New Task rail. Gate reported 0 user-visible. |
| `scan-dbfetch` | peels `.then(r => { if (!r.ok) … })` off to find the `dbFetch` underneath | 59% false positives in the hooks — 10 of 17. Acting on it unreviewed would have rewritten a working data layer. **Fixed and promoted to a gate; see 18b6.** |

### The rules

**Every gate needs a fixture it must catch and a fixture it must ignore.**
`tests/scanners.test.mjs` runs each scanner against `tests/fixtures/scanners/`.
Each fixture is a real bug that shipped, and carries a comment saying which. A
`-safe` / `-clean` fixture is the false-POSITIVE guard: the scanner must stay
quiet on it, because a gate that cries wolf stops being run (18b6).

The suite fails if a `check:` script exists in `package.json` with no fixture —
a new scanner without one is a gate nobody has proven.

**Mutation-test the scanner when you change it.** Break the rule you just added
and confirm the fixture suite fails. This is not optional and it is not the same
as running the scanner on real code: real code may simply not contain the case.
Both defects below were caught this way and neither would have been caught by
review:

- an implementation defect — an implicit alias overrode a deliberate weighted one,
  so two candidates tied and the winner fell back to source order, reintroducing
  the exact bug being fixed;
- a **test** defect — a uniqueness assertion passed with the constraint it tested
  deleted, because no two fields competed in that fixture. A toothless test is
  worse than no test: it reports safety that does not exist.

**Fixtures live under `tests/`, never `src/`.** They contain deliberate bugs. All
three source scanners default to `walk('src')`, so fixtures are outside their path
— keep it that way, or the gates will fail on their own test data.

**A passing scan is not evidence a component runs.** `check-tdz` passed on the
ReportsTab crash. What proved the fix was mounting `EntitySelector` under jsdom and
rendering it — reverted, it threw `ReferenceError: T is not defined`; applied, it
rendered. For anything involving a write, mount with the real `AppProvider` and
confirm a 403 surfaces instead of reporting success.

---

## 18b12. A `settings.extra` Key Must Exist in BOTH Halves (hard rule)

`settings.mjs` PUT rebuilds `extra` from an explicit whitelist. **A key that is not
in that list is dropped and the endpoint still returns 200.** The GET has its own
separate list, so a key can also be stored and never read back.

This has now shipped **four times**, in three separate features:

| Keys | Panel | Symptom |
|---|---|---|
| `streamingDestinations`, `streamingGlobals` | Audit log streaming | add / remove / pause / globals all appeared to work, reverted on reload |
| `connectedApps`, `slackConfig` | Connected Apps | full round-trip — written AND read back — persisting nothing |
| `importPresets` | Import presets | "✓ Saved", stored nowhere, and nothing reads it even now |

**No client-side error handling can detect this.** The response is 200. `res.ok` is
true. `dbWrite` reports success. Every mitigation elsewhere in this guide is blind
to it, which is why it survived three separate code reviews and two remediation
passes over the same files.

### Rules

- Adding a `settings.extra` key means editing **both** the GET projection and the
  PUT whitelist in `netlify/functions/settings.mjs`, **and `REV_KEYS`**
  (`src/utils/settingsRevs.js`; tests/settings-revs.test.mjs R2 fails until it is
  there — a key with no token is never compared). One without the others is a
  silent failure in one direction. Two keys are the server's and never written
  from a body: `integrationRequests` (in both halves; the PUT keeps the stored
  one, Q15) and `revs` (the GET only — every writer sets it, §18b114). Since
  §0.224 the PUT writes only the keys a save sends (§18b114).
- The PUT uses `'key' in data ? … : existingExtra.key` semantics. Preserve that: a
  key sent is applied (including an explicit `''`, `[]` or `null`), a key omitted
  keeps its stored value. Never rebuild the whole object from a partial body.
- **Send only the key the panel owns.** `LeadConversionDetail` used to PUT the
  entire settings object, rewriting every unrelated key from its own possibly-stale
  copy — a lost update for anything changed elsewhere since load.
- Before trusting any settings panel, check the key both ways:

```bash
grep -n "yourKey:" netlify/functions/settings.mjs   # expect TWO hits, GET and PUT
```

- A key that is written but **never read** is not a feature. `importPresets` is
  whitelisted so the write lands, but nothing loads it and the write replaces the
  array rather than appending. Recorded as incomplete rather than treated as done.
- Since 31 Aug the manual grep is also a PERMANENT TEST for
  `unassignedLeadsVisibleToReps`: `tests/ownership-registry.test.mjs` asserts
  the key appears ≥2× in `settings.mjs` (GET + PUT) and that `leads.mjs`
  reads it with its `?? true` default pinned, and the mutation harness
  drops each half to prove the guard bites. This key does not get to be the
  fifth shipping of this bug. New `settings.extra` keys with a server-side
  consumer should extend that guard rather than rely on the grep.

---

## 18b13. A Partial PUT Must Not Replace the Row (hard rule)

`users.mjs` `sanitize()` rebuilds every top-level column and the entire `profile`
jsonb from the request body, and `upsertUser` writes it with `set: { ...updateData }`.
With no merge, **a partial payload does not update fields, it replaces the row.**

Five call sites were sending five fields to cascade a team or territory change:

```js
{ id, team, territory, vertical, teamId }
```

Running the real `sanitize()` on that payload produced `name: "Unnamed User"`,
`email: "<id>@placeholder.local"`, `quota: null`, and **31 of 35 profile fields
null** — wiping the user's real name, email, phone, email signature, notification
preferences and every quota figure. All five sat in `catch(e) {}` or a bare
`console.error`, so it had never reported anything. Same mechanism as the
`mobile`-wiped-on-save bug in §0A, with a far wider blast radius.

`mergeForUpdate()` now reads the stored row, flattens it with the existing
`flatten()`, and overlays the incoming body — exact field-present semantics, and
an explicit `''` still clears.

**The fix belongs in the endpoint, not the callers.** Fixing the five would have
left the next partial PUT doing the same thing. When an endpoint rebuilds a row
from its body, every caller inherits the hazard, so the merge goes once at the
bottom.

Check any endpoint that sanitizes-then-upserts for this shape before sending it a
partial payload.

**That check found its second instance (31 Aug): `leads.mjs` PUT.** `saveLead`
sends `{ id, ...patch }` and the endpoint fed it to a full-row `sanitize()` —
a two-key status change replaced the row. The fix is the same pattern minus
the blob flatten (lead rows are flat): `sanitize({ ...existing, ...data })`,
with `ownerIdForUpdate` still fed the RAW body so 18b13's mentioned-assignedTo
detection survives the merge. Pinned by a source-assertion guard in
`tests/partial-sanitize.test.mjs` because the mutation harness runs unit
suites only — if a refactor moves the merge, move the guard with it.

---

### The gates do not bundle the Netlify functions

`npm run build` runs vite over `src/`. `netlify/functions/` is bundled separately
by esbuild AT DEPLOY TIME, so until `tests/function-imports.test.mjs` existed, no
gate ever resolved an import edge between two function files. A tree with all five
gates green and 165 passing tests failed its deploy on a missing re-export.

Anything that edits imports or exports under `netlify/functions/` must run
`npm test` — the graph check lives there, not in a `check:` script, because it
needs the parser and belongs with the other static guards.

For a larger change, bundle the affected functions the way Netlify will:

```bash
npx esbuild netlify/functions/<changed>.mjs --bundle --platform=node --format=esm \
  --external:drizzle-orm --external:@neondatabase/* --outdir=/tmp/fnbundle
```

**Deleting a span between two anchors is how this happened.** `export const
bulkInsert` sat between `BULK_IMMUTABLE` and `bulkUpsert` and went with the cut;
the replace meant to restore it matched text that had already been removed and
silently did nothing. A string replace that finds no match must be treated as a
failure, not a no-op — the patch scripts assert an exact occurrence count for
this reason (§18b2).

---

### An upsert's INSERT arm must satisfy every NOT NULL column

Narrowing a payload is only half the job. `INSERT ... ON CONFLICT DO UPDATE` is an
INSERT first -- Postgres forms the candidate tuple and checks its constraints
BEFORE resolving the conflict -- so a NOT NULL column with no database default
must be present even for a row that exists and will only be updated.

Omit one and the whole batch 500s with nothing written. `opportunities.pipelineId`
is exactly that column, and the first correct partial PUT killed every bulk
overwrite.

**Backfill from the stored row, never from a default.** `bulkUpsert` reads the
required columns in the same query that establishes existence and ownership, adds
them to the VALUES only, and keeps them out of the SET clause. Inventing a value
instead -- `pipelineId: data.pipelineId || 'default'` -- silently moves records.

Detection is generic, off Drizzle's `notNull` / `hasDefault`, so a NOT NULL column
added later is covered without anyone remembering this rule exists.

---

### Count the narrowing points before declaring a partial PUT fixed

A CSV overwrite passes through three places that each decide what "supplied"
means. All three must agree, and fixing one moves the bug rather than removing it:

| Step | File | Must |
|---|---|---|
| 1. map | `src/utils/csvMapping.js` | omit unmapped columns |
| 2. build | `src/utils/importRows.js` | add nothing the record does not carry |
| 3. narrow | `netlify/functions/_sanitize.mjs` | keep only supplied keys |

Step 2 is the one that hides. `buildOpp` built all thirteen columns
unconditionally while carrying a comment saying it sent only what the CSV
described, so steps 1 and 3 were both correct and both irrelevant.

**A builder with one shape for create and overwrite is the smell.** They are not
the same record: a create fills every column because the row does not exist; an
overwrite fills only what the file described because every other column already
holds a real value. `|| currentUser` and `parseFloat(x) || 0` are reasonable
defaults on a create and silent destruction on an overwrite.

---

### Unmapped is not empty

A partial PUT is only partial if the CLIENT sends a partial payload. Narrowing on
the server can omit what was never sent; it cannot un-send an empty string.

```js
// WRONG -- every field in the importer's list arrives looking supplied
record[field.key] = isMapped(colIdx) ? (row[colIdx] || '') : '';

// RIGHT -- unmapped says nothing; mapped says what it says, including empty
if (isMapped(colIdx)) record[field.key] = row[colIdx] || '';
```

Since §0.216 (§18b106 rule 8, Q14) an Overwrite sends only the cells the file fills (`csvMapping.js filledCells`) and the bulk PUTs fill a key one row leaves out from its stored row (`partialRows(rows, sanitize, stored)`): a blank cell on an overwrite keeps what is stored; on a create it is still empty.

A CSV with no Next Steps column sent `nextSteps: ''`, and the overwrite blanked
the field. The fields that survived the same import -- stage history, Team Notes,
linked contacts -- survived only because they are not in the importer's field list
at all.

**Two halves, and neither works alone.** `src/utils/csvMapping.js` decides what is
supplied; `netlify/functions/_sanitize.mjs` narrows to it. Each file's comment
points at the other, because fixing one and calling it done is precisely what
happened twice.

---

### `sanitize()` is a builder, not a filter

This rule was committed and then not applied to the file it was about, so it is
worth being blunt: every endpoint's `sanitize()` EXPANDS a payload into a full
row. It emits every column with a default -- `comments: data.comments || []`,
`pipelineId: data.pipelineId || 'default'`. Feeding it to `bulkUpsert`, which
derives its SET clause from the keys supplied, writes all of them.

```js
// WRONG -- a seven-column CSV overwrite writes forty columns
rows: data.map(d => sanitize(d)),

// RIGHT -- keep only what the payload actually supplied
rows: partialRows(data, sanitize),
```

`netlify/functions/_sanitize.mjs`. The narrowing is a UNION across the batch, so
every row in a chunk has the same shape and the multi-row INSERT has no
reconciliation question in it.

**A caller-side version of this fix does not work.** §0A0000.1 stopped `buildOpp`
sending the three array columns and `sanitize()` put them back; the overwrite went
on erasing stage history, Team Notes and linked contacts for another session, and
the dev check that would have caught it was the one deferred. If a payload is
partial, the endpoint is the only place that knows which columns were absent.

---

## 18b14. Assess an Advisory Against the Code, Not the Version Range

`npm audit` matches version ranges. It cannot tell whether the vulnerable *code
path* is reachable, so its severity is an upper bound, not an assessment.

The Clerk round makes the point in both directions.

**A critical that did not apply.** `GHSA-vqx2-fgx2-5wq9`, CVSS 9.1, flagged against
`@clerk/shared`. The actual flaw is `createRouteMatcher` in `@clerk/nextjs`,
`@clerk/nuxt` and `@clerk/astro` — none of which are installed. `@clerk/shared` is
flagged only because it hosts the code. Reachability: nil.

**A high the previous handoff missed.** `GHSA-w24r-5266-9c3c` is an authorization
bypass in Clerk's `has()` / `auth.protect()` when combining reverification with
role, permission, plan or feature checks. It was the one most worth checking here,
because it is specifically about *organization* checks and this app is org-scoped
throughout. It does not apply — but only because authorization is the homegrown
`requireRole()` over `verifyToken`, never Clerk's `has()`.

### The procedure

1. **Read the advisory, not the audit line.** `npm audit` gives you a package and a
   range. The advisory names the vulnerable *function*.
2. **Grep for that function.** Not for the package — for `createRouteMatcher`,
   `has(`, `auth.protect(`, `clerkFrontendApiProxy`. Confirm each hit is really the
   library's: the only `has()` here is a local
   `(v) => String(v ?? '').trim() !== ''` in two merge modals, which an
   assessment-by-name would have flagged as a false hit.
3. **Record WHY it does not apply, not that it does not.** "Not affected" ages into
   an unverifiable claim. "Not affected because authorization is `requireRole()`
   over `verifyToken`, never `has()`" stays checkable, and tells the next person
   what change would make it apply.
4. **Patch anyway when the patch is cheap.** Reachability today is not reachability
   after the next refactor.
5. **Never `npm audit fix --force`.** It resolves dev-tooling advisories by
   installing major versions — `vite@8` here. Plain `npm audit fix` cleared all
   three Clerk advisories with no `package.json` change at all; the existing carets
   already permitted the patched versions.

### After any auth-layer bump

Version ranges say nothing about runtime behaviour. Confirm the APIs the app
actually calls still resolve, and that the claim the tenant boundary depends on is
unchanged:

```js
// payload.o.id is how every org boundary is drawn.
// verifyToken calls decodeJwt and returns claims UNMODIFIED, so the shape comes
// from Clerk's server-side token format, not the SDK version — an SDK bump cannot
// change it. auth.mjs also falls back through org_id / active_organization_id.
```

Then test it by hand: sign in, switch orgs, confirm scoping holds, and confirm a
non-admin still receives 403s. No automated test covers the auth layer (Layer 3 E2E
is still blocked on automating Clerk login), so a manual pass is the only evidence
that exists.

---

## 18b15. Apply Local State From What Landed, Not Before the Write (hard rule)

```js
// WRONG -- the UI shows records that were never saved
setAccounts(prev => [...prev, ...rows]);
const r = await dbFetch(url, { method: 'POST', body: JSON.stringify(rows) });

// RIGHT -- the server says which ids landed; apply exactly those
const { landed, failed, error } = await postNew(url, rows);
if (landed.length > 0) setAccounts(prev => [...prev, ...landed]);
if (error) throw new Error(error);
if (failed.length > 0) throw new Error(`${failed.length} of ${rows.length} failed...`);
```

Every CSV import handler wrote state before the request and never rolled back, so
on a failure the on-screen count was wrong until a hard refresh.

**Rolling back is the obvious fix and the wrong one.** On a partial failure the
client cannot know which rows to remove. Have the server return `insertedIds` and
there is nothing to guess and nothing to undo.

The helper must **not throw from inside its own loop** -- an early chunk that
succeeded has to reach state before the failure is reported. `postNew` in
`ModalLayer.jsx` returns `{ landed, failed, error }` and never throws; the caller
commits `landed` first and raises second.

### Counts must not travel as prose

`CsvImportModal` recovers its Results figures by **regex-parsing the thrown error
message**:

```js
const isPartial = msg.includes('of') && msg.includes('failed to save');
const m = msg.match(/(\d+)\s+of\s+(\d+)/);
```

So the numbers a user sees depend on the wording of an error string in another
module. A message reading "2 of 3 new companies failed to save" on a 5-contact
import renders "1 of 5 records saved" -- both numbers wrong, in the reassuring
direction.

**Fixed.** `src/utils/importReceipt.js` is the structured value; handlers throw
`ImportError`, which carries a receipt, and `receiptFromError()` returns null for
anything else so a `TypeError` is never rendered as a counted partial failure.
Prose is generated FROM the numbers by `describeReceipt()` and never parsed back.

The never-throw rule above applies to the PUT half too. `saveBulk` threw from
inside its own loop and discarded the counts from chunks already written
server-side; `putBulk` in `src/utils/bulkClient.js` returns instead.

### Apply overwrite state from the ids the server accepted

`insertedIds` answers this for POST. For PUT the answer is `bulkUpsert`'s own
partition: the ids that took are `(sent - notFound - forbidden)`, and `putBulk`
returns them as `appliedIds`. A chunk whose derivation disagrees with the
server's `updated` count contributes NO ids and is reported as a discrepancy --
applying an ambiguous set is how the UI came to show records that were never
written, and a refresh is the honest answer.

### An overwrite is not a create

`buildOpp` produced one shape for both, ending in:

```js
stageHistory: [], comments: [], contactIds: [],
```

`bulkUpsert` derives its `SET` clause from the keys supplied, so an overwrite wrote
those empty arrays over real data -- **erasing stage history, comments and contact
links** that no CSV could ever carry.

It was inert only because the array PUT branch did not exist and every overwrite
400'd. Fixing the 400 turned a dead path into a destructive one. **When you make a
broken write path work, re-read what it writes** -- it has never been exercised, so
nothing about it has been proven.

Send only the columns the source actually describes and let the endpoint merge the
rest (18b13).

---

## 18b17. A Comment Is Not Evidence (hard rule)

Three comments were found in one session, each describing behaviour the code
beneath it did not have, each written by an earlier session, each claiming the
thing a reader would want to be true:

| Comment | Reality |
|---|---|
| `sanitize()` — read as a filter | a full-row BUILDER; expanded every payload |
| `_sanitize.mjs` — "a column not mapped never appears in any row" | false; `mapCsvRows` emitted `''` for unmapped |
| `buildOpp` — "sends only the columns the CSV actually describes" | built all thirteen unconditionally, ten lines below |

Each was believed, each shaped a fix, and each fix was correct where it was
written and useless where it mattered.

**Read the adjacent code. Do not assert its behaviour.** If a fix depends on what
another module does with the payload, open that module. A comment describing a
neighbour is a claim about something that can change without it.

And when you write one, write what the code does, not what the change was for.
The three above were all accurate as statements of INTENT.

### A test can encode the wrong rule, and mutation testing will not tell you

```js
// This shipped, passed, and was mutation-tested:
test('an unmapped field is present and empty, never undefined', () => {
    // "undefined and '' are not the same thing to a PUT that merges by
    //  supplied keys (18b13)."
    assert.equal(records[0].email, '');
});
```

Correct rule cited, opposite conclusion drawn. The importer then blanked every
field the file did not mention, and the test certified it.

Mutation testing proves a test NOTICES when the code stops matching it. It cannot
prove the test asserts the right thing. **Only running the feature does that** —
which is why every dev check in §0 is written as a user action with an expected
screen, and why a positive control belongs in every one of them.

---

## 18b16. A Row You Discard Must Be Reported (hard rule)

A filter that removes records before a write is a decision made on the user's
behalf. If nothing in the UI says it happened, the absence of the data is the only
evidence -- and the success screen actively argues against it.

```js
// WRONG -- returns records, discards the rest, says nothing
return rows.map(toRecord)
    .filter(r => required.some(f => r[f.key]?.trim()));

// RIGHT -- the discards come back too, and the caller must decide what to say
const { records, dropped, unmappedRequired } = mapCsvRows(rows, fields, mapping);
```

`getMappedData()` in `CsvImportModal` dropped every row missing all of its
required fields. An accounts CSV run through the CONTACTS importer maps neither
`firstName` nor `lastName`, so every row failed the filter: **six rows in, zero
out, a green tick and "Import Complete!"**. The count rendered was `total`, which
was `newRecords.length + overwriteCount` -- both zero, and zero renders quietly.

Three requirements, all of them learned from that screen:

1. **Report the cause, not the symptom.** A file where EVERY row drops is almost
   never 500 bad rows; it is a required field mapped to no column. Name the field.
2. **Report it at the step where it can still be fixed.** Preview, not Results.
   By Results the request has been sent and the mapping screen is two steps back.
3. **Do not change the rule while you are fixing the silence.** The filter is
   `.some`, not `.every`, so a mononym imports and the required marks mean "at
   least one of these". Tightening it is a product decision with an
   import-breaking blast radius. It is pinned by test, not quietly corrected.

The general form: **an empty result and a discarded result must not render the
same.** A count of zero is what both a clean no-op and a total failure look like.

## 18b18. Mutate Under The Condition That Could Hide It

§18b10 requires every new suite to be mutation-tested. This narrows it.

**A mutation must be run under at least two settings of any ambient value the
behaviour depends on** — clock, timezone, locale, batch size, row count, role.
Where no setting of that value can distinguish correct from incorrect output,
assert on SOURCE instead.

Three defects on 19 August 2026 shared one shape, and this rule is what would have
caught each of them earlier.

**Batch size.** `applyStageChanges` was correct per row and proven so. The defect
only existed when a batch contained both a row that moved stage and a row that did
not: the mover's derived keys entered the union and `sanitize()` supplied `null`
and `[]` for the others. Every existing fixture was single-row. The same deal
imported alone passed. *A single-row fixture cannot express a batch bug.*

**Timezone.** `isoLocal` replaces `toISOString().split('T')[0]`. At UTC those two
functions return identical strings — they are the same function there. A suite of
ten output assertions was green in five timezones and the reverting mutation
SURVIVED at UTC. A CI container on UTC would have run it green forever.

**Clock.** A second mutation, `todayLocal` bypassing `isoLocal`, survived when the
suite ran at midday and was caught in the evening. A test whose result depends on
the hour it runs is not a test.

**Line endings — the same rule applied to the harness itself.** Anchors in
`scripts/mutate-import.mjs` used `\n` against a CRLF tree. All eight multi-line
anchors silently never matched and their mutations never ran, while the docs
recorded 37/37. The harness reported coverage it did not have.

### What to do

1. Name the ambient values the behaviour depends on. Clock and timezone for
   anything date-shaped; batch size for anything that goes through `partialRows` or
   `bulkUpsert`; role for anything behind `requireRole`.
2. Run the mutation under at least two settings of each. For timezone, spawn a
   child with `TZ` set — Node fixes its zone at process start, so in-process
   manipulation does not work. Have the child report the zone it actually adopted
   and skip with a reason if the platform ignored `TZ`, rather than passing
   vacuously.
3. Where two implementations are provably identical under some setting, no output
   assertion can separate them there. Assert on source: "this module contains no
   `toISOString`" holds in every zone.
4. Cross-file dependencies get a source assertion too. `_stage.mjs` reads
   `prior.stageChangedDate`; no unit test of `_stage.mjs` can see whether
   `opportunities.mjs` selects that column. `tests/stage-batch.test.mjs` asserts it
   against the endpoint's source.

### The general form

A green suite is a claim about the conditions it ran under, not about the code. If
the suite has only ever run under one clock, one zone, one batch size or one role,
say so — an unstated condition is how "37/37 mutations caught" stayed in the docs
for a fortnight while eight of them had never executed.

---

## 18b19. Authorization Belongs In One Place, Resolved Against The Real Schema (hard rule)

Object-level authorization was hand-copied into every mutating branch:

```js
if (!canSeeAll(userRole)) {
    const [target] = await db.select({ owner: <table>.<someColumn> })…
    const callerName = await getCallerName(userId, orgId);   // orgId added 25 Aug, §18b20.3
    if (target?.owner && target.owner !== callerName) return 403;
}
```

Eleven copies across six endpoints. Eleven independent chances to name the wrong
column, and no single place to read to find out what the policy is.

> **Status, 26 Aug: zero copies remain.** Two were retired with this rule; the
> other nine (eight single-record checks plus two bulk `ownerColumn:` literals —
> the "nine" recorded in earlier docs was an undercount, verified by reading) went
> onto `assertOwnership()` / `ownerColumnOf()` in one pass. §18b21 is the guard
> that keeps them gone, because this rule on its own could not tell whether an
> endpoint was obeying it.

**Two of the eleven named a column that does not exist.** `contacts.createdBy` —
the contacts owner column is `assignedRep`. `activities.repName` — that table's is
`author`. Both are perfectly valid JavaScript. Drizzle resolves a missing property
to `undefined` rather than throwing, and **`undefined` then means two opposite
things depending on where it lands**:

| Caller | Effect |
|---|---|
| `db.select({ owner: undefined })` | throws → **500** |
| `bulkUpsert({ ownerColumn: undefined })` | `if (ownerColumn)` is false → the owner is never projected → `prior.owner` is undefined → **no row can be forbidden** |

So one typo produced hard errors on two paths and a **silent org-wide write
bypass** on a third. The failing-open one is the one that would have shipped.

### The rules

**1. One registry, one predicate.** Entity → owner column lives in
`netlify/functions/_ownership.mjs` and nowhere else. No endpoint names an owner
column directly. `assertOwnership()` in `_lib.mjs` is the only thing that queries
for one.

**2. Fail closed on the unknown.** An unregistered entity **throws**. It must
never fall through to "no rule, therefore allowed" — that is how a new entity
silently ships unprotected.

**3. A registered column is checked against the real table by `npm test`.**
`tests/ownership-registry.test.mjs` reads `db/schema.ts` and asserts every
registered property exists on its table. Source-level deliberately: the schema is
TypeScript and loads only under `tsx`, which would strand this check in
`test:int` — a suite that needs a database, is not in `npm test`, and had itself
been broken at import for long enough that nobody noticed. **The guard found the
second bad column on its first run, before the manual test that would have hit
it.**

**4. A resolver that can return `undefined` must throw instead.**
`ownerColumnOf(table, entity)` throws by name. The general rule: where a lookup
feeds an authorization decision, absence must be an error, never a value — because
a falsy value will be read as "no restriction" by the first caller that guards
with `if (x)`.

### The generalisation

**Any string that names a schema element — a column, an index, a JSON key in
`settings.extra` — is unchecked until something asserts it exists.** The type
system does not help; a wrong name is a valid expression. If the string decides
who may write, the assertion is not optional.

### How this class stayed invisible

Every unit test, every integration stub and every manual session authenticated as
**Admin**, which returns early from `canSeeAll` and skips the ownership branch
entirely. The rep path had never been executed by anything. **A role matrix over
the mutating endpoints is worth more than another gate** — see §0.24 and §0.26 in
ACCELEREP_CURRENT_STATE.md.

---

## 22. How to Work on This Codebase

### Where these docs live

**`sales-pipeline-v2/docs/` is authoritative.** Both `ACCELEREP_CODING_GUIDE.md`
and `ACCELEREP_CURRENT_STATE.md` are in the repo and are **updated in the same
commit as the work they describe** — not afterwards, not in a separate pass.

They used to live only in project knowledge, where no commit carried them and
nothing forced them forward with the code. That is structurally why they drifted,
and it cost time in two consecutive sessions: a handoff pointed at
`scripts/triage-dbfetch.mjs` (the file is `scan-dbfetch.mjs`), gave a gate command
that bypasses the bundle guard, claimed 24 blind writes in a file that has 4, and
the project-knowledge copies were missing five sections the live ones had.

Consequences to keep:

- **One copy.** If project knowledge also holds a copy, there are two sources of
  truth again — the exact problem this move fixed. Mirror from `docs/` or hold a
  pointer, never an independent edit.
- **Verify the repo, not the doc, before marking an item closed** (§0PP). A doc
  entry is a record of intent; the repo is the record of fact. SVR-2 was recorded
  fixed for a full session while the vulnerable code was live.
- `git add .` now sweeps doc edits into whatever commit is open. Stage them
  deliberately.

### Doc changes land when they are known — never as end-of-session patch scripts

Established 31 Aug (third session), Jeff's call. The rule:

1. A doc change is **applied, verified from disk, and committed the moment it
   is known** — in the same commit as the code it describes when there is
   code, in its own commit when there is not.
2. **`SESSION_HANDOFF.md` is written LAST**, after everything else is applied
   and committed, so it only ever describes observed, committed state — and
   both copies are written together, `npm run check:handoff` before the
   commit.
3. No queued patch scripts. A script that edits a doc "later" is a claim
   about the future filed as a fact.

Origin: `patch-state-054-shipped.mjs` was delivered at the end of the
previous session and recorded as the §0.54 amendment — but it had never run
with `--apply`. The state doc lacked the very block the FINAL handoff's
staleness fingerprint demanded, and the next session opened by catching the
gap (the fingerprint check working as designed). The failure class is
docs-outran-the-disk with a delay fuse: the queue itself is the defect,
because everything between "known" and "applied" is a window where the
docs lie.

### One list of open items — `docs/OPEN_ITEMS.md` (7 Oct 2026)

Jeff, 7 Oct: "can you make one central master open items/to-do list. It is
not smart to try and manage multiple lists across multiple conversations". The
rule:

1. **Every open item lives in `docs/OPEN_ITEMS.md`** — a bug found and not
   fixed, a decision waiting on Jeff, a planned feature, a check owed — and
   in no other list. A batch's "found, not changed" items are written there
   in the batch's own commit; the state doc's entry may name them, the list
   holds them.
2. **An item leaves the list in the commit that closes it.** The state doc's
   batch entry records the work; the list holds only what is open.
3. **Each item says what it waits on and where it came from** (its §, its
   date), with the recommendation where one is recorded. "As recorded" marks
   an item not re-read since it was written — read the code before acting on
   it (verify the repo, not the doc, above).
4. **The handoff points at the list** for everything past the next session's
   first steps; it keeps no list of its own.
5. **State §9 is frozen history** from 7 Oct 2026 — the list started from it
   and from the handoff's §5. CLAUDE.md's session start names the list.

Origin: by 7 Oct the open items stood in three places — state §9 (192
entries, struck and open together), the handoff's §5 (1,500 lines of session
preps back to the seventh session) and each batch entry's own "found"
paragraph — and one item could be closed in one place and open in another:
§0.169's record of the AI Score tab's missing deal id stood open beside
§0.187's record of the same bug, and "`currentUser` from the roster" stood
open six weeks after `77e119c` fixed it.

### Starting a new conversation

1. Upload this guide file first
2. Upload the specific file(s) related to the issue
3. Describe the bug or feature request

Claude should:
- **Always ask Jeff to upload the relevant files** rather than guessing at the code
- **Never ask Jeff to make manual edits** — always produce a complete updated file
- **Always view the file structure** before making changes to understand what exists
- **Deliver files for download** via the file output system
- When fixing bugs, search for the actual root cause rather than patching symptoms
- When adding features, follow the existing patterns exactly (sub-tab style, save handler pattern, etc.)
- When touching `ModalLayer.jsx`, be aware it is the single source of truth for all modal renders and import handlers
- When touching `useSettings.js`, never let users bleed into the settings save — always strip them
- When touching any Netlify function, always include `verifyAuth` and scope all DB queries to `orgId`


---

## 18b20. Identity Is A Value You Own, And Absence Is Never A Permission (hard rule)

Two defects this session were the same defect. Both were invisible for as long as
they existed, and both became reachable — not created — by a change elsewhere.

### 1. A primary key must never change

`users.id` held the Clerk userId, and an invited row carried a `pending_...`
placeholder that was **overwritten with the real Clerk id at acceptance**. So the
identity of a roster row changed at the exact moment that person started being
assigned work.

Worse: ownership columns across the CRM store the display NAME, and
`users-sync.mjs` refreshed that name from Clerk on every sync. An Admin pressing
"Sync from Clerk" renamed every row whose Clerk name differed by so much as a
middle initial — detaching every record those users owned, with no audit entry.
Their deals vanished from their own pipeline and the server refused their deletes
with a 403 that reads exactly like the gate working.

**The rule.** An identifier must be something the user cannot change and cannot
share. A display name is both. So:

- `users.id` is generated by us (`usr_<uuid>`), permanent, never reassigned.
- Clerk's id lives in `clerkUserId` — an attribute, like a phone number. Login
  providers get migrated and replaced; the database must not feel it.
- Uniqueness that scopes a tenant belongs on `(orgId, x)`, never on `x` alone.
  `users.email` carried a GLOBAL unique, so one address could exist in exactly
  one organization across every customer: the second org to invite a consultant
  was refused, and the message confirmed to them that the address existed
  somewhere else. A cross-tenant leak and a hard blocker from one keyword.
- Name sync is suspended while ownership is name-based. Drift is REPORTED
  (`nameDrift` in the sync response), never applied.

Ownership itself still keys on names. That migration is Phase 2+; until it lands,
**renaming a user detaches their records** and nothing in the code prevents it.

### 2. Absence must be an error or a refusal — never a permission

`bulkUpsert` encoded "Admin, skip the check" as `callerName === null`:

```js
// WRONG
if (callerName !== null && prior.owner && prior.owner !== callerName) { refuse }
```

But null is also what the caller lookup returns when it **cannot identify the
caller**. One value, two opposite meanings, and the permissive one won: an
unidentifiable caller skipped the branch and could overwrite every owned row in
the org.

Meanwhile `_ownership.mjs` asserted the opposite for the same input, and both
suites were green:

```
✔ a null callerName may edit everything            ← bulk-upsert.test.mjs
✔ policy — FAIL CLOSED when the caller has no resolvable name   ← ownership.test.mjs
```

Nothing compared them, because the rule lived in two files and neither knew the
other existed.

**This is §18b19 generalised.** That rule was written about `ownerColumn:
undefined` being read as "no restriction" by `if (ownerColumn)`. The shape is not
about that parameter. It is about **any** value feeding an authorization decision:

1. Never overload a falsy value to mean "trusted". Pass an explicit flag.
2. Default the flag to the SAFE direction. `canSeeAll = false` refuses Admins if a
   caller forgets it — visible and annoying. The other default authorizes
   everyone — silent and unbounded.
3. One policy function, imported by every path. `mayMutate()` is now called by
   both `assertOwnership` and `bulkUpsert`; they cannot disagree.
4. Distinguish "the OWNER is unknown" (unassigned → anyone may take it) from
   "the CALLER is unknown" (owns nothing → refused). Conflating them is how this
   happened.

### 3. A caller lookup is scoped to the org, always

`getCallerName` looked up by id with no `orgId` filter. Survivable only while a
person could belong to exactly one org — which was true *because* of the global
email unique. Removing that constraint made an unscoped lookup able to resolve a
name from a different tenant and authorize a write with it. `getCallerName` now
requires `orgId` and throws without it rather than running unscoped.

### 4. Assert the constructor, not the name

`uniqueIndex('users_org_email_uq')` and `index('users_org_email_uq')` differ by
one keyword. The second enforces nothing and keeps a name that says it does. In
`pg_indexes` they look identical until you read `indisunique`.

A test asserting the NAME appeared in the schema passed under both. It read like
coverage and checked nothing. **The mutation harness reported SURVIVED, which is
the only reason it was found** — and it was written by someone who had flagged
that exact trap in the migration an hour earlier.

Adding a test does not add a mutation. `scripts/mutate-import.mjs` carries its own
list; a new suite must be added to `SUITES` and given a mutation, or the count
keeps reading green while the guard is scenery.

---

## 18b21. A Centralised Gate Needs A Guard That Notices Its Absence (hard rule)

§18b19 put the ownership policy in one place. It did not, and could not, stop an
endpoint from ignoring that place and hand-rolling the check anyway — which is
what all six of them were still doing for nine of the eleven copies, for a full
session after the rule was written.

The registry test proved a *registered* column existed. Nothing proved an
endpoint *used the registry*. Those are different claims, and only the first one
had a test.

### 1. Guard the call site, not just the definition

Five source-level assertions now run in the default suite
(`tests/ownership-registry.test.mjs`). They read the six endpoint files as text
and fail if any of these reappears:

| Guard | Catches |
|---|---|
| no `!== callerName`, no `db.select({ owner:` | an endpoint re-rolling the comparison |
| every `ownerColumn:` starts `ownerColumnOf(` | a column named at the call site, unchecked against the schema |
| every `assertOwnership` result is `return`ed | **a gate computed and then discarded** |
| no `eq(users.id, userId)` | a display-name lookup keyed on the Clerk id |
| every `.from(users)` filters `users.orgId` | an unscoped cross-tenant resolve |

Source-level for the reason given throughout this file: the endpoints import
`db/index.js`, which is TypeScript, so importing them would strand these checks in
`test:int` — a suite that needs a database, is not in `npm test`, and had itself
been dead at import for a fortnight.

**The third guard is the one to keep.** `const forbidden = await assertOwnership(…)`
with no `if (forbidden) return forbidden;` beneath it reads as protection in
review, passes every other gate, and enforces nothing.

### 2. Comparing a name to an id is a defect class, not an incident

Three separate live instances were found in one pass, all of the same shape and
none caught by any gate:

- Two GET filters matched `users.id` against the Clerk id. After the identity
  split that resolves nothing, the rep's name fell to `null`, and the visibility
  predicate collapsed to *only unassigned records*. **Every rep lost sight of
  their own pipeline and their own leads.** Silent: the query succeeded and
  returned no row, so the surrounding `try/catch` never fired.
- `getRepUser()` matched a display name with no `orgId`. It returns an **email
  address** that deal names, ARR and stage changes are then sent to — so one
  tenant's pipeline activity could be delivered to another tenant's employee.
- `inserted.salesRep !== userId` — a name against a Clerk id, **never equal**, so
  the guard reading "don't notify the rep about a deal they created" had never
  suppressed a single email.

**Why the Phase 1 sweep missed all three:** it rewrote call sites of
`getCallerName`. These are *inline queries that duplicate it*. A textual sweep
finds callers; it cannot find code that reimplements the callee. **After any
sweep, search for the BEHAVIOUR, not the function name.**

### 3. Adding a suite to `SUITES` is a separate act from writing it

`tests/ownership-registry.test.mjs` existed for a session and was **absent from
`SUITES` in `scripts/mutate-import.mjs`**. Every guard in it — the registry, the
policy predicate, both fail-closed throws — carried every object-level
authorization decision in the app with **zero mutation coverage**. The count read
55/55 the whole time, because the one ownership mutation targeted `_bulk.mjs` and
was caught by a different suite.

This is §18b20's closing paragraph recurring three weeks later, in the file that
paragraph is about. The count is now 65/65, and **ten of those ten new mutations
cover guards that already existed** — that is not new coverage, it is coverage
that was being counted without being tested.

**Checklist when centralising anything:**

1. Move the logic.
2. Assert no caller re-rolls it — at the call site, in the default suite.
3. Assert the result is actually *used*, not merely computed.
4. Add the suite to `SUITES` and give each guard a mutation.
5. Confirm each mutation reports CAUGHT before believing any of it.

---

## 18b22. An Id Column Is Not An Identity — Assert The Space (hard rule)

Phase 2 moved ownership from display names onto `users.id`. Adding the columns
nearly recreated the defect it was removing.

**Three different `ownerId` columns already existed in this schema:**

| Column | Holds |
|---|---|
| `documents.ownerId` | a **Clerk** userId (`user_…`) — the schema comment says so |
| `savedReports.ownerId` | notNull, undocumented, unaudited |
| the six Tier 1 columns | our `usr_<uuid>` |

All three are `text`. A Clerk id compared against an app id is a valid expression
between two non-null strings that **can never be equal**, so it does not throw. It
silently refuses everything, or silently matches nothing, depending which side it
lands on.

`documents` and `savedReports` were recorded in §0.28 as *"already correct — leave
alone"* because they were id-first. That was true about the SHAPE and wrong about
the SPACE.

### The rule

**Where a value's identity space is not enforced by the type system, assert it at
the point of use, and make a wrong space refuse LOUDLY.**

```js
export const isAppUserId = (v) =>
    typeof v === 'string' && v.startsWith('usr_') && v.length > 4;
```

`mayMutate()` refuses and `console.warn`s on a wrong-space value. Quiet refusal is
indistinguishable from the gate working correctly, and gets debugged for an hour
at the wrong layer.

`tests/ownership-registry.test.mjs` carries a tripwire asserting `document` and
`savedReport` are NOT in the ownership registry. If either is ever brought under
this policy its column must be migrated to `users.id` first.

### Assert the OUTCOME THAT DIFFERS, not the outcome you expect

The first version of that test asserted:

```js
assert.equal(mayMutate({ ownerId: 'user_X', callerId: 'usr_Y' }), false);
```

**Deleting the guard SURVIVED it.** Two unequal strings return `false` whether the
guard exists or not. The behaviour only diverges when the two sides MATCH:

```
without the guard   'user_X' === 'user_X'  ->  TRUE, authorized
with it             wrong space            ->  refused
```

A test that passes for the same reason with and without the code under test is not
a test. Ask what would be DIFFERENT, and assert that.

### `undefined` and `null` are not the same absence

`bulkUpsert` read `prior.ownerId` from its own projection:

- `undefined` — the SELECT never returned the column
- `null` — the row is genuinely unowned

They resolved identically and the permissive one won, so a stale fixture
projecting the OLD key made **every owned row in every batch writable by anyone**.
It now throws when an `ownerColumn` was requested and the projection came back
without it. §18b20, inside the function §18b20 was written about.

### The display name rides with the owner (§0.104, 9 Sep — item 28)

Ownership keys on `ownerId`; the display-name column is "for rendering and
export only". True, and it produced a row that was owned by one person and
displayed as nobody's: a contact created without naming a rep was stamped
`ownerId` = the creator and `assignedRep` = null, so the rail's "Assigned
Rep" was blank, and a Manager — whose only scoping is a set of rep NAMES
(`isRepVisible`) — could not see a row the server had granted. Two columns
that mean the same thing must be written together or not at all:
`stampOwnerId` now fills the display name from the SAME roster row it took
the id from whenever the caller becomes owner by default. A supplied name is
still resolved and kept; an unresolvable caller stamps null for both. The
rows from before are filled by `db/backfill-owner-names.mjs` (dry run by
default, Jeff's hand), and the contact rail names the owner from the roster
or the caller's own profile until then. The check: a rep-created record in
the integration suite has BOTH columns equal to the rep; the harness has a
mutant that drops the name half.

---

## 18b23. A Guard Guards A SHAPE; A Score Needs A BASELINE (hard rule)

### 1. The harness cannot grade a red suite

`scripts/mutate-import.mjs` judges a mutation CAUGHT when the suite exits
non-zero. If the suite is ALREADY red, **every** mutation exits non-zero and the
harness prints a perfect score over code it never tested.

It reported **73/73 twice** while `tests/bulk-upsert.test.mjs` had three RED
tests — including all three security assertions about ownership on the bulk path.
The number meant to prove the guards worked was proving only that node exits 1.

The harness now runs the suites unmutated first and refuses to grade anything
otherwise:

```
Baseline: running the suites unmutated...
Baseline: green.
```

**Never trust a mutation score that did not print a green baseline.**

### 2. Guard the shape, not the instance you happened to find

Five source-level guards were written for the name-vs-id defects found in one
batch: `!== callerName`, a projected owner, a literal `ownerColumn:`,
`eq(users.id, userId)`, an unscoped users lookup.

A sixth instance of the SAME defect class then survived the harness:

```js
results.filter(l => !l.ownerId    || l.ownerId    === callerId)   // correct
results.filter(l => !l.assignedTo || l.assignedTo === callerId)   // SURVIVED
```

A display name compared against a `usr_<uuid>`. Every guard was written against
the instances already discovered, and none described the CLASS. The sixth guard
does: **anything compared against `callerId` must end in `.ownerId`.**

Note also why the write-path policy did not save it — visibility filters do their
comparison in the endpoint and never reach `mayMutate()`. **Reads need their own
guards.** A policy function protects only the callers that call it.

### 3. The harness's own death must not leave a mutant on disk (§0.102, 9 Sep)

Twice (§0.96, §0.100) the harness died mid-mutant — the second time
`writeFileSync` threw `UNKNOWN errno -4094`, a transient Windows file lock —
and left a mutated source file on disk. `git status` at the next step caught
it both times; nothing else would have, and a mutant that reaches a commit is
a bug shipped by the tool meant to prove bugs are caught. The loop had been
write-mutant / run / write-original: three statements with nothing between a
throw and a dirty tree.

Now every mutant goes through `scripts/_mutant.mjs`: the original is
registered BEFORE the mutant write, restored in a `finally`, and restored
again by a process-level hook on exit, on SIGINT/SIGTERM/SIGHUP and on an
uncaught exception — so `process.exit()` from inside a run, which skips every
`finally`, still restores (`tests/mutant-restore.test.mjs` proves it with a
child process). A restore that fails stays registered for the hook and is
rethrown, because a harness that keeps grading over a stuck mutant misgrades
every mutant after it. The rules:

- **A tool that edits the tree registers its undo before its edit**, not after
  the thing it wanted to do — the crash comes between.
- **The harness has no `writeFileSync` of its own** (a source scan in the
  suite); a new harness or a new mutation loop uses `withMutant`.
- **`git status` after every harness run stays** — the hook is a second line,
  not a reason to stop looking.
- **A write waits out a moment's lock** (§0.198, 12 Oct; Jeff: "Yes, retry a
  few seconds"): every write `_mutant.mjs` makes — the mutant, the `finally`'s
  restore, the exit hook's — goes through `writeWithRetry`, 250 ms between
  tries, 20 tries, for the errors Windows gives a held file (`UNKNOWN` errno
  -4094, `EBUSY`, `EPERM`, `EACCES`). Two full runs (2,211 entries) died at
  entries 295 and 1025 when the exit hook's one instant retry met the same
  lock. Any other error, and a lock that outlasts the tries, stops the run as
  before.

### 4. A batch is deferred; a push to dev runs the scope; a ship runs every entry (§0.212, 27 Oct 2026; §0.230, 4 Nov 2026)

Jeff, 27 Oct: "each batch gets the stale check, its own entries, every older entry on the files it changed and every entry caught by a test file it edited; the full run before each prod ship". The full run had grown to about four hours (3,273
entries on 27 Oct, one full run per commit). A batch changes how a mutant is
graded through what it changed: its own entries, the files it changed and the
tests it edited — and, through a test it did not edit, a file that test reaches,
a fixture it reads, or the SUITES list. The scope runs the first three; the rest
wait for the full run.

**Since §0.254 (16 Nov 2026):** every mutant — the scoped run's and the full run's — is graded by its likely tests first, the rest of SUITES only if they pass; the verdict is the full suites' as before (§18b129).

**Since 4 Nov 2026, standing** (Jeff: "Do not run the full harness after each change", "I said do not run the full harness until we are committing to dev", "Before each push to dev", "Prove them by hand"; then, on the recommendation, "apply your recommendation to the project rules", "keep in mind this product is still in dev", "then we run the full harness before committing to production"): no harness run is started while a batch is built or committed — every batch is a deferred one (below), the scoped run waits for the next push to dev, and the full run for the next ship. Why: a batch's scoped run had grown to hours (2,706 entries projected at about 5 h, 4 Nov) and stalled the work; the product is in dev, with dev between every batch and prod. What it costs, named: an older mutant made to survive by a batch's edit to a test (a lowered floor, a loosened pin) is found at the push, not at the commit — so a batch names each test it weakened in its state section, and the push's survivors trace to it.

- **The scoped run — before each push to dev**, over every batch since the last green scope (`--base` that commit): `node scripts/mutate-scope.mjs` — from a copy of
  the repo when `netlify dev` is up in the repo (its HMR chases the rewrites), with
  `--git <repo>` for git's answers. It parses every entry's anchor first (none may be
  missing, and every one — the batch's own and every older one — must be its file's only
  match, or NOT UNIQUE stops it: the harness mutates the first match, and §0.252 wrote an
  older entry's anchor into a comment above its line, so that mutant graded the comment,
  SURVIVED — §0.255), then, after a green baseline, runs the batch's own entries (new, or changed in
  any part — name, file, anchor or mutant — since the base, `--base`, HEAD by
  default), every entry on a file it changed (one it added, untracked, too), and every
  entry on a file a SUITES test it edited reads, imports or runs (scripts/_scope.mjs;
  tests/mutate-scope.test.mjs runs the rules — in SUITES, the scoped harness's 28
  entries break them):
  - what the test imports, down their imports — a static import, a bare one or a
    re-export where it begins a line, and a dynamic one with a plain string
    anywhere (only a relative one names a repo file); a static or bare import
    written mid-line (a one-line string, a harness anchor) is none, while a dynamic
    one, or one beginning a line of a multi-line template, still counts — it only
    widens the scope;
  - every path its quoted runs name — each run on one line, a template up to its
    first `${`, read from every quote, so a stray one hides none; a literal whole
    and by its words (a command line names its script); from the repo root, from
    the file's folder when it begins with a dot (`./`, `../`), or a bare function
    name (`netlify/functions/<name>.mjs`, or the name itself there), by its exact
    name;
  - the paths a helper it imports from tests/ names;
  - what it reads as text is not followed down its imports — unless the test or a
    helper imports child_process: a script it names may be what it runs, so that
    script's imports are followed too.
  Its summary line and its own exit code are the result, as the full run's are.
- **Before each prod ship:** the full run, `node scripts/mutate-import.mjs`, every
  entry, on the tree that ships.
- **A deferred scope** — every batch since 4 Nov 2026 (Jeff, 2 Nov 2026: "not run the 3+ hour harness check until
  we are done with our work"; "Commit each, harness last"; standing since 4 Nov, above). A deferred batch still runs the stale
  check over every entry (`node scripts/mutate-scope.mjs --list` — an anchor its
  edits moved would stop the final run some 80 minutes in) and proves each of its own
  new and repointed entries caught by hand (only those mutants, in the harness copy, after a green baseline — never a scoped run), names each test it weakened; it is committed with "harness deferred" in its commit
  message and its state section. The scoped run may go in the background in the harness copy while the next batch is built — it holds no commit. Nothing is pushed until one scoped run, `--base` the
  last commit whose scope printed green (so every deferred batch is in its scope),
  prints `Baseline: green.` and exits 0; the deferred marks then name that run. A
  survivor it finds is fixed in a commit of its own, before the push.
- **What a scoped run does not see** — an older entry on a file the batch did not
  change, caught only by a test it did not edit, made to survive through what that
  test reaches: a file or fixture the batch changed (a change to a file F imports can
  hide F's mutant), a suite taken out of SUITES, a path built at run time, a
  package — waits for the full run before the ship: dev, never prod, carries it for
  the days between.
- **What the static read does not see** — a path a test builds at run time (a folder
  it walks, a list it reads from git or a file). Traced on 27 Oct (each SUITES test run
  alone, every file its processes read, list or load), 48 of the 152 suites read files
  the static read misses — 36 of them 50 or more, the whole-tree scans (OPEN_ITEMS §6
  names them). A batch that edits one of them runs a scope short of the rule, and
  the full run before the ship grades the rest; step B's five edited suites read none
  it misses. A suite a batch ADDS is graded by its static read too, and what it
  reaches beyond that keeps its last grade: a suite added to SUITES can only turn a
  run red, never green, so no grade it reaches can fall (§0.212's resize close added
  a 49th such suite, tests/resize-targets.test.mjs, a walk of src — 211 files the
  static read misses; §0.213 a 50th, tests/rounded-scrollers.test.mjs, a walk of src
  and index.css — about 203 files it misses).

*(The reading rules' origin: step B's first scope, 923 entries, read a test's paths
in one regex pass over its quotes, which paired a stray quote — an apostrophe in a
"…" string, a template's `${…}` — with the next and swallowed the paths between;
it read a command line whole and followed no subprocess's script. It missed 21
files the edited suites read — 13 of the 15 function files link-ids.test.mjs
reads among them (it found none of the 15 through that suite; users.mjs and
backup.mjs it reached through two others) — and the 537 entries on the 20 of
them the batch had not changed;
and the tool's own suite was outside SUITES (§18b20). Both found by the
step's docs check and fixed the same day; read so, step B's scope is 1,488
(state §0.212; 1,506 with its resize close).)*

---

## 18b24. A Vocabulary Is A Schema (hard rule)

Every rule from §18b20 through §18b23 is about two things that are not the same
being compared as though they were: a Clerk id and an app id, `undefined` and
`null`, a display name and a user id, a red suite and a caught mutation. This one
is the same defect in a **string enum**, and it had eight instances at once.

### 1. Count the lists before adding one

Five roles. Eight enumerations of them, no two identical:

| Where | Set |
|---|---|
| `auth.mjs` (the only enforced one) | `Admin · Manager · User · ReadOnly · Technician` |
| `user-role.mjs` `VALID_ROLES` | the same five, separately maintained |
| Clerk org membership → `users-sync:105` | `admin · member` |
| `UsersDetail` `RolePill` colour map | `Admin · Sales Manager · Sales Rep · CS · Finance` |
| `UsersDetail` invite seeds | `Sales Rep` |
| `UserModal` `<option>`s | four — **no Technician** |
| `UserProfilePage` `permMap` | four — no Technician |
| `schema.ts` comment | four |

Only the first was enforced. The colour map keyed on labels this app never
stores, so four roles rendered as the same grey badge. `permMap` fell back to the
rep row for a Technician, describing write access they do not have.

**One frozen list, exported, imported by every writer and every renderer.** A
copy that agrees today is edited by someone else tomorrow — the same argument
§18b19 makes for the ownership registry, and `VALID_ROLES` was already a live
counter-example when that rule was written.

### 2. A gate that DENIES named values permits everything you did not name

```js
// WRONG -- a blocklist
if (isReadOnly(role))   return forbidden;
if (isTechnician(role)) return forbidden;
return null;                                  // 'readonly' lands here. So does 'Sales Rep'.

// RIGHT -- an allowlist
if (WRITE_ROLES.includes(role)) return null;
return forbidden;                             // and say WHICH value, in the log
```

This is §18b20.2 ("absence must be an error or a refusal — never a permission")
applied to a string rather than to `null`. The failure is quieter here, because a
role string is never absent — it is merely *unrecognised*, which reads like a
value and behaves like a wildcard.

The invite screen was seeding its rows with `'Sales Rep'` — the display LABEL for
`'User'` — and `users.mjs` wrote it straight into Clerk `publicMetadata`. So the
wildcard was not hypothetical: it was being minted by the UI, on the default path,
and §0PP-e had already recorded this exact `'Sales Rep'` vs `'User'` mismatch as
fixed once.

### 3. A `<select>` with an unmatched value is an input, not a display bug

§16 has said since well before this batch that *a `<select>` with an unmatched
value silently shows the first option*. It was true, it was written down, and it
shipped anyway — in three places — because the rule had no guard.

The reason it is not cosmetic: the first option in every one of these lists is
**Admin**. A user stored as `member` therefore presented as an Admin, and the
control was live, so opening the dropdown and clicking what looked like the
current value submitted a real role change. The display bug and the escalation
are the same line of code.

**Render an unmatched value as itself, disabled.** Never let the browser choose a
value on the user's behalf, and never translate a value you do not recognise —
showing the raw `member` string is what makes the drift findable.

**Its guard, since §0.320** (2 Dec 2026; Jeff: "Grey them out"): tests/held-options.test.mjs — every held option the app draws, disabled, and the ones built as data run (§18b153).

### 4. Two fields answering one question: the column wins

`users.role` (the column) and `profile.userType` (a copy inside the jsonb blob)
both travelled to the client on every response. `flatten()` spread the blob LAST,
so the copy silently won — and **nothing ever updated the copy**: not a role
change, not a Clerk sync. It was frozen at row creation.

The entire Users UI read the frozen copy: badges, both seat counters, the profile
header, the permissions summary, the role select. That is the whole of §0.40's
symptom, and it was a spread order.

**Where two fields hold one fact, the response must resolve them, and the
authoritative one must be last in the object literal.** Better still, do not ship
both — but if an alias must stay for compatibility, make it an alias in code
rather than a second stored value that can disagree.

### 5. What was NOT true

Recorded because a session spent effort on it. §0.40 hypothesised that
`canSeeAll()` being case-sensitive meant *a user the UI calls an admin has rep
access*. `canSeeAll` **is** case-sensitive — but it reads Clerk
`publicMetadata.role`, and nothing wrote `admin`/`member` to Clerk; the sync wrote
them to the **mirror** only. The badge and the authorization were reading
different fields from different stores, which is why they disagreed.

§0.40 labelled itself unverified and was right to. The lesson is not that the note
was wrong — it is that **"these two disagree" almost never means one of them is
miscomparing; it usually means they are not the same field.** Find the two
sources before theorising about the comparison.

---

## 18b25. An Integration Suite Owns Its Org Namespace (hard rule)

The integration files run as CONCURRENT processes against ONE shared test
database (`node --test` spawns one process per file). Any suite that writes
to a table with a uniqueness constraint spanning org-scoped values —
`users_org_clerk_uq` is the live example — must therefore use org ids no
other suite touches (`itest_leads_A`, not the communal `itest_org_A`).

How this was learned: the leads suite began seeding a roster row for
`(itest_org_A, u_itest_org_A)` — the same pair the accounts suite re-seeds
in a per-test hook. Result, nondeterministically interleaved: accounts'
hooks died on duplicate-key for all nine of its tests, and org A's caller
resolved to whichever suite's row was standing when the 30s caller cache
first filled — so the leads rep tests failed on "a rep must receive their
own lead" with no error anywhere near the actual cause.

### Rules

- **One org-id prefix per suite file** (`itest_<entity>_A/B`). A suite that
  starts seeding `users` (or any other constrained shared table) takes its
  own prefix at the same moment.
- **Seed roster rows in `before()`, then call `invalidateRoster()`** — the
  caller cache stored a MISS as `{id: null}` for 30s until §0.295, so a
  resolution racing the seed left the caller owning nothing for the rest of
  the run, failing closed with no error (§0.41 grew the invalidation for
  production); a name or an id kept from before still needs it.
- **Exact-count assertions on "sees nothing" tests must state their premise
  in a comment** (the leads null-caller test asserts zero rows and says why
  every org-B row is unassigned by construction). An unstated premise is the
  next suite's mystery failure.
- Cross-file collisions present as HOOK failures in the OTHER suite —
  duplicate keys in a file you did not edit after adding seeding to one you
  did is this rule being violated, not that suite's bug.
- **Namespaces isolate suites WITHIN a run, never runs from each other**
  (1 Sep): a dev push and a master fast-forward seconds apart ran the CI
  integration job CONCURRENTLY against the one shared test database — each
  run's cleanup deleted the other's seeds and the identical `(org,
  clerkUserId)` pairs collided, on a docs-only diff whose code had been
  green an hour earlier when the runs happened to be sequential. Fixed
  structurally, not by re-namespacing: the integration job carries a
  repo-wide `concurrency` group (`integration-shared-test-db`,
  `cancel-in-progress: false`) in `.github/workflows/test.yml`, so
  concurrent runs QUEUE. Recognition rule: an integration-only CI failure
  on a docs-only commit, seconds after another push, is this — check the
  two jobs' start times before reading a single test.

## 18b26. A Date Is Read The Way It Was Written (hard rule)

`dateLocal.js` settled the WRITE side: a wall-calendar day is formatted from
local fields, never via `toISOString`. This is the READ side, and it is the
same distinction. **A `yyyy-mm-dd` string is a day and is read at LOCAL noon; a
string carrying a time is an instant and is read as-is.** Mixing the two fails
silently in both directions: `new Date('2026-09-01')` is UTC midnight and
renders as the previous evening across the Americas (TaskItem's `Due:`), and
`createdAt + 'T12:00:00'` is an Invalid Date whose every derived age is NaN
(LeadsTab's "NaNyr", the deal timeline's sort). Both were live in §0.60.

- Read a date field through `parseLocalDate()`. It returns null, never an
  Invalid Date — branch on it. Do not write `new Date(x + 'T12:00:00')` in new
  code: it is correct only while `x` is guaranteed date-only, and the ~140
  existing sites have that guarantee from the schema, not from the code.
- A fallback chain must not mix kinds. `t.dueDate || t.createdAt` hands an
  instant to a day-reader. Check the schema for every name in the chain:
  `completedAt` was not a tasks column; `changedAt` was never written by
  anything.
- Anything entering a date-only column from OUTSIDE an `<input type="date">` —
  a CSV cell, a pasted value, an API body — goes through `toLocalDay()` first.
  `varchar(20)` accepts `9/15/2026` as readily as `2026-09-15`, and nothing
  on the server validates the shape.
- Count before you queue. "~20 other call sites" was an estimate written into
  a queue item; the audit found ~140. A grep costs nothing, and the number
  decides whether the item is a sweep or a rule.
- A triage list lives in the state doc or a test, never only in the handoff.
  The isoLocal batch's 24-site list was written into a handoff that the next
  session overwrote; the two sites it named as worst stayed live for the
  weeks nobody could see the list.
- A bug is live only in a component that is MOUNTED. Before recording a fix
  as live, grep for `<Name` somewhere other than the component's own file.
  `TaskItem` was fixed as live in §0.60 and renders nowhere; ten components
  imported by App.jsx are in that state, and it was the bundle hash — unchanged
  across an edit to two of them — that said so, not a reading of the code.
- When a fix names a value, grep the FILE for every other reader of that
  value before calling it fixed. §0.62's batch 1 repaired the timeline sort
  at the bottom of the builder and left the `fmtDate` helper twenty lines
  above it still appending noon to the same `dueDate || createdAt` chain;
  Jeff's screenshot showed the timeline sorted and the label beside it
  reading "Invalid Date". The defect follows the value, not the line that
  was reported — a fallback chain has as many readers as the file gives it,
  and each one is a separate bug until it has been checked.
- A written-out date must carry a four-digit year before it may reach
  `new Date(s)`. The engine fills a missing year as 2001: "Sept 15" and
  "9/15" are both 2001-09-15, and both look like dates. `toLocalDay` gates
  its fallback on a four-digit run and decodes the two-digit US shape by hand
  (0.64). A refusal that fires on null cannot catch a confident wrong answer;
  probe the parser with the cells a real file would carry before trusting it.

## 18b27. A Session Is Signed In Only When Clerk Says So (hard rule)

Clerk can authenticate a user and still not admit the session. "Require
multi-factor authentication" (or a required organization choice) parks the
sign-in as status `pending` with a task to finish. Pending is signed OUT:
Clerk's helpers say so (`treatPendingAsSignedOut`), the v2 token says so
(`sts: "pending"`), the docs say so. The app said otherwise on both sides
(0.65, observed as Karen: Require on, "loaded straight through", the
opportunities endpoint 200).

- Client: gate on `useAuth().isSignedIn`, never on `useUser().user`.
  `useUser` returns the user object regardless of session status; only
  `useAuth` runs `resolveAuthState`, where pending becomes `isSignedIn:
  false`. App.jsx derives the user it trusts from `isSignedIn`, so every
  consumer sees a pending session as signed out, and `<SignIn />` stays
  mounted so Clerk renders the task inside it.
- Server: read `sts`. `verifyToken` checks signature, expiry and authorized
  party and nothing else. `pendingSessionRefusal(payload)` runs before the
  user lookup and before the cache, and the gate is "active or nothing" — an
  unrecognised status does not pass by being unrecognised (18b20). A token
  with no `sts` claim is v1 and passes; absence is not pending.
- A security surface may only state what the code enforces. The MFA panel
  told admins that Require in Clerk "locks down sign-in" while the app
  ignored pending: true of Clerk, false of the app. Copy about enforcement is
  a claim about code and is verified like one — toggle on, fresh sign-in,
  read `session.status` and the API's answer.
## 18b28. A Dialog That Asks Is The App's Own (hard rule)

Origin (2 Sep 2026, state §0.79): Jeff's screenshot of the deployed dev
site — a grey system box titled "accelerep.netlify.app says" asking for a
coaching note — and his words, "we need to make this the same look and
feel as the rest of the app". Seven `window.confirm()` and two
`window.prompt()` calls were still live: the saved-report delete, both
document deletes, the quoting discard/archive confirms, Rename role, Add
coaching note. The app had owned a confirmation modal for months.

- Never `window.confirm`, `window.prompt`, or their bare forms. A decision
  goes through `showConfirm(message, onConfirm, danger)`, from the app
  context (`useApp()`): it renders in ModalLayer, closes on Escape and
  counts as an open modal for the keyboard shortcuts. A value is asked for
  where it is used (the house prompt, which nothing called, went in §0.404;
  Jeff, Q42 A).
- The pattern for a new dialog: state in `useModalState.js`, the opener in
  App.jsx beside `showConfirm`, the render in ModalLayer at module scope,
  the state name added to the Escape handler, the modal-open guard, and the
  shortcut deps — all four places, or the dialog works and the keyboard
  does not.
- `tests/house-dialogs.test.mjs` sweeps every file under `src/` for
  `confirm(` / `prompt(` and fails the build on one. Comments count — say
  "prompt dialog", not "prompt()".
- A callback-style API changes control flow: `if (!confirm(...)) return;
  doIt();` becomes `showConfirm(..., () => doIt());` — anything after the
  old `return` moves inside the callback, and an `async` handler becomes an
  async callback. The one `alert` left (security/shared.jsx DropdownOption `blocked`, which no caller passes; a failed report delete until then) is a
  notice, not a decision; replace it when that code is next touched.
- A confirm's button names its own action (state §0.272). `showConfirm`'s
  danger default draws **Delete** — right only for a delete. A danger
  confirm that is not one (a Void, a Rotate, a Remove, a Deactivate, a
  Discard) passes its fourth argument, `{ confirm: 'Void invoice' }`.
  Its button stays red — a danger confirm's colour, whatever it names
  (Jeff, 19 Nov: "Keep red").
  THE GUARD (tests/house-dialogs.test.mjs) parses every call: a danger
  confirm whose message does not start "Delete" or "Permanently delete"
  and names no confirm label fails the build.


## 18b29. A JSX Name Is A Reference (hard rule)

Origin (3 Sep 2026, state §0.89): reading `ConnectedAppsDetail.jsx` for
handoff item 24 found `<SlackConfigModal .../>` rendered on the
"Configure Slack" path with no import and no declaration anywhere in
`src/`. Commit `5772f63` (11 May 2026, "tab fixes in settings") had
deleted the component from SettingsTab.jsx in a cleanup while the panel
kept rendering it. Babel validated the file, `vite build` bundled it
(esbuild emits an unbound JSX name as a global read), and `check:tdz`
reported "No render-time TDZ issues in 147 file(s)" — its undefined-reference
walk counted `Identifier` nodes, and a JSX element name is a
`JSXIdentifier`. Every "Configure Slack" click threw `SlackConfigModal is
not defined` into the Settings error boundary for four months on prod, so no
org could enter the webhook that `send-slack.mjs` and five pipeline alerts
read. The check written to find the class found exactly one in the tree.

- **A capitalised JSX element name is a read of that binding.** Every
  `<Name/>` (and the root of `<A.B/>`) must be an import, a module-scope
  declaration, a parameter, or a local. `check:tdz` now has pass (c): a
  name bound nowhere in the file fails the gate as `<file> reads "Name"`,
  and its per-component scope walk reports a name bound elsewhere in the
  file as `<Component> reads "Name"` — the stranded-closure shape of 18b0.
- **Deleting a component means grepping for `<Name` across `src/`
  first.** 18b26 asks for that grep before writing "live"; this is its
  mirror. A definition with no use is dead code; a use with no definition is
  a crash that no build reports.
- **A gate is proven by a fixture that fails it** (18b11).
  `tests/fixtures/scanners/tdz-undefined-jsx.jsx` carries both sites (inside
  a top-level component, and a module-level expression no component loop
  visits); `tdz-clean.jsx` carries every legitimate binding form — an
  import, a module declaration, a prop parameter, a destructured local,
  `<React.Fragment>`, and a default-exported function declaration rendered
  by a sibling export, which the gate had never collected as module scope
  either (46 such declarations in `src/`).
- **The shape of the blind spot:** a scanner that walks one node type and
  treats every other as inert. A gate's header names the node types it
  reads; when a bug "cannot be there because the gate would have caught
  it", read the gate before believing it — the gate's own fixture suite
  (`tests/scanners.test.mjs`) exists because three of the four had a
  false-negative class found only by a bug reaching production.

## 18b30. A URL The Client Hands The Server Is A Destination — Pin It (hard rule)

**Since §0.345:** an address the server posts to on a customer's behalf is checked by one rule, at a save and before every send, and posted by one sender that dials only what it checked — guide §18b175. Since §0.346 a rule's webhook too — §18b176; since §0.347 a webhook subscription — §18b177.

Origin (7 Sep 2026, state §0.92, handoff item 25): `send-slack.mjs`'s handler
POSTed a test message to any `webhookUrl` in the request body behind
`verifyAuth` alone. No role gate, no host check — any signed-in member of any
org could make the server POST to any URL on the internet, or to whatever sat
beside the function. The same module's `sendSlack()` posted to whatever it
was handed, so the webhook an Admin saved — never validated on save — was hit
on every pipeline alert whatever host it named. The audit-stream endpoint
built five days earlier (§0.87) had refused http, credentials and private
hosts, and was Admin-only; the older endpoint beside it had neither. Listed
while reading for §0.89; seen live the day Jeff's own test went out.

- **A server that fetches a URL a client supplied — in the body, or from a
  setting a client saved — is a proxy.** Gate the role, and validate the
  destination at the ONE place that sends, failing closed (throw; the caller
  that swallows it logs and skips). Validating only at the handler leaves the
  stored path open; validating only on save leaves the typed path open.
  Validate on save AS WELL, so the UI can never say "Live" over a destination
  the sender will refuse.
- **When the provider has one URL shape, that shape is the allowlist.** A
  Slack Incoming Webhook is `https://hooks.slack.com/services/…` and nothing
  else: exact host (not a suffix — `hooks.slack.com.evil.example` ends with
  it), a path prefix, no credentials, no port. When there is no shape (a
  customer's own receiver), the floor is https, no credentials, no literal
  private host (`_auditPayload.mjs`'s `isPrivateHost`).
- **The validator is a pure module; the endpoint is thin over it.**
  `_slackWebhook.mjs` beside `_auditPayload.mjs`: reachable by `node --test`
  with no database, mutated in the harness (host, scheme, path), scanned into
  its three call sites.
- **A refusal test asserts the absence of the side effect, not the status
  code.** 403 and 400 prove the gate ran; "nothing fetched" proves nothing
  left the server. The integration suite mocks `globalThis.fetch`, records
  every call, and asserts zero on every refusal and exactly one on the send.
- **The Neon HTTP driver goes through `fetch` too — to the regional
  `api.<region>….neon.tech/sql` host, not the connection string's endpoint
  host.** A test that mocks `fetch` must pass the database through by that
  suffix, or the schema guard fails with "Could not read the test database
  schema" and the real cause (`we.json is not a function`) is three layers
  down. Recorded so the next mock does not rediscover it.
- **Reachability is not authorization.** `integration-requests` gated on the
  write roles because "any member can ask"; the only panel that asks lives
  under Settings, which `App.jsx` renders for Admins alone. An endpoint's gate
  matches the narrowest UI that reaches it, or a role the UI never offers can
  act by direct POST.

## 18b31. A Shared Database Does Not Say Which Site Wrote The Row (hard rule)

Origin (8 Sep 2026, state §0.93): a fix to how an inbound email's body is
stored was deployed to dev, verified by Netlify's deploy record, and
exercised by seven real emails over a day — every one stored flat, exactly
as before. Three diagnostics went out chasing the function; none printed.
The fourth wrote its diagnostic onto the row itself, and the row came back
without it: the row had been written by a function that could not have
been dev's. Resend's single webhook pointed at prod. Prod and dev share
one Neon `main`, the dropbox secret was the same on both sites, and the
roster row was in the shared table — so prod's old function accepted the
address, matched the contact and wrote the row, and dev's screen showed
it. Seven observations, a whole day, and the code under test had never
run once.

- **A row in the shared database proves a row was written, not who wrote
  it.** Before verifying any function on dev through data that an external
  system delivers — an email webhook, a payment callback, a calendar push,
  a cron the provider runs — read the provider's configured target FIRST
  and say which site it names. If it names prod, dev's function is a
  bystander, whatever the deploy record says.
- **A deploy record proves the code is deployed, not that it is invoked.**
  Netlify's "rebuilt at 18:39:14" answered the question that was asked and
  not the one that mattered. The question that matters is "what invoked
  the function that wrote this row" — and a webhook has exactly one target.
- **Make the write say which deployment made it, when two can.** The
  diagnostic that finally worked wrote a marker into the row; its ABSENCE
  was the finding. Anything two deployments can both write should carry
  something only one of them would write — or the shared database will
  keep answering "yes" to both.
- **Silence in a log is not evidence until the log is known to speak.**
  Two diagnostics stayed on `console.log` while the function's log page
  showed request rows and nothing else; whether Netlify surfaces this
  function's console output was never established, and the silence was
  read as "not fetched" when it meant "not invoked". Put the diagnostic
  where it can be READ BACK (a row, a response body) before drawing
  conclusions from where it might not appear.
- **Shared secrets widen the blast radius of a shared database.** The same
  `BCC_SECRET` on both sites let prod validate dev's addresses. That is by
  design today (one product, two deployments) and is exactly why the
  target check above is a rule and not a habit.

## 18b32. An Error Is Shown Where The User Is Looking (hard rule)

Origin (8 Sep 2026, state §0.92): the Configure Slack modal's Save went
through the panel's handler, which on a refused PUT restored its snapshot
and wrote the reason into the panel's error banner — rendered at the top of
Connected apps, behind the modal that was still open. Jeff's screenshot: the
dialog with his typed URL, and a red banner above the Integrations heading,
saying the settings were not saved. The modal's own message box served only
Send test message. Both paths were "handled"; one was handled where nobody
was looking. The gate itself had worked — the card behind the dialog still
read Connected with the real webhook — and §0.92's own text had said "the
modal already shows `data.error`", which was true of the test button alone.

The rule: **a refusal is rendered in the surface that asked.** A dialog that
submits shows its own outcome under the control that submitted, before
anything behind it may say a word. Concretely:

- A modal's Save handler owns the error path: `try { await onSave(...) }
  catch (e) { setMsg(...) }`. The host's `onSave` restores whatever
  optimistic state it applied and RETHROWS — it does not both swallow and
  banner, because the banner is behind the dialog.
- One message slot per dialog, cleared when the next action starts. A test
  message and a save refusal are the same kind of thing to the reader: the
  outcome of the button they just pressed.
- A card's action reports on the card; a row's on the row (state §0.94: a
  Request refused on the last catalogue row had put its reason a screen and
  a half up, at the top of the page). A page-level banner is for the one
  failure with no surface of its own — the panel's own load, when nothing
  else is on screen to say it.
- A failed fetch is reported as a failed fetch. "Not available on this site"
  and "Not connected" are claims about the world; a 500 or a 401 supports
  neither (§18b7). Keep the error on the state and let the card say "could
  not be loaded — <reason>".
- The message names what to do, not only what went wrong. "Webhook URL is
  not a valid URL." is `new URL()` talking; "must start with https://" is
  the app talking. Where the parser's message is the only one available,
  check the obvious omission (a scheme, a host) first and say it.

The check, whenever a dialog gets a submit path: refuse it on purpose (a bad
value, a non-Admin session) and look at the screen with the dialog still
open. If the reason is anywhere but inside the dialog, it is not shown.
"Deploy-verified" for a refusal means the status code; "observed" means a
person read the reason where they were looking.

## 18b33. A Helper's Body Reads Only Its Own Parameters — And A Function File Has No Scanner (hard rule)

Origin (8 Sep 2026, state §0.95): `bf4a3c5` (7 Apr 2026) renamed the
parameter of two module-scope helpers in `pipeline-alerts.mjs` from
`profile` to `resolvedProfile` and left both bodies reading `profile`. The
name still existed in the file — `const profile` inside the handler's deal
loop — so the eye found it, esbuild bundled it, `function-imports.test.mjs`
imported it, and Netlify ran it: a ReferenceError on the first deal, a 500
from the outer catch, every hour, on every site, for five months. Nothing
told anyone that the alerts had stopped; the previous handoff had noted only
that "the five pipeline alerts have not fired against dev's webhook".

The rule:

- **A rename is applied to the body.** When a parameter or binding is
  renamed, grep the body for the OLD name before the commit. A hit that
  resolves to some OTHER binding in the file is the dangerous one — it
  parses, it bundles, and it throws only when called.
- **A lowercase helper in `netlify/functions` WAS outside every scanner —
  since §0.107 (9 Sep) it is not.** `check-tdz`'s undefined pass inspects
  Capitalised components under `src/`; its whole-file pass is JSX. Now
  `npm run check:fnscope` (`scripts/check-fnscope.mjs` over
  `scripts/fnscope.mjs`, a proper lexical-scope walk) reports every
  identifier a file under `netlify/functions/` or `db/` reads without a
  binding in any enclosing scope — imports, params, destructuring and its
  defaults, hoisted `var` and function declarations, block `let/const/class`,
  catch and for-loop heads, class names, `arguments`, a function's own name
  — unless a standard Node/ES global names it. Run against `bf4a3c5` it
  flags `profile` in both helpers of `pipeline-alerts.mjs`, both of
  `digest.mjs`, and the manager loop's `resolvedProfile` — every line of
  §0.95 and §0.101, on the day. It is in the verification chain and it gates
  a commit like the others; the one false-positive class found on the live
  tree (a re-export with a source) is handled and pinned in its suite. A pure
  helper in a function file STILL gets a unit test that RUNS it: lift it out of the source with a regex and `new
  Function` (the pattern in `tests/pipeline-alerts.test.mjs`) when the
  module's imports make importing it impossible, or move it to a `_name.mjs`
  sidecar (`_slackWebhook.mjs`, `_inboundText.mjs`) so a test imports it
  plain.
- **A scheduled job needs a heartbeat that someone reads.** The 500s were
  visible in Netlify's function log and nowhere else. Done the same day
  (state §0.98): every scheduled handler is `withHeartbeat('<job>', run)`
  (`_heartbeat.mjs`), the row is site-wide by design (`job_heartbeats`,
  exempt from the org-scoping scan with the reason beside it), and the
  Settings health tile carries a "Scheduled jobs running" check whose label
  names the job that is not. A NEW scheduled function is not done until it
  is wrapped and listed in `SCHEDULED_JOBS` (`src/utils/jobHealth.js`) —
  the unit test that pins the four against netlify.toml will say so.
- **One site runs the jobs (§0.103, 9 Sep — item 36).** Dev and prod share
  one database, so with both sites running every scheduled job every digest,
  every task reminder and the lead-scoring batch ran twice — one per site —
  and each digest email would have gone out twice. (The five hourly pipeline
  signals happen not to: `wasRecentlyAlerted` reads `recommendation_log` for
  the same org, rep, deal and signal within seven days, so the second site's
  run finds the first's record — the first hourly alert ever, 13:00 UTC 9 Sep,
  posted once with both sites running. That is a per-signal accident, not a
  design; nothing else has such a record.) The wrapper is the one gate: a job runs
  only where `JOBS_ENABLED` is exactly `"true"` in that site's Netlify env
  (`jobsEnabled(env)` in `jobHealth.js`); anywhere else the handler is not
  called, nothing is stamped, and the run answers 200 `{ skipped: true }`.
  `job-status` carries `enabled`, and the tile reads "Scheduled jobs not
  enabled on this site (JOBS_ENABLED)" as a FAILING check — on dev that is the
  truth, and on prod a forgotten flag must never read as healthy, which would
  be the §0.95 silence again. Unset means OFF: a new site, a branch deploy, a
  preview never double-sends by default. The flag is set on the production
  site alone, by hand in Netlify; a test that needs the jobs on sets
  `process.env.JOBS_ENABLED = 'true'` around the call and puts it back.

- **A rename lands in every file the commit touched (§0.101, 9 Sep).**
  `bf4a3c5` changed TWO files. §0.95 read `pipeline-alerts.mjs`, fixed it,
  wrote this rule — and `digest.mjs`, with the identical rename and the
  identical bodies, threw for another day: at 08:00 and 13:00 UTC (every
  roster member is 08:00 local, in UTC or Chicago), a ReferenceError, a 500,
  two Netlify retries, six `error` stamps a day on each site's heartbeat row
  — visible the morning after §0.100 in `error_count`, with `last_error`
  already cleared by the next ok hour. When a bug is traced to a commit,
  `git show --stat <sha>` and read EVERY file it touched for the same
  defect before the rule is written. The fix is the same two lines, plus a
  suite that runs the helpers (`tests/digest-prefs.test.mjs`).
- **A `db.select()` row has the schema's columns and nothing else (§0.101).**
  The users table has `role`; `userType`, `digestTime`, `timezone`,
  `notificationPrefs` and `smsNotifications` live inside the `profile`
  jsonb, where `users.mjs` `sanitize()` puts them. The GET flattens the
  profile onto the response, so a component sees `user.userType`; a job
  reading rows sees `undefined`. `digest.mjs` selected its Monday managers
  by `u.userType` — no manager had ever matched — and read the rep loop's
  `resolvedProfile` inside the manager loop, out of scope. A job's
  top-level reads (`user.digestTime || profile.digestTime`) are dead on the
  left and real on the right; the comment that said the fields were "flat on
  the row" described the API, not the table. Read `db/schema.ts` before
  trusting a row field, and pin the read with a source scan (`.userType`
  absent from the file).

The check: `node --test` a suite that calls the helper with the shapes the
job passes; and the mutation harness's `SUITES` list must name the suite, or
its mutants survive silently — the first run here printed three SURVIVED
lines for exactly that reason, which is the harness working.

---

## 18b34. A Self-Service Endpoint Takes An Allowlist Of Fields (hard rule)

**Origin (state §0.109):** `PUT /users?me=true` is the one write in
`users.mjs` every role may call. After a self-supplied `role` polluted the
roster, the role column was pinned to the stored value — a denylist of one.
Everything else in the body still reached the merge, and the profile panel
sent the whole roster row it held (`{ ...myDbUser, ...updates }`; since §0.196 its id and the changes), so every
preference toggle rewrote quota, team, territory, `active`, the quarterly
quotas and the forecast calls from the caller's own copy, and a body written
by hand could set any of them. The profile blob's `userType` copy came from
the body too.

**The rule:** an endpoint a member calls about THEMSELVES declares the fields
they may change — a frozen list in a pure module (`_selfProfile.mjs`) — and
builds its write from `{ id, ...pickSelfEditable(data) }`, with the id
checked against the roster first. A column added to the row builder later is
administrative until someone puts it on the list on purpose. Drop, do not
400: the client sent the extra keys until §0.196 (since then its id and
the changes), and a refusal would break a save from a tab loaded before it. A key the list drops keeps its stored value through the
read-then-merge (§18b13); a derived copy of a protected column (the blob's
`userType`) is pinned to the stored value, never taken from the body.

**The check, three-sided:** a unit test asserts every administrative key is
ABSENT from the list, so a mutant that adds one fails; an integration test
sends every administrative key in one body and reads the row back unchanged
(and the same identity's row in another org untouched); and a scan of the
client proves every key the panel saves is ON the list — otherwise a save is
dropped silently, which is the same bug seen from the other side
(`tests/self-profile.test.mjs`, `tests/integration/users-self.itest.mjs`).

---

## 18b35. A Public Page Reads By An Unguessable Token, Never By An Id (hard rule)

**Origin (state §0.111):** the customer's job-status link is the first
unauthenticated read of tenant data in the app. Every other read is behind
Clerk and scoped by the caller's org; a public page has no caller, so the
only thing standing between one org's job and the whole internet is what the
URL carries.

**The rule:** the URL carries a per-row random token (`randomBytes(24)`,
base64url, stored on the row under a unique index, issued once when first
needed) and NOTHING else — no org id, no row id, no customer id. The handler
accepts one parameter, checks its shape before touching the database, finds
the row by the token column alone, and then reads every secondary row BY THE
FOUND ROW'S ORG. A malformed token and an unknown token return the same 404
body, so nothing can be probed. Everything rendered is escaped (these are
customer- and company-typed strings, not ours); the response is
`Cache-Control: no-store` and `X-Robots-Tag: noindex`, sends no referrer
and cannot be framed; the page shows only what the customer needs and never
links into the authenticated app. Which fields appear is a design decision
made once, in the handler, not a pass-through of the row.

**And the switch is the company's:** a workspace that never turned customer
notifications on issues no token and sends nothing (`enabled: false` by
default). SMS is not "on" because code exists for it — it is on when the
site has the credentials, and until then the trail says so.

**The check:** an integration test schedules a job and reads the page by its
token, asserting the escaped strings, the customer-facing status, the
technician's first name only, and the ABSENCE of every id and contact
detail; then asserts a short token, an unknown token and a row id are the
same 404 (`tests/integration/customer-notify.itest.mjs`); a scan pins the
token regex, the token-column read, the headers and the netlify.toml rule's
place above the SPA catch-all (`tests/customer-notifications.test.mjs`).

## 18b36. A Public Write Names No Owner And No Org — The Token Finds The Org (hard rule)

**Origin (state §0.121):** the web-to-lead form is the app's first
unauthenticated WRITE. §18b35 settled how a public READ is authorised — one
per-row random token, nothing else in the URL, every secondary read by the
found row's org. A public write raises what a read does not: the payload is
the visitor's, and a visitor may put anything in it.

**The rule:** the token is per ORG here (one form per workspace), minted
server-side in the settings PUT and only there — the GET and the client
normalise with no mint and can therefore never create one; the stored token
survives every save that does not carry it, and is replaced only by an
explicit rotate. The handler reads from the payload ONLY the fields the form
asked for (`INTAKE_FIELDS`, each trimmed and capped to its column) and
nothing else; the row it writes carries `orgId` from the settings row the
token found and `assignedTo: null, ownerId: null` — always unassigned,
never an owner, never an org, from the caller. A turned-off form, an
unknown token and a malformed token are the same 404 on GET and on POST. A
redirect after a form post goes only to a CONFIGURED https URL, never to one
in the payload (an open redirect otherwise). The write is exactly one
`db.insert`; the function has no `db.update` and no `db.delete`, no
`auth.mjs`, no `apiKeys`.

**Cheap defences are not optional:** a honeypot field (a filled one is
thanked and not stored — a bot learns nothing), a per-token rate limit (in
memory per instance is enough to blunt a burst; the limit runs before
validation so a refused submission still counts), a body cap, escaping of
every rendered value, no-store and noindex on every response.

**The embed is the point, so the frame policy is the opposite of §18b35:**
the hosted form sends no `X-Frame-Options` and NO `frame-ancestors`
directive at all. `frame-ancestors *` is not "anywhere": Chrome reads `*`
as network schemes only and refuses a `file:` or `data:` parent — the
local HTML file a customer opens to try the embed (found in the pane, 11
Sep). Whether the site's static header rule reaches a function response is
read from the deployed headers, not assumed (it does not — read on dev).

**The check:** an integration test seeds two orgs' settings rows, posts by
one token and asserts the row lands in THAT org unassigned and unowned with
the org's source, the other org empty, the honeypot thanked with no row, a
payload naming an owner and an org stored unowned in the token's org, and
the three 404s (`tests/integration/lead-intake.itest.mjs`); scans pin the
token-column read, the enabled guard, the `orgId: org.orgId` insert, the
null owner lines, the single insert, the absence of `auth.mjs`, both
settings halves, the mint only in the PUT, and the rewrite's place above the
catch-all (`tests/lead-intake.test.mjs`).

## 18b37. A Rule Engine Is A Write Path — Its Actions Take Allowlists, Its Vocabulary Is One List (hard rule)

**Origin (state §0.124):** the automations engine's `update_field` action
wrote whatever column the rule named — `set({ [p.field]: p.value })` — so an
Admin of org A could save a rule with field `orgId` and value `org_B` and
the next matching event would move A's deal into B's workspace. Nothing in
the gates saw it: the engine was on the org-scoping test's skip list, the
write itself was scoped by `orgId`, and the column name came from
configuration, not from a request. The same batch found the Settings panel
offering two triggers nothing fired, a condition field typed free-text (a
typo is a rule that never matches), and a task action writing two keys the
table has no column for (drizzle drops them silently).

**The rule:** configuration that drives a write is a request. A rule's
action names a column from an ALLOWLIST kept beside the engine (§18b34 for
a self-service endpoint; the same shape here), with the value coerced to
what the column holds — never a column name from the rule, never the org,
the owner, the rep, the stage or the money. A rule's task is stamped like a
rep's task: `orgId` from the event's org, `ownerId` resolved in THAT org's
roster by the assignee's name (no match → unowned and said so; ambiguous →
unowned, reported) — or, since §0.126, by the id the panel's roster picker
stored, when that id is in the event's org (an id from any other org is a
miss; the name path then decides). Since §0.305 a rule with no assignee gives the task to the record's owner — the payload's `owner_id`, built by the server from the stored row and read again by id in the event's org (another org's id is a miss), while an active member there — and a send_email with no To reaches a lead's own address, else that owner (`mailRecipient`, `ownerToMail`), never a name the record carries. Since §0.343 never a web-form lead's own address (an event dispatched `{ outside: true }`: skipped, said on the run, never its owner in its place; a typed To is sent), every address one address alone, and the run says whom by kind (§18b173). Since §0.344 a run's status is one rule — an action failed, Error; none done and one skipped, Skipped; some of each, Partly done — a stored run read by it, and a rule's Slack post says how it ended (§18b174). Since §0.308 a picked assignee, or the member a typed name finds, is read again by id in the event's org, fresh, and owns the task only while an active member there; one who is not hands it to the record's owner by that same rule, else it is unassigned — said on the run either way (Jeff, 26 Nov: "B"). Every write the engine makes
carries the org, so the engine is scanned by the org-scoping test like any
endpoint — a skip-list entry is a debt, not an exemption. The trigger
vocabulary is ONE exported list the engine refuses to fire outside of (fail
closed, the `slackAlertEnabled` precedent), and the panel renders that list:
a trigger offered is a trigger fired, and a field offered in a condition is
a field the event carries. A signal computed for a human channel (email, SMS,
Slack) fires the engine at the same point, under the same dedup — a signal
the product already raises must be able to act.

**The check:** an integration test seeds two orgs with a user of the same
display name in each, a rule in each on the same trigger, and fires ONE
org's event: the task lands in that org owned by that org's user, the other
org has no task and its rule no run; a rule whose `update_field` names
`orgId` leaves the row where it was and the run record says why
(`tests/integration/dispatch-automations.itest.mjs`). Unit scans pin the
allowlist, the trigger check before any read, the roster resolution, the
org-scoped counter, the panel's import of the shared list and its SELECT
(`tests/automation-events.test.mjs`); nine mutants cover them.

## 18b38. A Load That Fires On Mount Keys On An Active Org — Never On A Timeout (hard rule)

**Origin (state §0.125):** three loads — spiff claims, coaching notes, the
calendar strip — fired from mount on `waitForToken()` alone, and
`waitForToken` gave up after eight seconds and resolved anyway, by its own
design ("dbFetch will send without token and get 401"). Whenever no org was
active for that long (the in-app sign-in with its MFA step; the no-organization
page) all three went out unauthenticated, 401'd, and never retried — a `[]`
effect runs once; the 200 seen after it was the next page load. §9 carried it
for four days as "a load-order race, unread as to which hook fires early". The
same read found none of the three reloaded when the header's
OrganizationSwitcher changed the org: the previous org's rows stayed on the
client until a refresh.

**The rule:** a load is gated on the state that makes it valid — a signed-in
ACTIVE session and an active org (`activeOrgId` in App.jsx; the main load's
own gate since 0.65) — never on "the token is probably there by now". A
mount-only effect (`[]`) that fetches org data is wrong twice: it can fire
before the org (unauthenticated) and it cannot fire again for the next org
(stale — another tenant's rows on screen). So every org-scoped load keys on
the org id, clears what it holds when the org changes, and drops a load in
flight. A wait with a timeout may resolve on give-up only if it says so out
loud, and a caller that reaches that line is a bug to fix at the caller, not
by lengthening the wait.

**The check:** `tests/auth-gated-loads.test.mjs` pins the gate, its position
after the active-session user and the token getter's effect, each of the three
effects' gate / clear / deps (the SPIFF claims' clear is the main load's
switch since §0.295), and `waitForToken`'s behaviour and loud give-up;
five mutants. Before adding a fetch that runs on mount: does it key on
`activeOrgId`? If it must run signed-out (a public route), it does not go
through `dbFetch`.

## 18b39. One Token Object — Import It, Never Declare It (hard rule)

**Origin (state §0.130, 14 Sep 2026).** Every non-Settings file declared its own copy of the design-token object — 24 files, and `ReportsTab.jsx` eight (`T`, `T2`, `T2b`, `T2c`, `T3`, `T4`, `TS`, `T_ACTIVITY`, plus `const T = TS` aliases per template). The colours never drifted. Everything else did: five spellings of the serif stack (`"Source Serif 4"` and `"Tiempos"` first in some — faces the app never loads, so every screen rendered Georgia regardless), one radius (`r: 4` in Dispatch, 3 everywhere else), four alias keys (`ink2`, `ink3`, `surface3`, `radiusMd`) meaning the same values as `inkMid`, `inkMuted`, `bg`, `rMd`, and **three reads of keys a copy never had** — `T.r` in HomeTab (a box and a button with no radius), `T.info` inside the report templates whose `TS` had no `info` (a Call's colour falling to grey; a chip's `borderLeft: 3px solid undefined`, no border) — each silently `undefined`, no error anywhere. A "design update" against that tree would have had to be applied 32 times.

**The rule.** `src/tokens.js` is the only token literal. A file that needs a token imports it — `import { T } from '<relative>/tokens.js'` (Settings: `settings/shared/tokens.js`; Documents: `documents/atoms.jsx`; both re-exports). A local `const T = { … }`, a second object spread over `T` with a changed value, or a read of a key `T` does not have is a defect, and `tests/single-token-file.test.mjs` fails on each (the harness carries four mutants for it). A deliberate divergence is a one-line derived object with a comment naming it — `DispatchTab`'s `const T = { ...TOKENS, r: 4 }` is the only one — never a copy.

**Why a scripted migration and not a find-and-replace.** The copies were parsed (`@babel/parser`), every `<Name>.<key>` read was resolved to the innermost declaration in scope (the `const T = TS` aliases included), and the value it resolved to was compared with the canonical value before a byte was written; the three undefined reads above were the only differences, each accepted by hand and named in the state doc. The same method is the template for any token-shaped consolidation: prove value identity per read, then rewrite.

---

## 18b40. A Drop Is A Write Path — It Runs The Form’s Gates, Sends Only What Changed, Never Sets Status (hard rule)

**Origin (state §0.134, 14 Sep 2026).** Drag-to-reschedule on the dispatch week board. The gesture is a PUT to the same endpoint the crew builder’s Schedule now and the job record’s Save use — and that endpoint has teeth: `status` drives the status history, the customer confirmation (§0.111) and the release of reserved equipment (§0.116); `assignedTechId`/`coTechIds` are the crew; `scheduledDate` is the appointment. The first temptation was a body of "the whole row as the card knows it" with `status: 'scheduled'` — which would have promoted a held crew (§0.115) to a confirmed appointment with no time, and, on a job dragged with `'unscheduled'`, released its equipment. The Kanban drag had taught the same lesson earlier: "a separate PUT that would otherwise have skipped the prompt silently" (state §0.4 — the Closed Won claim prompt, and a bare `.catch(console.error)` that made a failed stage change look successful).

**The rule.** A drag-and-drop that persists something IS the form that does the same write, and is built as one:

1. **The same gates, in the same words.** Whatever the form refuses before its PUT (rostered, not out, inside the shift, a partial block, double-booked; the equipment gate for a new day), the drop refuses too — and whatever the form only confirms (the soft eligibility blockers behind Override), the drop confirms through the same dialog. A gate that lives in one path and not the other is a way round it.
2. **A partial body: only the fields the gesture changes.** The row is the technician, the column the day: the body is the date and/or the crew. Never `status`, never the time, never "the row as the client holds it". Every dispatcher PUT merges per field (`if (f in data)`), so a partial body is the safe one; on an endpoint whose `sanitize()` is a full-row builder (the users/leads merge-first pattern in CLAUDE.md) the same rule means read-then-merge on the server before anything partial is trusted.
3. **A no-op is nothing.** A drop on the same cell writes nothing, audits nothing, says nothing.
4. **The rules are a pure module with the surface’s reads injected** (`lookup(techId) → { tech, shift, dayBlocks, rivals }`), so they are tested by RUNNING with fixtures — the swap, the no-op, each refusal in its words, the co-tech’s day off on a day move — and mutated (a promoted status, a gate gone, a swap that adds). The board and the handler are source scans.
5. **Adopt the server’s row, both copies.** The client row follows the server’s answer (the date, the notification trail, the token); the raw copy the Jobs view reads follows too. An optimistic move that survived a refused write is how "it didn’t save" starts.
6. **Refuse where the gesture happened.** A strip above the grid, `role="alert"`, dismissable; the result `role="status"`, timed. Never a console line.

## 18b41. A Box That Says "AI" Reads Its Prompt — A Fixed Answer Is A Stub, And A Stub Is Labelled, Not Dressed (hard rule)

**Origin (§0.139, 15 Sep 2026).** The report picker’s "Ask AI" box took a prompt, showed the SAME hard-coded "stuck deals by rep" chart for every sentence, dressed it with seven fixed chips and a "Fields below were inferred by AI" note, and admitted the truth in one small line: "The report builder does not interpret prompts yet". Jeff typed "Quota Performance By Rep", got the stuck-deals chart with his words as its title, and reported the feature as broken — which it was, by the only measure that matters: what the surface promised. Read against the code before building: the engine had no row filters either, so the one report the stub drew could not be built by hand.

1. **A prompt surface interprets, or it does not exist.** A control that reads as intelligent — "Ask AI", "Generate", "inferred" — must turn its input into the definition the feature runs on, or it is removed. A stub that always answers the same thing is not a preview of a feature; it is a wrong answer with a confident face. If the reading is not built yet, the box is not shown.
2. **Read into the feature’s own vocabulary, never beside it.** The interpretation emits only ids the engine already resolves (`fieldsFor`, `filtersFor`), validated by the same allowlists a hand-built definition passes through, and lands in the SAME builder — every part a chip, editable, run by the real engine. A parallel renderer for the "AI" path (the stub had its own computation and its own chart) is how the fake stayed plausible for two months.
3. **What cannot be done is said, in words, where the answer is.** Every phrase the reader recognises but cannot honour (win rate, forecast accuracy, a field the source lacks, a span of quarters) is NAMED in the result and shown under the reading — never silently dropped, never mapped to the nearest thing. A default that stood in for something unread is said too ("Only the data source was recognised").
4. **The examples the surface offers are ones it reads in full.** A starter chip is a promise; a test proves each starter produces a definition with no "cannot do" note. The old starters named fields the builder does not have.
5. **Deterministic first; a model is an enhancer with a fallback, never the only path.** The interpreter is pure, keyless and tested by running it over sentences (the mutation harness pins the source, the filters, the fiscal calendar, the notes). A Claude-backed reading, if added, returns the same shape, is validated by the same allowlists, and falls back to the local reader when no key is configured — a feature a customer paid for does not stop working when an API key lapses.
6. **The org’s own words come from the org, never from a guess.** Stage names and roster names become filters only when the caller hands them in (`opts.stages`, `opts.people`), a first name only when one person carries it. "Karen" in a workspace with two Karens filters nobody.


## 18b42. Every Write Path Writes The Audit Log — Through `auditAs`, Named, With The Word For What Happened (hard rule)

**Origin (§0.143, 15 Sep 2026).** Jeff opened the Audit log with a day’s work behind him and found fourteen rows. Thirteen endpoint files wrote audit rows — mostly for the `*.cleared` mass-deletes — and thirty-one that insert, update, delete, send, or hand data to a model wrote none: saved reports, deliveries, Claude’s readings, quotes, quote emails, webhooks, API keys, documents, exports, backups (a restore!), merges, invites (the UI’s warn-list named `user.invited`; no code ever wrote it), and all of dispatch. A log that records the rare mass-delete and not the daily quote is not an audit log; it is a false comfort — a customer’s compliance officer reads "fourteen rows" as "fourteen things happened".

1. **A function that writes the database, sends something out, or hands data to a model writes an audit row, in the same request, after the write.** `tests/audit-coverage.test.mjs` scans every `netlify/functions/*.mjs` for `.insert(` / `.update(` / `.delete(` and fails the suite by name when the file has no `auditAs(` or `writeAudit(`. The exemptions are an allowlist WITH A REASON each (the log itself; a job whose heartbeat is its record; an inbound webhook whose activity is its record). A new exemption is a documented decision, not a way past the test.
2. **Through `auditAs(orgId, auth.userId, fields)` — never `writeAudit` with a caller.** `auditAs` resolves the display name and writes the Clerk id with it; the name lookup cannot throw into the write path. `writeAudit` is for the two callers with no signed-in user, and they name themselves (`'Report delivery job'`, `'Web form'`). A row whose Actor reads a bare id or "System" for a signed-in caller is a bug.
3. **The action is the word for what happened, a literal in the file, under 50 characters.** `entity.verb`: `quote.submitted`, not `quote.updated` with the status in the detail; `webhook.secret_rotated`, not `webhook.updated`; `dispatch_equipment.checked_out`, not a field list. A status PUT is named by the status it sets (`QUOTE_STATUS_ACTIONS`, `CLAIM_STATUS_ACTIONS`). The test pins every word as a literal so a template string cannot hide one.
4. **The entity is the thing a reader would look for; the detail says what changed, in words, and never a secret.** A line item’s row sits on its job, a location’s on its customer, a merge’s on the survivor (the archived name and the undo id in the detail). A delete reads its name BEFORE the delete (or `.returning()` it) so the row is not "deleted <id>". The detail carries a webhook’s HOST (never the path or query), an API key’s prefix (never the key), an export’s scope and size, a restore’s counts, a status transition as `from → to`. Nothing a customer typed into a secret field, ever.
5. **One send, one row.** A job that delivers what an endpoint also sends audits only its OWN trigger (`trigger === 'schedule'`); the endpoint’s Send now is the endpoint’s row. Two rows for one email is a log that cannot be counted.
6. **The UI knows every entity type.** `mapEntityTypeToCat` in `AuditDetail.jsx` names each type’s category; the test pins the map. An unknown type falling into the default category is a row the filter hides.


## 18b43. An Integration Suite’s First Statement Points The Client At The Test Database — And A Scan Pins It In Every Suite (hard rule)

**Origin (§0.145, 15 Sep 2026).** `db/index.ts` builds the Neon client at import from `NETLIFY_DATABASE_URL`. Eighteen suites reassigned it from `DATABASE_URL_TEST` as their first statement; the nineteenth did not. On CI, with no `.env`, the client threw and the job was red for days. On the developer’s machine, where `.env` names the APPLICATION database, that suite deleted and wrote its rows in live data on every `test:int` — and reported green, because the schema guard checks columns and the app database has them all. Nothing in the run said which database it had touched.

1. **The refusal and the redirect are the first two statements of every `*.itest.mjs`, before any `import`.** `if (!process.env.DATABASE_URL_TEST) throw …` then `process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;`. An `import` above them has already built the client on whatever the shell held. A dynamic import later in the file does not excuse the order — the next edit adds a static one.
2. **A scan, not a convention.** `tests/itest-targets-test-db.test.mjs` reads every suite and fails by name on a missing refusal, a redirect out of order, or a redirect after the first import; it also checks the `test:int` script names every suite in the directory. A convention held for eighteen files and failed silently on the nineteenth.
3. **"It passed locally" is not evidence the suite touched the test database.** A green local run proves the queries ran somewhere with the columns. When a suite is new, read its target once: the test database should show its rows (or their absence after cleanup) and the app database should show nothing of its names — read-only, both.
4. **The hard rule applies to tests.** A `DELETE` in a `before` hook is a delete; the CLAUDE.md rule against destructive commands on live data does not exempt code that meant to hit a different database.

## 18b44. A Mirror Column Has One Writer — The Endpoint That Owns The Truth It Mirrors (hard rule)

**Origin (§0.149, 16 Sep 2026).** `dispatch_jobs` carried `invoice_amount`, `invoice_status` and `invoice_paid_at` from the day the table was made. Nothing wrote them, the board read the amount as the job’s value, and the dispatcher PUT accepted all three from any client — so the day an invoice record arrived, a job’s figure could have come from two places: the invoice, and whatever a form sent. A number that can be written from two places is two numbers, and the board would have shown whichever wrote last.

1. **Name the truth and the mirror, in the schema comment.** The invoice row is the truth; the three job columns are a convenience for the board. A reader of `schema.ts` learns which is which without opening an endpoint.
2. **The truth’s endpoint is the mirror’s only writer.** `invoices.mjs` re-mirrors the job after EVERY write — create, edit, issue, pay, void, delete. `dispatch-jobs.mjs` drops the three names from its PUT allowlist and since §0.290 its POST is a create only (an id the org holds writes nothing), so an existing job re-POSTed keeps them; a create still takes them from a body (OPEN_ITEMS §4.8). The same shape as `jobNumber` and `publicToken`: server-owned, client-read.
3. **Mirror from a query, never from the row in hand.** The mirror follows the job’s LIVE invoice (not void), newest first. A void invoice clears the mirror to none; a new invoice fills it; a deleted draft leaves whatever live row remains. Writing "the invoice I just saved" onto the job would have stamped a voided one’s figure as the job’s value.
4. **Return the mirrored row on the same response.** The client adopts the server’s job alongside the invoice. A second fetch "to refresh the value" is a race with the next write.
5. **Pin it, both ways.** A scan that the three names are absent from the allowlist and that the job create has no upsert `set` (§0.290); a mutant that puts them back; an integration test that reads the job row after each invoice write. tests/invoices.test.mjs and tests/integration/invoices.itest.mjs are the pins.

## 18b45. A Read Scope Is Not A Write Authority — A Role That Reads Everything Gets A Read Predicate, Never The Ownership Bypass (hard rule)

**Origin (§0.151, 30 Sep 2026).** Jeff: a Dispatcher reads the CRM to see what was sold and changes none of it. The six CRM GETs decided who reads the whole org with `canSeeAll(role)` — and `canSeeAll` is also what `mayMutate()` and `assertOwnership()` read to let a caller change a record someone ELSE owns. Adding the Dispatcher to `canSeeAll` would have handed them the reads AND the ownership bypass on every write, leaving `requireWrite` as the only thing between a reader and every record in the org — one gate where there had been two.

1. **Two questions, two functions.** `crmReadScope(role)` answers "what does a GET return" (`'all' | 'own' | 'none'`); `canSeeAll(role)` answers "may this caller change a record another user owns". They sit side by side in `src/utils/roles.js` and neither is defined in terms of the other.
2. **A GET reads the read scope; a write reads the write authority.** No GET branch tests `canSeeAll`; no write branch tests `crmReadScope`. A new whole-org reader (an auditor, a finance role) joins `crmReadScope` alone.
3. **The client mirrors both, separately.** `canEditCrm(role)` — the tabs' `canEdit` — is the write list, the same array `requireWrite` allows; the Reports tab's `readsWholeOrg` is the read scope. A button shown to someone the server refuses is a bug report waiting to happen; rows hidden from someone the server granted are a silent one.
4. **Each absence fails closed in its own direction.** An unrecognised role reads `'own'` (its own rows, and it owns none) and writes nothing (the allowlist). A Technician reads `'none'`: their tabs are My Jobs alone, and the CRM rows they used to receive were the unassigned ones, by accident.
5. **Pin both, and pin them apart.** tests/roles.test.mjs runs the two functions and scans the six GETs for `crmReadScope` with no `canSeeAll` in the read; tests/role-vocabulary.test.mjs asserts `canSeeAll('Dispatcher') === false`; tests/integration/roles-crm.itest.mjs proves a Dispatcher reads all six and every write is refused with the row read back, through the REAL gate (the suite mocks sign-in only). The mutants widen `canSeeAll`, drop the Dispatcher from the read scope, and let the gate pass them.

## 18b46. A Module Has One Gate — Every Endpoint Behind It Calls It, And The Client Asks The Same Function (hard rule)

**Origin (§0.152, 1 Oct 2026).** Jeff: sales reps "should not have dispatch power", and a Dispatcher role runs it. Dispatch had no gate of its own: eight endpoints called `requireWrite` (any non-ReadOnly role writes), one (`quote-to-job`) read the module switch itself, and the client decided whether to show the tab in FOUR places, each reading `settings.dispatchEnabled` directly. A rule spelled out ten times on the server and four on the client is fourteen rules; the first one to drift is a rep scheduling crews.

1. **One function decides, on both sides.** `dispatchAccessOf(role, extra)` (`src/utils/roles.js`, pure) returns `none | full | tech | read`. The server's gate and the client's tab, mobile nav, redirect, mount and quote-card button all read it. A new role or a new switch changes one function.
2. **One gate per module, called by every endpoint behind it.** `_dispatchGate.mjs` reads the org's settings once and hands them to the pure decision (`_dispatchDecision.mjs`); each endpoint calls it where it used to call `requireWrite`, and returns `gate.response` when there is one. An endpoint keeps only what is its own (a Technician's field whitelist, an Admin-only delete).
3. **The module switch is enforced on the server, for everyone.** OFF answers 403 for an Admin too — a CRM-only workspace grows no dispatch rows and reads none. The client hiding the tab was never the boundary.
4. **A failed settings read is a 500, never a default.** The gate returns the 500 instead of throwing, because its callers invoke it before their own try/catch.
5. **Each refusal names its rule** — module off, rep, technician, read-only, unrecognised — five sentences; the body is the only way to tell them apart.
6. **Pin the decision by running it, and the wiring by scan and at run time.** tests/dispatch-gate.test.mjs RUNS the rule and the decision for every role and switch (the gate itself imports db/index.js, so the decision lives apart where `npm test` can load it) and scans the ten endpoints and the four client places; tests/integration/dispatch-access.itest.mjs hits every endpoint as each role in an org with the module on, one with reps allowed, and one with no settings row at all.
7. **A one-time client effect keys on state, never on the `settingsReady` ref.** `useSettings`'s `settingsReady` is a REF — always truthy as an object, flipped inside a `setTimeout`, and it re-runs nothing. The first cut of the Dispatcher's landing waited on it, ran against the client's DEFAULT settings (module off), marked itself done and never landed — caught in the pane. Key such an effect on the condition itself (`canUseDispatch(...)` becoming true) and mark it done only when it acts.

## 18b47. A Mirror Keeps What A Newer Version Wrote — An Unknown Value It Already Holds Is Left Alone; Any Other Unknown Takes The Default That Discloses Least (hard rule)

**Origin (§0.153, 1 Oct 2026).** The dev site — a deploy older than the Dispatcher role, on the same database and the same Clerk as localhost — ran "Sync from Clerk" in Accelerep QA. `users-sync` mirrored Clerk's role through `isAppRole(rawRole) ? rawRole : 'User'`; its list had no Dispatcher, so it wrote `'User'` over Ryan's row. The badge read "Sales Rep", the dev site's picker offered no Dispatcher, and the role was "corrected" to Read only — in Clerk, which holds one role per person: three orgs changed because one stale deploy synced one.

1. **Two versions share one database whenever a change is ahead of a push** — localhost and the dev site every batch, dev and prod between a ship and the next. Code that rewrites a stored value from an authoritative source must expect the source to hold a value a NEWER version introduced.
2. **An unknown value the mirror already holds is left alone.** The mirror is written only by code that validated the value, so a row holding the same unknown value as the source was written by a version that knew it. `mirrorRoleOf` keeps it.
3. **Any other unknown value takes the default that discloses least — chosen by reading who consumes the column.** The roster's role picks the Monday team digest's and the renewal alerts' recipients (`digest.mjs`, `pipeline-alerts.mjs`); keeping an Admin row behind a mistyped demotion would keep emailing the team's numbers, so a typo still mirrors as a rep. "Keep the old value" is not automatically the safe default; read the consumers first.
4. **Never copy the unknown value in.** The vocabulary stays closed (users.mjs: "validated, not copied"); the divergence is reported (`roleDrift`) and shown (the Users screen's sync message).
5. **Do not administer from a deploy behind the code under test.** Until the push, user and role changes and "Sync from Clerk" happen on localhost only.
6. **Pin the rule by running it.** tests/roles.test.mjs RUNS `mirrorRoleOf` for every case (a known role, none, the kept newer value, a typo against an Admin row, a new row); tests/role-vocabulary.test.mjs scans the sync for the call, the row found first and the old coercion gone; four mutants break one case each.

## 18b48. A Record's Children Follow Its Access — A Quote Is Seen And Changed Where Its Deal Is, By The Stored Link (hard rule)

**Origin (§0.155, 2 Oct 2026).** Deals were scoped on the server (§0.151); their quotes were not. `quotes.mjs` sent every member every quote — the Quotes tab filtered a rep's by the creator's NAME — and its PUT checked no owner, so another rep's quotes reached a rep's browser and she could change them. An accept pushed the quote's value to the deal named in the BODY.

1. **A child record's read and write are its parent's.** A quote, the email that sends it and the job it became ask `dealAccess` (`_dealAccess.mjs`): read = `dealVisibleTo`, the deals list's own rule (src/utils/roles.js); write = read AND the write authority or the owner (`mayMutate`). No parallel rule for the child — the deals list and its quotes cannot disagree.
2. **The STORED link decides, never the body's.** A PUT's `opportunityId` is ignored; the access check and every side effect (the accepted value) use the row's own deal. A child cannot be moved to a parent the caller may change by naming it.
3. **What the caller cannot see answers like what does not exist** — 404, for a read, a write, an email and a job card alike. "It exists, but not yours" is a probe's answer.
4. **One rule for the server and the screen needs a "real move" for buttons.** The server must allow a save that keeps a status; a button that reuses that answer offers "Submit" on a quote already submitted (caught in the pane). Buttons ask `quoteMoveAllowed`, the server `quoteTransitionRefusal` — the same rule, asked two questions.
5. **Pin it by running it and by acting as every role.** tests/roles.test.mjs and tests/quote-rules.test.mjs RUN the rules; tests/integration/quotes-access.itest.mjs reads, writes, approves, sends and emails as each role with a second org that must see nothing.

## 18b49. A Number On A Screen Is Read From The Record Of What Happened — Never A Constant, Never The Current State Standing In For History (hard rule)

**Origin (§0.156, 2 Oct 2026).** The Approvals tab printed fixed sub-labels ("0.7× baseline", "5% error bars for my role"), took its approval rate from a slice of a status list, counted a quote sent to the customer as approved and named the VIEWER's role as an approver; a quote's Activity panel invented its history from the current status; the tier panel timed an approval from the row's last update — after it. Jeff: "fix the stat cards to show actual data".

1. **A statistic, a history, a "decided by" is read from the record** — the server's audit events, written as the thing happened — and filtered by the same visibility rule as the records it is about (quotes.mjs `?activity=true` reads only the caller's quotes' events). The current status is not history, a constant is not a measurement, and the viewer is not the actor.
2. **A record a number trusts is written only by the server.** An endpoint that lets a client write to the log refuses the events the server owns (audit-log.mjs refuses `quote.*`, §0.156).
3. **Nothing on record reads as nothing** — "—" and "no decisions in 30 days", never "0%", never an invented baseline.
4. **A window has a start and no end.** The log's time is `timestamp without time zone`, which a machine off UTC reads as its local time — five hours LATE on a Chicago laptop — so a recent event reads as the future, and an end at "now" drops it (the integration suite caught it). Durations are safe: both ends read alike.
5. **A decision names only its status.** A PUT that moves a record carries none of its content: the server merges over the stored row, and a screen's older copy would be written back (an approver's screen loaded before the rep's last change).
6. **The list the server sends is the list.** A screen that re-filters it by a second list hides what the rule grants — the Quotes tab filtered a Manager by settings.users' managedBy, and with none set he had nothing to approve (caught in the pane as Bob). The Manager's narrowing is the deals rule's, applied by the server.

## 18b50. A Setting Is Offered Only Where It Is Enforced — Cleaned Where It Is Saved, Checked Against The Org, Applied Where It Is Read (hard rule)

**Origin (§0.157, 2 Oct 2026).** Settings → Approval tiers named approvers the app routed to none of, and offered an SLA, a fallback, six triggers, "advanced rules", a co-approver and two "view" links that nothing read. An Admin who set them got nothing — and believed otherwise. Jeff: "an admin setting for approvals … by role or by person … the approver and backup".

1. **A control nothing reads is removed, not left.** A setting is offered only once the code that enforces it exists; until then the page does not show it (the triggers went; the SLA stays visibly what it is until (E2) reads it).
2. **One rule cleans it, enforces it and draws it.** `cleanApprovalTiers` (what settings.mjs stores and the page sends), `mayDecideQuote` (what quotes.mjs enforces and the buttons offer) and `tierApproverWords` (what every screen says) live in src/utils/quoteRules.js — a screen never offers a decision the server refuses.
3. **A setting that names people names them by app id, and is checked against THIS org's roster when it is saved.** settings.mjs refuses an id from another org, a user who does not hold the role, a deactivated one (400) — the cleaner cannot read the roster, the save can.
4. **A change of mode never quietly lowers a control.** A save that would stop a tier needing approval is the Admin's explicit choice: by role prefills a Manager; by person refuses the save until each tier names someone or says "No approval needed".
5. **The reader survives the named person's departure.** An Admin always decides; a name the roster cannot resolve reads "a former approver", never a raw id; a refusal names who decides.
6. **The defaults are one list.** A page's starting values are the server's defaults, drawn from the same module — never a copy. Settings → Approval tiers kept its own starting tiers with reminder times the server's defaults did not have, so an org that never saved was shown reminders the job never sent (§0.158; Jeff: "Remind at 8h/24h/48h").

## 18b51. A Link Into The App Survives Sign-In — Held In The Tab, Used Once (hard rule)

**Origin (§0.158, 2 Oct 2026).** The approval email's "Open the quote" — `/?quote=<id>` — opened the quote for someone signed in, and not for someone signed out: Clerk's `<SignIn />` ends with a full page load of its after-sign-in URL — "/" when the app sets none (read in the clerk-js 5.128 the app loads: `RedirectUrls` → `navigate` → `window.location.href`) — and that load drops the query. Jeff: "it takes me to accelerep login but does not navigate all the way to the quote".

1. **What a link carries is taken once, on mount — from the URL, else from the tab** — and the URL's copy is written to the tab's sessionStorage at once, before the sign-in screen can reload it away (`takeQuoteLink`, src/utils/approvalNotices.js).
2. **It is used once the signed-in data has loaded, then dropped** — from the tab, and from the URL (its own parameter only; any other stays) — so a refresh or a later visit does not reopen it (`dropQuoteLink`).
3. **Only an id waits, checked to the shape of one — never data.** Whether anything opens is the server's list's to say: another org's or another rep's record is not in it, and nothing opens.
4. **The tab, not the browser.** sessionStorage, not localStorage: a link belongs to the tab it was opened in, and must not reopen in another tab or after a restart.
5. **Test it signed OUT.** A signed-in check proves nothing about sign-in: sign out, open the link, sign in, and read where the app lands (§0.158 did, as Karen). The older emails' `?deal=` links need a reader and all of this (state §9).

## 18b52. A Job That Reads Every Org Finds A Person Inside The Row's Own Org — By App Id, Never By A Name (hard rule)

**Origin (§0.159, 2 Oct 2026).** Found while verifying §0.158. The three jobs prod runs every hour or minute (`JOBS_ENABLED` is "true" there) read every org's users, deals, tasks and activities in one pass — a scheduled job is the one reader across tenants — and then found people across all of them by DISPLAY NAME. `pipeline-alerts` built `userByName[u.name] = u` (the last row of ANY org won, and the next line skipped the deal when that row was another org's, so the real rep's alerts silently stopped), took a rep's manager from every org's `managedReps` and team names (org B's Manager on a team called "Enterprise" was emailed org A's deal — reproduced in the test database) and pooled every org's stage history into the "stuck" threshold. `digest`'s Monday team digest listed every org's reps to every Admin (19 in the test database). `task-reminders` texted a member every task whose assignee carried their name, in any org (reproduced: org A's Karen Russell texted org B's task). The shared database holds the same names in several orgs — "Jeff Russell" in six. The org-scoping scan covers mutations only; a READ keyed across orgs went unseen.

1. **Group by org first; build every lookup per org.** A job that reads across tenants partitions its rows by `orgId` before it builds one map, and every lookup goes through the row's own org (`rostersByOrg`, `perOrg`, `activitiesByDeal` in `netlify/functions/_jobRoster.mjs`). A row with no org belongs to none.
2. **A record's person is its OWNER, by app user id, in its own org** (`ownerOf`, `ownedBy`). The display-name column (`salesRep`, `assignedTo`, `author`) is never a key — a name is unique in no org (18b20) — on the screens too since §0.349 (§18b179, the one rule; `ownedBy` is it). An unassigned record has no one to notify; that is the ownership model, not a gap.
3. **A manager is an active Manager of THAT org** — not another org's on a team of the same name, not a deactivated one, not another role whose profile carries `managedReps`.
4. **Anything computed over many rows is computed per org** — an average, a threshold, a count. One org's history never moves another org's alert (CLAUDE.md: no org's data may affect another org's behaviour).
5. **A job runs at an instant a test can hand it** — `export const run<Job> = async ({ now = new Date() } = {})`, the scheduled `run` calling it with nothing — and keeps no module-level clock (pipeline-alerts' `today` froze at a warm container's first run).
6. **Pin it three ways.** `tests/job-roster.test.mjs` RUNS the helpers with two orgs that share every name and team (the second org's rows last, so a last-row-wins lookup fails), scans the jobs, and holds a guard over every job in `SCHEDULED_JOBS` for a lookup keyed by a display name — a new job meets it the day it is listed. `tests/integration/scheduled-job-orgs.itest.mjs` runs the three jobs against the test database at a Monday 14:00 UTC with every sender recording, and proves each message reaches the record's owner and that org's manager and that nothing crosses — 0/8 on the old lookups, 8/8 after. Twenty-three mutants each put one cross-org or by-name lookup back.

## 18b53. A Redirect Flow's State Is The Server's — Minted For A Signed-In Caller, Signed, Short-Lived, Bound To The Browser That Asked (hard rule)

**Origin (§0.160, 3 Oct 2026 — the cross-org audit's first CRITICAL).** calendar-oauth-start took `userId`, `orgId` and `userRole` from the query string and sent them through the provider as unsigned base64; the callback — no auth, though the start's comment said it re-validated with verifyAuth — wrote the connection for whatever org the state named. Anyone could put their calendar into any org, and a victim who consented to someone else's link connected theirs into that org.

1. **The start is signed in.** A browser redirect carries no token, so the start is a POST from the app that answers with the provider's URL, and the browser goes there. Who, which org and which role come from verifyAuth — never from the request.
2. **The state is signed by the server and expires.** HMAC with a key derived in its own namespace (never an encryption key reused as is), ten minutes; the callback verifies it BEFORE it exchanges the code or writes anything, and writes only for the org and user the verified state names.
3. **The state is bound to the browser that started it.** Its nonce rides an HttpOnly, SameSite=Lax cookie scoped to the callback's path; a state whose nonce this browser does not hold is refused, so a link someone else started cannot be completed in your browser; the callback clears the cookie at every exit, so a state is used once.
4. **An unverified state may name only what the return page shows** — provider, scope, surface, each allowlisted again — never who and never which org.
5. **The callback logs no query** — it carries the provider's one-time code.
6. **A static guard proves it can see what it guards.** The org-scoping test is handed the shapes it must refuse — a `db` chain split across lines, a raw SQL write — and refuses them; its one-line pattern had hidden three writes by id alone.
7. **Test it as an attacker would**, against the real database: the old unsigned state, a genuine state with its org swapped, a genuine state from another browser, an expired one — each refused, the other org's row unchanged, the code never exchanged (tests/integration/calendar-oauth.itest.mjs).

## 18b54. A Public Token Is The Server's, And One Org Holds It — A Uniqueness The Code Relies On Is Declared In The Schema (hard rule)

**Origin (§0.161, 3 Oct 2026 — the cross-org audit's second CRITICAL).** The settings save took a web form's token from the payload whenever it was well-formed, so an Admin of any org could save another org's public token (it sits in that org's website embed); the public intake then resolved the token with no LIMIT and no exactly-one check, and answered for whichever row came first. §6.0a7 recorded the settings unique index as applied in the Neon SQL editor; on 2 Oct neither database had it, and db/schema.ts had never declared it.

1. **A public token is minted, kept and rotated by the server alone.** A save takes it from the stored config, a fresh mint or an explicit rotate — never from the request, even when the request sends back the value the GET gave it.
2. **The lookup answers only when exactly one row holds the token.** Fetch two: one is the answer, two is no answer — never a coin toss between orgs (lead-intake's `orgForToken`).
3. **The database holds the uniqueness too** — a unique index on the token, and on settings.org_id — so no path (a restore, a hand edit, a future endpoint) can make the second row.
4. **A uniqueness the code relies on is declared in db/schema.ts and applied by a script** that refuses duplicates, adds only, and reads back what the database holds (db/apply-settings-uniqueness.mjs). An index applied by hand and declared nowhere is not there the next time anyone looks.
5. **A restore makes rows the restoring org's** — the org's id where the id is the org's, and no credential a file cannot prove belongs to this org (a form token, a stored key).

## 18b55. State Loaded For One Org Is Used Only While That Org Is Active — A View That Copies It Opens Only On It, Rebuilt For Each Org (hard rule)

**Origin (§0.162, 3 Oct 2026 — two HIGH findings of the cross-org audit).** The header's OrganizationSwitcher changes the org in place, with no reload. `useSettings` started from an unscoped localStorage copy, marked itself ready whether its load succeeded or not, and applied any answer whenever it came back; the Settings view kept one `AdminView` across orgs, its open panel holding the form it had copied from the previous org; the leave guard's flag and save lived in App, above the view, and outlived it. Every save goes out with the ACTIVE org's token — so each of these could write one org's values into another, or the defaults over an org's real settings.

1. **Tag org-scoped state with the org it was loaded for, and record the tag only when the load SUCCEEDS.** A failed load leaves nothing to save: defaults on screen are not the org's settings.
2. **Number the loads; apply only the latest.** An answer that comes back for an older load — the org the user just left — is dropped, the data and the roster alike.
3. **A write uses the state only while its tag is the active org** — the token on the request is the active org's, whatever the state holds.
4. **A view that copies state when it opens opens only on the active org's own state, keyed by the org** (`<AdminView key={activeOrgId}>` behind `settingsOrgId === activeOrgId`), so nothing it copied, opened or typed survives a switch.
5. **Anything above that view that can save — a dirty flag, a registered save — is reset when the active org changes.**
6. **Say when the state did not load** — the banner, and what waits for it, say why, with Try again (§0.296, §18b139 rule 10; a toast and the view until then); never the defaults dressed as the org's settings.
7. **Test it with the real hook**: tests/settings-org-load.test.mjs runs the file itself against stand-ins for React and the fetch layer — a late answer after a switch, a failed load, a same-org reload, a save that lands after a switch.

## 18b56. A Role Is Per Org: The Roster Row Is The One Source — Nothing Reads Clerk's User-Level Role (hard rule)

**Origin (§0.163, 3 Oct 2026 — the cross-org audit's per-person role, HIGH).** The role the server enforced was Clerk's USER-level `publicMetadata.role`: one value for every org a person belongs to. An Admin anywhere was an Admin everywhere they were a member — and there could mint an API key, point a webhook or the audit stream at their own server, download the backup or wipe the roster; one org could make another org's only Admin read-only; Ryan's mistaken Read only, set in QA, reached two more orgs (§0.153). Half the server already read the per-org `users.role`, so a person had two roles.

1. **The role is the one on the person's row in that org's roster** — `users.role`, one row per (org_id, clerk_user_id) by a unique index. `verifyAuth` reads it for the org the token names (`_callerRole.mjs`); the client takes it from `users?me=true` for the active org, and only while that profile is the active org's (§18b55). A Manager's reps come from the same row.
2. **Nothing reads a role, or a Manager's reps, from Clerk's user-level metadata** — tests/org-roles.test.mjs scans every function and client file for it.
3. **No row is a rep, and "no row" is never cached** — it is the moment before the first-load link or provisioning.
4. **Only an Admin grants a role.** `user-role.mjs` is the one path that changes an existing row's role; an invite or a create above a rep is Admin-only; a create naming an existing row keeps its role. Clerk is not written.
5. **A row's role reaches a person only by the invited EMAIL** — a display-name match links as a rep.
6. **A new row is a rep. The one bootstrap is a fresh org's first Admin:** the org's Clerk admin (`org:admin` in the verified token), while the org has no Admin row at all. Clerk's org role grants nothing else.
7. **Test it with the real `verifyAuth`** against the database — tests/integration/org-roles.itest.mjs, the Clerk SDK a stand-in that records writes (there must be none) — and give the suite its own org namespace: sharing one, two suites delete each other's rows in the full run.
8. **Deactivated means no access** (§0.164 — Jeff: "Deactivated means no access"). `verifyAuth` refuses an inactive row (403, code `deactivated`, never cached) and the app says so for that org; the row keeps its role for a reactivation. Deactivating and reactivating are an Admin's — the row menu or the profile, both through one helper that sends only `{ id, active }` — never one's own deactivation; the row's status says why it is off, so the first-load link never switches a deactivated row back on. **A member's status has one rule** (`memberStatus.js`): an inactive row is an invitation only with status `Invited` and no Clerk link — the invite path stores invitations off — otherwise it is deactivated.

## 18b57. A Save Handed Up Through A Ref Is The Latest One — Re-handed Every Render, Taken Back On Unmount (hard rule)

**Origin (§0.164, 3 Oct 2026).** The Settings leave guard's "Save changes and continue" runs the save the open panel put in `settingsSaveRef`. Panels put it there in an effect keyed on `[dirty]`, so the guard held the save of the FIRST edit — a closure over the form as it was then: "AB" typed, "A" saved (observed in Accelerep QA). Three panels set it during render and never took it back, so the guard could run an earlier panel's save from the next one.

1. **A callback a parent will call later is handed over every render** — an effect with no dependency list (`src/Tabs/settings/shared/useRegisterSave.js`) — because it closes over that render's state. A dependency list freezes it at the render that last changed a dependency.
2. **Taken back on unmount.** A closed panel's save must not be left for the next panel's guard.
3. **One helper, every panel** — tests/settings-leave-guard.test.mjs runs the helper and scans that no panel assigns the slot itself.
4. **A save the guard can run throws when it did not save** (guide §18a10) — a refusal included — or the guard moves on as though it had.

## 18b58. Access Granted Elsewhere Is Taken Back There — A Revoke That Only Hides A Row Is Worse Than None (hard rule)

**Origin (§0.165, 4 Oct 2026).** The Pending invites page's Revoke removed the row from the page's own state and called nothing; Delete user removed an invitation's row and left its Clerk invitation live — so a "revoked" or "deleted" invitee could still accept and join. The page around them was invented — figures, dates, a link, switches — and the invite page sent neither its expiry nor its note.

1. **A control does what it says, or it is not there.** A security action that only looks done — a row hidden, a switch saved nowhere — reports a revocation that never happened (§0.59's sweep, again).
2. **Access granted outside our database is removed where it was granted.** An invitation lives in Clerk: revoke it there, then remove the row — and when Clerk refuses, keep the row (fail closed) and say so.
3. **Every path that removes a row asks what the row stands for.** An invitation's row is revoked, never deleted alone (DELETE answers 409); a member is deactivated (§18b56.8). `isOpenInvitationRow()` is the one predicate.
4. **Removing anyone is an Admin's, and never one's own** — the role lives on the row (§18b56), so a delete demotes as surely as a role change.
5. **Every change to who has access is audited** — invite, revoke, deactivate, delete.
6. **Show the outside system's own facts** — Clerk's sent and expiry dates, the expiry it was actually given (one list, `src/utils/inviteExpiry.js`) — never a placeholder that reads like data.
7. **Test with a stand-in that keeps the outside state per org** and refuses a call into another org (tests/integration/invitations.itest.mjs): an address invited to two orgs, revoked in one, keeps the other.

## 18b59. An Id Another Org Holds Is Refused — Before Anything Else Is Written (hard rule)

**Origin (§0.166, 4 Oct 2026 — the cross-org audit's lower findings).** Ids are global keys and writes upsert org-scoped, so an upsert naming another org's id writes nothing — and the code after it did not ask. The document create wrote version and link rows against another org's document; the job create a status-history row against another org's job; the rest crashed on the missing row, and the 500 told the caller the id existed elsewhere. A member's id was the client's to choose.

1. **An org-scoped upsert that comes back empty has told you the id is another org's.** Check what came back — `.returning()`, or a read by id AND org — before any second write: history, versions, links, notices, audits. Then 409 (a create) or 404 (an update).
2. **A create never takes over an id**, this org's included: `onConflictDoNothing` + `.returning()`, 409 when nothing came back.
3. **A PUT is strictly an update**: look the record up in the org first and 404 (accounts, contacts, tasks, opportunities); where an upsert stands in for one, its empty answer is the 404.
4. **New ids are the server's where an id is identity** (a member's, which signs their inbound address) — a client id is a choice of key the client should not have.
5. **A child names a parent in its own org** — a line item's job, a location's customer — or it is refused (404).
6. **A key or path the server issued is checked for its exact shape**, never a prefix.
7. **Site-wide machinery shows a tenant its health, never cross-org counts or raw errors** (job-status, Jeff: "Nobody in the app").
8. **Test with two orgs in one suite**: org B's rows seeded, A's writes aimed at B's ids, and B's rows unchanged after (tests/integration/foreign-ids.itest.mjs).

## 18b60. An Import Whose Rows Reach People Stops At Review — And A Clear Takes Back Access First (hard rule)

**Origin (§0.167, 4 Oct 2026 — Jeff: "why cant we replace it with the csv importer that is used for leads, contacts, accounts").** Settings → Users → Import CSV was a mockup that read no file. Made real, each row is an invitation: an email to a person, sent by Clerk, that cannot be unsent. Separately, `users?clear=true` deleted an org's rows and left its pending invitations live, so an invitee could still join the emptied org.

1. **An import whose rows send something stops at a Review that lists who gets it, who does not and why** — always, even with nothing to skip — and its button names the act ("Send N invitations"). Nothing is sent from Preview.
2. **A row that cannot go as written is refused at Review, never guessed**: a role the server does not know, a team or territory the workspace does not have, a person already on the team, an address repeated or not one, a name already taken (owners resolve by name — two of one name make every assignment by it a 409). A refused row claims neither its address nor its name.
3. **What the server will store is decided on the client and sent** — the import sends the name it shows, the server's default made visible — so the checks see the stored value; and a value the first sign-in never revisits (the row's name) is taken at invite time.
4. **A value with a column limit is cut before an outside system acts on it**: the invitation goes out before the row is written, so a name the column cannot hold would fail the insert for a person already invited.
5. **The rules for a row live in a pure module beside the shared importer** (`src/utils/userImport.js`); the importer stays one importer, and a new type adds fields, a review and a handler — not a second modal.
6. **A destructive clear takes back what grants access first — pending invitations — and fails closed**: a list or a revoke the outside system refuses stops it before any row goes (tests/integration/invitations.itest.mjs, in an org of the suite's own).

## 18b61. A Fact Held In Several Places Is Written In All Of Them — And A Limit Shown Is The One Enforced (hard rule)

**Origin (§0.168, 4 Oct 2026 — Jeff: "fix all 3").** An invitation stored its team as a name alone, while the Teams page reads the team's list and coaching notes and the digest read the member's teamId — an invited member joined on no team; and a team changed on the profile kept the member's old teamId. Seat usage printed a plan, a price and a 50-seat cap that exist nowhere, while Clerk enforced its own limit (5 by default, 20 on QA). "Change password" pointed at a fixed host that is neither instance's account page.

1. **A fact held in several places is written in all of them in one act**: a team membership is the team's `repIds`, the member's `teamId` and `team` (`src/utils/teamMembership.js`); a write path that sets one leaves a member half on a team. Taking it away takes it from all of them — a revoked invitation's id leaves the team's list.
2. **A limit shown is the limit enforced, read from the system that enforces it** — Clerk's `maxAllowedMemberships` for the organization, `0` none — with loading, unknown and failed each said; never a constant on a screen, and never a plan, a price or a button the product does not have.
3. **An outside system's own screen is reached through its SDK** (`openUserProfile()`), never a hard-coded host — the host differs per instance, and each instance's public config names its own.

## 18b62. A Read Is Gated Like The Write Beside It — And A Value Bound For jsonb Is Never Pre-Stringified (hard rule)

**Origin (§0.169, 5 Oct 2026 — the cross-org audit's within-org findings; Jeff: "go with your recommendation").** Inside one org, every write was gated somewhere, and the reads beside them were not: every role read the export run list and schedules, the automation rules and their runs, and the Slack webhook URL; any member scored — wrote — any deal and read its cached score; a Technician read every customer, location and technician's time off, and any job's line items and history by id. A rep filed a SPIFF claim in any rep's name, approved and paid, and four PUTs built the row from the body alone. And the job editor wrote its co-tech list into a jsonb column through `JSON.stringify`: 22 of 26 rows held a jsonb STRING, so the one scoped job read, `Array.isArray`, matched no co-tech.

1. **A read is gated like the write beside it.** An endpoint's GET is reviewed with its PUT: for the role (export is an Admin's; automations are read by the roles that manage them), for the record (scoring a deal is a write on it — the edit policy, `assertOwnership`, asked before any key, switch or cached answer), and for a credential inside an object everyone reads (the Slack webhook URL reaches an Admin; the rest of the config, everyone).
2. **A field user's reads derive from one rule of "their work"** — `_techJobs.mjs`'s `techOnJob`, the lead or a co-tech. What a Technician reaches comes through their jobs (customers, locations, line items, history) or their own technician row (time off); with no row linked to them, a 403 — nothing, never everything.
3. **A rep's edit of their own record never reaches what a manager decides** — a SPIFF claim's status, approval, payment and rep — and a rep's new claim is filed in their roster name, the server's, as a document's owner is (§0.166) — since §0.367 by her member id and roster name. Ownership compares ids; two tables hold no owner id and compare the roster name, read from `resolveCaller`, which throws when it cannot be read (§18b138): a SPIFF claim (trimmed and in any case, until the table carries one — since §0.367 it does: a claim is its member's by `rep_id`, one filed before it by that name until the backfill; §18b179 rule 18) and the recommendation log (`repScopeOf`).
4. **A value bound for a jsonb column is passed as the value** — drizzle serializes it. `JSON.stringify` first stores a jsonb STRING, and every reader that asks `Array.isArray` sees nothing. Until the stored rows are rewritten, a reader parses both shapes (`coTechIdsOf`). **Corrected 5 Oct (§0.172):** through drizzle the stored string reads back as an array — its jsonb read parses a string it is handed (drizzle-orm 0.45.2, `mapFromDriverValue`) after the driver has parsed the jsonb once — so the app's readers never saw a string, and the origin's "matched no co-tech" was read from code, not run (read on the test database, and read-only on the app's 22 string rows). The rule stands for what does see the string: SQL over the column (`jsonb_array_length` refuses a scalar, `@>` matches nothing) and any raw-SQL reader.
5. **What a screen writes by its own PUT never rides an echo of a whole object.** The settings autosave sends the app's copy of every key; a key a panel saves on its own (the AI key, the Slack config) is left out of it (`payloadForSave`), or the copy held since sign-in puts an older value back — or, where the read hid part of it from the role, a partial one. The PUT and its no-change baseline are built by one function. **Since §0.170 there is no echo left to keep anything out of: the autosave is gone, and each screen saves what it owns (§18b63).**

## 18b63. Each Screen Saves What It Owns — Nothing Saves A Shared Copy In The Background; The Copy Follows A Save That Landed; A Page With Unsaved Edits Asks Before It Is Left (hard rule)

**Origin (§0.170, 5 Oct 2026 — Jeff: "what are your thoughts on save buttons. modern design just save as you go?"; then "go with your recommendation").** The app's copy of an org's settings was saved by an autosave that PUT every key it held whenever any of them changed. It put newer saves back to their sign-in copies, wrote every screen's save twice, logged every key, turned a Manager's filter click into a refused Admin write — and was the only way a new workspace got its defaults. Around it, twenty screens set the app's copy before their save landed, the Sales Manager's Administration page saved as you typed ("+ Add SPIFF" put a blank SPIFF live), nine panels with a Save button never told the leave guard they had unsaved edits, and App's own guard was called by nothing.

1. **Nothing saves a shared copy in the background.** The app's copy of org settings is loaded and never written back whole. Each screen PUTs the keys it owns (`putSettings`) — by its Save button, or at once when the change is one deliberate act: a toggle, an add, a remove, a forecast call.
2. **A Save button, with Cancel, where a change has consequences** — several fields, validation, money, anything other people see. What is typed is a draft until Save; validation refuses before anything is written; a list item goes live only complete (a SPIFF with a name).
3. **The app's copy follows a save that landed**: `setSettings` after `await putSettings(...)`, inside the try — or, where one Save sends several requests, once after them, from what landed, behind one org check (§18b102 rule 5). Never before it — a refused save shows anyway — and never a whole-object snapshot put back on failure: that also puts back whatever changed meanwhile. A value is read from state, never carried out of a state updater: React may run the updater after the line that reads it. (CLAUDE.md's persistent-data line — "saved via `dbFetch` immediately after the local state update" — predates this rule; both say a `setState` alone is never a save, but for a screen's save the order here is the save, then the copy. Flagged to Jeff, 5 Oct.) Since §0.375 Pipelines and the Company calendar too, the last two that set it first (§18b189 rule 1).
4. **A screen with unsaved edits tells the leave guard** — `setSettingsDirty` and `useRegisterSave` — **and every way out asks.** App's `navigateTo` is the one way to change tab: the context hands it out as `setActiveTab`, the nav and the shortcuts call it. A save the guard runs throws when it did not save, a refusal included (§18b57.4). Settings → Users' member profile page tells it since §0.407 (§18b221).
5. **The defaults live once, and the server keeps them** (`src/utils/settingsDefaults.js`): a key a workspace has never saved reads as its default and the next save writes it; a key saved as null or empty is the workspace's own. A default the server must serve is never left to a client to write.
6. **Test it** against the database with a second org that must stay untouched (tests/integration/settings-defaults.itest.mjs), and pin each screen's rule with a mutant (tests/save-buttons.test.mjs).

## 18b64. A Page That Describes Access Renders The Rules The Server Runs — And A Security Control That Enforces Nothing Comes Out (hard rule)

**Origin (§0.171, 5 Oct 2026 — Jeff: "Honest page now"; on Roles & permissions, "Fold it in").** Settings → Fields & security saved Edit / Read / Masked / Hidden for 42 fields — 28 of them no column of their object — as strings the app's one field check never acted on (it hid a field only for the boolean `false`), and no workspace had ever saved a level. Settings → Roles & permissions showed a hand-typed list of five roles, two of them no role the app has, with invented member counts, and saved a permission grid to a key nothing read. Both looked like security; neither enforced anything.

1. **A security control does what it says, or it is not there** (§18b58.1). One that cannot be made real in the batch is replaced by a statement of what IS enforced and what is not available — never left as a form that saves.
2. **A page that describes access renders the functions the server enforces with** — `roleAccessRows` over roles.js's `crmReadScope`, `canEditCrm`, `canSeeAll` and `dispatchAccessOf` — so a rule changed on the server changes the page. A hand-written permissions table is a second copy, and it drifts.
3. **Anything the page states beyond those functions is read from the endpoint that enforces it, and pinned by a test** — the Admin-only list from settings.mjs, users.mjs, user-role.mjs, the export functions and the Sales Manager's `canEditIncentives`. One line was wrong before it was read: a Manager may invite Sales Reps.
4. **Field-level security, if it is built, is the server's.** A field hidden on screen still arrives in the record; the field must be left out of every answer — records, reports, exports, the API.
5. **The keys only a mockup wrote leave both halves of settings.mjs.** The next save of a workspace leaves them out of its extra; a column is left as stored. Nothing is deleted to clean up.

## 18b65. A Message Sent For A Member Is Built By The Server From The Record — The Browser Names Only The Event And The Record; A Field An Answer Carries Is A Column, And A Column Means What Its Schema Says (hard rule)

**Origin (§0.172, 5 Oct 2026 — Jeff: "go with your recommendation", finishing the 2 Oct audit's list).** mention-sms.mjs took the recipient's NAME and every word of the text from the browser and checked no role: any member, a read-only one included, could have the org's number text any colleague anything under any name; a name two members shared reached whichever row came back first; and the answer carried the recipient's phone number. The public API answered seven fields its tables do not have — undefined every time, so JSON dropped them without a sound — and filtered on an eighth, which failed the request. And this batch's own first cut read a job's `equipmentIds` as unit ids; the schema line says it holds the KINDS a job needs.

1. **A message the server sends on a member's behalf is built by the server.** The browser sends the event and the record's id, nothing else. The server refuses a role that changes no record (`requireWrite`), loads the record in the caller's org, refuses a caller who could not have saved it (`assertOwnership` over the loaded row), finds the recipient by the record's owner id — never by a name — words the message from the stored record and signs it with the caller's roster name (`getCallerName`).
2. **The event must be one the record bears out.** A win is a deal in Closed Won; a stage change is the deal's own last recorded move into the stage it is in. A record that does not bear it out sends nothing and says why (`skipped`).
3. **The answer says nothing about the recipient** — no phone, no address: `{ success, type }`, or the reason nothing was sent.
4. **A field an endpoint answers with is a column — and a test that reads the schema says so**, not a reading of the shaper. An undefined key leaves the JSON silently; a filter on no column fails the request. tests/audit-close.test.mjs parses db/schema.ts and checks every `r.<field>` and every filter of the public API's six resources.
5. **A column means what its schema line says, not what its name suggests.** A job's `equipmentIds` holds the kinds it needs (`dispatch_equipment.category` values); `assignedEquipmentIds` holds the units reserved for it (§0.116). Read the schema line before writing a rule over a column.
6. **A test's data must be able to tell the rule from its mutant.** A namesake inserted after the owner (a name lookup found the owner first), a read-only member whom ownership refused anyway (the role gate was never needed), an open visit changed a moment ago (any rule by last change passed): each let a broken rule pass. Run the server rules' mutants against the integration suite, and seed what separates them.

## 18b66. An Org Switch Shows Only The New Org — A Request Carries The Org On Screen, An Answer For Another Org Is Dropped, And What Loads Once Loads Per Org (hard rule)

**Origin (§0.173, 6 Oct 2026 — Jeff: "go with your recommendation", the 2 Oct audit's last reports).** The header's switcher changes the org without a reload. App installed the token getter in an effect that closed over that render's org, and React runs a child's effects before App's: Home's pinned-reports request went out with the PREVIOUS org's token in the commit of a switch (observed). The lists were never emptied and took any answer. Two surfaces loaded once and kept the last org's data — Reports' saved list and the profile panel, whose email-logging address then filed BCC'd mail into the org the user had left (observed). The Sales Manager tab returned early between its hooks and threw on a switch (observed), and QuotesTab kept an org's tiers in module-level variables.

1. **A request carries the org on screen when it is made.** The token getter reads the request org (`requestOrg()`, storage.js), which App sets as it renders — never an org closed over when the getter was installed.
2. **Every load into shared state takes the org when it starts and checks it (`stillOrg`) at each step that sets state** — the response, its body, its error, its loading flag. A load for an org switched away from sets nothing.
3. **A switch empties the shared lists before the new org's answers arrive.** Nothing of the last org is shown under the new org's name — not for a moment, and not for good when a load fails.
4. **What loads once is keyed by the org.** The tab area remounts on a switch (`key={activeOrgId}`); a component that never unmounts resets its loaded flags on the org (the profile panel); a list kept in the browser is stored under the org's id.
5. **No module-level variable holds an org's data.** A context or props, read in the render that draws it. An effect that copies settings into a module variable is a render behind, and keeps the last org's value across a switch and an unmount.
6. **A component never returns early between its hooks.** A role gate belongs where the component is rendered: in the render of a switch the role reads as a rep, and a gate inside it changes the hook count, so React throws.
7. **A switch is tested at runtime, on more than one surface,** with every request's token org logged against the org on screen. Settings hid the race (it remounts after the new org's settings load); Home showed it.

## 18b67. What Is Open Belongs To The Org On Screen — A Switch Puts It Back, And A Decision On The Role Or The Settings Waits For This Org's (hard rule)

**Origin (§0.174, 6 Oct 2026 — Jeff: "push dev and start the next batch"; §0.173's two findings).** §0.173 emptied the lists and remounted the tabs; the state above them outlived a switch. App's modal hook held 60 values with no reset, and its UI and calendar hooks held the open records, selections, forms and connections the same way: a contact's rail opened in Accelerep QA stayed open in Accelerep Test, showing QA's contact (observed), and an Undo offered for the last org's delete stayed on screen — its restore POSTs the rows into the org of the token (read from code). The Dispatch redirect decided in the render of a switch, on the role's rep fallback and the Dispatch-off defaults: on Dispatch in one org, a switch to another with Dispatch on went to Home (observed).

1. **A value that names the org's data — a record, an id, a selection, a form, a pending action, a connection — is declared with `useOrgBoundState`** in the hook that holds it, and the hook hands App `resetOnOrgSwitch`. In useModalState every value is the org's. In useUIState and useCalendarState a new state chooses: `useOrgBoundState`, or `useState` and a line in its KEPT list in tests/org-switch-reset.test.mjs — the tab, the device, a view preference — with the reason it outlives a switch.
2. **App puts them back on a switch only** — from one org to another, or to none — never on the first load, which keeps what a mount-time effect opened (the calendar return opens a Settings panel).
3. **The reset is App's first effect after the hooks it resets.** App's effects run in declaration order: the reset undoes what an effect above it set for the new org in the same commit (the calendar's fetch sets its loading flag). A child's effects run before App's, so an effect anywhere that sets an org-bound value in the commit of a switch — itself, through a function it calls, or in a component's body — is undone by the reset.
4. **A decision that reads the role or the org's settings waits for this org's** — `roleKnown` (the profile in state is this org's) and `settingsOrgId === activeOrgId` — and runs again when they land. In the render of a switch the role reads as a rep and the settings are the defaults: a redirect or a landing decided then acts for neither org. A gate in the render that only hides may read the fallback — it hides until the role lands.
5. **A reset covers what is open, not what lands later.** The answer to an action begun in the last org lands after the reset; it is checked against the org that asked (§18b66.2) before it opens, fills or appends anything. True everywhere since §0.175 (§18b68).

## 18b68. An Action Answers Only In The Org That Began It — It Checks The Org After Every Await, Before It Sets The Screen Or Sends Its Next Request (hard rule)

**Origin (§0.175, 6 Oct 2026 — Jeff: "push dev and start the next batch").** §0.173 checked every load and §0.174 put back what was open; an action's answer still landed after both, and an action that awaited and then sent again sent with the org on screen by then — dbFetch reads the org when it is called. A parse of every async path in src found 248 such points. Observed: a QuickLog save's answer offered a follow-up task for the last org's deal on the new org's screen, and Dispatch's new job sent its address and job POSTs with the new org's token; read from code, an invitation run's next ten went to the new org, and a team list built from the last org's settings was PUT into the new org's.

1. **An action takes the org it began in** — `const askedOrg = requestOrg();` — at its start, before its first await.
2. **After every await, and at the top of every .then/.catch/.finally or timer callback, it checks the org** — `if (!stillOrg(askedOrg)) return;` — before it sets shared state (the values §18b67 resets, the lists, the settings), sends a write, calls a helper that writes (`addAudit`, the SMS and calendar-event POSTs) or calls a parent back. A loop that awaits checks before each request. When the org has changed the action stops; what it already sent completes in its own org.
3. **A shared helper whose callers a switch remounts may stop by never settling** (`stopped()`, storage.js) — `putSettings`, the document upload. A helper with callers that stay mounted takes their check instead (the bulk client's `stillOrg`).
4. **The tests hold it:** tests/late-answers.test.mjs parses every async path in src and fails a late point with no check before it — a function the file declares that sends a write is a write where it is called (§0.283: a hook's one sender, `const send = (id) => dbWrite(…)`, hid its delete loop's DELETEs from the scan), and so is a writer the file takes from `useApp()` or a hook's call — a hook's handler or App's own, by the key a screen reads (§0.284: the contact rail's Save called `handleSaveContact` after its duplicate check, unseen); tests/src-scope.test.mjs walks every name read under src and fails one nothing binds.
5. **A late answer is tested in the pane by holding it:** a fetch wrapper holds the request and answers it with a made-up response after the switch — nothing is written in any org — and records every further request with its token's org; red with HEAD's file swapped in.

## 18b69. A Count Is The Length Of The List It Counts; A Hook Reads App's Helpers When It Uses Them; A Catch Leaves (hard rule)

**Origin (§0.176, 6 Oct 2026 — Jeff: "All I want showing are active deals - not closed").** Signed in as Karen, Jeff saw "2 opps" on four contacts whose rails listed one deal each, and 2 and 2 on two others: "I am concerned it is randomly correct and not accurately correct". The badge and the rail each had a filter — closed deals in one and not the other, three name matches across the badge, the rail and the delete check. Beside it: the data hooks copied App's helpers at their top, a render before App filled them (the deals load's quarter helper null on a remount; the delete check's deals and softDelete's toast a render old), and an activity save's catch fell through to the follow-up for an activity it had not saved.

1. **A count is the length of the list it counts** — the same function builds both (`activeDealsOf(contact, deals).length` beside `activeDealsOf(contact, deals)`), never a second filter written beside the list. What a contact's deals are lives once: src/utils/contactDeals.js — open deals, by id or by the legacy name in any case, never a prefix.
2. **A data hook reads App's helpers when it uses them** — in the handler, or in the answer — never while it renders: App fills the refs behind its deps after the hooks have run, so a copy taken at a hook's top is the render before's, and null on a mount's first render. A hook copies at its top only a helper that is the same from any render (tests/hook-deps.test.mjs names them, each with its reason).
3. **A timer clears only what it set.** The undo toast's timer compares the toast's id with its own before it clears it, so a softDelete from any render leaves a later toast alone.
4. **A catch leaves.** The code after a try is the success path; a catch that sets an error returns, or the follow-up, the reset and the close run for what was not saved. In src/hooks a test fails a catch that falls through (tests/activity-save.test.mjs).

## 18b70. A Change On Screen Is A Change Sent — Through The Hook That Owns The Record; The App's Dialogs Sit Above Every Layer (hard rule)

**Origin (§0.177, 6 Oct 2026 — §0.176's found (b) and (f)).** A deal's modal logged and deleted activities and posted, edited and deleted team notes through five callbacks that set a list and sent nothing — gone, or back, on reload. The activity delete in its hook had never run (no caller; its hook handed `showConfirm` alone). The app's confirm sat at z-index 1000, under every modal and rail: "Discard this lead?" opened unseen behind the lead form, and the follow-up prompt hid behind a contact's rail.

1. **A callback that changes a record sends the write, through the hook that owns the record** — `handleLogActivity`, `handleDeleteActivity`, `saveDealComments` — and answers `{ ok, error }`. A setter alone is a screen-only change (CLAUDE.md's persistent-data rule). tests/deal-modal-saves.test.mjs parses every handler that sets a shared list and fails one with no server call, outside a named allowance.
2. **The screen waits for the answer it shows.** A form, a draft or an edit resets only after its save; a failure keeps what was typed and says why; the button shows its spinner while the request is out.
3. **A delete that offers Undo waits for its DELETE first,** and a refused one puts the row back and says so — an Undo pressed while the DELETE is out could POST before it lands.
4. **The app's dialogs and toasts sit above every layer** — the confirm and prompt and the blocked-delete dialog at 100100, the follow-up prompt at 100050, the Undo toast and a task completion's notices at 100200 (§0.199); tests/layers.test.mjs scans every z-index in src and fails a layer that rises above them. Check a dialog in the pane by what is on top at its button.
5. **A handler that deals with an Escape marks it** (`e.preventDefault()`), and App's Escape — on window, after every handler on document — leaves a marked one alone; it closes an open confirm or prompt before anything under it.

## 18b71. One Delete Path Per Record — In Its Hook, Called By Every Screen, Its Rules Held On The Screen And The Server (hard rule)

**Origin (§0.178, 6 Oct 2026 — §0.176's found (a); Jeff: "Block it", "Confirm, no Undo", "add the delete to thee task rail").** The data hooks' delete handlers held the rules and had no callers; the screens deleted with their own code — a contact on an open deal went from the row menu without a confirm, no deal could be deleted at all, and no task from any screen.

1. **A record's DELETE is sent from one function in its hook** — `handleDeleteContacts`, `handleDeleteAccounts`, `handleDeleteDeals`, `handleDeleteActivity`, `handleDeleteTask` — and every screen that deletes calls it. tests/one-delete-path.test.mjs parses every DELETE under src and fails one sent anywhere else, or a delete function nothing calls (outside its named allowance — empty).
2. **The function holds the rules:** a confirm before any request; a record a rule keeps is kept and named; Undo only where a re-create is quiet (contacts, accounts, activities, tasks — never a deal, whose POST emails, fires webhooks and runs automations); Undo once the DELETEs have landed.
3. **A rule the screen checks over what it can see is the server's too** — the server reads the whole org with the same function (contactDeals.js through _openDeals.mjs), after its gates, and refuses with 409; a refusal names nothing the caller may not see.
4. **The button is offered to whom the server allows** — account, deal and lead deletes to an Admin (each asks ownership, then the Admin gate — state §0.16). A quote's DELETE is an Admin's too (quotes.mjs's own gate); no screen offers one.
5. **A delete follows what the server does with what hangs off the record** — an account's sub-accounts are promoted, not deleted; the confirm says so and Undo puts them back.
6. **A delete's audit line is the server's.** Each DELETE writes `<record>.deleted` with the row, once the row is gone; the screen writes none of its own — a line written before the answer logs a refused delete as one, and a deleted one twice. tests/one-delete-path.test.mjs pins both halves.
7. **A layer's own Escape yields to every layer above it.** A rail's listener is on document and runs before App's on window, so it skips an Escape while the app's confirm or prompt is open — as it does for the activity viewer — and App closes the dialog; without that, one Escape closed the dialog and the rail under it. The test scans every rail's Escape listener.

## 18b72. A Control Is Offered Only Where It Acts — Select Where Rows Can Be Ticked, A Row's Checkbox In Select Mode Alone (hard rule)

**Origin (§0.179, 7 Oct 2026 — §0.178's found (c) and (d); Jeff: "Hide Select there", "Only in Select mode").** The Pipeline's default List view offered Select and ticked nothing, so an Admin's deal delete hid behind a view switch; Select showed in the Forecast view, on a phone and in Contacts' Company layout, none of which tick a row; and a Kanban card ticked on hover outside Select mode. §18b50 is its kin for settings: offered only where enforced.

1. **A control is offered where it does something.** Select and its Delete (N) show only in a view whose rows tick; a view that ticks nothing hides them, and entering it leaves Select mode. tests/select-where-tickable.test.mjs lists every Select toggle under src and fails a new one until it is checked there.
2. **A row's checkbox shows in Select mode alone**, in every view; outside it a click opens the record.
3. **A view's header and rows share one grid** (`listCols`): a column added to one is added to both.

## 18b73. A Changing Border Is Written Side By Side (hard rule)

**Origin (§0.179, 7 Oct 2026).** React re-sets only the style properties whose values changed. A style that set a changing `border` beside one side of its own lost that side whenever the shorthand changed — a ticked Kanban card's stage edge and a hovered lead card's accent (observed), a selected dispatch job's priority edge, a selected crew's colour edge, a chip's divider. React's console warning named it first: "Updating border borderTop".

1. **When a border changes with state, set each side by itself** — the changing edge on the sides that change, the accent on its own — never the `border` shorthand (nor `borderColor`, `borderWidth` or `borderStyle`) beside a side it overlaps.
2. **A part changing under a fixed whole is fine** — `border: 'none'` beside a changing `borderBottom` draws as meant.
3. tests/border-sides.test.mjs parses every style object under src and fails a changing border property that overlaps one it is not a part of. Style objects merged by spreading are not followed: a spread that brings a side under a changing shorthand needs the same care.
4. **A React warning in the console is read, not skipped** — this one named the bug before anyone saw it.

## 18b74. Escape Closes The Layer On Top, And Only That One — A Layer Above The Rails Takes It First And Marks It; Every Listener Leaves A Marked One Alone (hard rule)

**Origin (§0.180, 7 Oct 2026 — §0.178's found (a)).** The document layers open above the record rails and the deal modal and had no Escape of their own: an Escape over a document closed the rail or the modal under it and left the document open. Fourteen other listeners acted on an Escape a layer above had already handled, and the activity viewer opened under the task rail that opens it. §18b70.5 (a handler marks the Escape it deals with) and §18b71.7 (a rail yields to the dialogs) are its first two steps.

1. **A layer that opens above the rails takes its Escape first** — `useEscapeLayer`: on document, in the capture phase, before every rail's listener (document, bubble) and App's (window). It marks the Escape it takes, and lets it pass unmarked while a layer above it is open (the app's confirm or prompt, another document layer).
2. **Every keydown listener that reacts to Escape checks `e.defaultPrevented`.** tests/escape-layers.test.mjs parses every one under src.
3. **A layer closes on Escape as it closes from its backdrop** — the document rail's description saves (the focused field blurred, so its own save runs); the upload rail does not close mid-upload; and every control that closes a layer keeps the same rule (the upload rail's ×).
4. **The z-order is the Escape order.** A layer Escape closes first sits above what it closes after: the activity viewer above every record rail (tests/activity-view.test.mjs reads the rails' z-indexes).

## 18b75. A Request A Screen Sends And Leaves Reports Its Own Refusal; A Record Is Named By Its Own Columns (hard rule)

**Origin (§0.181, 7 Oct 2026 — §0.180's found (a) and (b)).** The documents hook threw on every refusal, and the screens that call it send and move on: a refused description, category, visibility, delete, restore, link, unlink, download or preview was an unhandled rejection with nothing on screen, and two screens acted as if it had worked — the rail closed on Delete before the answer, the link picker closed on Done. And the link picker named tasks, activities and deals by fields they do not have. §18b1 (dbFetch resolves on any status) and §18b71 (a delete's rules in its hook) are its kin.

1. **A handler a screen calls and leaves reports its own refusal** — what was not done and why, in the app's message, in dbWrite's words (`refusalOf`), for the org that asked only — and resolves `{ ok }`; it never throws. A handler that throws (a load, an upload) is caught at every call: tests/document-refusals.test.mjs runs the documents hook and parses every call under src, and places every handler the hook returns.
2. **A screen that waits for the answer acts on it** — it closes on success (the rail when its document leaves the library) and stays on a refusal (the link picker, with the choice).
3. **A record is named by the fields its table has** — a task's `title`, an activity's `subject`, a deal's `arr`; tests/document-link-names.test.mjs reads db/schema.ts. A field no table has reads as undefined and the screen shows its fallback, quietly.
4. **A yyyy-mm-dd day is read at local noon wherever it is shown** (`parseLocalDate`) — the documents' formats with the rest of the app (dateLocal.js).

## 18b76. A Write Asks What Its Read Asks; A Control Is Offered To The Roles That Write (hard rule)

**Origin (§0.182, 7 Oct 2026 — §0.181's found (a)–(d)).** documents.mjs read every document through `canSee` and wrote none through it: a document a user could not see could still be changed, versioned, restored, linked, unlinked or deleted by its id, and an upload URL could be minted for an existing document's version-1 object. And every document screen offered every edit to roles the server refuses. §18b72 (a control is offered only where it acts) is its kin for views, §18b45 (a read scope is not a write authority) for the CRM records.

1. **A write to a record the caller reads through a rule reads it through that rule first** — documents.mjs's `writableDoc`: in this org, and `canSee` — and answers in the read's words (403 Forbidden, 404 Not found). A delete or an unlink of nothing is done, not refused. tests/integration/documents-access.itest.mjs proves it as a rep, an Admin (no bypass, on reads or writes), the owner and a named person; tests/document-access.test.mjs pins each branch.
2. **A key the server signs names nothing that exists** — an upload URL for a new document is refused an id a document holds, this org's or another's.
3. **A screen offers an edit to the roles the server lets write** — `canEditCrm`, requireWrite's list; a reader sees the record read-only (its pill, its text, a disabled control), never a control the server refuses. tests/document-access.test.mjs parses every document screen: each reference in the markup to a write, or to a function that reaches one, sits under `canEdit`.
4. **A view follows what its write moved** — the rail's version history reloads when the version moves, keeping its list while it does.

## 18b77. A Choice Of People Is A Type-Ahead Of This Org's Members, Stored By App Id And Checked By The Server; A Record Named In A Write Is The One The Server Finds (hard rule)

**Origin (§0.183, 7 Oct 2026 — §0.182's found (a)–(d); Jeff: "for number 2 build a picker", "Owner or an Admin", "A type ahead multi select instead of a prebuilt list … it could be very unusable with a larger population of users").** A Specific document had no way to choose anyone, its list unchecked and compared with a Clerk id; anyone who could see a document could change who sees it or delete it; a link stored the record the browser named, under the browser's name. §18b76 (a write asks what its read asks) is its kin; §18b22 (the identity split) is why the id is the roster's.

1. **A choice of people from the org is a type-ahead, never a list of everyone** — the deal Contacts field's kind: the chosen as chips with an ×, a search offering the names that match, a few at a time. A list of the whole org does not scale with the org. A choice of one person is the same search with the one chosen as a chip with its ×: a member's manager on Settings → Users, since §0.212 (§18b102 rule 7).
2. **People are stored by their app id (users.id) and checked by the server against this org's roster** — the id a rep's directory carries and an invited member already has; a Clerk id is not a member's id. A list the rule needs filled (Specific) is refused empty. A member's manager too, since §0.212: `profile.managerId`, a member of this org and never the member themselves, asked where a write names it anew (§18b102 rule 9).
3. **Who sees a record, and its delete, are named by one server rule that the record carries to the screen** (`mayManage` → `canManage`): the screen offers the control by the flag, the server refuses by the rule.
4. **A record a write names is the one the server finds** — in this org, visible to the caller by its own list's rule, stored under its own name; one that is not there and one the caller cannot see answer alike (§18b71.3).

## 18b78. A Crash In A Layer Keeps The Page; A Crash Nothing Else Catches Shows A Reload, Never A Blank Page (hard rule)

**Origin (§0.184, 7 Oct 2026 — §0.183's found (a); Jeff: "Add the boundary (Recommended)").** Each tab had its own ErrorBoundary and nothing else did: ModalLayer's rails, modals and app dialogs and the quick log sat outside every boundary, and nothing wrapped the root, so a render error in a rail — §0.183's stale module, "useState is not defined" in the document rail's picker — took the whole app with it. §18b70.4 (the app's dialogs above every layer) is its kin.

1. **A layer host sits inside a LayerBoundary** — ModalLayer and QuickLogFab do, and tests/layer-boundary.test.mjs fails either outside one; a new host goes inside one and into the guard's list. Since §0.185 every layer App renders does — the header, the meeting prep panel and the leave guard too — and the guard finds one that does not (§18b79.4).
2. **A crash closes what crashed and says so** — `onCrash` puts back the state that rendered it (ModalLayer's: the org switch's reset, every layer closed; the quick log's: its panel), so it is not rendered again; the message says what was lost and offers Dismiss; the page under it stays as it was.
3. **The boundary's message sits above every rail and modal and under the app's dialogs and toasts** (§18b70.4; tests/layers.test.mjs).
4. **The root has a boundary outside every provider** — a crash nothing else catches shows a page and a Reload, never a blank one.
5. **A boundary is proved by a real crash in the pane** — react-dom/server does not run one, so the tests pin its parts and the pane catches a crash a made-up answer causes, nothing written.

## 18b79. A Crash Closes What Is Open And Keeps What Is Remembered; A Boundary Holds Only What Renders Below It (hard rule)

**Origin (§0.185, 7 Oct 2026 — §0.184's found (a) and (b); Jeff: "fix both a and b when you have the chance").** ModalLayer's boundary closed the layers with the org switch's reset, which also emptied what the reminders remember, so every reminder dismissed or snoozed came back after a crash, with its chime; and the meeting prep panel was markup App worked out in its own render — a boundary put around it could not have caught what threw there. §18b78 (a crash in a layer keeps the page) is its kin.

1. **A crash puts back what is open, not what is remembered** — a list a crash must not empty (the alerts dismissed and snoozed; the reminders fired, snoozed and waiting their turn — §0.200; a task completion's notices — §0.199) is registered apart (`remembered`); an org switch puts back both, a crash the layers alone (`closeLayers`).
2. **What was open at a crash, and would open itself again, counts as seen** — the due-task reminder open then may be what crashed; its checker would reopen it, and it would crash again.
3. **A boundary catches only what renders below it** — markup worked out in the parent's render (an inline function, a list computed in the return) throws in the parent, above the boundary: cut it into a component of its own, and render that inside the boundary.
4. **The guard finds the layers, not a list of them** — tests/layer-boundary.test.mjs parses App's render: a component outside a boundary must be the frame, nothing outside one is drawn fixed, no boundary holds markup App's render works out, and every LayerBoundary closes something (`onCrash`).

## 18b80. Every App Layer Has A Place In The Escape Order, And Takes Its Escape While Nothing Above It Is Open (hard rule)

**Origin (§0.186, 7 Oct 2026 — §0.185's found (a); Jeff: "fix the escape one too when you have the chance", then "App-level 12 now").** Twelve app layers had no Escape at all — the meeting prep panel, the three import windows, the two merge reviews, the SPIFF claim, the blocked-delete notice, both task reminders, the quick log and its follow-up, the leave guard — while the shortcuts list promised "Esc — Close modal or popover". §18b74 (the layer on top takes the Escape and marks it) is the rule this completes.

1. **The app's layers have one order, top first, by the z each draws** — `ESCAPE_ORDER` (src/utils/escapeOrder.js); at one z, the one later in the page. A new layer takes a place in it: tests/escape-order.test.mjs fails a layer without one, a place without a layer, the order out of z order, and a z its file does not draw.
2. **A layer's own Escape passes while one above it is open** — `useEscapeLayer(open, close, escapeBlocked('<its name>'))`, App's `openLayers` saying which are open: one Escape closes the layer on top, and only that one, whatever order the listeners were added in.
3. **Escape does what the layer's own close does** — its ×, Cancel, Skip or backdrop, one function for all of them: a reminder is dismissed and the next shows, the quick log closes with its draft kept, the leave guard is Stay.
4. **Nothing mid-save closes on Escape** — an import running, a merge saving, a claim being submitted, a guard's save out: the Escape is refused. Since §0.252 nor by any other close — §18b127.
5. **The draggable windows share one place** — among themselves the last opened is on top (useDraggable; a press no longer raises one), in one band under the task popups since §0.403 (§18b217 rule 1). Each one's Escape asks, when it comes, whether it is the window drawn on top — §18b127 rule 4.
6. **In-tab layers are in the order since §0.230** (§18b116): the CRM tabs' in Escape in the tabs' batch 1; Dispatch's, Settings' and the inline Escapes in batches 2-4 (§0.231-§0.233; docs/OPEN_ITEMS.md §4.1); since §0.233 every in-tab layer is in the order and tests/tab-layers.test.mjs's KNOWN is empty — it fails on any layer under the tabs it does not name, and on any inline Escape in src that reads no mark (§18b116 rule 4). Before, fifteen files drew fixed layers with no Escape at all, and eleven more handled one somewhere (§0.186's found (a), the audit).

## 18b81. A Layer Drawn Over The Page Is Drawn Outside .app-container; A Screen Replaced Keeps Its Ways In (hard rule)

**Origin (§0.187, 7 Oct 2026 — §0.186's found (c); Jeff: "the prep panels were opening underneath and not visible unless you click away from them").** The meeting prep panel opened under the rail its Prep was pressed in: App drew it inside `.app-container` — `position: relative; z-index: 1`, a stacking context — so it sat under every layer drawn outside it, whatever its own z. And it had no way in for months: the Prep the contact and account panels offered went with them when the rails replaced them (27 May), and nothing said so. §16's menu rule (an ancestor's transform traps a fixed box) is its kin.

1. **A layer that must sit over a rail, a modal or the deal window is drawn outside `.app-container`** — beside ModalLayer in App's render, inside its own LayerBoundary (§18b78), or through `createPortal(…, document.body)`.
2. **A z-index orders only inside its stacking context** — every z inside `.app-container` sits under the container's 1. The escape order (§18b80) puts the layers drawn there — the header's panels — last, under every layer drawn outside it: the notes popover at 998 above the search results at 1199.
3. **The guard reads App's render** — tests/escape-order.test.mjs: the container is a stacking context, and the layers drawn inside it are the header's panels and no other, last in the order.
4. **A screen replaced keeps its ways in** — list what the old screen opened, and carry each to the new one or record its removal. tests/meeting-prep.test.mjs pins the meeting prep panel's three: the contact rail, the account rail, the deal window.

## 18b82. A Deal Is Read By The Names A Deal Has (hard rule)

**Origin (§0.187, 7 Oct 2026 — Jeff: "finish it and include the open pipeline fix").** The rails' open-deal rows read each deal's amount from `o.value` — a deal's is `arr` — and showed none, ever. The class, found by a parse: the account rail's close date from `o.closeDate` (a deal's is `forecastedCloseDate`), the Pipeline list's next step from `opp.nextStep` (a deal's is `nextSteps`). A name a deal does not have reads `undefined`; a display that reads only it renders nothing — no error, nothing to see but an absence.

1. **The names are the opportunities table's** (db/schema.ts) — the client keeps them (useOpportunities makes `arr` a number and adds `closeQuarter`).
2. **A fallback is harmless; a missing name read alone is the bug** — `o.arr || o.revenue` reads `arr`; `o.value ? … : ''` reads nothing.
3. **A list built with more says so** — a map returning `{ ...o, flags }` — and the names it adds are read off that list only. A cut of it carries the same (`stuckDealsAll.slice(0, 8)` keeps its map's `daysSince`): the guard follows a list's name through each declaration it goes by, each name once (§0.352). A list it reads is one named for deals — `…Deals`, `…Opps`, `…DealsAll` — so a deal list is named so.
4. **The guard is a parse, not a list** — tests/deal-fields.test.mjs walks src/ and netlify/functions/: every field read off an element of a deal list, or off a variable named for a deal, against the table. The reads left are recorded with their reasons (KNOWN), and a recorded read no longer made fails too.

## 18b83. A Value One Endpoint Computes Is Written By That Endpoint Alone; A Switch The Server Reads Has A Control (hard rule)

**Origin (§0.188, 7 Oct 2026 — §0.187's found (b); Jeff: "fix the AI score one when you have the chance").** A deal save sent the deal the window opened — its AI score too — and the deal PUT, applying every key it is sent, wrote it back over the score ai-score.mjs had just kept. And ai-score.mjs, the deal window and the Pipeline all read `aiScoringEnabled`, which settings.mjs saved and no screen sent: a feature built, and off in every workspace for good.

1. **A value an endpoint computes is not taken from a save** — the deal's sanitize builds no `aiScore`; ai-score.mjs alone writes it (tests/ai-score.test.mjs, a parse of every function file). A form that starts as a copy of the record carries every column back on every save; a column the form does not own must not be read from the body.
2. **A switch the server reads has a control, or is recorded as having none** — a key in both halves of settings.mjs with no screen that sends it is a feature nobody can turn on. The control sits with its kin (Features & AI) and its caption says what it sends.
3. **A score is the user's to ask for** — nothing scores a deal on open: a score sends the deal to Anthropic and writes the audit log.
4. **A detail tab's Save calls the save** — never `requestSubmit` on a form the tab unmounts; a missing field opens the form, where its error shows.

## 18b84. Every App Layer's Escape Decides By The One Order — App Closes The Layer On Top, And Whatever Takes An Escape Marks It (hard rule)

**Origin (§0.189, 8 Oct 2026 — §0.187's found (a) and its class; Jeff: "fix the Escape handler order next").** App's own Escape handler closed from a list of its own, not the order the screen draws: the shortcuts before the rails drawn over them, the notifications before the search results, the coaching note after layers under it. And every listener that decided whether an Escape was its own kept a list of what sat above it — each missing a layer — while the rails took an Escape without marking it, so App closed a layer of its own under the rail on the same keypress. Seen with HEAD's files: one Escape closed a contact rail and the shortcuts list under it; a task being written lost its draft to the second Escape after the shortcuts list had opened and closed. §18b74 (the layer on top takes the Escape and marks it) and §18b80 (one order, by the z each layer draws) are the rules this completes.

1. **App closes the layer on top, and only when it is App's** — `topLayer(openLayers)` names it; a layer that takes its own Escape (a rail, a document, a window) is left to it, and nothing under it closes. The open layers reach the handler through a ref, set every render before the early returns.
2. **A layer's own listener asks the order** — `escapeBlocked('<its name>')`, never a list of what sits above it. A layer that keeps itself open on Escape (a rail keeping its draft) still takes the Escape.
3. **Whatever takes an Escape marks it** — `e.preventDefault()`, so every listener under it leaves it alone.
4. **The guard runs every pair** — tests/escape-order.test.mjs: of any two layers open, one Escape closes the upper, however each takes its Escape and whichever listener was added first; parses tie the model to the code (App's cases, each listener's hold and its mark).

## 18b85. A Control Opens A Screen That Is Drawn — A Replaced Screen's Open-State Goes With It; A Name The Context Gives A Meaning Of Its Own Is Never Handed On Raw (hard rule)

**Origin (§0.190, 8 Oct 2026 — §0.189's found (a) and its class; Jeff: "fix the Add contact one when you have the chance").** The rails replaced the contact, account and task modals and the contact and account panels, and their open-states stayed. The Company view's "Add contact" set `showContactModal`, which nothing drew: it opened nothing and locked the page's scroll. The header's search results set App's own `viewingContact` and `viewingAccount` — the context's setters of those names open the rails, and App handed the header its own — so a contact picked in the search opened nothing and locked the page until a reload.

1. **A replaced screen's open-state goes with it** — every control that set it opens the replacement, and the state, its terms in the scroll lock and the key handler, and its destructures go in the same batch.
2. **One name, one meaning** — when App's context gives a hook's name a value of its own (`setViewingTask`; `setActiveTab`, which is `navigateTo`), App hands a component the context's value, never the hook's setter under that name.
3. **A state drawn and never opened is recorded with its reason** — tests/open-states.test.mjs, KNOWN — until it is given a way in or retired.
4. **The guard parses** — every open-state the two hooks keep is drawn (in JSX, or a render guard) and opened, or recorded; App's context gives no hook name a second meaning but those recorded, and none is handed on raw.

## 18b86. A Record Of Evidence Takes Only The Entries The App Sends, Each Behind The Gate Of The Work It Records; A Read Keyed By Person Holds The Caller To Their Own (hard rule)

**Origin (§0.191, 9 Oct 2026 — OPEN_ITEMS §1's small security closes; Jeff: "start with fixing 1-4 above").** audit-log.mjs's POST wrote any `action` and `entityType` a member sent (only quote events were refused, §0.156), so a rep could post `user.role` under their own name; and its one gate, `requireWrite`, refused a Dispatcher the Dispatch entries their own work makes. recommendation-log.mjs took `?rep=` and the body's `repName` as given: a rep read a teammate's log, and wrote rows in a teammate's name that silence that teammate's alerts. The Leads tab offered every write control to roles the server refuses.

1. **An endpoint a client writes evidence through takes a list, not a deny-list** — the exact pairs the app's own call sites send (`_auditClientEntries.mjs`), refused before anything is written; every other event is the server's to write as the work happens.
2. **Each entry sits behind the gate of the work it records** — a CRM entry the CRM write roles, a Dispatch entry the Dispatch gate — not one gate for the endpoint.
3. **The list and the call sites are one set** — a parse of every call site resolves each pair and finds it listed, and every listed pair has a call site (tests/security-closes.test.mjs); a new call site adds its pair in the same batch.
4. **A read or write keyed by person holds a caller who cannot see the whole org to their own key**, from the server's own lookup of the caller — never the query string's or the body's; no key found reads and writes nothing (18b19).
5. **A CRM screen draws its write controls for `canEditCrm(userRole)` alone**, as the server's `requireWrite` allows; a control the server refuses is not drawn.

## 18b87. A Person On A Record Is Their Id — A Name Is For Display, And Two Lists Are Never Paired By Position (hard rule)

**Origin (§0.192, 9 Oct 2026 — OPEN_ITEMS §4.2; Jeff, 1 Oct: "key both on contactIds").** Five places counted a deal's engagement from `activity.contactName`, a field nothing writes: the Contacts tab read 0 / 0 / 0 for everyone, the rail's dots were all stale, Home warned on every $20k deal, and the AI score was told "Contacts engaged: none" and called an emailed contact unresponsive. The deal form removed a contact by removing the name and the id at one index of two lists that can be out of step.

1. **Who is on a record, and who an activity was with, is read from the ids** (`contactIds`, and the legacy `contactId`), one rule for every screen and the server — `src/utils/dealEngagement.js`. A name is looked up from the id (the caller's list, or an org-scoped query), and a merged duplicate reads as its survivor.
2. **A record's name text is display, and the fallback for a record saved before ids** — matched by whole name in any case, never a prefix, never a guess between two.
3. **Two lists that describe one set are never paired by position** unless they are proved in line; a row records the ids and the places it stands for, and a remove removes those.
4. **A field nothing writes is not read** — tests/deal-engagement.test.mjs's G1 holds `contactName`; a guard per phantom class.

## 18b88. An Owner Id Moves Only With Its Owner Name — A Save That Sends The Stored Name Keeps The Owner; A Refusal Is Shown Where The User Is (hard rule)

**Origin (§0.193, 9 Oct 2026 — PROD; Jeff: "I am in production and I cant close lost a deal. it is stuck here").** Two members of one org read "Jeff Russell". Every update resolved the owner name it was sent, changed or not, so every save of a deal naming him answered 409; and the Closed Lost dialog put the refusal in the deal window, which had closed — and the deal window drew its own refusal under itself.

1. **An update re-resolves an owner name only when the name changed** — `keepsOwner` (exact stored text, a row with an owner id), asked by `ownerIdForUpdate`; every update path passes the row it loaded (tests/owner-kept.test.mjs parses the calls). Since §0.365 the saves ask `decideOwner` with the row they loaded instead (`ownerDecided`, §18b179 rule 16); since §0.369 an activity's owner never moves on an edit (`activityOwnerOf`, §18b179 rule 20), and `ownerIdForUpdate` — with `stampOwnerId` — has no caller left (tests/owner-kept.test.mjs parses the calls of all three).
2. **Every writer that changes a stored owner name writes the owner id with it** — the bulk PUTs through `rekeyBulkOwners`, merge.mjs through `mergedOwnerId` — so an unchanged name always means an unchanged owner. An ambiguous name changes neither.
3. **A refusal is shown in the layer the user is looking at** — a dialog that saves answers `{ ok, error }` and shows it; an overlay a window owns is drawn by that window; Escape over it dismisses it, not the work under it.
4. **The ambiguous-owner 409 says what to do and carries no member's email.**

## 18b89. A List Cut By Typed Text Ranks What Was Typed And Says What It Holds Back — One Matcher; The Account Picker Offers Create Only For A Name No Account Has (hard rule)

**Origin (§0.194, 9 Oct 2026 — PROD; Jeff: "Account search fix first"; then "List matching sites below", "50, then 'N more'", "Keep 5 per group", "Keep 6 per group", "Yes, listed below own-name matches").** In the UKG org 55 accounts held "ineos"; the account picker drew the first 8 of one substring match in the order the GET sends (by name, C.UTF-8 — capitals first) and said nothing of the rest, so "Ineos Acetyls - Texas City", 55th, never showed; "Ineos - Acetyls" matched nothing and offered to create it again. Fifteen more typed lists cut the same way, and the document share picker's count line took the focus from its field. Kin: §18b77.1, §18b24.

1. **A list that cuts or ranks by typed text asks `src/utils/searchMatch.js`** — every word typed; case, accents and punctuation aside (an apostrophe joins: O'Brien is obrien); ranked starts-with → every word starts a word → anywhere → found only beside the name (company, email, parent); A–Z by the search key within a rank, then the list's own order. Nothing typed — or only punctuation, which the matcher reads as nothing — is the list as it came; a field that waits for typing gates on `searchKey(text)`, never the raw length. A field whose matching rule is under question in OPEN_ITEMS keeps its current behaviour until Jeff decides, and still announces its cut. Typed lists drawn whole, never cut, are OPEN_ITEMS §4.8's.
2. **A cut is announced:** `{ shown, more }` and "N more — keep typing", drawn in the function that asked, on a line whose `onMouseDown` keeps the focus in the field. A single list that scrolls draws `SEARCH_LIMIT` (50) and sticks the line to its foot. A grouped box keeps the per-group count Jeff chose and draws each group's count under it — the header's search five a group, Dispatch's New Job customer field six ("Keep 5 per group", "Keep 6 per group": both scroll, and show more than one list at once). A box that does not scroll passes its own count (the quick log, six). A function that hands the matcher's answer back as it is passes the count to its callers, who draw it (`peopleMatching` → the document share picker, and since §0.212 the profile page's Manager box). tests/search-match.test.mjs holds the class: G1 fails a `.slice(0, n)` of typed matches it can follow through declarations, G2 a matcher call — or a call of a function that hands its answer on — whose count is not drawn so. G1 cannot see a list held in React state: the duplicate warnings' `dupWarning.slice(0, 3)` (AccountRail, ContactRail) are named in G1_BLIND and recorded in OPEN_ITEMS §4.8, not held. A cut G1 finds and is right is named in G1_ALLOWED with its reason.
3. **The account picker offers Create only for a name no account has:** `pickerRows` compares the name typed, as the matcher reads it, with every account of any tier. When one has it — another spelling of a saved name, or a site's name in the deal window — there is no Create: the row whose name is the one typed is listed first, before the cut (so fifty other matches never push it out; in the deal window a site typed in full comes before the accounts — Jeff, 10 Oct: "First, above the accounts"), or, where no row has the name (in the deal window, a site whose account is not in the user's list), a line saying it is a site. Two accounts can share a name (UKG's two "Shell - Port Allen", a unit and a site): the one a drawn row offers is the name typed, and no line is drawn. Punctuation alone offers nothing; under matches Create reads "None of these — create". Since §0.198 a Save saves the row picked (§18b91). Dispatch's Create and save are its own (OPEN_ITEMS §4.4).
4. **The account picker names a unit's or a site's parent on its row, finds a row by its parent's name below every row its own name answers, and leads from a hidden tier to the parent:** the deal window lists every account but sites; a site whose OWN name matches — never its parent's — is listed after every account (unless its name is typed in full: rule 3) and picks its parent as the Account and itself as the Site Name (`pickerRows`, `onSelectSite`). Since §0.198 New Task's Account and an account's Parent are this picker too (§18b91); the header search's rows and Dispatch's lists do not name the parent yet (OPEN_ITEMS §4.8, §4.4).
5. **The matcher keeps each row's keys with the row** — a WeakMap from a row to its texts' keys, found by the text — so a key never changes an answer (a row renamed in place is read by its new name). Keys are kept only for rows that have been searched, at most ROW_TEXTS (eight) texts a row, and they go when the app drops the row (an org switch included); a row the app still holds keeps its keys, shown or not. A list of plain texts keeps nothing. tests/search-match.test.mjs holds it: no other store at the module's top.

## 18b90. A Member's Name Is One The Org Has Not Got — Every Writer Decides It Through One Rule; Where Nobody Can Be Asked, A Taken Name Is Numbered (hard rule)

**Origin (§0.196, 11 Oct 2026 — batch B of §0.193's PROD fix; Jeff, 9 Oct: "Split: prod fix first", "Number it", "Yes, Full name wins").** Deals, tasks and leads are assigned by name, and the resolver refuses a name two members share (§0.193): two rows of Jeff's prod org read "Jeff Russell", so every assignment by it was a 409. Nothing stopped such a pair being made — the self PUT, the Admin PUT, the create and the invite took any name; the first sign-in, the sync and the restore wrote Clerk's or the file's; a stored name kept its stray spaces — and the profile panel re-sent a stale First/Last on every toggle, rebuilding an old name.

1. **Every writer of `users.name` decides it through `src/utils/memberName.js`** — users.mjs (the self PUT, the Admin/Manager PUT, the create, the invite), `ensureRosterRow`, users-sync, the backup restore; the team import's check on screen uses its key. THE GUARD in tests/member-names.test.mjs (a parse of every function file) lists the writers: a new one is decided there first, then listed.
2. **The same name is `nameKey`** — whitespace collapsed, trimmed, any case — against every member of the org, invited and deactivated too, read fresh (`memberNamesOf`, never the roster cache), never another org's. A write that keeps its own row's resolver key (trimmed, any case) is let through, so a pair made before the rule stays editable and is renamed apart, never respaced onto the other. Names are trimmed on write, never collapsed.
3. **Where a person chose the name, a taken one is refused** — a 409 `{ error, field: 'name', code: 'NAME_TAKEN' }` in words that name no address, shown where it was typed; a refused invitation never reaches Clerk. **Where nobody can be asked, it is numbered** — "Pat Smith (2)", cut to the column's 255 — and the restore says whom it renamed once the row has landed (a member the file gave no name, on its own line).
4. **A name the server rebuilds is decided as rebuilt:** sanitize builds the name from First/Last first, so a Full name typed on Settings → Users is sent with First and Last cleared (`memberChanges`, memberSave.js — §18b102 rule 2; Jeff: "Yes, Full name wins"; until §0.211 the box cleared them in the form), and a restored member keeps First/Last only when they spell its name.
5. **A member's own save sends only what it edits** (a toggle its one key, Save Profile its section's seven fields — the server merges the rest), shows and undoes a refusal, and adopts the stored row it is answered with — its name into the roster on screen too, where screens find "me" by name.
6. **A row from a file keeps its own name only when the insert is sure to skip it** — its id, email or Clerk id is a member's of THIS org, or its id or email is missing (NOT NULL). An earlier row of the file never excuses a later one (the insert may skip the earlier one: its id can be another org's). An id or address that is blank or not text (`''` and `0` insert), or a row with no free name left, the id included, is not restored, and is an error of the restore. The proof puts a hand-edited file through the table's own keys and finds no pair.

## 18b91. A Pick Is Saved As The Record Picked — A Name Typed And Not Picked Is One Record Or A Refusal, Never The First Of A Name; A Field Nobody Touched Keeps Its Link (hard rule)

**Origin (§0.198, 11 Oct 2026 — OPEN_ITEMS §1 item 1, batch 1; Jeff, 11 Oct: "Split into batches", "One match saves, two refuse", "Keep what fits", "Move them up", and his twenty-two decisions, D1–D22).** Every save that linked an account, deal or contact looked the record up again by NAME and took the first of that name — in any case, in any tier, merge-archived rows included — and the accounts GET orders by name only, so which of two twins came first was not fixed. The contact rail, Log Activity, New Task and the deal window did it on every save, not only after typing: a notes-only edit could move a contact, activity, task or deal to a same-named twin (UKG's two "Shell - Port Allen": an empty business unit, and the site with 2 contacts). An account's Parent took the first account of the clicked name, itself included, and the deals endpoint dropped the `accountId` the form sent. Kin: §18b87 (a person on a record is their id), §18b89 (one matcher).

1. **A pick is saved as the record picked.** A field that links a record holds the id of the row clicked, and its Save resolves the field through `resolveLink` (`src/utils/pickLink.js`) — the contact rail (`railLinks.js`), Log Activity (`railLinks.js`), New Task (`taskLinks.js`), the deal window (`dealAccount.js`) and an account's Parent (`accountParent.js`), each handing it its FULL list and an `eligible` predicate. No save finds a record by name with a `find`. tests/pick-link.test.mjs's HOSTS lists the screens on the shared account picker and which of them offer Create.
2. **A field nobody touched keeps its stored link exactly — and an edit's Save leaves it out** — the text and the id it opened with, captured ONCE when the rail or window opens (a ref, never recomputed from the live row) — even when another record has the name, when the record is outside a rep's list, or when it was merged away. A field picked over and typed back is not untouched: it is asked again. The helpers say which fields nobody touched (`untouched`) and return, for each, exactly what it opened with — never the linked record's own name. Each screen names those fields with `leaveOut` (`src/utils/leaveOut.js`) on an EDIT only (a new record's prefill is what it saves), the hook sends `sentBody`, and the endpoint's merge keeps what is stored and answers the stored row, which the list then shows. Origin (§0.198's pre-ship round, 12 Oct; Jeff: "One rule for every link"): whatever an untouched field sent could overwrite something — the merged-away account's name over a contact's Company (the merge renamed the text and left the id), a chip with no name for a task's contact the caller's list does not hold, a screen's old copy over a link a merge or another session had moved since. The deal window leaves its Site Name out with an untouched Account when that is as it opened too: the endpoint's lift keeps a Site Name only when an id is sent. tests/leave-out.test.mjs is the class's guard.
3. **A name typed and not picked is one record or a refusal, never the first of a name.** It is matched by `searchKey` (case, spacing and punctuation aside) against the live, eligible records: exactly one saves, under the record's own spelling; two or more are refused and the list names each one's parent (or a deal's account and stage); none is refused; punctuation alone is typed text and matches nothing; a cleared field is no link. In the deal window a site typed in full is its row clicked (its parent the account, itself the Site Name), a site whose account the user cannot open is refused with the picker's own sentence (`siteOutOfReach`), and a site whose account is listed but takes no deal (merged away, or a site itself) is refused as a site (`siteNotAccount`) — the deal window's line for each says the same (`siteLine`). A name only merge-archived records have is refused naming the record each was merged into ("“Shell Oil” was merged into “Shell” — pick “Shell”.", `survivorOf`), and the picker offers no Create for it: Create would make the merged-away record again. Every refusal is worded by `linkRefusal`, is shown where the user is — a rail scrolls its banner into view — and saves nothing.
4. **A link the user cannot open is said, not dropped or moved** — "An account you can't open" / "A deal you can't open" (or the name the record stores, then "(an account you can't open)"), with an × that removes it; untouched, a Save keeps it (`HiddenLink.jsx`, on all five screens).
5. **Merge-archived accounts and contacts leave every picker** (the last four — the document link picker, Dispatch's two account pickers and Reports' "Select contacts to add to this deal" — since §0.209, §18b101); a record already linked to one keeps its link. A new record prefilled with one (an account's own rail, a contact's Log buttons, a deal's account) takes the record it was merged into, by id, when the list holds it live (`survivorOf`), and never shows the merged-away name. A list that means "the live ones" is `unarchived(list)`.
6. **The server checks what it can, and only what changed.** The deals endpoint keeps `accountId`; a NEW or changed id must be this org's (404) and not a site (400), and the deal takes the account's own name — a new id of an account merged into another links the account it was merged into, in this org. An id the deal already holds is never re-checked, nor one that leads back to it — through merges, to a site whose account the deal holds, or to a site whose name the deal's Site Name holds while the account it holds is no site (the site a D22 lift named it after, wherever it stands now; a same-named site sent directly is kept so too, and one renamed since is refused — OPEN_ITEMS §4.2) — so a screen loaded before a merge or a move still saves, the link kept as stored; and a save that sends no id while the deal holds one keeps the id and the name (a stale screen's row: no screen clears a deal's account) — with its stored Site Name only where the Account text it sends is not the stored one (a row from before a D22 lift by name), else the Site Name it sends. A list sends what it changes: the Kanban's drag sends the stage alone, and Reports' "Contacts on this deal" the contacts alone. The bulk paths link each row's account by this same rule — another org's id or a site refuses the batch, naming its rows; one merged away is stored on its survivor under its own name (`bulkDealLinks`, §18b106 rule 9) — and a CSV overwrite that renames a deal's account, naming no id, unlinks it as a single save does — a name that reads as another (`searchKey`), never another case or spacing, which the CSV's own duplicate rule reads as the same (the pre-ship round) — and such a name keeps the stored spelling on a deal linked by id (the account's own, which a merge's rename reaches), while an unlinked deal takes the spelling sent (the re-check). The activities endpoint keeps its contact pair as stored when a PUT names neither column, and reads a POST's empty list beside a `contactId` as that one contact (a delete's Undo of an older activity). On the single POST and PUT an account's parent is placed by `placeAccount` (`accountParent.js`) over this org's accounts — not itself, not one of its own sub-accounts, not a site, not merged away, not one its own branch would sit below a site under (404 for a parent the org does not hold); the accounts bulk create runs it too (`placeBulkRows`, §18b105) and a bulk overwrite moves nothing; a merge's placement is checked since §0.219 (`mergePlacement`, §18b109). **An account keeps its tier wherever it still fits** (D21, Jeff, 11 Oct: "Keep what fits"): the ranks are account, business unit, site; a top-level account is an account; a sub-account ranks above its parent; nothing sits under a site. A create takes the tier the body asks for if it fits, else the lowest rank above the parent. A change of parent keeps the stored tier if it fits, else takes the body's if that fits, else the lowest above the new parent — a site moved between accounts stays a site whatever a stale screen sends, an account moved under an account becomes a business unit — and every account under a moved one keeps its tier where that still fits, else takes the lowest that does; a move that would put any of them below a site is refused. A cleared parent, and a delete's lifted sub-accounts, are accounts. A delete is one `db.batch` whose every statement is keyed to the rows as they stand when it runs — its sub-accounts read in it, the delete, each row stored before the rule below a lifted one re-fitted only while its chain up to the deleted account still stands, then the lift of whatever still names the deleted account — so a delete another session's delete beat writes nothing (404); it answers its row and each sub-account as stored when it ran, and its Undo re-sends exactly those (`undoOfDeletes`), never the screen's copies. The Undo is a restore: every write it makes is marked so, and the server — for an Admin alone (only an Admin deletes), and on a PUT only for a top-level row the body names a parent for, as the Undo always does (one for a row that has a parent now, moved by another session since the delete, is refused with a 409 and never run as a move); anyone else's mark, or one that names no parent, is an ordinary save — puts each deleted row and each promoted sub-account back as stored — what the account form saves, its parent, its tier and its owner (an unassigned row stays unassigned, and an owner id no member of the org holds now is dropped with the owner's name), legacy shapes included, meeting no territory rule — checking only that the tier is one the rule knows, that the parent is a live account of the org, no site, under which no loop forms (its whole chain walked), and that no account under it would not rank below it (one added since the delete: a business unit under a business unit, anything under a site — or one stored before the rule, a legacy unit under the lifted unit, which the Undo put back exactly before §0.198's fifth fix round and now refuses; none in today's data, SELECT 12 Oct). A refused re-save leaves the Undo taken in part — the deleted row posted back, the sub-account refused left where it stands — and its toast names the account refused; the list is read again. It moves no deal: a site put back keeps every deal on it, whenever the deal came there — one linked onto the lifted account between the delete and its Undo stays on the site (OPEN_ITEMS §4.2). Its created date is put back as stored — the delete answers it as text (`createdAtText`) and the restore writes that text back, held to now, never through a Date: the app's driver reads a `timestamp without time zone` in the function process's own time zone (state §0.91), so a date read back and written again would move by that zone's offset (since §0.316, §18b149). Not put back: its last-edited time (the Undo's; a merged-away account is never deleted since §0.282, so no merge mark), nor what the delete re-fitted further down, nor a sub-account another session commits inside the delete's own batch, between its read and its lift, which is lifted but missing from the answer (OPEN_ITEMS §4.2). A save that leaves the parent as stored keeps the stored tier whatever the body says (a screen loaded before another session's move), and the account rail sends no parent when its Parent field was not touched. **A move or a merge moves up the deals it would leave on a site — by id; by name only where no other account has the name — except a merge into a site with no live account above it** (D22, Jeff, 11 Oct: "Move them up"): a move that makes an account holding deals a site, and a merge into a site, move those deals up to the account above the site, under its name, Site Name the site, in the same write, and a merge that lifts its survivor to the top level makes it an account; a merge's Undo puts back each one still where the lift put it, by its lift alone and never onto a site (§0.207, §18b100 — the toast after a merge, and Past merges), and an account edit has no Undo. Deals already on a site before the rule are moved by neither, nor by a delete's Undo — UKG's 6, each on the site's own id (SELECT 12 Oct) — and stay until changed by hand (OPEN_ITEMS §2.4); the rest it leaves are OPEN_ITEMS §4.2's "D22's edges". Statements that must stand or fall together are one `db.batch` (a move with its re-fitted tiers and moved deals; a delete with its promotion and its tiers, each keyed to the rows as they stand when it runs; a merge). A merge moves deals' `accountId` with the rest, and renames its own deals and those with no id — a deal with no id by its name alone, so a same-named twin's id-less deals too (OPEN_ITEMS §4.7).
7. **A Save's refusal is never hidden behind the last save's server error.** A rail's banner draws its hook's error (`contactModalError`, `accountModalError`, `activityModalError`, `taskModalError`) ahead of its own `saveError`, so every rail's Save clears both before it decides. §0.198's pane check found it: after one held (failed) save, each refusal this batch adds stayed hidden behind the old error and Save looked like it did nothing — in all four rails, from before the batch. tests/rail-links.test.mjs pins it on each rail; four mutants hold it.

## 18b92. A Link Names A Live Row Of This Org — A Write Asks Each Link It Names Anew, Stores One Merged Away As Its Survivor, And Never Asks Again What The Row Holds (hard rule)

**Origin (§0.199, 13 Oct 2026 — OPEN_ITEMS §1 item 1, batch 4; Jeff, 13 Oct: E1 "Listed + CRM extras", E2 "Link the survivor", E3 "Org check only", E4 "Clear stray links").** Ids are global keys and the database holds no foreign key (none on either database, 13 Oct), and every write that stored a link stored the id it was sent — another org's, or one that names nothing: a contact's account and org chart; an activity's account, deal, lead and contacts; a task's account, deal and contacts; a deal's contacts; a bulk account row's parent; a dispatch customer's account; a dispatch job's customer, location, account and deal. Every reader looked a stored id up in its own org, so nothing showed across orgs (the census, 13 Oct: no link in the 17 fields named another org's row; 4 named a row deleted since), but no write path may take another org's rows (CLAUDE.md). And the five CRM creates crashed on an id another org holds (a 500). Kin: §18b91 rule 6 (the deals endpoint's account, the pattern), §0.166 (Dispatch's own ids).

1. **A write asks each link it names anew — and only those.** Each endpoint names its link fields in a spec (`CONTACT_LINKS`, `ACTIVITY_LINKS`, `TASK_LINKS`, `DEAL_LINKS`, `PARENT_LINK`, `CUSTOMER_LINKS`, `JOB_LINKS`) and asks `checkLinks` (one write) or `checkBulkLinks` (a batch) in `netlify/functions/_links.mjs`, after the ownership check and before anything is written. What a write asks and stores is `src/utils/linkIds.js`'s — pure, and run by tests/link-ids.test.mjs, the merge walk too (`liveIds`, its reader handed in); `_links.mjs` reads, every read in the org; its clean-up (`clearStrayLinks`, rules 4 and 7) writes, only the org's own rows it is handed. A key the body does not send is not asked (the row keeps it); an id the row already holds is never asked again — another org's or one deleted since, stored before this rule (E3) — and a pair is one link for that (an activity's `contactIds` and its `contactId`; a task's chips and its Primary `contactId`); an empty value — `''` or null, on a list too — names no link and is not asked (what the endpoint then stores is its sanitize's, as before: an empty list on a contact's org chart and a deal's contacts).
2. **A link named anew must be a live row of this org — any row of it** (E3, "Org check only": a rep may link a record outside their list; the screens say so, §18b91 rule 4). One that is not: a single write answers 404 `{ error: "That account is not in your organization — pick one from the list.", field }` — the kind's own noun: account, contact, deal, lead, customer, service location — and a batch 400, refused whole, naming the ids; a value that names no record by its id (a list where none is asked, an id that is not text) 400. Nothing is written.
3. **A link to a row merged away is stored as the row it was merged into** (E2, "Link the survivor") — walked in this org through rows merged since, up to `MERGE_HOPS` (5); a loop, a survivor gone or another org's is no live row. A duplicate the follow makes in a list is dropped, and a chip keeps its other fields: the name a screen sent is stored as sent, as the merges leave names (OPEN_ITEMS §4.2). A bulk account row's parent is the exception: one merged away is refused, as the single save's `placeAccount` refuses it (the rest of the parent rule runs on the bulk create, `placeBulkRows`; a bulk overwrite names no parent — §18b105). A held link is never followed: a link the merges leave on a merged-away record stays until the merge moves it (§4.7, batch 3).
4. **A bulk create's own NEW rows are live for a link of their kind only, and only if they land.** `also: { kind, ids }` — a contact batch's org chart, an account batch's parent; never another kind's link (a contact row whose id is an account id of another org names no account), and never a batch id this org already holds: that row's insert will not land, so a link to it is asked as any link is — followed, or refused, by its spec (a merged-away parent refused, a merged-away manager its survivor). A row that does not land (its id another org's, any row error) leaves no link to it: the endpoint clears, after its insert, every link in its inserted rows that names no row of the org (`clearStrayLinks`), answers `linksCleared`, and names in `linksNotChecked` a field it could not check. A sanitize takes the link the check read and no other key (the accounts sanitize's legacy `parentId` stored a parent no check read).
5. **A create answers 409 for an id another org holds** — the five CRM creates (contacts, activities, tasks, deals, accounts), as Dispatch's since §0.166: `onConflictDoNothing({ target: <table>.id })`, then "That <noun> id is already in use."; nothing is written in either org.
6. **A screen that copies a link onto a new record leaves off one the server refuses as naming nothing, and saves without it** (`saveDroppingRefused`): the refusal names its `field`; only the keys copied — never a link the user picked — each at most once; any other refusal is said where the user is, and what they typed is kept. It takes the org it began in and stops on a switch before each send (§0.175): a dropped link never carries a record into the org switched to. A task's Complete with notes (its account, deal and contact onto the activity; Completed, never a toggle, and once, by what its bar reads — `completed`, not the Status — one press at a time (the prompt waits while a press is out — its buttons, type and notes; the rail still closes, Jeff, 13 Oct: "Let it close"; a press touches only the task rail it began on: once that rail has moved on — closed, another task opened, remounted — the press says only what did not land, in a notice of its own kept until its ✕ or an org switch — a layer's crash keeps it, and "Log these notes" leaves it standing (the app's one toast slot is shared: a later toast replaced it, a delete's Undo too), notes refused then shown as typed with "Log these notes", Log Activity prefilled with them and the links last sent, offered only when Log Activity, the task rail and QuickLog are closed ("Show them in the toast"), and one that landed says nothing and offers no follow-up; its notes save is quiet — the Activity rail's wait and banner, and QuickLog's draft, are not its own): a completion that does not land is said, and its notes are saved all the same — they record the call (Jeff, 13 Oct: "Save them anyway") — and, saved, leave the prompt, so a second press completes the task alone (no follow-up is offered for a task not completed); notes refused after a completion say the task is completed, and a second press saves them alone) and a dispatch job (its customer's CRM account, and a won deal's placeholder's deal; a deal the dispatcher picked is theirs, its refusal said under the form). A copy whose record a list does not hold may be another rep's live record (E3) — only the server can say. An import's Parent Account is one account of the caller's list or one new row of the file, decided at Preview (`importLinks.js planAccountImport`), else the row is refused; a row whose file parent did not land is sent with none (`importParents.js levelAfterLanded`, §18b105).
7. **An Admin's backup restore clears, on the rows it inserted, every link that names no row of this org, and says how many — in the answer and the log** (E4, "Clear stray links") — `clearStrayLinks`, over the ids each insert answered (`returning`), never a row it skipped, after every table is in, outside any section a file may lack: a scalar set null; a list's entries that name none dropped, the rest in their order (an entry with no id — a chip with none, an empty one — is kept, and not counted); batch 4's fields and a deal's account (`RESTORE_LINKS`); an account whose parent is cleared made an account (D21: a top-level account is one); a mirror counted only where its list does not hold the same id — by the list's clean-up, or here if that fails; a required link (a job's customer, a quote's deal) counted and said, not changed; each field on its own, one that fails named and the rest going on. A file is never refused over a link.
8. **The guard.** tests/link-ids.test.mjs runs the decisions, the walk and `saveDroppingRefused` on made-up rows, and pins each write path's spec, check, refusal (counted per file), stored answer and 409, the bulk paths' held reads and their clean-up, the restore, and the screens that copy a link; tests/integration/link-ids.itest.mjs proves each against the test database — org A's writes refused for org B's rows, B's rows as seeded. An ordering pin asserts both texts there (`indexOf` reads -1 for a line that is gone, which sorts before everything — the first pre-run's survivor). A harness anchor names its line uniquely: the harness mutates the FIRST match, and a later edit that repeats the anchor's text above it moves the mutant without a STALE (the second pre-run's survivor; since §0.255 the stale check refuses an anchor that matches twice). Drizzle's `alias()` renders as its bare name inside a raw `sql` template: a sub-select names the table itself and aliases it in the SQL (the integration suite caught `relation "link_parent" does not exist`).

## 18b93. An Alert Interrupts Only The Member It Is For — Their Own Task Or One Nobody Owns, By Id, Once The App Knows Who Is Signed In, From The Active Org's Lists Alone (hard rule)

**Origin (§0.200, 13 Oct 2026 — OPEN_ITEMS §1 item 2; Jeff, 13 Oct: "just dont show the admin her reminders at all", "admin can see her tasks via the task tab", "they dont need a reminder"; then "Show for anyone", "Own only, fix the timing", "Re-check queued popups", "Same-minute reminders", "Test the timing logic", "File them").** The task reminder, the due/overdue popup and the bell's task entries went through every task the session loaded, with no check of whose it was; for an Admin, Manager or Dispatcher that list is the org's (the tasks GET's read scope, `crmReadScope` → 'all' — read scope is not write authority, §18b45), so each member's overdue task popped up for them, the first with a chime, after every load and org switch. Several reminders in one minute showed only the last, each marked fired; a queued alert showed as it was queued, completed or reassigned since; a snoozed reminder came back from a timer, over the one open; the bell ran from noon the day before to noon on the due day and never showed an overdue task. And after a sign-out or a switch to no org the last org's lists stay loaded (the load effect returns before it empties them), so a checker or the bell could build from them a popup that then showed in the next org.

1. **An alert is for the member's own task, or one nobody owns — by owner id, never the name, and never before the app knows who is signed in.** `alertsMe` (`src/utils/taskAlerts.js`): `!task.ownerId || task.ownerId === me`, `me` the member's app id in this org (`currentUserId`, `myProfile.id`) — the Tasks tab's Mine rule (`TasksTab.jsx`). A null `me` alerts nothing, a task nobody owns included: null never meets null (§17), and a profile that never loads leaves the popups silent rather than the org's (fail closed). An owner id that names no member of the org (a restore's, a deleted member's, a padded one) alerts no one. The server's reminders agree on whose task it is (`ownedBy`, §18b52) and remind no one of a task nobody owns; the popups and the bell show those to anyone ("Show for anyone").
2. **Only the active org's lists, and only its rows.** Each checker and the bell begin `if (!listsOnScreen(activeOrgId)) return;` — the bell empties itself — and `listsOnScreen(org)` is the active org, its switch run (`uiOrgRef`, moved in the switch's own effects, a switch to no org too) and its list effect run for it (`listsOrgRef`, §0.173, which a switch to no org leaves on the last org): an old interval tick's closure holds the last org and is refused, after a switch to another org, to no org or a sign-out. And `alertsMe` asks each row's `orgId`, because the guard is not "the lists are this org's": `listsOrgRef` moves before the last org's lists are cleared. `activeOrgId` is read from the render and stays OUT of the effects' deps, so a switch alone never runs a checker in its own commit, whose render still holds the last org's lists; a dep that changes with the switch can, and then every row is refused by its org (§18b55.1). The bell's deal and coaching entries ask no row its org (OPEN_ITEMS §4.5).
3. **A checker re-runs when the member is known.** `currentUserId` is in each checker's deps — the tasks and the profile load apart, and a closure that kept the null left a member's own reminders silent — and each interval is handed its checker by name.
4. **A queued alert shows only while it still stands, read in the list as it is now** (`nextStanding`): a task completed, reassigned or dismissed since is skipped, and the next shows with its title and notes as they are now; "+N more" and "Dismiss · Next (N)" count only those that stand (`standingCount`). Every close of either popup — Dismiss, the backdrop, Escape, Open Task, Snooze — shows the next directly (`showNextDue`, `showNextReminder` in ModalLayer); the checkers drain a queue left with no popup open (a crash).
5. **Reminders come due in turn.** One comes due at its minute — its own moment, its date and its time, give or take one, across the hour and midnight alike; once (`dismissedReminders`) — or when its snooze runs out, and waits behind the one open and those queued (`taskReminderQueue`), never replacing the one open; only something newly due chimes, a queue's turn is silent. A snooze is a re-alert-at time the checker reads (`snoozedReminders`), as the due alert's is — never a timer that shows the copy snoozed. The queue and the snoozes are remembered: a crash keeps them (each came due at a minute that has passed, and nothing else would bring it back) and an org switch clears them (§18b79.1; Jeff: "Forget on a switch" — the timer had brought a snoozed reminder back after a round trip to another org).
6. **Each interval is cleared with each run, and each close records what it does.** A checker's interval kept its closure: one not cleared brought back a reminder dismissed, each tick of its minute, and an alert dismissed, each minute. The due popup's Dismiss and Open Task record the dismissal and its Snooze the re-alert time before the next shows — without them the checker, run again at the close, popped the same task straight back.
7. **The bell lists the member's own and nobody's open tasks due today or overdue**, the most overdue first — "Task overdue: …", "Task due today: …" — open as the due popup reads it (neither completed nor a Status of Completed).
8. **The guard.** tests/task-alerts.test.mjs runs `taskAlerts.js` on made-up rows — whose task alerts (an Admin holding Karen's task gets nothing; nothing before the profile; nothing of another org), the reminder time, both steps, the queue's re-check, the snooze, the due order, the bell — and pins App's two checkers and the bell (the guard first, the step calls, the setters, each deps array exactly — `activeOrgId` out — and each interval cleared), ModalLayer's next-that-stands, its records and the reminder's snooze, and every file that names either popup's setter; it flags a fixture of the checkers as they were, `activeOrgId` added to a checker's deps, a guard below what a checker sets, and an interval not cleared.

## 18b94. Dispatch's Links Name Live Rows Of This Org Too — A Job's Crew Is One Link, A Job Never Names Itself, And A Technician's Login Is A Member Of This Org, Stored As Their Clerk Identity (hard rule)

**Origin (§0.201, 14 Oct 2026 — OPEN_ITEMS §1 item 1, batch 4b-1; Jeff, 14 Oct: "Three batches, Dispatch first", "Any row of the org", "Fix it in 4b-1", "Org check, no self-link").** §18b92 asked the links batch 4 listed; Dispatch's others were stored as sent — a job's crew, vehicle, reserved units, service plan, follow-up and parent job; a vehicle's technician; a technician's vehicle and login; an equipment unit's holders; a customer's plan and preferred technician; a plan visit's plan; a time-off block's technician. Every reader looked a stored id up in its own org (the census, 14 Oct: none named another org's row), but a job whose crew names no technician of the org vanished from the day board and the queue. And the technician's login was two bugs: the Technicians screen stored a member's app id (`usr_…`) where every reader matches the Clerk identity a sign-in carries — a Technician linked there was refused on every Dispatch screen — and any value was taken, so a full-access role could link a technician row to anyone's login. Kin: §18b92 (the machinery, E1–E4), §18b62.4 (lists stored as lists), §0.166 (Dispatch's own ids), §18b20 (a test is not a mutation).

1. **Dispatch's links are §18b92's.** Each endpoint names them in its spec — `JOB_LINKS`, `TECH_LINKS`, `VEHICLE_LINKS`, `EQUIPMENT_LINKS`, `CUSTOMER_LINKS`, `PLAN_VISIT_LINKS`, `BLOCK_LINKS` — and asks `checkLinks` after reading what the row holds: an update its row (404 where it is not this org's), a create asks every link it names with nothing held, an id the org holds answered before any (§0.290, §0.291; §18b134 rule 15) — a plan visit's alone, an upsert of its occurrence, is as it was. The kinds: technician, vehicle, equipment unit, service plan, job (`TABLES`, `NOUNS`); any row of the org counts — an inactive plan, a technician on leave (E3, "Any row of the org"). A unit's check-out and an edit ask the holders they name; a check-in names none. A plan visit names its customer and plan anew on every write (they are its identity); `checkLinks` is its one customer check — a second refusal behind it made a mutant of the first prove nothing.
2. **A job's lead and co-technicians are one crew** (`heldFrom: CREW`): a swap, or a drag that only moves a technician the job holds between the two, is not asked again; a technician named anew is.
3. **A link may refuse its own row** (`notSelf`): a job's follow-up and parent job never name the job itself — the stored row's id, or a create's body's — 400 "A job cannot name itself." A held self-link is never asked again (E3). Since §0.212 a member's manager too — 400 "A member cannot name itself." — whose create hands in the id it minted, so a body's own id is never the new row's (§18b102 rule 9).
4. **A technician's login is a member of THIS org, stored as their Clerk identity** (`src/utils/techLogin.js`, pure; `loginOf` in `dispatch-technicians.mjs`): the screen sends the member's app id, a seed or an API caller may send their Clerk identity — each read in this org, by the column the value names — and the column stores the Clerk identity every reader matches a sign-in against (`_techScope.mjs`). Refused: no member of this org (404), a member not signed in yet (409 — no sign-in can match them), one another technician of the org holds (409, naming it); a value that is not text 400. The login the row holds is never asked again, by either id; null or '' unlinks. Every answer — the list, a create's, an update's — names the member by their app id (`memberId`), what the screen's picker holds; a login no member of the org has is kept, shown as an unknown login (the picker's option, its hint and the list's badge say it one way), until changed. The rule is a read before the write, not a constraint, and the restore checks membership only (OPEN_ITEMS §2.3 — the database's index, before selling; Jeff, 14 Oct).
5. **A time-off block stays with its technician**, as the PUT keeps it: a re-POST, naming another or not, writes nothing (§0.291), and its author stays the first create's.
6. **The restore clears Dispatch's strays too** (E4, §18b92 rule 7): `RESTORE_LINKS` carries every link above and a job's quote (`SWEPT` — the kinds plus quotes); a login is cleared where no member of this org has that Clerk identity; a unit whose holders it cleared, held by no one, goes back on the shelf (available, no check-out time) — a reset that fails is said in words of its own (`shelfFailed`), not as links left as the file had them; a location's customer and a line item's and a history entry's job are required — counted and said, not changed. A job's co-technicians and reserved units are stored as the lists they are (`ID_LISTS`; one a file carries as a string is read back to its list) — a list landed as a jsonb string, which the clean-up cannot read.
7. **A screen says the server's words, and keeps them** — mass scheduling names the first job refused and why, as Schedule now and a drag do; the line stays once the run ends, what landed leaves the panel (a second press sends only the rest) and a second press counts afresh. **A form takes a save's answer whole, and holds still while the save is out**: the Technicians form's every field, chip and pick, and every list pick and '+ New', do nothing while it saves — a change typed meanwhile was overwritten, a technician re-opened got its old values back, 'Saved' landed under another form — so the answer is always the form's own (the login stored, the row's updatedAt; the form read as unsaved after every save). Re-picking the member a row names restores its own login; a new form gives way to a technician picked; a new technician's default week is not typed.
8. **The guard.** tests/dispatch-links.test.mjs runs the words, `notSelf`, the crew and the login's decision on made-up rows, and pins every endpoint's spec, held read, refusal (counted per file) and the login's wiring, the restore's rows, reset and words, the backup's lists, the Technicians screen's picker, holds and answer, mass scheduling, and the two readers outside a request's org that keep its clause (the public status page's technician, the renewal run's plans); tests/integration/dispatch-links.itest.mjs proves each against the test database — the crew swapped both ways, a Technician linked by the screen's pick then reading their own row, a string-carried list with a stray, a check-in naming a holder; org B's rows as seeded. A harness entry's name states the break it makes: three reviews found mutants whose names claimed a break the code made impossible (a refusal behind a second refusal; an array stringified then parsed back; an org clause behind ids already of the org) and four named for an outcome they did not produce — each renamed, replaced or dropped.

## 18b95. A Member's Save Changes A Member This Org Holds — Never Their Login, Status Or Access, Which No Save Carries; A Manager's Reaches Only A Sales Rep (hard rule)

**Origin (§0.202, 15 Oct 2026 — OPEN_ITEMS §1 item 1, batch 4b-2a; Jeff, 15 Oct: "Small batch first", then "Admins only", "Close both in 4b-2a", "Fix in 4b-2a", "Fix them all", "Server keeps access").** The members endpoint wrote what a save sent — the login link, the status, the access — checked no target role, and inserted a member for an id it did not hold. A Manager could unlink an Admin (who then read as a rep), re-address a Manager's row not yet joined and invite its role to anyone, re-invite a deactivated member — an Admin's row too — so their first sign-in switched them on, or switch a rep off with `active: "false"`; and the screens re-sent access as they had loaded it, so an unrelated save deactivated a member who had joined since, or switched one back on. Kin: §18b56 (a role is the org's row), §0.164 (deactivated means no access), §0.165 (removing and inviting are an Admin's), §18b34 (the keys a member edits about themselves), CLAUDE.md's sanitize rule, §18b20 (a test is not a mutation).

1. **No save carries the login link, the status or the access.** The merge every PUT builds its row through (`mergeForUpdate`) keeps the stored `clerkUserId`, `profile.status` and `active` over any body; a create stores no link and no status, and starts the member on. Who changes them: the link — a sign-in (GET ?me, by the invited email; PUT ?me pins the caller's own), an Admin's Clerk sync, an Admin's restore; the status — the access branch, an invitation, the first sign-in; access — only the Deactivate / Reactivate request, a body of the member's id and `active` and nothing else (`isAccessChange`), `active` true or false (400 otherwise: a value Postgres reads as false slipped past the branch's `!== false`). A screen sends what it edits (the profile page sends only the fields it edits that changed — §18b102), but the server never takes access from a save that merely carries it.
2. **A save names a member this org holds.** The PUT reads its target by id AND org before anything: none is 404, another org's member included, whatever its role or name — never a 403 or a 409 that says what it is there. The write is update-only, and so is the member's own save: a member removed while a save was out (or within the caller cache's 30 s) is not inserted again. A non-text id is 400.
3. **A Manager's save reaches only a Sales Rep's row** (stored role `User`): any other is 403 before anything is merged or written. A Manager adds, invites and saves reps; roles, access and removal are an Admin's. A screen a Manager reaches never saves a row above a rep (the Sales Manager tab's Annual / Quarterly switch, which saved every member's row, is gone since §0.203; tests/member-identity.test.mjs pins its absence).
4. **A Manager's invitation to an address a member of this org holds only resends a Sales Rep's open invitation** (unlinked, Invited, role `User` — `isOpenInvitationRow`), asked before Clerk is called and refused per address otherwise: the existing row keeps its role and is marked Invited, so anything else hands that role on or undoes a deactivation. An Admin re-invites as before; an address only another org holds is a new invitation here.
5. **One test for a taken email** (`isEmailTaken`): the driver's 23505 on the email, read off `err.cause` — drizzle's wrapper's message is the SQL, which names "email" on every users write — and answered alike by every save, the member's own included: 409, field email.
6. **A new line must not satisfy an older pin.** The re-invitation check's `if (userRole !== 'Admin') {` was the bare text an older pin held for the access branch's refusal, which then passed with the refusal gone (the harness would have printed it SURVIVED). Pin a refusal with its words, and scan the pins on a file a batch edits for a literal that now occurs twice (OPEN_ITEMS §6).
7. **The guard.** tests/member-identity.test.mjs pins the merge, the create, every mention of `sanitize` in users.mjs (each says where its link comes from), the PUT's order, both update-only writes, the email test, the re-invitation and the three screens; tests/integration/member-identity.itest.mjs proves each against the test database (`itest_mident_A/B`) — each test of new behaviour run alone against the old users.mjs fails on its own rule; org B as seeded. Two harness entries — the PUT and `upsertUser` re-inserting a member removed while the save was out — are a race no itest stages; a pin alone catches them.

## 18b96. A Rep's Quota Is One Plan Per Fiscal Year — Its Periods Add Up To The Year, One Writer Checks And Stores It, Every Other Save Keeps It, Every Reader Names The Year; A Company's Quarters Come From Its Own Fiscal Start (hard rule)

**Origin (§0.203, 15 Oct 2026 — OPEN_ITEMS §1, the quota batch; Jeff, 15 Oct: "A rep has an annual quota that is broken down into 4 quarters … the 4 quarters of quota do need to add up to their annual quota number", "some companies may do monthly quotas that add up to an annual number", then "Yes, per company", "Quarters and the year", "Admins and Managers", "Per-year plans now", "Yes, with Home", "Quarters should follow whatever is set there for that company", "It should default to Jan 1 as fiscal year start and then the admin can change it if necessary", "Fix in this batch").** The Sales Manager tab kept, per member, a yearly figure or four quarters under an Annual / Quarterly mode, nothing checking they added up and no year on any figure — last year's ramp became this year's; its switch saved every member's whole row one at a time. Home and Reports read a rep's own quota from a member list that hides it ($0). Each screen and job read the company's fiscal start its own way — October here, January there — and three kept their own quarter arithmetic. Kin: §18b95 (a member's save), CLAUDE.md's sanitize rule, §0.170 (the app's copy follows the save), §18b20 (a test is not a mutation).

1. **One plan per rep per fiscal year** (`profile.quotaPlans[year]`): never read for another year; a new year reads "No quota set" until one is set; a past quarter is measured against its own year's plan; All Time and custom dates have none.
2. **The periods add up to the year, in whole dollars** — four quarters, or twelve months where the company plans by month (an Admin's setting); months are entered, attainment is shown by quarter and year. The board shows what is left to allocate; the board and the server both refuse figures that do not add up, naming the rep and the gap, and refuse the whole save, so no rep is half-saved.
3. **One writer checks, names the year and stores:** `PUT /users?quotas=true` — Admins and Managers; Sales Reps, and since §0.359 a member who owns a deal of the org, an Admin alone (§18b183); the company's breakdown (409 when a board's is stale); a year within two of this one; one year merged into the stored plans in one statement; each change audited.
4. **Every other save keeps the plans** — the merge keeps the stored ones over any body, a create stores none, and since §0.406 the PUT, the member's own save, the first sign-in's link, a re-invitation and a role change write only the keys they change (`profileWith`, §18b220), `keepQuotaPlans` left for the create's conflict: a save that read the row before a quota save landed does not put the old plans back.
5. **Every reader names the year:** `userQuotaFor(u, period, fy)`, `teamQuotaFor(users, period, slice, fy)`, `quotaPlanOf(member, fy)`. **No quota is said** — "No quota set" or a dash, never "0%" or "of $0", and never red. **A member's own figures come from their own row** (`myProfileHere`, `withOwnPlans`).
6. **One reader of a company's fiscal start:** `fiscalStartOf` (`quarters.js`) — January when none is saved, each company its own; quarters and years from `quarterOf` / `currentQuarter` / `fiscalRange`, never a screen's own arithmetic. The Fiscal year page names no month until one is saved, so January can be saved too.
7. **The guards.** tests/quota-plan.test.mjs: the rules on made-up plans; THE GUARD over src and the functions — every `userQuotaFor` / `teamQuotaFor` / `quotaPlanOf` call names its year, read past comments, trailing commas, calls through an object and optional calls, under its own name; THE GUARD over the fiscal start — every read of `fiscalYearStart` is `fiscalStartOf`'s but a short allowlist of lines that store, select or show it, and no quarter arithmetic on the start outside quarters.js and reportPeriod.js; pins at every site (App's quarter copies, the deal window's close quarter, Reports' own-plan sites, every whole-profile write). tests/integration/quota-plans.itest.mjs proves the endpoint against the test database (`itest_quota_A/B`), a stale whole-profile write keeping a newer plan among it.

## 18b97. A Sales Record's Links Name Live Rows Or Entries Of This Org Too — A Claim's Deal And SPIFF, A Quote Line's Product, A Rule's Assignee; A Claim Is Never Created By A Save Nor Cleared Of Its SPIFF Or Rep; A Taken Id Is 409 (hard rule)

**Origin (§0.204, 16 Oct 2026 — OPEN_ITEMS §1 item 1, batch 4b-2b; Jeff, 15 Oct: "Any of this org's, refuse", "(1) and (2) now, file (3)", "Fix these 3, file the rest"; 16 Oct: "Two batches", "Yes, send only the change", "Guard it now", "Refuse with a 400", "Fix Reject's colour, file the rest", "Narrow to their team").** §18b92 and §18b94 asked the CRM's and Dispatch's links; four sales links were still stored as sent — a SPIFF claim's deal and SPIFF, a quote line's product, an automation's create-task assignee. The claim PUT was an upsert, so an Admin's or a Manager's save of a claim id no org held created a claim (another org's id was already 404), and one deleted while the save was out came back; a save clearing the SPIFF or rep was a 500. A claim, quote or export-run id another org held crashed the create. A quote line that was no line crashed or wiped a Draft. And the claims list re-sent the whole claim to approve it. Kin: §18b92 (the machinery, E1–E4), §18b94 (Dispatch's), §18b95 (a save names a record this org holds; update-only), §0.169 (a claim's stored base), §0.175 (an answer after an org switch), §0.203 (no answer is not "not stored"), §18b20 (a test is not a mutation).

1. **The kinds, and where each is read.** A product is a row (`TABLES`): any of the org's, an inactive one too. A member is read apart — in this org, fresh (never through the roster's 30-second cache, so a member invited a moment ago counts), deactivated or invited too. A SPIFF is an entry of a list the org's settings row keeps (`LISTS`, read by `listEntryIds`: an object whose id is text) — any, an inactive one too (at the link layer; since §0.367 a new SPIFF claim refuses an inactive SPIFF in spiff-claims.mjs, 400 `inactive`); an entry, not a row, so never in `TABLES` or the restore's `SWEPT`, whose clean-up reads columns. Every settings row of the org is read, with no limit.
2. **A link inside a list or an action is asked through a view** — `productIdsOf(lineItems)`, `assigneesOf(actions)` — and the view is never written back: the lines and actions are stored as sent. A quote's held products are a set, not by position; lines that are no list are handed back as given, so the check refuses them rather than read them as none; actions that are no list name none (the engine runs only a list). A screen never hands a quote's lines to `saveDroppingRefused` — its null would wipe every line — so a New version whose copied line names no product of this org is refused, not made without the line.
3. **A claim is never created by a save, nor cleared of its SPIFF or rep.** The PUT reads the claim in this org first — none is 404, for every role — and writes update-only, so a claim deleted while a save was out stays deleted. A save that turns a set SPIFF or rep blank is 400, naming the field, before any link is asked — blank as the write would store it (`blankText`: text empty or spaces, or any value sanitize's `|| null` stores as none, 0 and false too; anything else is not blank — a SPIFF that is no id is the link check's 400; a rep is no link, so a rep that is a number or an object is not refused here — and neither is ever `String()`'s to throw on — a blank test written for text met 0, false and an object as a 500); a value stored blank before is not that save's to refuse. The POST tests the rep on the claim as written — a rep's own claim is their roster name, whatever the body sent. A claim id is text. Since §0.367 (Jeff, 17 Dec: "Status forward only (Recommended)") no save writes a claim's deal, SPIFF or member: one named anew with a value other than the stored is a 400 in words (`fixedFieldRefusal`, src/utils/spiffClaims.js), so none is cleared by a save and no save asks a link; the create asks the deal, the SPIFF and an Admin's or a Manager's member (`member`); a rep's own claim is her member id and roster name, the body's `repId` and `repName` unread (§18b179 rule 18).
4. **A taken id is 409, never a crash on the key** — SPIFF claims, quotes, export runs (`onConflictDoNothing({ target: <table>.id })`, answered before the audit, which reads the row). The arbiter is the id alone, so a quote number another save took between the read and the write is still a unique violation, retried as before. An export run's 409 lands after the table read and hands no file over. An export run stores no schedule.
5. **A quote's lines are a list of line objects** — a line that is no object (null, text, a number, a list), or lines that are no list, is 400 naming `lineItems`; a line that names no product passes, unasked; '' or null still clears them.
6. **The claims list sends only the change and says what happened.** Approve and Reject send `{ id, status, fromStatus }` (since §0.367 the time and the approver are the server's, and the list takes the claim the 200 answers when it is this claim, else reads the claims again; until then `{ id, status, approvedAt, approvedBy }` and the list kept its own copy). A refusal (4xx) says "Not saved" or "Not deleted" and the server's words, or "the server returned N" when it sent none (`claimRefused`); a 404 drops the row. A server error (5xx) says its status, with the server's words and log ref when it sent them, and to reload and see (`claimRefused`); no answer at all says the same (`claimUnanswered`). Neither says "unchanged": the write may have landed. The Delete — every claim, any status, an Admin's or a Manager's — is confirmed, red and final; each Delete holds its own row, released in a `finally`, and an answer after an org switch changes nothing. A Manager's list is the claims named for their own team's reps (`visibleReps`, the quota board's), an Admin's every claim — on screen only (CLAUDE.md: client narrowing is the only Manager scoping), and by name, as a claim names its rep — since §0.367 by the member's id (`claimInMembers`; Jeff, 17 Dec: "Org-wide, screen by id (Recommended)"), a claim filed before `rep_id` by its name. What makes the list a team's is run as written, not only the filter over it: three breaks of `visibleReps` and the Admin tab's props survived every suite. A SPIFF's Active / Inactive control lives at module scope, named for its SPIFF, still a draft. No amount or multiplier reads a dash; red is only for delete.
7. **A pin that guards a value reads that value.** A suite's "graded by the harness" pin reads the SUITES value (`const SUITES = '…';`, split on spaces), never the whole harness, whose comments name suites too — the batch's own comments made its pin pass with the file out of SUITES. Twenty suites carry such a pin (since §0.213's tests/rounded-scrollers.test.mjs; nineteen after §0.212's resize close, twelve when this rule was written, §0.204); a scan holds each to the value.
8. **The guard.** tests/sales-links.test.mjs runs the kinds, `listEntryIds`, the views, the words, `blankText`, the cleared 400 both ways (since §0.367 reversed: a SPIFF or member named anew, cleared too, is refused as fixed), the amount line, the claims in view and `visibleReps` on made-up data, and pins every endpoint's order and refusal with its words and the screens' lines; tests/integration/sales-links.itest.mjs proves each against the test database (`itest_slinks_A/B`) — 25 tests of new behaviour fail alone on the old code, each on its own rule; org B as seeded, reading none of A's new records.

## 18b98. A Member's Team And Pins Are Links Too, And Pins Are The Member's Own; A Save Sends Its Field; A Restore Lands Every Date, Counts What It Wrote, Says What It Did Not And Clears These Links; A Key Every Org Shares Is Unique By Its Own Random Part (hard rule)

**Origin (§0.205, 16 Oct 2026 — OPEN_ITEMS §1 item 1, batch 4b-2c; Jeff, 15 Oct: "Any of this org's, refuse", "Send only what changed", "Fix both in 4b-2"; 16 Oct: "Two batches", "Fix both", "No, leave it", "Not now, file it", "Fold it in", "Fix now", "File it, own batch next", "Keep it filed, named").** A member's team and pinned reports were stored as sent, and an Admin's or a Manager's save wrote the pins it carried; the Sales Manager tab's forecast call re-sent the rep's whole cached row. The restore converted a list of named date columns that missed seven, so the app's own backup dropped, in silence, every member with a team date (one a save had put on a team and not taken off since; users.mjs sets the date only when a save changes the team, and a team given at the create or the invitation sets none), every approved, sent or accepted quote, every merged account and contact and every scored lead; it counted the rows it sent as restored, dropped a refused row without a word, and its window closed on an accepted answer, a refused restore reading only "Import failed", so nothing it said was read. A backup snapshot's id was the minute alone — a key every org shares. Kin: §18b92 (the machinery; E4, the restore's clean-up), §18b95 (a member's save), §18b96 (`keepQuotaPlans`, a value kept at write time), §18b97 (a list's entry as a link; rule 7, the self-pins), §0.196 (the restore's member names), §0.199 (the restore's clean-up), §0.203 (no answer is not "not stored"), §0.175 (an answer after an org switch), §18b20 (a test is not a mutation).

1. **A member's team is an entry of this org's teams list; a pinned report a saved report of this org, up to 50 (since §0.362 one more is a 400 in words, `pinsDecided`, and a deleted report's pin is let go at the member's next Pin or Unpin)** — any of either, a colleague's private report too (which one a viewer may open is the reader's). `team` is a LISTS kind, read apart as a SPIFF is (an object entry whose id is text — an old plain-text team names nothing); `report` a TABLES kind. Asked where a write names one anew: the create, before anything is written; a new member's invitation, read once per batch and refused per address before Clerk is called (a re-invitation stores no team and asks none; a row removed mid-batch stores only a team the batch's read found); the PUT, after the access branch; the member's own save, the pins. Another org's, or one naming nothing, is 404 naming the field; a value that is no id, or pins that are no list, 400 — never read as none — while an empty value (null or '') still clears the field, the team as the pins; what the row holds is never asked again, one deleted since too. A Manager may put a rep on any team of the org ("No, leave it"): the org check binds them as it binds anyone. Only `profile.teamId` is a link; the `team` name is text — as, since §0.212, a manager is `profile.managerId` and the `manager` name text (§18b102 rule 9).
2. **Pins are the member's own.** Of the saves, only their own (`?me` — the Pin) writes them. An Admin's or a Manager's save keeps the stored pins whatever it sends — on the row it builds, never by dropping the key from the body, which would make `{ id, active, pinnedReports }` the Deactivate request (`isAccessChange` reads the body's keys); a create stores none; the profile page sends none. They are kept as the PUT read them before its write (`before`), not at write time (filed — "Not now, file it"). An Admin's restore lands a restored member's as filed, cleared of any naming no saved report here. A Pin refused for its pins — a window holding a stale list — reads the member's own row again and sends once more what the member asked; a Pin with no answer says to reload and see, for it may have landed.
3. **A save sends its field.** The profile page sends only the fields it edits that changed (§0.211 — §18b102). The forecast call is `{ id, forecastCalls }`, its refusal naming the rep from the tab's copy: a whole cached row put back a team, a name or pins saved since. A field that is itself a whole map — the rep's calls — still puts back another's change inside it (filed), so such a save is said to send its field, never to send only what changed.
4. **A restore converts every date column of a table it restores, by the table's own columns** (`dateKeysOf`, drizzle's `dataType === 'date'`: the columns whose write calls `toISOString`) — never a list of names, which missed seven and made a Date of a text column. A text column holding a date stays text; '' or text that is no date is left to the column (`undefined`: its default where it has one — drizzle writes `default` only for `undefined`, and an explicit null was refused by every NOT NULL `createdAt` — none otherwise); a number is left, refused and said, never guessed as milliseconds or seconds.
5. **A restore counts what it wrote and says what it did not.** Each insert answers the rows it wrote, and only those count — "records restored", the snapshot's count and the audit row. Every row sent is one of four. Written. Refused — only when its data is the file's fault: a value the driver cannot encode (a TypeError) or a Postgres code of class 22 or 23 on the driver's error drizzle wraps (`e.cause`) or on the error itself (`isRefusal`); said by its table in `errors`; the driver's words for the table's first refused row go to `console.warn` only (whether Netlify's function log shows them is UNVERIFIED). Not reached — any other failure, no answer or a code of the database's own state; said once, only as known ("may not have been written — the database did not answer, or did not take them for a reason of its own"), never as a fact and never as the file's fault, and counted in the answer (`unreached`). Already here — `onConflictDoNothing()` has no target, so any unique key skips a row; said apart in `notes` ("the same id, or a detail only one record may have, such as a number, an email or a login"), never as restored, never which org holds one. A 500 is a restore that wrote nothing, found nothing already here and met an error. The audit row names each table's rows refused or not reached, for the window's answer is never stored. Once members land, the function's own roster and caller caches are dropped (`invalidateRoster`); another function's expire on their own.
6. **The restore clears a quote line's unknown product (the line and the totals kept), a member's unknown team with its joined date (the team's name kept), unknown pins (the rest in order) and, since §0.212, a manager naming no member here or the member themselves (the name kept)** — read apart beside RESTORE_LINKS, after the shelf; decided by pure helpers the unit suite runs (`lineProductsCleared`, `memberLinksCleared`); each kind's writes in one batch; merged into the profile as stored (`coalesce(profile) || patch` — the quota plans kept), only where the profile is stored as an object. Its stored kind is read with it, and a member the write would not reach is never counted: a count claims only what its write reaches. A team is judged against the org's list as the restore leaves it, a manager against its members as the restore leaves them. What is cleared is counted with the links cleared; a field that fails is named.
7. **The import window says what the restore said** ("Fold it in"). It stays open on its answer — closed neither by the page that opens it nor from inside — and while the restore runs its backdrop, × and Cancel do nothing (Cancel and Import disabled; the file picker still answers, which is filed). A refused restore's errors show one per line; any other answer in the server's words, with its log ref when it sent one; no answer, one that is no JSON or has no words, or a function crash says the restore may have written records — never "nothing restored"; the restore's own answer counting rows not reached is taken the same way, shown in its own words ("may not have been written"; a re-run answered 200 still reads "0 records restored" beside them). Wherever records were restored or may have been, closing the window reloads the page, kept once set and said: the open app still shows what it loaded, and a settings save from it could replace what was restored.
8. **A key the server mints that every org shares is unique by its own random part, never by the clock alone** ("Fix now"). A snapshot's id is the minute it was taken and 12 random hex characters (`generateSnapId`). The minute alone made a second manual backup in that minute, by any org, a 500, and cost a second import in a minute, by any org, its snapshot row in silence (an import's id ends `_import`, so it clashed only with another import's) — one org's action failed another's. Nothing may read meaning back out of such an id; order by its timestamp column.
9. **The guard.** tests/member-links.test.mjs (T1–T15, each title beginning with its label) runs the words, the two specs, the clean-up's helpers, `dateKeysOf` against drizzle's own column classes (a made-up table — no schema import), the stamp and the words as written, the clean-up's two readers and writers and `sayRefused` on made-up rows, a snapshot id minted, `isRefusal` on the errors drizzle's own neon-http driver throws (a made-up fetch — no network, no database) and the row fallback, the words, the status, the answer's count and the audit on its answers, and the Pin's `togglePin` and the window's `handleImport` and `close` on made-up answers; it pins every write path's order and the screens' lines. tests/integration/member-links.itest.mjs proves each against the test database (`itest_mlinks_A/B`): the build's 14 tests of new behaviour each failed alone on the old code on its own rule; org B as seeded. Thirteen suites now carry a "graded by the harness" self-pin (§18b97 rule 7 said twelve), and the scan's floor is thirteen. A test cites another by its label or title, never by a number counted in file order or a harness line; a harness entry's name says the break its mutant makes — six were renamed here for claiming more (R12 and R13 by the review, two by the re-check, two by the last skeptic).

## 18b99. A Merged-Away Record Leaves The Lists The Screens Draw — The Screens Hide It; The App's Lists, Their Loads And The Server Keep Every Row (hard rule)

**Origin (§0.206, 16 Oct 2026 — OPEN_ITEMS §1 item 1; Jeff, 16 Oct: "Hide them", "Right after 4b-2c", "Hide contacts too", "Undo as its own batch next", "One cleanup batch next"; 17 Oct: "Export follows the list", "Add them to the cleanup batch", "Undo, cleanup, profile").** Jeff merged UKG's "Resinall, Inc." into "Resinall": "It said it did it but both still show on the account list". A merge stores the record merged away (`mergeArchived`, `mergedIntoId`, `archivedAt`); the merge hook dropped it from the screen, then read the list again, and the accounts and contacts GETs answer every row of the org the caller may read, narrowed by the read scope alone and never by a merge. Since §0.198 the pickers left it out — all but four — but no list did: the Accounts tab, an account's Sub-Accounts (the account rail kept its own copy of the rule), the Contacts tab, an account's People list and the contact counts beside them. Kin: §18b91 rules 3 and 5 (a name only merged-away records have is refused naming its survivor, with no Create; merged-away records leave every picker), §18b92 rule 3 (a link to a merged-away row is stored as its survivor; a held one is never followed), §0.178 (the contacts' one-request clear), §18b10 (mutation-test every new test), §18b20 (a test is not a mutation), §18b98 rule 9 (a test cited by its label; a harness entry's name says its break).

1. **A merged-away account or contact (`isMergeArchived`: `mergeArchived` true) is neither listed nor counted on these screens** (nor, since §0.209 and §0.210, on any other — §18b101; those that must keep them, rule 2):
   - the Accounts tab: its one list (`visibleAccounts`, through `unarchived`), which every view, count, filter, Select all and Export reads, in Mine and in All — each tab's Export follows its list ("Export follows the list"); Settings → Data's export runs and the backups keep every row;
   - an account's sub-accounts: `getSubAccounts` (useAccounts.js), one rule for the tab's badge, "N sub-accounts" and drawer, the rail's SUB-ACCTS and Sub-Accounts section, and App's rollup — no Sub-Accounts list keeps a copy of the rule (the merge window's predicted count and the delete warning count the live ones since §0.210 — §18b101 rule 6), and App's context hands the hook's on as it is;
   - the Contacts tab: `visibleContacts`, through `unarchived`;
   - an account's People list, its heading, its empty line and CONTACTS (`shownContacts`), and the Accounts tab's contact counts (a row's "N contacts", the drawer's).

   One whose merge was undone (`mergeArchived` false, as the server's reverse writes it) is listed again.
2. **The hide is the screen's, never the data's.** The app's `accounts` and `contacts`, both hooks' loads and the context that hands them on keep every row both GETs answer (every row of the org the caller may read, none left out for a merge), and the merge hook's drop is unchanged (rule 3):
   - a link reads through the merged-away row: a contact's chip opens its survivor and a prefill takes it (a find by id, then `survivorOf`), and the deal window draws its account as one it holds. Over the shown list alone, the chip, the deal window and the prefill each read it as an account you can't open, with the prefill holding the merged-away id;
   - the account picker refuses the name a merge removed, naming its survivor, and offers no Create (`resolveLink`'s 'merged' over the whole list — §18b91 rule 3) — over the shown list alone it offers Create, the duplicate again;
   - the import's refusal of a name only a merged-away account has names its survivor through it (`planAccountImport`, §18b105);
   - the server's reverse un-archives it, and the list, read again, lists it;
   - the Admin's one-request clear of the contacts (§0.178) compares the whole loaded list, so a Select all of the listed contacts never clears a contact the list holds as merged away — a GET or a load that dropped them would make it clear them, and their merges' reverse would un-archive nothing.

   A list or count that must keep them reads the whole list: an account's Activity tab (`accountContacts`), whose activities' `contactIds` still name a merged-away contact. The Accounts tab's delete confirm (`children`, useAccounts.js) counted every sub-account the server lifts, merged-away ones too, so it could name more than the drawer lists — until §0.210, when it counts the live ones (Jeff, 18 Oct: "Count what you see" — §18b101 rule 6); the server still lifts a merged-away one. A list that means the live ones reads `unarchived(list)` (§18b91 rule 5).
3. **A merge drops the row it archived from the screen, then reads the list again.** The duplicate scans re-run when their key moves — the list's length and its merged-away count (§0.207): the drop moves it at once, and the list read again, holding the row merged away, moves it again; without the drop the row would stay as it was until that read, its pair offered meanwhile, and a Merge pressed then answers 409. An Undo's list, read again, holds the row live: the length as it was, the key moved.
4. **Every screen reads the app's whole lists only where it says why** (THE GUARD — class-wide since §0.208; before it, the Accounts and Contacts tabs alone). Wherever a screen draws, counts, filters or offers one of the app's whole lists — the context's `accounts`, `contacts`, `visibleAccounts` or `visibleContacts` (the Accounts tab takes them as `accounts`, `contacts` and `allVisibleAccounts`, the Contacts tab as `accounts`, `contacts` and `allVisibleContacts`, never as their own `visibleAccounts` or `visibleContacts` — rule 1's shown lists) — other than through `unarchived`, or hands one to a part that lists it, it draws or counts merged-away rows — but where the Accounts tab draws its rows or cards from one, its warmth map, worked out on the shown list alone, decides instead: a Signal or List view row with no warmth makes the tab fail to load (run for the Signal view; the List view draws the same `AccountRow`, read in code), and a Business Book lane, which keeps only accounts with warmth, draws the accounts the search and the filters left out (the tab's Hot, Warm, Cool and Needs reach chips likewise count only accounts with warmth). THE GUARD (tests/merged-away-lists.test.mjs, T8) parses every `src` file that imports `useApp` and every component a list is handed to as a JSX attribute — in the same file or by a relative import — and holds each read of the four lists to one of:
   - **a shape**, which needs no entry: the argument of `unarchived(…)`; an element of the dependency array of one of React's hooks (worked out again when the list changes, nothing drawn from it — a file's own `useMemo` is no React hook); a find by the row's own id (`list.find(p => p.id === X)` — its limit: it may return a merged-away row where a merge left a link on it, a contact's `accountId` or a document's link, so a new one whose result is drawn is a reviewer's question, which no parse answers); a filter whose predicate's top-level `&&` holds `!isMergeArchived` on its own row (its limit: the chain's other terms are trusted); the list as the direct argument of a resolver, or the direct value of a property of an object literal that is one (`RESOLVERS` — a function that resolves a link or a name through the whole list, imported from its module, each checked to be that module's export and run on a merged-away row by the test it names; one no read uses fails as stale) — anything else inside its arguments (a filter, a spread, an assignment) is a read, and a resolver whose answer carries the rows it was given (`contactIndex`) has that answer bound to a name, scanned as the list; a hand-off, the receiver's body scanned in turn (`RECEIVERS` names every one, and a receiver reached but not named fails);
   - **a named read** (`WHOLE_READS`): its exact line, how many times it is read there, its reason and its fate — it stays: the reads the cleanup batch fixed are gone (§0.209, §0.210 — §18b101), and a reason that names a step to come ("until §0.…") fails T8. A read neither a shape nor named fails, and so does a named one gone, changed or read a different number of times.

   Refused, because the scan could not follow it: an alias of `useApp`, `useApp?.()`, `useApp` handed on as a value, a rest element or a computed key of `useApp()`, the whole context handed on but where named (`WHOLE_CONTEXT` — its callee scanned with the context it is handed, and held to no read of the four lists), a spread or a rest element that would carry a list into a component, a receiver the scan cannot find or declared more than once in its file, and a name a list is bound to declared again in a scanned body. Pinned apart: App.jsx, which builds the context and calls no `useApp()` — its reads of the four lists named, no list handed to a component as a prop, and what it takes from the two list hooks named key for key (`LIST_HOOK_KEYS`); `getAccountRollup`'s `allContacts`, which no screen may read (`CARRIED`); one road to the context, an `import { useApp }` or `{ AppProvider }` from `…/AppContext` (`ROADS`); and the two list hooks, the only code in src that GETs the list endpoints (a screen that fetched its own list would be outside the guard). Utils are not scanned. Its limits — the two above, a list read out of the context's setters (held by tests/deal-modal-saves.test.mjs instead), and three found at its verification — are state §0.208's. (Until §0.208 the suite's comment over THE GUARD said more than this rule — that wherever a tab reads one but through `unarchived`, it draws or counts merged-away rows, where a dependency line draws nothing and the Accounts tab's warmth map decides as above; §0.208 corrected it, with two of the suite's header comments.)
5. **Done — the two batches, in Jeff's order** (OPEN_ITEMS §1; Jeff, 17 Oct: "Undo, cleanup, profile" — the member profile page's whole-row save third; its step A done, §0.211, and step B done, §0.212 — §18b102):
   - "Undo as its own batch next": done — §0.207 (§18b100): the toast after a merge, and Past merges on each Find & merge page.
   - "One cleanup batch next", with what Jeff added to it ("Add them to the cleanup batch"): done — §0.208 (THE GUARD class-wide), §0.209 (the screens) and §0.210 (the numbers and the server's answers; §18b101):
     - the header search;
     - Reports' account list and its Activity History contact list;
     - "# of accounts" (Home, the Reports builder, scheduled reports);
     - the Settings Segments and Industries counts, a segment's "View accounts" link, and Buyer Personas' contact counts, which keep a persona's Delete disabled;
     - the meeting prep panel's contacts, the merge window's predicted sub-account count and the public API's contacts;
     - four pickers against §18b91 rule 5: the document link picker, Dispatch's customer typeahead and Linked CRM account, and Reports' "Select contacts to add to this deal".

   **The screens are done — §0.209 (§18b101):** the header search, Reports' account and Activity History contact lists, the meeting prep panel's contacts and the four pickers. **The rest — §0.210 (§18b101 rules 5-9):** "# of accounts" and the report engine's `byName`, the industry chart's `acctByName`, Settings' Segments, Industries and Buyer Personas counts and both "View accounts" items — which opened nothing since 85cc230 (7 May: no screen receives `setAccountsDeepFilter`, and the Accounts tab reads no deep filter), not a shorter list, and read "Not available yet" now, making them work filed as its own feature (OPEN_ITEMS §4.3) — the merge windows' counts and the delete warning, the public API and the quote email's fallback recipient.

   Filed beside them, and done with them: an industry's "View accounts" link (the segment's twin), Reports' account lookups by name (Opportunity history's at §0.209, the industry chart's and the report engine's at §0.210 — each the deal's link), the merge window's contacts and deal counts (§0.210), the public API's accounts (§0.210) and the account rail's other reads (not among the places put to Jeff, 17 Oct; scanned since §0.208, each a shape or named — rule 4), with the account rail's stale comment over its Activity tab's contacts (corrected in §0.209; the suite's own two, rule 4, in §0.208). Still open (OPEN_ITEMS §4.7): the records matched by name or email; and a live account under a merged-away parent, listed nowhere on the Accounts tab since §0.206 (the header search and links still reach it): no screen pick writes that shape, but a restore of a file taken before a merge can (backup.mjs and `_links.mjs`; read in code, not run), and so could the server's merge reverse, which put the survivor back under the parent its pre-merge snapshot named, unchecked, even a parent merged away since — met by the merge's Undo (§0.207; §18b100 rule 5): the only parent it puts back is the one a lift took the survivor from, the record merged away, live again, and only where the house parent rule lets it and, where it would be a site again, no deal would still stand on it by id (the deal rule, §18b100 rule 5); the restore's waits on a functions batch, as OPEN_ITEMS §4.7 recommends.
6. **The guard.** tests/merged-away-lists.test.mjs (T1–T10, each title beginning with its label) runs each screen's list as written on made-up rows: the two tabs' lists in All and in Mine (the default scope), the Accounts tab's also with no caller, and the two tabs' lists and the hook's Sub-Accounts rule with no list — and the lines as they stood before §0.206 once, on the same rows; it runs the delete's confirm, both loads and the merge hook's drop as written; it pins each GET's code whole (a word list missed `archived_at`), App's hand-off of `getSubAccounts` and the context's lists; THE GUARD (T8) parses every file that imports `useApp` and every component a list is handed to (rule 4), T9 proving on made-up components that each of its rules sees a read and refuses what would hide one; and T10 holds the server's reads (since §0.208): every function that imports `accounts` or `contacts` from the schema is named with its reason — kept whole, filtered (in its SQL or in JS), followed to the survivor, or filed; since §0.210 a reason that names a step to come ("until §0.…") fails — and its selects of either table and its hand-offs of the table object are counted per file, so a new select or hand-off in a named function, or a function newly reading either table, fails until it is classified; `db.query.<table>` and raw SQL naming either table are refused. Sixteen suites now carry a self-pin the class scan finds — fifteen in a test titled "graded by the harness", invoices' in a test of its own title (§18b98 rule 9 said thirteen; this rule said fourteen, stale since §0.207, and fifteen until §0.209 added tests/merged-away-cleanup.test.mjs) — and the scan's floor is sixteen since §0.209 (tests/sales-links.test.mjs). Each of the harness's 35 §0.206 entries (36 until §0.210 retired "the delete's confirm leaves out a merged-away sub-account the server lifts", now the rule — its break is §0.210's delete-warning entry) is caught by this suite alone, failing a test its comment names: five are held by T8 alone (the Signal view's sort, "Needs attention", the Company view, the name-sorted rows, the Contacts tab's header count); the other 30 each by one of T1–T6, the nine tab-list and count entries by T8 too. A harness entry's name is the break its mutant makes when run — the Signal view's was renamed when the run showed the tab failing to load, not drawing rows. A test is cited by its label or title: this suite's first citations counted its tests in file order, and were relabelled before the commit (§18b98 rule 9).

## 18b100. A Merge's Undo Puts Back Only What Still Holds The Merge's Value, An Account's Place Only Where The Parent Rule Puts It Back, And No Deal By Its Id Onto A Site — A Deal's Id And Name Together; Refused In Words When A Record Is Gone Or Merged Again; Its Claim And Un-Archive Assert Themselves (hard rule)

**Origin (§0.207, 17–18 Oct 2026 — OPEN_ITEMS §1 item 1; Jeff, 16 Oct: "Undo as its own batch next"; 17 Oct: "Undo, cleanup, profile", "Past merges on each page", "No limit, safety checks decide", "Keep later edits", "Undo refuses and explains", "Drop the screen's row", "Fix all four now", "Approve as written", "Yes, real merge and Undo"; 18 Oct: "Leave such deals and count them", "New words", "Yes, both", "Accept the limits", "Use the corrected text", "Ship as is, file the edge").** Every merge screen said merges are reversible, and no screen called the server's reverse — which answered 200 over a record merged away and deleted since (its links moved back to an id that names nothing), over a survivor deleted or merged into another record since (that merge's rows pulled back), wrote every logged value back over later edits, and could let two Undos both write, when each read the log before the other's batch committed (reasoned from the code, not seen: run on that code, I8's second Undo was refused 409, "This merge has already been reversed."). No screen kept a merge's log id or listed the merge log: the id stood only in the detail of the server's audit row, which Settings' Audit log showed an Admin. The merge hook acted on an answer after an org switch, read no tasks or activities again (nor an account merge its contacts, nor a contact merge its deals), re-ran no scan after an Undo, said "Merge failed" over a lost answer and "Internal server error" over merge.mjs's 500, neither saying the merge may have landed, and wrote a second audit row. Its review and re-checks found the Undo putting accounts back where the parent rule forbids and deals back onto a site, words that counted what nobody changed, and a confirm that said all the merge moved goes back (state §0.207). Kin: §18b91 rule 6 (D22's lift; the parent rule and a delete's Undo, `restorePlace`), §18b42 rule 5 (one send, one row), §18b68 (an action answers only in the org that began it), §18b97 rule 6 (words that may have landed), §18b99 (a merged-away record leaves the lists; the hide is the screens'), §18b98 rule 9 (a test cited by its label; a harness entry's name says its break), §18b10 (mutation-test every new test).

1. **Where it is offered, and for how long** (Q1, Q2, Q5). The toast after a merge — App's `offerUndo`, the delete toast's slot and its five-second timer: "Merged “X” into “Y”" with ↩ Undo, offered once the merge's 200 has landed, in the org that merged; a later toast, Escape or an org switch takes it sooner. Past merges (`src/Tabs/PastMerges.jsx`), at the foot of each Find & merge page: this org's merges of that kind, newest first, the latest 50, each with its Undo, or "Undone <date>", or the server's reason it has none. No age limit: the server's checks decide. Past merges' Undo asks first in the app's confirm, never the red Delete; every Undo waits while one is out; its answer is said on its row. A merge whose answer names no log id gets a notice that its Undo is under Past merges. Past merges reads `GET /merge?entityType=…` — after merge.mjs's role gate (Admins and Managers): this org's logs, each record read in this org, who merged by the server's own id, the dates as UTC text, each row's refusal by the Undo's own rule (`undoRefusal`) — never a rewrite or a snapshot.
2. **It sends the log id alone:** `{ reverse: true, mergeLogId }` (useMerge.js `undoMerge`). The server reads everything else from its log in this org and routes a reverse by the log's own kind. The toast clears before its one request.
3. **It is refused in words, writing nothing (409),** when the merge was undone already, the record merged away or the survivor was deleted since, the survivor was merged into another record since (naming it: undo that merge first), or the record merged away is no longer merged into the survivor (a delete's Undo re-posts a record with no merge mark) — `undoRefusal`, `src/utils/mergeUndo.js`, one rule for the Undo and Past merges. Deleting a merged-away record stays as it is (Q4). The log's status is read again after its records, so the loser of two Undos reads "This merge has already been undone." — never another refusal over a record the winner has just brought back. A batch stopped while nothing reads wrong when read again says "One of these records changed while the merge was being undone. Please try again." A 5xx or no answer may have landed: the screen says to reload and look (§18b97 rule 6).
4. **Its one batch claims the log and brings the record back first, and each aborts the batch unless it wrote its row.** The claim (the log from merged to undone, only while it reads merged) and the un-archive (the record merged away live again, only while it is merged into this survivor) are each `with w as (…) select 1 / count(*) from w` (`writesItsRow`): no row written is 22012, and the whole batch writes nothing; each holds its row's lock from then on. The claim comes first, so two Undos meet on the log's row before either touches a record. Then the survivor's assert (live); while anything goes back under the record merged away, its place asserted as the parent rule read it; the restores; the survivor's fields; its name cascade; the read-last selects. `undoBatch` reads 22012, 40001 and 40P01 as nothing written and answers the refusal, read again. What that guarantees, and no more: of two Undos sent together one writes and the other answers 409; a delete of the record merged away that lands before the batch reaches it leaves nothing written, and one after it waits, then deletes the record live (the DELETE's own read-then-write gap); every other statement writes only a row that still holds what the merge wrote, or — the name cascade — a row linked to the survivor by id while the survivor stands, so whatever changes while the batch runs is kept.
5. **It puts back only what still holds what the merge wrote, an account's place only where the house parent rule puts it back, and no deal by its id onto a site, and keeps and counts the rest** (Q3, "Keep later edits"):
   - a logged link only while it still names the survivor (`col = newValue`), stamped `updatedAt`; a deal a merge into a site moved up (D22) by its lift alone, while it is still on the account above the site under the site's name — never by the deal id restore, whose move the lift overwrote in the merge's own batch — and only while the record merged away is no site (the deal rule, below);
   - the survivor's fields by `survivorRestore`: only a field the merge changed, only while it still holds the merge's value, and only while the survivor reads as it was read (`updated_at::text`); the owner id with the owner name; a contact's org chart compared with the merge's own `orgChartUnion` — the merge and its Undo read one function;
   - **a deal's account id and name together:** a deal back by its id takes its account's own name in the same statement (`nameNow`); a deal named by its account's name alone comes back by name only while it names no account by id — and, one the merge renamed from the name of the record merged away, only while that is no site (`toArchivedName`); the survivor's name, put back, is its deals' and contacts' again by account id, as the accounts PUT's rename makes it, only while the survivor stands; a contact's company comes back by name only while the contact is not linked to the survivor by id; a name-only link comes back with the name it had;
   - **the parent rule** (`undoPlaces`): what goes back under the record merged away — the survivor, where its restore puts back the parent and tier a lift wrote, and each sub-account the merge moved that still stands under the survivor — goes back only where a delete's Undo would put it back (`restorePlace`, on the org's accounts as the Undo leaves them); under a record merged away at another tier than the merge found it at, only what ranks above it; under one as found, a row at its own tier at the merge as it stood (the merge logs each moved sub-account's tier), and a row whose tier changed since only where it ranks above it. What the rule refuses — a loop, a site, an account under the survivor that would not rank below the tier it gets back, a row it does not rank above — stays where it stands, kept and counted, never a refusal of the whole Undo (Jeff, 18 Oct: "Yes, both"); the survivor's parent and tier go and stay together; in the batch the survivor's restore writes only while nothing under it would not rank below the tier it gets back (`nothingUnder`) — else none of its fields comes back, each named kept (`undoKept`) and the survivor counted once in the words (rule 8). A deal is the deal rule's;
   - **the deal rule** (Jeff, 18 Oct: "Leave such deals and count them" — the account keeps its current level, the deal stays where it is, and it is counted): the survivor's deals by id are read before the batch (`dealsOn`) and handed to `undoPlaces` — a survivor that would go back a site while a deal would still stand on it by id once the Undo is done, linked since or its own from before the merge, keeps its place, parent and tier together, its other fields going back, each such deal held: counted kept; deals not read, it never goes back a site; where the parent rule keeps it first, none is held. In the batch a survivor getting back a site's tier is restored only while no deal stands on it by id (`noDealOn` — as `nothingUnder`: a deal linked while the Undo ran keeps every field of the survivor, counted; I21(f)), and no deal goes back to the record merged away while that is a site — at the merge or made one since — by its id, its lift or its name alone (`notASite`, asked in each of those statements, read under the un-archive's lock); each deal it stops stays where it stands, counted, and the survivor's name cascade never counts one the deal id restore left on the survivor as put back (`dealsByIdOf`). The rule refuses nothing — no abort, no 409. By id: a deal by name alone naming the survivor (`dealsOn` reads by id), and one left naming a site merged away once the survivor's own name goes back after a merge that gave it that site's name, fall outside it, left where they are (Jeff, 18 Oct: "Ship as is, file the edge" — filed, OPEN_ITEMS §4.7 (its first shape closed by §0.219, `dealsByNameOn`); his answer keeps the rule's reach over a site's own deals from before the merge too);
   - **the count:** `keptLinks` is each record a restore named that no statement put back, counted once (`keptLinksOf`); a deal or contact the merge renamed that stood on the survivor by id (the merge logs `onSurvivor`) and still does is no change — read last; one the merge never left there, found there by id, was linked since — kept, whatever the cascade writes over it; a survivor restore that an edit, `nothingUnder` or `noDealOn` stopped keeps every field it meant to write, and its cascade puts nothing back (`undoKept`); each deal the deal rule held is counted. The words count each linked record the Undo left and the survivor once, whatever of it was kept (rule 8). A log written before §0.207 holds neither new field: its sub-accounts go back under the record merged away only where they rank above it, and a row by name alone linked to the survivor since is counted put back (Jeff, 18 Oct: "Accept the limits" — old merges undo safely, the kept count can be off, the data stays correct).
6. **The lists a merge or its Undo moves are read again — all but SPIFF claims and Dispatch's own — and an answer a later load overtook is never drawn.** After a merge or an Undo whose answer was 200, a 5xx or none — a refusal moved nothing — accounts, contacts, deals, tasks and activities (a contact merge's: no accounts — `refreshAfter`); the five list loads, Past merges' list and both scans each drop an answer a later one overtook (a generation counter taken before the request: `loadGen`, `scanGen`); the scans' key is the list's length and its merged-away count, so the scan and Past merges re-run after a merge's drop, after the list read again holds the row merged away, and after an Undo; a merge window sets its default survivor when it opens on a pair, never on a list read again. SPIFF claims and Dispatch's own lists are not read again (OPEN_ITEMS §4.2).
7. **Only in the org that merged.** A merge and an Undo take the org when sent and check it before any list set, words, toast or reload of the app's lists (§18b68); the merge windows' busy flag (`mergeSaving`) alone is released in each merge's `finally` whatever the org — not shared state under §18b68 rule 2, so tests/late-answers.test.mjs does not count it. One path reads on after a switch: Past merges, after an Undo the switch cut, clears its busy mark and reads its own list again — a GET of the new org's own merges under its own token, whose answer lands in the page the switch unmounted (`key={activeOrgId}`), so nothing is shown or written (the review, 17 Oct: refuted as a defect — §18b68 rule 2 names shared state, a write, a helper that writes and a parent callback, and a request only in a loop that awaits, and tests/late-answers.test.mjs counts no late GET; §18b68's heading, "…Before It Sets The Screen Or Sends Its Next Request", reads wider — flagged, not settled; the optional `if (!r?.words) return;` after the await not taken). The merge hook's four late points were `x?.()` calls, which tests/late-answers.test.mjs and tests/deal-modal-saves.test.mjs did not see; both now count an `OptionalCallExpression` as they count a call. Every read and write of the GET and the Undo names the org — the log, the records, the later survivor, the tree, the claim, the un-archive, each assert, every restore, `nameNow`, `nothingUnder`, `standsNow`, the survivor's deals (`dealsOn`), the deal asks (`noDealOn`, `notASite` — whose org filter is a code rule: the un-archive earlier in the batch holds the record merged away in this org by its primary key), both status re-reads and the audit row; `getCallerName(id, orgId)`.
8. **The copy says what is offered** (Q8): no screen says a merge is "fully reversible" or "Reversible afterward"; the merge windows, the scan pages and Settings' two rows say where the Undo is, and the scan pages when it is not offered; a merge's lost answer says it may have been made and to look under Past merges. A done Undo says the record is back and how many records it left as they are now (Jeff, 18 Oct: "New words" — "✓ Merge undone — “X” is its own record again. N records were left as they are now."; for one, "1 record was left as it is now."): N is each linked record the Undo left and the survivor once, whatever of its fields was kept — a field is no record — so the words stay true over what the parent rule and the deal rule kept, which nobody changed; the audit row says it in the same sense (" · M linked records were left as they are now · kept: <fields>" — M is `keptLinks`, the linked records alone, one fewer than N when any of the survivor's fields was kept, which it names after it), never "changed since" of what nobody changed (the survivor counted once and the audit row's words both told to Jeff with his third set, 18 Oct; not asked). Past merges' confirm says before an Undo that what cannot go back stays and is counted, in Jeff's corrected text (18 Oct: "Use the corrected text" — Q8's approved "…and what the merge moved to “Y” moves back." was untrue where the parent rule or the deal rule keeps what nobody changed; new words need his approval, as Q8's did): "Undo the merge of “X” into “Y”? “X” comes back as its own record, and what the merge moved to “Y” moves back, except what cannot go back where it was (it stays, and is counted). Anything changed since the merge stays as it is now." (`undoConfirmWords`, mergeUndo.js, built there alone; T10). One audit row per merge, the server's (`account.merged` / `contact.merged`, with the undo id): the screens write none (Q6 — `merge` left _auditClientEntries.mjs, so the audit-log POST refuses one).
9. **The guard.** tests/merge-undo.test.mjs (T1–T21, each title beginning with its label) runs mergeUndo.js on made-up rows, held to the merge's own code where it models it (T4, T5); the real hook through react-dom/server, an org switch among the answers (T7, T8); the five loads and Past merges' and the scans' loads as written (T16, T20); the deal rule (T21); Past merges parsed and run (T15) and the windows' default run (T19); and it pins merge.mjs's Undo in each function's own slice (T9), the toast and App's wiring (T11), the scan pages (T12) and the copy (T13). T14 is its self-pin — the fifteenth the class scan finds (§18b99 rule 6 said fourteen), the scan's floor fifteen — sixteen since §0.209 (tests/merged-away-cleanup.test.mjs). tests/integration/merge-undo.itest.mjs (I1–I22, `itest_mundo_A/B`, org B holding every name A merges) runs the GET and the Undo on the test database: Past merges (I1); nothing changed since and changed since (I2, I3); each refusal (I4–I7); two at once (I8 — the end state only; the claim's own assert is I9, a batch built from a log read as merged and run after the records changed under it); a contact merge (I10); D22 (I11, I18); isolation (I12); `survivorRestore` held to the merge's real write (I13); the parent rule (I14, I19); the twins (I15); the cascade with the survivor gone (I16); a contact's company (I17); a row by name alone linked since (I20) — on a log written before §0.207 too; the deal rule (I21); a deal by name alone and the audit row the server writes (I22). The batch's 154 harness entries are each named for the break its mutant makes when run: a mutant the batch's own guards stop is named for what it does break, and one that only a pin catches says so — a body pin (T8), a text pin (T9) — as does a status re-read whose interleaving no test forces, and an org filter no other org's row can answer (a code rule).

## 18b101. A Merged-Away Record Leaves Every List, Count, Picker And Answer — The Record A Merge Kept Shows What Still Names The One Merged Into It; A Name Only A Merged-Away Record Has Names Its Survivor; A Held Link The Options Leave Out Shows As Itself; A Deal's Account Is Its Link (hard rule)

**Origin (§0.209, 19 Oct 2026 — the cleanup batch's screens step; and §0.210, 23 Oct — its numbers and the server's answers; OPEN_ITEMS §1 item 1; Jeff, 16 Oct: "One cleanup batch next"; 17 Oct: "Add them to the cleanup batch", "Undo, cleanup, profile"; 18 Oct: "Three steps", "Survivor shows them", "One row to the survivor", "Leave them out", "Count what you see", "Grey it out", "Fix both now", "Approve; fix the list"; 23 Oct: "File it, fix in §0.210").** Since §0.206 a merged-away record left the Accounts and Contacts tabs and an account's Sub-Accounts and People list, and nothing else: the header search listed "Resinall, Inc." beside "Resinall" and opened it as live; Reports' Activity History, its add-contacts panel, the document link picker, Dispatch's two account pickers and the meeting prep panel listed or offered it; Reports' Opportunity history took a deal's account by name. And what a merge leaves naming the record merged away — an activity's other contacts, a task's chips, a document's link, a contact's accountId — was reached only by opening that record, which hiding it closes. After §0.209 the numbers still counted it and the server still answered it: a report on the Accounts source counted it as a row and could put an id-less deal on it by name; the industry chart took a deal's account by name; Settings' Segments, Industries and Buyer Personas counted it (a persona by name alone, so one Reports gave by id was not counted and a merged-away contact kept its Delete disabled); the merge windows and the delete warning counted it; the public API listed and counted it; and a quote with no billing email could go to its old address.

1. **A merged-away account or contact is listed, offered and counted nowhere a screen reads the list** (§18b99 rule 1, class-wide): a list or a picker reads `unarchived(list)`, a filter `!isMergeArchived(row)` on its own row; the filter is at the point of drawing — a render, or a memo keyed on the app's list — never in a list kept in state, so a merge's Undo, the lists read again, brings the record straight back. The app's lists, loads and GETs keep every row (§18b99 rule 2); the numbers and the server's answers leave it out too, since §0.210 (rules 5-9).
2. **The record a merge kept shows what still names the one merged into it** (Q2, "Survivor shows them"): a screen that finds what names a record finds what names any record it stands for — `standsFor(record, list)` (src/utils/pickLink.js): its own id and every record of the whole list merged into it, through later merges too. Nothing is written — no survivor id goes into a stored link — and an Undo, the lists read again, takes them off. Today: the contact rail's Activity History, Reports' Contact history (its feed, its deals, its KPIs), an account's People list, CONTACTS and Activity tab, and the Documents tab, whose Unlink takes off every such link of the document (an Undo does not put one back — said to Jeff). Its limit: a find by id (§18b99 rule 4's byId) may still answer a merged-away record where a merge left a link on a row; a new one whose result is drawn reads through `survivorOf` or `standsFor`.
3. **A name typed in full that only a merged-away record has names the record it was merged into** (`mergedInto` — resolveLink's 'merged' over the whole list): the header search draws one row, the survivor's name over "“<the record's own name>” was merged into this account" (or contact; when several merged-away records share the name, the text as typed), which opens the survivor — or, when the caller's list lacks the survivor, the words alone ("… was merged into another account."), with no click; never the merged-away record. A field whose Create would make the duplicate again offers none for it and its Save refuses it in linkRefusal's words (Dispatch's New Job — `mergedAwayName`, folded since §0.214 into `customerForText`, §18b104; a dispatch customer already of the name is that customer's to pick).
4. **A link a select or a picker holds that its options leave out is drawn as itself, never as nothing** (guide §16, §18b24.3, §18b91 rule 4): a select shows it disabled, with a note naming what to pick (`heldAccountOption`: "<name> (merged into <survivor>)", "… (merged into another account)", or "An account you can't open"), and offers nothing from it (no address to copy); a chip says the same; a multi-select picker draws it under "Already linked", ticked, so it can be removed (the document link picker — a rep's link to a record outside their list among them). An untouched Save keeps it.
5. **A deal's account is its link** (D5; Q7, "Fix both now"): `accountOfDeal(deal, accounts)` — by its account id, one merged away as its survivor (none when the list lacks it); a deal with no account id, the LATER live account of its name, and, for a name only accounts merged into another have, the one live account they were merged into — none when they lead to more than one (§0.210). A count or list of an account's deals reads `o.accountId` first and the name only for a deal with none (the header's "N open deals", Reports' Account history, the account merge window's deal count). Its readers: Reports' Opportunity history and, since §0.210, its industry chart; the report engine holds the same rule on its own (rule 7).
6. **A count counts what the lists show** (Q5, "Count what you see"): Settings → Account segments and Industries the live top-level accounts — each tier's and industry's count, the bars, the %s and "X of Y accounts assigned a segment" / "…matched to a primary industry" (`live = useMemo(() => unarchived(accounts), [accounts])`); Buyer Personas the live contacts, a persona's by its name (the contact rail stores the name) or its id (Reports' "Assign persona" stores the id), once each (`countOf`) — the Contacts column, its Delete gate, the preview and the Distribution card; the account merge window the live contacts and sub-accounts, deals by their account link (rule 5), never the pair itself as a sub-account (a site merged with its own parent is lifted, not re-linked); the contact window's org links live colleagues, never the pair — by the ids the window was opened on (it is always mounted, so a closure over the two records would keep its first render's), those ids in the memo's deps; the delete warning's "N sub-accounts will move to the top level." the live ones (the server also lifts one merged away, which no list shows; the delete's Undo puts back what the server answers). The windows' activity and task counts go by id, as the server moves them.
7. **A report counts no merged-away account, and loses no deal's money** (D5, D6): the Accounts source's rows are `unarchived` (`runReport`'s `scanned`) — "# of accounts", its rows and the builder's "N of M accounts in the period", wherever a report runs (Home, the builder, a saved report, Send now, the scheduled email and Slack post); each deal goes to the account it stands on (`buildContext`): by its id — one merged away, the account it was merged into (`survivorOf`, through the accounts given; none when they lack it, so a rep's report can count such a deal on no row) — else, for a deal with no id, the later live account of its name, else, for a name only merged-away accounts have, their one survivor (`goneTo`), none when more than one. So "Revenue (won)", "Open pipeline" and "# of deals" keep every deal a row can hold; it is read per run, so an Undo reverses it.
8. **The server answers no merged-away row where it lists or mails** (Q4, "Leave them out"; D8): the public API's accounts and contacts put `merge_archived is not true` (NULL reads live) in the conditions its total and its page read, so `total`, `totalPages` and `hasNextPage` count only what is listed; a quote emailed with no billing email goes to the deal's primary contact among the org's live contacts, by its link first, and only one the caller may read, with an address that reaches someone (since §0.314: src/utils/quoteRecipient.js); a link or a name that only a merged-away contact answers to is the existing 422. An outside app gets no sign that a row it copied was merged — no field, no webhook (OPEN_ITEMS §5). Settings → Data's export runs and the backups keep every row with its marks (§18b99 rule 1).
9. **A control that would open nothing says so** (Q6, "Grey it out"): both "View accounts" items read "Not available yet" and open nothing — the segment's in its menu's disabled style, the industry's muted, as "Reassign accounts…" beside it; making them work is its own feature (OPEN_ITEMS §4.3).
10. **The guard.** tests/merged-away-cleanup.test.mjs (C1-C22, each title beginning with its label) runs the five helpers, each screen's lines and the report engine as written on made-up rows in Jeff's shapes — a memo sliced from its file and run whole — with the lines as they stood run once on the same rows and, where a line reads a merge mark, an Undo run (C20, the public API's filter, is a pin: its run is the integration suite's); tests/integration/merged-away-cleanup.itest.mjs (I1-I6, `itest_cleanup_A`/`_B`, org B holding every name A holds, all live) runs the public API, the report engine on the server's own read and the quote email on the test database — I1, I2, I4 and I5 each failed on the code before §0.210, and I6 (a rep's request never mails or names a contact their lists withhold; the deal's link first) on the code before §0.314; THE GUARD (tests/merged-away-lists.test.mjs T8, §18b99 rule 4) holds every other read of the app's lists, `standsFor`, `mergedInto`, `accountOfDeal` and `heldAccountOption` among its resolvers, and T10 every server function that reads either table, each named with what it reads. A new screen that lists, counts or offers the app's lists, or finds what names a record, is held to these rules: a shape, a resolver, or a read named with its reason; a new server answer that lists or counts either table filters the merge mark in its own query, as rule 8's do.

## 18b102. A Member's Profile Page Sends Only What Changed — The Fields It Edits That Differ From The Member As It Holds Them; A Name With First And Last Cleared; A Team By Its Id With Its Name; Its Teams' Lists Follow By Id Straight After The Member, Only On A Team Change; It Holds The Member As Stored After Each Save; A Member's Manager Is Theirs, Not Their Team's — A Member Of This Org By Id, Never Themselves, Picked By A Type-Ahead (hard rule)

**Origin (§0.211, 27 Oct 2026 — OPEN_ITEMS §1 item 1, "Then, the member profile page sends only what changed"; Jeff, 15 Oct: "Send only what changed"; 16 Oct: "File it, own batch next"; 17 Oct: "Undo, cleanup, profile"; 26 Oct: "Your change wins", "Only who they report to", "Steps A and B", "Fix the move, file the rest", "File it", and the design's defaults, "Take them all"; and §0.212, 27 Oct — its step B, the manager by id; Jeff, 27 Oct: "Start step B").** Settings → Users → a member's profile (`UserProfilePage`, an Admin's) PUT the member's whole row as the roster held it at sign-in — every key less access, the status, the login and the pins — with a team id derived from the Team box's NAME on every save. The server applies every key sent, so a save put back the member's own title, phone, signature and preferences, a Manager's forecast calls and the Teams page's team as the page had loaded them. The derive took the first team of the name: a member of a second "East" was moved onto the first, their joined date re-stamped, and a member whose team name no team had (renamed since, the cascade having missed them) lost a valid team id. The teams' lists moved by name against the page's first copy; the Manager box made the member's "reports to" the manager of their whole team on every save, from a list of every member; a second press re-sent a changed role; and after a save the band, the crumb and "Save changes" read the member as the page had opened them. And the manager was stored by NAME alone (`profile.manager`), so a rename left "reports to" on the old name, and the box was a list of names — against §18b77 rules 1 and 2 (step B). Kin: §18b77 (a choice of people is a type-ahead, stored by app id), §18b95 (no save carries access, the status or the login), §18b98 (a member's team is a link; a save sends its field), §18b90 rule 4 (the name the server rebuilds), §18b63 (a screen saves what it owns), §18b68 (a late answer after an org switch), §18b101 rule 4 (a held value shows as itself), §18b20 (a test is not a mutation).

1. **A save sends the fields the page edits that differ from the member as the page holds them** (`memberChanges`, src/utils/memberSave.js): Full name, Job title, Phone, Team, Manager and Territory (`PAGE_FIELDS`), each compared as a field of the flat row; '', null and absent are one value (the server stores each as none), so a field changed and changed back is not sent. "As the page holds them" is the roster's row the page opened on, then the row as stored after each save. Nothing else is ever sent — not access, the status, the login or the pins (§18b95, §18b98), not the email (shown only), mobile, preferences, signature, timezone, forecast calls, quota or vertical. The server keeps every key it stores that a save leaves out (`mergeForUpdate`), so what the member, a forecast call or the Teams page changed since the page opened stands; where both changed the same box, the later save wins (Jeff, 26 Oct: "Your change wins").
2. **Fields that are one value travel in pairs.** A Full name goes with `firstName: null, lastName: null` — the server builds the name from First and Last first (sanitize), so a name sent alone over a First and Last set since is stored as the old name with a 200 (Jeff, 9 Oct: "Yes, Full name wins" — the rule moved from the box to the save). A team's id goes with its name: the id is the link (§18b98 rule 1), the name the text the digest matches by. A manager's id goes with their name (since §0.212): the id is the link (rule 9), the name what a row from before §0.212 still reads.
3. **The role goes by user-role.mjs alone**, only when the Role box names another role than the `users.role` column (`roleChanged` — never the profile's stale `userType`); a role-only change sends no member PUT, so no empty "user.updated" row.
4. **The order is the member, then the teams' lists, then the role.** The lists depend on the member's stored row alone and `dbWrite` never throws, so they follow it at once; a role request refused or never answered after them cannot leave a saved team off its list.
5. **After a save the page holds the member as stored** — the PUT's answer, with a role that landed laid over it — and the band, the crumb and "Save changes" read it; the roster on screen takes the stored row, never the body sent; an Admin's own row reaches the header at once (`setMyProfile`) and their profile panel when next opened. A field typed or a role picked while the save was out still waits for Save (`formAfterSave`). These copies are set once, after the requests, from what landed, behind one org check (§18b68: a request that failed after a switch sets nothing) — §18b63 rule 3's "inside the try" is the one-request form of the same rule.
6. **Half-saved is said and retried, in the server's words.** "Saved, but the role was not changed — {words}" (the Role box keeps the pick; Save sends the role alone); "Saved, but the team list was not updated — {words}. Save changes tries the list again." (the move is owed; the next Save sends the list alone); "Saved, but not everything — {message}. Reload to see what was saved." for a request that got no answer after something landed — "… Save changes tries again." while a list move is owed, for a reload would drop it. The page's sentence goes on from the server's words with one full stop (`clause`: dbWrite's own words are whole sentences). A refusal before anything landed reads as the server said it.
7. **The boxes work by id where there is one, and show a held value as itself, greyed** — never as the first option (§18b101 rule 4): the Team box lists each team of the org's list once, by name, a second of one name "East (2)" (`teamOptions`), and a pick sets the name and the id together (`teamPicked`); a team it does not offer reads "(no longer on the team list)", a name with no id "(not linked to the team list — pick it again)" or "(not on the team list)". The Manager box is a type-ahead of one pick (since §0.212; §18b77 rule 1 — the shared matcher, its "N more" line, the list portaled and fixed, closed by a scroll or a resize but not by its own scrollbar or its field's own scroll, its event's target checked for a node first (§16, the menu rule), its Escape marked) of members with access whose role holds other members' records — `canSeeAll` from roles.js, no role list of its own — never the member themselves; a pick sets the id and the name together (`managerPicked`), and the chosen manager shows as a chip whose × clears both, the focus going from the field to the chip and back. A stored manager it does not offer reads, by the id, as their name now with why ("(deactivated)", "(invited, not yet joined)", their role's label, "(this member)", "(no longer a member)", and "Former member" with no name stored); a name with no id (a row from before §0.212) by the name — "(not linked — remove, then pick them again)" where the box offers it, the member's why where a member the box does not offer has it, else "(no member has this name now)". The Territory box reads "(not on the territory list)".
8. **The lists follow by id, and the Manager box is the member's own.** `teamsWithMemberOn` takes the member off every other team's list and onto the new team's once, by app or Clerk id off and app id on, only when the Team box changed or a move is owed; an untouched team is the same object, and an unchanged list is not saved — once the latest list agrees (§18b222 rule 1). The Manager box sets who this member reports to and nothing else — no team's manager (Jeff, 26 Oct: "Only who they report to"); a team's manager is set on the Teams page.
9. **A member's manager is a member of this org, stored by their app id** (§0.212; §18b77 rules 1-2): `profile.managerId`, beside the name `profile.manager`. The create and the users PUT ask it where a write names it anew (`MANAGER_LINK` → `checkLinks`, §18b92): another org's member, or an id no member holds, is 404 "That member is not in your organization — pick one from the list.", the member themselves 400 "A member cannot name itself." (`notSelf`, §18b94 rule 3 — a create hands in the id it minted, never the body's), a value that is no id 400, each naming `managerId`, and nothing is written; any member of the org counts, deactivated or invited too, any role (§18b97 rule 1 — the box offers fewer, rule 7). The id the row holds is never asked again, a member removed since too; '' or null clears it. The name and the id are one manager: a save that changes one and names not the other leaves no stale other — the name alone unlinks the id (a page loaded before §0.212 sends the name alone), the id alone drops the old name. The member's own save (`?me`) never sets it (§18b34); user-role, users-sync and every other writer keep it. An Admin's restore clears one that names no member of this org — the members as the restore leaves them — or the member themselves, the name kept, and counts it (§18b98 rule 6). The band, the Users list and the export read the name of the member the id names, else the stored name (`managerNameOf`), so a rename follows the id, and a row from before §0.212 reads as before. Never a team's `managerId` (the Teams page's, rule 8).
10. **The guard.** tests/member-profile-save.test.mjs (S1-S16, each title beginning with its label) runs memberSave.js, memberPickers.js and `teamsWithMemberOn` on made-up rows, and the save itself (`sendSave` since §0.407) — sliced from UsersDetail.jsx by a parse, handed the names it reads (checked to be those), its requests scripted and its setters recorded; faed240's code, copied verbatim, runs on the same rows beside the rules it had — the body, the team derive, the role test, the lists' move and the manager list (S1, S3, S4, S6, S8) — and beside `handleSave` itself (S10 OLD); the "Save changes" line is run; the boxes, the button and the Dispatch card are pinned; S13-S16 (§0.212) run `MANAGER_LINK` through `linksAsked`, the PUT's pairing lines, the restore's rule and the readers, and pin the type-ahead. tests/member-links.test.mjs's T9 pins the restore's clean-up with the members read, and T11 runs it with managers; tests/self-profile.test.mjs's ADMIN_ONLY holds `managerId`. The suite is in the harness's SUITES (its self-pin; the scan's floor seventeen), and 76 harness entries (scripts/mutate-import.mjs: the §0.211 block's 44, three of them re-anchored by §0.212, and the §0.212 manager block's 32 — the scoped harness's 28 are §18b23 part 4's, the resize close's 9 §16's) each make a break the suites catch, each its file's only match; tests/resize-targets.test.mjs runs the list's close and the Users row menu's on a resize, a scroll in them, the field's own scroll and a click outside. tests/integration/member-profile.itest.mjs (`itest_mprofile_A/B`) guards the server's answers to the bodies the page now sends — I1-I4 guards, not regression proofs, for step A changed no function; I1's and I3's controls send faed240's body to the same server and assert its harm, I2's a name alone (why the pair rides); I5a-I5g (§0.212) regression proofs: run on step A's server each fails, I5a, I5b, I5d and I5g on their own rule, I5c, I5e and I5f because that server stores no manager id; org B as seeded. Not closed here (OPEN_ITEMS): the server's own read-to-write window (every PUT writes the whole row from its own read), the teams list saved from the app's copy (batch 4b-3), the page's leave guard, a team's name and id paired on the server as a manager's now are, and the restore's words for a member restored as their own manager.

## 18b103. A Rounded Box Never Scrolls Itself — It Clips, And A Box Inside It Scrolls, Bounded; A Textarea Is A Scroller Too; Under 6 px The Corner Stands (hard rule)

**Origin (§0.213, 28 Oct 2026 — Jeff's question in §0.212's browser check, 27 Oct: "why arent all 4 corners rounded on the new user modal - only the ones on the left side", "in primary info screen"; filed in OPEN_ITEMS §4.6; 28 Oct: "Do this task here: “Rounded corners lost to a modal's scrollbar”", and the design's answers, "The visible ones", "Clip outside, scroll inside", "File them all").** The New User window (UserModal.jsx — the deal window's "+ New Rep") rounded its corners, 12 px, on the box that scrolled. On Primary Info, 1,002 px of form in a 519 px box (measured in the pane), the native scrollbar — 16 px on Windows — ran down the right edge and was drawn square over the two right corners. A read of every file under src (214 files) found 41 styles that round a box and scroll it, 13 of them at 6 px or more — the New User and CSV import windows, the Keyboard Shortcuts panel, the Notifications dropdown, the profile panel, the team and territory editors, the CSV import's preview table and its two lists of people, the lead import's preview, a refused-notes box, Dispatch's filter popover — and a fourteenth at 6 px, a quote template's list of starting blocks, that sets a scroll and then `overflow: 'hidden'`, so it never scrolls at all (OPEN_ITEMS §4.8). The guard written for the batch found more of the one bug: three textareas rounded 6 px or more (a textarea is a scroller of its own) and two classes, `.modal` (16 px, scrolling itself — the confirm, prompt and coaching-note dialogs) and `.table-container` (12 px, scrolling sideways in three media queries — the Catalog form). The search palette (AppHeader.jsx) and the lead import window (LeadImportModal.jsx) already had the fix.

1. **A box rounded 6 px or more never scrolls itself: it clips, and a box inside it scrolls** (Jeff, 28 Oct: "Clip outside, scroll inside"). The rounded box keeps its radius, border, background, shadow, size and refs and takes `overflow: 'hidden'`; the scroll and the padding move to the box inside it, for a padding left on the clipping box would inset the scrollbar from its edge. "Scrolls" is an `overflow`, `overflowX` or `overflowY` of auto or scroll, or an axis left visible beside one hidden, which CSS computes to auto. React sets a style's keys in order, so a later `overflow` sets both axes over an earlier `overflowY`. A radius that cannot be read where it is set (a prop, a call) counts as 6 px or more.
2. **Under 6 px the corner stands** (Jeff, 28 Oct: "The visible ones"): a scrollbar takes a few pixels off a corner of 3-5 px. The rails, pickers, menus, dialogs and textareas of `T.r` (3 px), `T.rMd` and Dispatch's `T.r` (4 px), `T.r + 2` (5 px) and a few literal 3-4 px radii are left as they are — 62 places at 3-5 px the guard would flag at a 3 px threshold (28 boxes that scroll themselves, 32 textareas, 2 that hold a scroller unclipped).
3. **The box inside fits the box, or it never scrolls** — it runs past the clipping box, which cuts off what does not fit, and the wheel moves nothing. In a clipping box laid out as a column (`display: 'flex', flexDirection: 'column'`) under a height or a max height, a scroller shrinks to the box — a scroll container's own minimum height is 0 — unless it cannot: `flex: 'none'`, a shrink of 0 (`flex: '1 0 auto'`, or a `flexShrink: 0` copied from the header beside it) or a min height (the second review: each ran past its box in a replica). §0.213's take `flex: '1 1 auto'` (the Keyboard Shortcuts panel, the Notifications dropdown, the team and territory editors — their header and footer `flexShrink: 0`, no longer sticky — every `.modal`, and the CSV import window's body, `flex: 1`). In a box laid out as a block, the scroller needs a height of its own: `height: '100%'` of a box whose height is set (the New User window, sized by its handles — a % of a max height is none), or a max height, the box's less its border (the CSV import's preview and its two lists, a refused-notes box, Dispatch's filter popover). A box that bounds its own height holds a scroller that scrolls down — a row that scrolls sideways is not one (the CSV import's step row, which the old scroller carried sideways and which scrolls sideways in a box of its own now). One that scrolls only sideways is as tall as what it holds (the Catalog form, the lead import's preview).
4. **A textarea is a scroller of its own.** One that would be rounded 6 px or more sits in a box that rounds, borders and clips it, and takes `border: 'none'` and `borderRadius: 0` itself (the New User window's Notes, the lead import's paste box, the Quick Log notes). Its focus cue comes with it, for the box cuts off what lies outside the textarea: the box draws the ring from the focus (the Notes: `.form-group`'s 3 px ring, by `onFocus`/`onBlur` on the box), or the outline is drawn inside (`outlineOffset: '-2px'`, the paste box — at the edge, the browser's 2 px ring straddles it and the box cuts off its outer half, the second review). The Quick Log notes have none to keep (`outline: 'none'`).
5. **A class follows the rule as a style does.** The confirm and the coaching note are HouseDialog since §0.404 (the `.modal` class is gone): it clips, and holds its content in a box that scrolls, takes a flex share and carries the padding. `.table-container` clips (it read `overflow: visible`, and `overflow-x: auto` in three media queries); its one use, the Catalog form (QuotesTab.jsx), scrolls sideways in a box inside it. A new `.table-container` takes the same shape.
6. **What sat in the box goes where it worked.** The clipping box no longer scrolls, so its padding box reaches across the inner scrollbar, and a child placed absolutely in it lies over that scrollbar: the New User window's resize handles sit in its scroller, placed against it (`position: 'relative'`), beside its scrollbar, where they were before §0.213 (left in the window, as the batch first had them, they lay over the arrows, and a press there resized it — the review). A handle keeps the hook's `touchAction: 'none'`: ResizeHandles.jsx had laid its own style over the hook's, so the handles never had it, and in the scroller a touch resize also panned the form beneath (the second review; ResizeHandles.jsx now keeps the hook's style under its own, for all five windows that use it). A sticky child binds to the nearest scroller, the box inside. A ref the code reads for the drag, the centring and the touch guard (`containerRef`, useDraggable.js) stays on the clipping box; the touch guard lets a touch scroll a scroller inside the container, never the container itself, so the New User window, whose container was its scroller, scrolls by touch since §0.213 (the real window, bundled from the source, in headless Chromium under a touch: a 200 px swipe scrolled it 194 px, none before; and with `touchAction: 'none'` on its handles a corner drag resized it without scrolling, the value the final handles compute in the pane) — not tried on a device.
7. **A box that cannot scroll down may stand, named with why.** None does since §0.401: the profile panel, the one named box, had no height, ran off a short window, and now clips with its tab scrolling inside it like the rest.
8. **The guard.** tests/rounded-scrollers.test.mjs parses every file under src, and src/index.css. None of these stands but the named box, and it only for the breach its reason excuses: a box rounded 6 px or more (or by a radius it cannot read) that scrolls itself — its own style laid over the rules of a single class it names, its keys read in order as React sets them; a textarea rounded 6 px or more — by its style, a class, or a `.class textarea` rule of a box it sits in (`.form-group textarea` is 10 px); a box rounded 6 px or more whose first or last element child scrolls or is a textarea (in a block or flex box laid out in source order, where one reaches a corner) and that does not clip both axes; a CSS selector that rounds 6 px or more and scrolls, in a media query too. It reads a spread of a const in the file and a `?:` or `&&` of object literals, a file's own `T` (Dispatch's `r: 4`) and the largest branch of a radius; it does not read a style spread from another file, a prop or a call, a const built by a call, a second const of one name, a repeated key, a radius and an overflow set by two selectors for one element, a descendant selector but `.class textarea`, a class set by anything but a string, a template's text or a `?:`'s strings, or a grid or an `order` that puts a middle child at a corner. The named box is pinned to its reason, its overflow with it; each of the 15 boxes §0.213 made clip is found and must still round and clip, and hold a scroller that fits it by its layout (rule 3) — or a textarea of no border or radius — with the Notes ring, the paste box's outline and the window's handles pinned; the handles are run as written, each keeping the hook's `touchAction: 'none'`; and every `.modal` and `.table-container` must hold a first box that scrolls (a `.modal` with `padding: 0` and a scroller that can shrink). The suite is in the harness's SUITES (its self-pin), and 34 harness entries (scripts/mutate-import.mjs, the §0.213 block) each drop a clip, stop, unbound or stiffen a scroller, put back a padding or a border, lose or halve a focus cue, move the handles back or take their touch action, or give the named box a max height or no clip — each its file's only match, each caught.

## 18b104. A Dispatch Customer Is Found By One Rule — The Deal's Account By Its Link, Then The One Customer Linked To It; A Name Is One Record Or A Refusal, Never The First Of A Name; One Customer For One CRM Account (hard rule)

**Origin (§0.214, 28 Oct 2026 — batch 2 of OPEN_ITEMS §1 item 1; Jeff, 28 Oct: "Push, then batch 2", the design's answers "Refuse, name both", "Open, ask to pick", "Refuse it", "Yes, run it", then "Build it"; docs/design/links-batch-2/).** §18b91 made the CRM's five save screens save the record picked; Dispatch still took the first of a name. A won deal's job placeholder found its account with `a.id === o.accountId || a.name === o.account` in one `find` — a same-named account earlier in the list beat the deal's own id — and its customer the same way; quote -> job took the first customer of the deal's account name from an unordered read, even for a deal whose account id named another account (UKG's twin "Shell - Port Allen", a business unit and a site), and compared raw lower case, so "Acme, Inc." beside "Acme Inc" made a second customer; New Job saved a name typed in full as a NEW customer though a customer of it stood in the list; the list hid an account whenever any customer had its name; a refused New Job Save left the customer it made, and the retry made another; the header search's account rows named no parent and counted an id-less deal on both twins. The census before the build (SELECT counts only, 20:50 UTC) found no twin customer in any org.

1. **One rule, on the screen and the server.** `src/utils/dispatchCustomer.js` — `customerForDeal(customers, deal, accounts)` and `customerForText(text, customers, accounts)` — is the only way Dispatch finds a customer: the won deal's placeholder (`buildWonBridgeJobs`), New Job's Customer field and its Save (`CustomerTypeahead`, `handleSaveNewJob`), and quote -> job (`quote-to-job.mjs`). Each caller hands it the accounts it holds — the screen its list, the server every account of the org, merge marks included — so the placeholder and the job a quote becomes reach one customer. No Dispatch code finds a customer or an account by name with a `find`.
2. **A deal stands on its account by its link.** `pickLink.js accountForDeal`: by its account id (`accountOfDeal` — one merged away: the account it was merged into, where the list holds it), else none; a deal with NO account id, the ONE live account its name reads as (`resolveLink`'s typed rule), or the one a name only merged-away accounts have leads to. Two live accounts of the name, or none: no account. Where it finds none for a deal that has an account id (deleted since, outside a rep's list, or merged into an account the list does not hold), `dispatchCustomer.js customerForDeal` reads the deal's own id as its account — never a twin found by name — while the header search's `openDealsByAccount` counts that deal on no account. A rep's list may lack a twin the org holds, so a rep's screen can find one account where the server finds two (OPEN_ITEMS §4.4).
3. **Its customer is the one linked to that account.** Two or more linked (a merge moves a customer's account to the survivor and renames nothing): none is taken — the answer names each by number (`dealCustomerRefusal`), in one order whatever order they were read in. None linked: the one customer of the deal's account name (`searchKey`) linked to NO account — for a deal on no account id, of its name or of the account it resolves to (a merged-away name's survivor); for a deal on an id, of its name alone, so a rep's screen (which may lack another rep's account) and quote -> job read alike — one linked to another account is that account's; two: refused; none: a customer is made, linked to the account the deal stands on (`accountId` in the answer). A deal on no account reads its name as a typed name (rule 4) — and a name only accounts merged into two others have (or a chain that leads nowhere) is refused, never made a customer.
4. **A name typed and not picked is one record or a refusal** (§18b91 rule 3, for Dispatch). The one customer whose name reads as it — or the customer of the ONE live account of the name, under its own name — saves as that customer; else that account, when no customer stands for it yet, saves as a new customer linked to it; two customers, two live accounts of the name with no customer of it (one twin's customer of another name stands for that twin alone), or a name only an account merged into another has (§0.209): refused, in the field's words, offering no Create. No record of the name: Create, as before; punctuation alone is typed text. The line under the field says which record the name will save as.
5. **Two refuse — on the screen and the server.** quote -> job answers 409 and writes nothing — no job, no customer, no audit row — naming each customer by number — or the accounts, under `accounts`, when two live accounts of the deal's name or only merged-away ones are what it refuses over — and what to change ("Unlink the wrong one…"; "Link the right one…"; for a deal on no account, "link it to its account, or rename one of these customers"), with no `job` in its body, so the quote card shows the words (Jeff: "Refuse, name both"). A won deal's placeholder two customers stand for carries no customer and no account: New Job opens with the deal's account name and the refusal under the field, offering no Create, and its Save refuses until a customer is picked (Jeff: "Open, ask to pick") — the name typed over, it still makes no new customer for the deal (rule 10). A placeholder carries the account its deal stands on even where the screen does not hold it (a rep's list); one deleted since is left off the customer it makes (a 404 alone — never the 409 of rule 6). quote -> job links what it makes only to an account the org still holds, live (`linkTo`): a deal on an account deleted since links none, and its refusal by name says to link the deal (`noAccount`), never a customer to an account that is gone.
6. **One customer for one CRM account** (Jeff: "Refuse it"). `dispatch-customers.mjs` refuses (409, `field: 'accountId'`, nothing written) a create or an edit that names an account anew while another customer of the org stands for it, naming that customer (`accountInDispatch`); a business with several sites under one account keeps one customer and a service location for each. An account the row already holds is never asked again (§18b92). The customer form's Linked CRM account select draws an account another customer holds disabled, saying which. Since §0.318 the database's index stands under it: two writes at one instant, a merge and a restore are each refused in words, never written (§18b151; rule 3 still refuses a deal two customers stand for, for data stored before the index).
7. **An account is in Dispatch by id; a row tells twins apart by their parent.** New Job's "CRM accounts — not yet in Dispatch" leaves out an account a customer links by id, and one a customer linked to NO account has the name of (it stands for it — rule 3; offered, its pick skipped the refusal of two such customers and saved a third) — never one whose name a customer linked to ANOTHER account has (which hid a twin once the other was linked); and none while a won deal two customers stand for holds (rule 10). A customer row names its number and its CRM account; an account row — there, in the Linked CRM account select and in the header search — names its parent where it has one, in the account picker's words (`parentNote` in Dispatch; `parentLabel` in the header search, which `parentNote` wraps); twins with no parent are not yet told apart (OPEN_ITEMS §4.4). The header search counts each open deal once, on the account `accountForDeal` finds (`openDealsByAccount`).
8. **A refused Save keeps what it made.** New Job writes the customer it made into the form (`madeCustomerId`) and the location (`madeLocation`, keyed by the customer and the address), so a retry reuses them — a retry with another address makes a second location, not a second default; New Job does not close while its Save runs (`closeNewJob`), so nothing it made lands in the next New Job; a template's Undo, or a switch to another, puts back only the seven fields a template sets (`TEMPLATE_FIELDS`, `withoutTemplate`) from the form as it stood before the template — the won deal's and the plan visit's starters too (their `prevForm` held the templated form, so Undo undid nothing) — and keeps the rest as it stands.
9. **The list holds what its words name** (the browser check, 28-29 Oct: a won deal's two customers of other names, and "Pick the one you mean from the list" over an empty list; its fix's ten reviews). Every record the line under New Job's Customer field names is a row — first, by id, before the usual six (`refusalLeads`): two customers, those customers; two twin accounts of the name, the twins and the customers that stand for them (by link, or linked to no account and of a twin's name); a name only an account merged into another has, the account it was merged into and its customers. A won deal's placeholder carries its own (`customerRefusalLeads`), worked out on the deal — a rep's list or a deleted account leaves the screen without the deal's account, so no name finds them; a typed name leads with the one customer it saves as. A customer row is found by its own name or, ranked below every row its name answers, by its CRM account's. A refusal of customers names each by number, and says "named" only of names they have — the deal's own spelling where it is one of them (`namesOf`; "or linked to the CRM account of that name" where one stands for it by its link).

10. **A won deal two customers stand for makes no new customer while New Job carries it** (Jeff, 29 Oct: "No new customer" — a keystroke cleared the refusal, and Create, or the deal's own account, made a third customer for a deal quote -> job refuses). Its placeholder's refusal belongs to its deal (`refusedDeal`, `placeholderOn`): another deal picked in Linked Opportunity drops its words, its leads and its hold. A keystroke clears the words, never the hold: until §0.319 the screen's own (`dealHolds`, `DEAL_NEEDS_PICK`), since then the server's, for any deal on the form (§18b152) — the field says the server's words (`dealHold.error`) for anything but one of the deal's own customers typed in full, offers no Create and no CRM account, and Save refuses, before a typed name's words, unless one of the deal's own customers is picked or typed in full. Only a refusal of customers holds; one of twin accounts or of a merged-away name is answered by picking an account.

11. **The guard.** tests/dispatch-customer.test.mjs (17 tests) runs the rule on UKG-shaped twins — each branch, every review's cases, the words, the order — and runs as written `withoutTemplate`, the field's lead and account lines, and New Job Save's refusals — since §0.319 over the server's hold (§18b152); it pins every reader's line. tests/integration/dispatch-customer.itest.mjs proves quote -> job's refusals and its account cases (I1-I4, I8-I12 — I12 a deal on a deleted account: nothing linked to it), and the create's and the edit's refusal (I5, I6), against the test database (`itest_dcust_A/B`; org B as seeded at the end). THE GUARD (tests/merged-away-lists.test.mjs) names `customerForText`, `openDealsByAccount` and `refusalLeads` as resolvers; the three id indexes (the header search's, New Job's Customer field's and a customer's Linked CRM account options'); the field's loop over the accounts an unlinked customer's name stands for; Dispatch's won-deal jobs' read, now by `accountForDeal`; and quote -> job's accounts read. The suite is in the harness's SUITES, and the §0.214 harness block's 87 entries (with ten older ones re-pointed and one retired) each break one rule above — a first of a name, a second customer, a lost refusal, lead or hold, a lost made record, a dead link stored, or a refusal's words — each its file's only match.

## 18b105. An Account Import's Names Are Each One Record Or The Row Is Refused — Its Own Name, Its Parent; Sent By Depth; A Bulk Create Placed By The Parent Rule, A Bulk Overwrite Moving And Renaming Nothing (hard rule)

**Origin (§0.215, 29 Oct 2026 — batch 3a of OPEN_ITEMS §1 item 1; Jeff, 29 Oct: "Start batch 3", the design's answers "Refuse that row", "Leave it, decide later", "Ignore it and say so", "Refuse if same parent", "Refuse it", then "Commit, then build 3a"; docs/design/links-batch-3/).** §18b91 made the CRM's save screens save the record picked; the accounts CSV import still took the first of a name. A sub-account's Parent Account was the first account of that name in any case and any tier — a site, either of UKG's twin "Shell - Port Allen" — then the first top-level row of the file, then a merged-away name's survivor; a cell that matched nothing or two imported the row with no parent and said nothing; a row's duplicate was the first existing account of its name, a merged-away one included, and Overwrite wrote onto it; a three-level file lost its third level. The bulk create stored any parent a live account and every sub-account a business unit, under a unit or a site alike; the bulk overwrite could move or rename an account with none of the single save's rules (docs/design/links-batch-3, I1-I3). Five review workflows (each finding put to a skeptic) shaped what follows.

1. **One plan, at Preview, before anything is sent.** `src/utils/importLinks.js planAccountImport(records, rowNumbers, accounts)` reads every name by `searchKey` (case, spacing and punctuation ignored) over the caller's whole list — merged-away accounts only to name their survivors. Its answer is the rows kept (each new row with `_ref`, `_parent` and `_tier`), the conflicts (indexed into the rows kept), and the rows refused, each `{ rowNumber, field, value, why }`. The modal plans when it shows Preview and keeps the plan Check for Duplicates read (`checkedMap`) for the Conflicts step and the import it starts — the accounts the import lands reach the list as they land, and planning again would turn its own rows into conflicts.
2. **A row's own name is one live account — its conflict — or none: a new account.** Two live accounts of the name refuse the row, naming each by its parent (`accountNote`: "site of Shell", "top level"); a name only accounts merged into another have refuses it, naming the one it was merged into (the duplicate a merge removed is not made again); a name of no letter or digit refuses it (it reads as no name, and could be made twice); two rows matching one account refuse both — never two overwrites of one account. The conflict row shows what tells the account apart.
3. **Two new rows of one name under one Parent Account cell are both refused (Q6).** Under different parents both are made — UKG's twins are real — and a Parent cell naming that name is then two rows: refused. A blank Parent cell is the top level; a cell of punctuation alone is a cell (it names no account).
4. **A new row's Parent Account is ONE account of the caller's list or ONE new row of the file.** Two (accounts, or rows of the file — a row refused as a twin still counts as one of its name), a site (`parentProblem`), a name only a merged-away account has, no account at all, the row itself, a parent row refused, or a chain of rows that closes on itself, refuse the row, each in its own words. A new row has no live account of its name (else it is a conflict), so a cell names accounts or rows, never both. Rows are placed parents first at any depth (Account > Unit > Site), each taking the lowest tier above its parent's; a row under a row that is a site is refused. A row naming rows of the file not yet decided waits; when the passes stall, a row still waiting on several rows of its parent's name is refused as naming more than one, and the passes go on — so the same file gives the same reasons in any row order, and a row hanging off a loop says its parent is refused, never that it is on the loop.
5. **What was refused is said, by the file's row.** The CSV parse keeps each record's row in the file — Excel's number, blank rows counted (`setCsvLines`; `mapCsvRows(…, lineNumbers)`) — and every refusal and every dropped row names it. Preview lists the refused rows (`RefusedList`, a module-scope box that clips while its list scrolls) under one line (`describeRefused`); the rest import (Q1). The receipt counts them (`refused`, outside `attempted` as `dropped` and `skipped` are); an import with refused rows is never clean; the Results list them again and count them in a tile. The dropped-rows banner counts the mapper's own records, and the Conflicts step's "nothing will be imported" says so whatever was refused.
6. **Sent by depth.** `src/utils/importParents.js importLevels` turns the plan's rows into levels — each row its new id, the parent it names (an account's id or a row of the file's new id) and the tier its plan gave it (at the top level, an account) — and `sendLevels(levels, post, { stillOrg, onLanded })` sends them in order: each level once the one above has answered, a row whose file parent did not land sent with none (`levelAfterLanded`), no level after a failed request, the org checked before a landed level reaches the screen. The receipt names a parent lost, and says sub-accounts landed without it only for those that landed.
7. **An overwrite sends neither the account's name nor its Parent Account.** The row matched the account as its name reads; a name sent from a screen loaded before another session's rename would refuse the whole request (8). Its Parent Account is not changed, and the Results say how many rows named one (Q5: "Ignore it and say so").
8. **The server: a bulk create placed by the parent rule, a bulk overwrite moving and renaming nothing.** The accounts bulk POST refuses an id sent twice, then after `checkBulkLinks` places every new row by the single save's `placeAccount` over this org's accounts and the batch's own rows, parents first (`accountParent.js placeBulkRows`): a site, the row itself or two rows naming each other refuse the request whole, naming the rows, nothing written; each row takes the tier it asks for where that fits, else the lowest above its parent; a top-level row an account. The bulk PUT refuses any row that sends `parentAccountId` at all — null, blank or the parent it holds (`BULK_MOVE`), naming its rows, before the stored rows are read — and a row whose name is not its account's (`BULK_RENAME`) — asked only of rows the caller may save (`mayMutate`), so a refusal never tells a rep the name of an account she can't open, and read in this org only; once any row sends a name, every row the caller may save carries its stored one (the union of keys sent would store another 'Unnamed Account'); a tier sent is not stored (Jeff, Q9: "Refuse it"). A move or a rename is the single save's, with its rules, cascade and ownership check.
9. **Not this step.** The contact and deal imports (3b — §18b106, which also leaves an Overwrite's blank cells out here), the merge's links (3c) and its placement (3d) — docs/design/links-batch-3 §2. A Sales Rep's import reads her own list, as the pickers do (Q2: "Leave it, decide later"; OPEN_ITEMS §4.8).
10. **The guard.** tests/import-links.test.mjs runs the plan on UKG-shaped rows — each refusal and its words, the order, the row numbers, the tiers — runs `placeBulkRows`, and pins the modal's wiring and accounts.mjs's bulk paths; tests/import-parents.test.mjs runs `importLevels`, `levelAfterLanded` and `sendLevels` (a fake post: a level refused whole, an org switch) and pins ModalLayer's; tests/integration/import-links.itest.mjs proves the bulk create's and overwrite's refusals and tiers against the test database (`itest_imp3_A/B`; org B, of the same names, as seeded at the end; A's overwrite of B's id not found). THE GUARD (tests/merged-away-lists.test.mjs) names `planAccountImport` as a resolver. The suites are in the harness's SUITES, and the §0.215 harness block's 87 entries each break one rule above, each its file's only match.

## 18b106. The Contact And Deal Imports' Names Are Each One Record Or The Row Is Refused — A Company, An Account, A Duplicate; The Deals Bulk Paths Link By The Single Save's Rule; An Overwrite Writes Only The Cells The File Fills (hard rule)

**Origin (§0.216, 30 Oct 2026 — batch 3b of OPEN_ITEMS §1 item 1; Jeff, 29 Oct: Q3 "Refuse the row", Q4 "Re-link it", Q11 "Importer, by id"; 30 Oct: "begin", Q13 "Refuse both", Q14 "Keep what's stored"; docs/design/links-batch-3/).** §18b105 made the account import's names one record or a refusal; the contact and deal imports still went by text. The contact import linked no contact to an account — a Company that named one live account sent its text alone — and made a new account for every Company it met in no case of the WHOLE list, a merged-away account included, "Acme" and "ACME" two of them; its duplicate was the first contact of the email, else the first of the name. The deal import stored every deal by its Account TEXT with no id — a site's name and a twin's alike — and its duplicate was the first deal of the name and account text. The deals bulk paths asked only that an id was the org's, so one merged away was stored as sent and a site taken; a blank Sales Rep was filled with the importer's NAME; the server's unmatched and ambiguous owner names reached no screen; and an Overwrite's blank cell wrote over what was stored — a blank Sales Rep unassigned the deal, a blank Stage set Discovery, a blank ARR 0 — while the union of keys a bulk overwrite sends wrote a key one row left out as empty (docs/design/links-batch-3, I4, I5; the map of 3b, four readers each checked by a critic). Seven review workflows (each finding put to a skeptic) shaped what follows.

1. **One plan per import, at Preview, as §18b105's.** `src/utils/importLinks.js planContactImport(records, rowNumbers, accounts, contacts)` and `planDealImport(records, rowNumbers, accounts, deals)` answer `{ records, conflicts, refused }` as `planAccountImport` does; the modal works the plan out once for the file, its mapping and the lists (`useMemo`, never on every render — a drag of the window re-renders it on every mouse move), keeps the plan Check for Duplicates read (`checkedMap`), and every import's conflicts are the plan's (`detectDuplicates(importType, planned)`). A name of no letter or digit — a Company, an Account, a deal name — refuses the row.
2. **A contact's Company is ONE account of any tier, or a new company.** One account (`resolveLink`, as the rail's `anyRecord`): the contact is saved linked to it by id, under the account's own spelling, and the row reads it. Two accounts of the name, or a name only accounts merged into another have, refuse the row. None: a new company, made ONCE for every row sent whose Company reads as it, named as the first row that imports spells it (`_company: { key, name }`; ModalLayer.jsx makes them, for the rows sent — a skipped row makes none, an overwrite's too); a company that does not save sends no contact, every contact counted not saved and the companies apart. The Results count the new companies apart, in a sentence of their own (`r.companies`) — they were summed into the contacts ("7 contacts created" for 5 and 2 companies).
3. **A contact's duplicate is ONE live contact:** of its email (any case), else of its first and last name at its Company — the account it links, by id (a contact on an account merged away stands on the one it was merged into), a contact with no account id by its company's name, any company for a row with none. Two such contacts refuse the row, naming each with its company and email; an email only contacts merged into another have refuses it, naming the one it was merged into. Two rows of the file on one contact refuse both; two rows of one email that would make two contacts of it — new rows, or a new row and one matched by name — refuse both (Q13).
4. **A deal's Account is ONE account the deal window takes (`dealKeeps`: every tier but a site).** A site typed in full is its account, the site its Site Name (D5). No Account, none of the name (Q3: "import or create the account first"), two, a site whose account the list does not hold (D11, a rep's scope), a site that leads to no account, or a name only accounts merged into another have, refuse the row. The row reads the account's own spelling; a blank Opportunity Name is the Account as typed — a site's name too — as the import has always named it.
5. **A deal's duplicate is ONE deal of its name on its account:** a deal linked by id on the account its id stands for (one merged away, its survivor); one with no id by its account's name; and a deal an older import saved on a site of that account — by the site's id, or with no id by its name — whichever way the row names the account (else a re-import made each such deal again). Two such deals refuse the row, naming each with its stage; two rows of the file on one deal refuse both; two new rows of one name on one account refuse both (Q13). A duplicate is a deal on that same account — or on a site of it, which the overwrite re-links to the account, its Site Name the site only where the row types the site — so an overwrite never moves a deal to another account.
6. **A rep's own record on an account outside her list keeps its stored link.** A Sales Rep's lists hold her accounts and the unassigned ones (Q2), and her contacts and deals by their own owner — one may stand on another rep's account. Her contact matched by email or name whose company reads as its own stored one, and her deal of the row's name whose stored account text reads as the cell, are the duplicate with the stored pair kept (`_company: { keep }`, `_link: { keep }`; the overwrite sends neither the name nor the id) — never moved onto a new company of the same name, never refused as an account not saved. Two of her deals of the name there refuse the row, naming both — two whose text reads as the cell, or two on the account that text leads to, whatever the other's stored text (its duplicate is found by the held id as any row's is; the harness of §0.216).
7. **Re-link, or keep (Q4).** An overwrite whose Company or Account names a record sends that record's id with its own name. A blank Company sends neither, and the stored pair stands; a blank Account refuses the row (rule 4).
8. **An Overwrite writes only the cells the file fills (Q14: "Keep what's stored").** `csvMapping.js filledCells` leaves an Overwrite's blank cells out, on all three imports, as an unmapped column is left out. The server keeps them: `partialRows(rows, sanitize, stored)` fills a key the request sends and a row leaves out from that row's stored row, read whole in the caller's org (the accounts, contacts and deals bulk PUTs) — never sanitize's default. An overwrite's blank Opportunity Name sends none; a blank Sales Rep keeps the deal's owner.
9. **The deals bulk paths link each row by the single save's rule.** `opportunities.mjs bulkDealLinks` reads the accounts the batch needs in this org — every id a row names anew and every step of its merge walk, a read per step (MERGE_HOPS on), and the account each deal holds — and asks `dealAccount.js dealLinkDecided`, `accountLink`'s branches in its order, run as a pure function: a merged-away id stored on its survivor under the survivor's own name; the id a deal holds never asked again (D13), nor a walk that reaches it (G2); D22's lifts kept; a site, or an id of no live account of the org, refuses the request whole, naming its rows (`{ error, field: 'accountId', ids }`), nothing written — the Preview refused it first. The bulk POST refuses an id sent twice; the bulk PUT asks every row but a deal the caller may not save (bulkUpsert answers that one forbidden, so a refusal never tells her of an account she can't open), a row not stored yet asked too. The single save's `accountLink` is unchanged.
10. **A blank Sales Rep is the importer's, by id (Q11).** `importRows.js buildOpportunityRow` sends a new deal naming no Sales Rep with the importer's app id as `ownerId` and no name (before the profile is known, the name as before); the bulk POST takes it only for a row naming no Sales Rep, only as a member of THIS org (`rosterUserById`) — another id refuses the request, naming its rows — and stamps the member's id and name together after `stampOwnerIds` (`importerOwners`). A named Sales Rep is resolved by name, as before; an overwrite sends no owner it does not name. The deals read again as stored once every request is answered (`created`). Since §0.217 the rule is one with the contact import's — `_lib.mjs importerOwners` over `src/utils/importerOwner.js` (§18b107). Since §0.369 neither rule stands: every row's owner is the single saves' (`ownersDecided`, `create: true`; a blank by `importBlankOf`) — a named Sales Rep an active, joined member by id or by one member's name, else the file refused whole; a blank where "Rows with no Sales Rep go to:" says, the importer by id unless an Admin or a Manager picks a member or Unassigned — and no importer's name is sent without an id (§18b179 rule 20).
11. **The owner names are said.** `bulkClient.js` keeps each chunk's `ambiguousOwners` and `unmatchedOwners`, each name once; the receipt carries them (`mergeReceipts` joins them) and `describeOwners` says them on the Results: a name no member has, or one more than one has — those rows saved with no owner (an overwrite naming one more than one has keeps its owner). Never a failure. The account import's new rows do not carry them yet — `importParents.js sendLevels` builds its own answer without them (filed, OPEN_ITEMS §4). Since §0.369 no bulk create answers owner names — a name that is not one active, joined member's refuses the whole file, its rows named (§18b179 rule 20) — so only the contact and account Overwrites' names are said (their bulk PUTs, `rekeyBulkOwners`; the deals Overwrite decides by the owner rule since §0.365, its lists always empty), and the account import's new rows have none to drop.
12. **Not this step.** The merge's links (3c) and placement (3d) — docs/design/links-batch-3 §2. A Sales Rep's import reads her own list (Q2: "Leave it, decide later"; OPEN_ITEMS §4.8) — a Company or Account only another rep's account has is a new company, or refused.
13. **The guard.** tests/import-links.test.mjs runs both plans on UKG-shaped rows — each refusal and its words, the order, the rows, the pairs, each review's cases — and runs `filledCells`, `partialRows`' fill, the receipt's companies and owner names, the bulk client's names across chunks and Q11's builder; it pins the modal's and ModalLayer's wiring and the deals endpoint's `importerOwners` — since §0.369 the four bulk creates' `ownersDecided`, before their check answers, the importer's run moved to tests/import-owners.test.mjs. tests/deal-account.test.mjs runs `dealLinkDecided` and `dealLinkAsks` branch by branch against `accountLink`'s cases and pins `bulkDealLinks`. tests/integration/import-links.itest.mjs proves the deals bulk create's and overwrite's links, Q11 and the fill of all three bulk overwrites against the test database (`itest_imp3_A/B`; each new case shown failing on the old server code); deal-account.itest.mjs's bulk refusal names its rows. THE GUARD (tests/merged-away-lists.test.mjs) names `planContactImport` and `planDealImport` as resolvers; the import's two whole-list name compares are gone from its list. The suites are in the harness's SUITES, and the §0.216 harness block's 97 entries each break one rule above, each its file's only match.

## 18b107. An Imported Contact Is The Importer's, By Id — One Rule For The Contact And Deal Imports (hard rule)

**Origin (§0.217, 30 Oct 2026 — Jeff: "Imported contacts become the owners").** §0.216's browser check found that a contact a CSV import made had no owner: the contact file has no owner column, and the contacts bulk create stamps an owner by name only, so every imported contact was unassigned, while a deal's blank Sales Rep had been the importer's, by id, since Q11. The review of §0.217 (one workflow, three lenses — the server, the client, the proof — each finding put to a skeptic: 3 confirmed, 1 refuted) found the import's own copy of the new rows holding the id with a blank name, so a contact's rail, saving that blank, unassigned the contact the import had just given the importer.

1. **A new contact the import makes is the importer's, by id.** `importRows.js newContactRow` sends each new contact with the importer's app id as `ownerId` and no name; a row naming a rep keeps it; before the profile is known there is no id, and the contact is saved with no owner, as before. An Overwrite never sends an owner: the stored one stands (Q14). Since §0.369 a new contact goes where "New contacts go to:" says — the importer by id, or the member or Unassigned an Admin or a Manager picks — and with no id known nothing is sent: the server's blank is the caller by id, never a name (§18b179 rule 20).
2. **One rule, two endpoints.** The contacts and deals bulk creates both run `_lib.mjs importerOwners(rows, orgId, entity)`: the entity's own owner-name column (`ownerNameKeyFor` — `assignedRep`, `salesRep`), its members read in THIS org only (`rosterUserById`), the decisions in `src/utils/importerOwner.js` (pure — `importerAsks`, `importerDecides`), run by its unit test. Only a row naming no owner is asked by id; a member's id and name go on the row together, after `stampOwnerIds`, never one without the other. Until §0.369; since, every bulk create runs the single saves' rule (`ownersDecided`, `create: true`), and `importerOwners`, `importerAsks`, `importerDecides` and `stampOwnerIds` are gone (importerOwner.js keeps `OWNER_NOT_MEMBER`).
3. **An id that is no member of this org refuses the request whole**, naming its rows (400, `field: 'ownerId'`, "That owner is not a member of your organization.") — another org's member reads as none; nothing is written. Since §0.369 by `decideOwner`'s `notMember`, every row named (`rowsRefusal`).
4. **The import's copy holds what the server stored.** The rows the server took go on the screen with the importer's own name beside their id (`heldAsStamped` — the name the server stamps is the member's `users.name`, which is `currentUser` whenever the id is known), for contacts and deals alike; the lists are then read again as stored. A copy holding a blank name was a save away from unassigning the record.
5. **Not changed:** a new company the contact import makes (an account) still has no owner, as the account import's rows (OPEN_ITEMS §4.2, Jeff's call); a contact made on its own page is untouched. Since §0.369 a new company the contact import makes is the importer's by id, whatever the contacts' choice (batch-plan ANSWERS-2.md Q100 A: "The importer"), and the account import's blank goes where its own choice says (§18b179 rule 20).
6. **The guard.** tests/import-links.test.mjs runs `newContactRow`, `importerAsks` / `importerDecides` (a stranger, none read, a rep named, a blank name) and `heldAsStamped`, and pins `importerOwners`' reads and both endpoints' order (asked before anything is written, the refusal answered, the member stamped) and ModalLayer's wiring; tests/integration/import-links.itest.mjs proves a new contact owned by id with its name, a rep named resolved by name, and org B's member and no member each refused whole, nothing written. The harness's §0.217 block mutates each (since §0.369 the importer rule's runs and pins in tests/import-links.test.mjs, and its harness entries, retired with the code — their claims held by tests/import-owners.test.mjs and the §0.365 entries).

## 18b108. A Merge Writes By Link — Contacts Move By Id, Renames Stay Within The Pair, A Claim Follows Its Deal, A Contact's Company Travels With Its Account; Two Merges At Once Refused (hard rule)

**Origin (§0.218, 30 Oct 2026 — batch 3c of OPEN_ITEMS §1 item 1; Jeff, 30 Oct: Q15 "Still on survivor", Q16 "Skip if shared", Q17 "Show it to pick", Q18 all three fold-ins; 29 Oct: Q12 "Fold it in"; docs/design/links-batch-3/ANSWERS.md).** An account merge renamed contacts and SPIFF claims by name org-wide — a twin's too — and never moved a contact's account id; a deal moved by id kept text that was not one of the two names; a contact merge wrote the Company text alone beside the survivor's own link; two merges of one record could both commit. A read-only map (four readers, each checked by a critic) found the gaps Jeff answered; one review workflow (four lenses, each finding put to a skeptic: 10 confirmed, 6 refuted) found the rest.

1. **An account merge moves the record merged away's contacts by id** — the ids read before the batch, each with the survivor's id and name, each logged with its own company (`kind: 'idPair'`). Only the contacts on its own id: one left on a record merged into it before stays (DESIGN "What does not change").
2. **Its Undo puts each back with its own company while it stands on the survivor**, whatever its company now (Q15 — as a deal moved by id comes back); one linked elsewhere since is kept and counted.
3. **A deal moved by id takes the survivor's name in the same statement** — its id and name together.
4. **A record with no account id is renamed by name only within the pair** — a contact, a deal or a SPIFF claim — and only where no live account outside the pair has that name (`mergeLinks.js idlessNamesOf`; Q16 "Skip if shared"): one under a name a third account shares could be that account's. A contact on the record merged away is moved by id, never renamed too.
5. **A SPIFF claim takes the name its deal will carry** (`claimRenames`; Q12): a claim on a deal of the merge the survivor's, one on a deal the D22 lift moves the account above's; one with no live deal by its own name under rule 4; any other claim left. Its Undo puts it back only with its deal — one whose deal stays where it was moved since stays with it, counted.
6. **A contact merge's Company and account id are one pair** (`contactPairOf`; Q17 "Show it to pick"): the survivor's stands, or the record merged away's travels — its link checked in this org, a merged-away account followed to the live one (`liveAccountOf`, MERGE_HOPS) and written under that account's current name; a dead or another org's account refuses the merge (409, nothing written: "“X” no longer exists — keep the survivor's Company, or link the contact to an account first."); a link or text neither contact holds is a 400. Its Undo puts the pair back only while both halves hold what the merge wrote — either half edited since keeps both, a half the merge left alike included.
7. **The window compares the Company by link** (`mergeWindow.js companyCase`, `companyResolved`, `companyOption`): two accounts are a conflict, each named with its level or parent; a link only the record merged away has fills; the same link stands; neither linked, by text as before.
8. **Two merges at once: the second is refused** (Q18). Each merge's batch opens with a claim — the record merged away archived, and the survivor held, each only while live and as read (its last edit as text, `stamped` / `asStamped`) — aborting the batch unless it wrote its row (`mergeBatch`: 409, nothing written). Two merges of one record, two into one survivor, or a chain, never both land from a stale read.
9. **Each record counted once** in a merge's summary and audit line (`recordsTouched`; Q18).
10. **The account window's summary says what the server moves**: the deals and contacts linked to the record merged away by id, the name they take (the picked one), that records with no link are renamed unless another account has the name, the claims, Dispatch, and the D22 lift (`mergeMoves`). The cards keep "Count what you see" (`contactsByAccount`, as an account's rail reads a contact).
11. **After a merge or its Undo the app reads the SPIFF claims again** (useMerge `listsRead`, App's effect — an answer overtaken or for another org dropped); **Past merges releases an Undo's busy mark only on a read after the Undo that landed** (at most three reads).
12. **The guard.** tests/merge-links.test.mjs runs every branch of mergeLinks.js and the contact pair's Undo and pins merge.mjs's server branches — its stamp helpers run as written (the unit runner reaches no database: a rule only an integration test proves still needs a unit pin, or the harness reads it survived); tests/merge-undo.test.mjs T13, T15, T20, T22-T24 run the windows' rules and pin their words; tests/integration/merge-undo.itest.mjs I17 (re-pinned), I23-I27 (the moves and their Undo, Q16's third twin, two merges at once and into one survivor, the contact pair picked, followed, dead, another org's, the claim on a lifted deal), and deal-account.itest F3 (re-pinned to Q16), each with org B's namesakes untouched; the harness's §0.218 block.

## 18b109. A Merge Keeps The Parent Rule — Refused, Nothing Written, Where It Would Close A Loop, Put An Account Under A Site Or Change A Moved Account's Tier; No Tier Resolved; The Undo Reads Deals By Name Too (hard rule)

**Origin (§0.219, 31 Oct 2026 — batch 3d of OPEN_ITEMS §1 item 1; Jeff, 29 Oct: Q7 "Refuse, name the chain", Q8 "Refuse it"; 31 Oct: Q19 "Judge live rows only", Q20 "Keep the lift allowed", Q21 "Only what the move changes", Q22 "Warn, keep Merge"; docs/design/links-batch-3/ANSWERS.md).** An account merge moved the record merged away's sub-accounts under the survivor with no parent rule and no tier re-fit, wrote a tier it was sent unchecked, could close a loop (a survivor two or more levels under the record merged away), counted an account merged away before as a D22 namesake, and its Undo read the survivor's deals by id alone, so a lifted survivor went back a site with a deal naming it by name. The duplicate scan called every same-name pair "safe to merge". A read-only map (five readers, each checked by a critic) found the choices Jeff answered; one review workflow (four lenses, each finding put to a skeptic: 3 confirmed, 1 refuted) found the rest.

1. **The merge reads its place before anything is built** — the org's accounts as read in this org (`treeOf`), handed to `accountParent.js mergePlacement` — and refuses it (409, nothing written) in words that say what to move first. Only live accounts are judged (Q19): a sub-account merged away before still moves with the rest, never refusing a merge over a record no screen shows; a chain is walked through every row.
2. **A survivor two or more levels under the record merged away is refused, its chain named** (Q7): "“Y” stands under “C”, which stands under “X” — move “Y” first." One straight under it goes up to its parent (H6), a top-level one an account (Q20: the lift is not judged; it is exactly undoable).
3. **A moved sub-account must rank above the survivor as it will stand** (after the lift): one that does keeps its tier and its whole branch as it stands, so the move changes nothing of it or under it (Q21 — a row stored before the rule deeper down is not judged; the review: a height test refused such a merge); one that does not is refused — under a site, "“Y” is a site — a site can't have accounts under it, and “A” stands under “X”. Move it first."; else "“A” is a business unit and would have to become a site under “Y” — move it first." Moving one of UKG's 12 accounts under an account is refused (Q8).
4. **The sub-accounts are the rows the placement judged**, moved by those ids, each still under the record merged away; the batch asserts no live one stands there but as read (id and tier; 1 / 0 → the claim's refusal). A second read let a child added, moved under it or re-tiered in between pass both checks (the review).
5. **A merge resolves no tier**: `accountTier` left `ACCOUNT_FIELDS`; one sent is ignored. A merge logged before §0.219 with a tier still undoes (`survivorRestore` reads the log's resolved fields).
6. **D22's namesakes are live accounts** (`byName = idlessNames.includes(archName)`, 3c's live read): an account merged away before no longer keeps the deals with no id on a site.
7. **The Undo reads the survivor's deals with no account id by the name it carries once the Undo is done** (`dealsNamed` in this org; `mergeUndo.js dealsByNameOn`): its name put back, else as it stands; only where no other account live after the Undo has it — the record merged away counted live, one merged away before never; each deal's name after the name restores. Such a deal keeps the survivor off a site, counted, whatever the deal id restore moves (the review: one moved by id, its id cleared since); the survivor's statement asks the name again (`noDealOn`), only when the read found it alone. OPEN_ITEMS §4.7's first shape; the second stays filed.
8. **The duplicate scan marks a same-name pair in one hierarchy** — one under the other, two or more levels apart, siblings, one tree (`pairHierarchy`) — with each record's level and parent, the outlined button, never "safe to merge"; in the org-wide scan only (an Admin's or a Manager's): the on-create probe reads a rep's own list, where a parent she cannot read would read as none.
9. **The account merge window warns before Merge** in the refusal's own words (`mergeWindow.js mergeWarning`, the same rule on the app's list), and names the other record where keeping it would merge (Q22); Merge stays pressable — the server decides.
10. **The guard.** tests/merge-place.test.mjs (new, in SUITES) runs mergePlacement, pairHierarchy, mergeWarning and dealsByNameOn on made-up rows and pins the server, scan and window wiring; T9, T23, THE MERGE, THE GUARD re-pinned on purpose; tests/integration/merge-undo.itest.mjs I28 (each refusal with nothing written, Q19, a tier ignored, D22's live namesakes, the first shape, org B's deal of the name holding nothing, a twin) — each part shown failing with its piece undone; I2 re-seeded (its sub-account a business unit), `retier` rebuilt as a pre-§0.219 log; the harness's §0.219 block.

## 18b110. A Merge's Refusal Reads Two Records Of One Name Apart — The Two Merged By Their Cards' Tags, Any Other By Its Level Or Place (hard rule)

**Origin (§0.220, 1 Nov 2026 — Jeff: "do that", the recommendation after §0.219's browser check; "Show level on cards", "Warm warning box").** §0.219's chain refusal, on the duplicate scan's own pair, read "“TEST3d Chain” stands under “TEST3d Mid”, which stands under “TEST3d Chain” — move “TEST3d Chain” first": one name twice, which to move unsaid. The first fix named each by its level, then its place; the review found the commonest pair — two top-level accounts of one name and one level — read "(top level)" both, and the window's swap named from the pair alone could name one record two ways in one box.

1. **Words that name several accounts name each through `accountParent.js namesApart`**: bare where no other record they name reads alike (trimmed, case aside); else the merge's two by their cards' tags — “X” (survivor), “X” (archive) — always apart; any other by its level, or where a namesake has its level too, its place, its parent quoted ("site of “Plant”"); "top level" only with no parent; a parent the rows lack, or of no name, its level. Two of one name, one level and one parent still read alike (filed).
2. **The list is the records the words name** — the chain's every record; a place refusal's survivor, record merged away and the sub-accounts it names — never a record elsewhere in the org (a twin there reads as before). `mergePlacement` answers them as `named`.
3. **The window names the swap from the same records with the same namer** (`mergeWarning`), quoted — the modal adds none; a record of no name "the other record". One record reads one way in one box.
4. **Each merge card shows its level** (`levelName`: no tier reads as an account, as the rule reads one) — the words' tags are what the cards show.
5. **A refusal is said in the warm warning colours**, both merge windows' `mergeError` box: it writes nothing; red is for deletes.
6. **The guard.** tests/merge-place.test.mjs SAME NAMES runs every branch of `namesApart` through `mergePlacement` and `mergeWarning` and pins the cards' level and both boxes; the harness's §0.220 block, each entry proven caught by hand.

## 18b111. The Ids Inside Settings Name This Org's — Each List's Links And Shape, Held Ids Never Asked Again, The Restore Cleans The Row It Lands (hard rule)

**Origin (§0.221, 1 Nov 2026 — batch 4b-3, step A; Jeff: "4 b3 is good", the design's answers each the Recommended, "Build step A").** The settings PUT stored every list as sent — a team's reps of another org, a crew's technician of none, a SPIFF list that was a string — and a restore landed a settings row's lists unchecked. The census found UKG's team listing Clerk ids (stored before members had app ids), which a rule that re-asked held ids would have refused on every save.

1. **A list whose entries name rows is in `SETTINGS_LINKS`** (linkIds.js): teams (`managerId`, `repIds` → member), territories (`ownerId`, `repIds` → member), crews (`members`, `lead` → technician; `defaultVehicle` → vehicle), quote templates (`productIds` → product). A member is `users.id`, never a Clerk id. Any of the org's counts — inactive, invited, deactivated (Q2).
2. **Held is the stored list's ids in that field, anywhere in the list** (Q1): a rep moved between entries, or a stray stored before, is never asked again. A new id naming no row of this org is 404 in the house words, naming the LIST (`field: 'teams'`); a value that names no record by its id is 400 NOT_AN_ID unless the stored list holds as many.
3. **A list of records is in `SETTINGS_LISTS`**: null, empty, or entries each with a text id of its own, no id twice (`listShapeRefused`). What the stored list holds stands BY COUNT — screens rewrite every entry they save, so "the same entry" is never asked.
4. **Shape, then links, after the read and the approvals, before anything is built** — a refusal writes nothing, no other key of the body either.
5. **A restore cleans only the settings row it LANDS** (`restored.get(settings)`): a one id that names nothing here becomes '' (never null — null === null) — a territory's owner with its name, initials and status, Unassigned (since §0.326, §18b158 rule 4) — a list's strays are dropped in order, counted with the links cleared; the lists it changed merged into the stored extra. A row the org already had is never touched.
6. **A team note's team is the house link** (`checkLinks`, kind `team`): 404 naming `teamId`, every settings row read (Q10).
7. **`integrationRequests` is the server's** (Q15): the settings PUT keeps the stored value whatever the body says.
8. **The class.** tests/settings-links.test.mjs S12 classifies every key the PUT stores; a new key fails until named — a list holding ids joins rule 1 or 3, or is named with its reason (its own check, the server's, 4b-4, by design, retired, a value).
9. **A new integration suite opens with the test-database guard before its first run** — refuse without `DATABASE_URL_TEST`, then point `NETLIFY_DATABASE_URL` at it (§0.221's first run of its new suite went to the shared app database; tests/itest-targets-test-db.test.mjs).
10. **The guard.** tests/settings-links.test.mjs and tests/integration/settings-links.itest.mjs; the harness's §0.221 block, each entry proven caught by hand.

## 18b112. A Team Is One Record — Its Name Paired With Its Id, A Rename Renames Every Holder, No New Duplicate, A Removed Member Off The Lists, A List Read As What It Holds (hard rule)

**Origin (§0.222, 2 Nov 2026 — batch 4b-3, step C; Jeff: "Start please", J1 "Allow, read only", J2 "Stop it", J3 "Run it", J4 "Take all Recommended").** A member's team was a name and an id the server never paired; a rename reached only the active members the screen listed; two teams could share a name; a removed member stayed on every list; and the Teams page cleared the team of every holder its list did not hold by app id — UKG's team lists its members by Clerk id, so any save of it cleared its 3 members.

1. **The server pairs a member's team** (`teamPaired`), on the PUT, the create and the invite: a team id stores the name the org's list gives it; a name sent alone that differs unlinks the id; a blank id keeps a name sent with it, linked to none (N5); a held id whose team was deleted keeps the name. On the PUT it runs before the join-date stamp. A save naming no team reads nothing (`teamNameLookup`).
2. **A rename renames every holder by id, in the save's own transaction** (`teamRenames`): this org's members (team ids are minted on the client and repeat across orgs), inactive and invited too, never a join date, only one not already so named, only while the list as written names the team so; the audit says how many. The screens send no member a rename.
3. **No new team of a name another has** (`teamNameRefused`): by REPEATS, `nameKey` (case and spaces aside) — a pair stored before stands; a rename to a free name, a swap, a delete pass; nor a name over 255 on any team but the one that held it (judged by id). 400 naming `teams`; the Teams page checks first with the same words.
4. **A removal takes the member's ids — app and Clerk — off every team's and territory's lists in the same transaction** (`membersOffLists`, `removeWithLists`): '' for a one-id field (never null), a territory unassigned, strays kept (Q3); the write lands only while the lists are as read, tried again on a fresh read; nothing to clean is the removal alone. The answer carries the lists; every screen applies them (`settingsAfterRemoval`) after its own org check, and says the note when they were left. Deactivation is no removal (N6).
5. **The one exception to "never mix" (J1): a list's entry may name a member by the Clerk id it held** before members had app ids. `namesMember` / `holdsMember` read it — READ ONLY: no screen writes a Clerk id where none was, never as a manager; a tick adds the app id; an untick takes either.
6. **A team's save sends a member only what changes** (`teamSaveMembers`): a join (to a member held by app id, or added in this window — never one held only by a Clerk id from before), a leave (one taken off in the window, on this team), the team's new territory or vertical (N2). A holder the list does not hold is left as they are (N12).
7. **The Clerk sync writes no team** (J2): Clerk's user metadata is one value for every org a person is in.
8. **The guard.** tests/team-membership.test.mjs (TeamModal's save run as written; THE CLASS — every removal's own handler), tests/settings-links.test.mjs S9, S14-S17, tests/integration/teams.itest.mjs; the harness's §0.222 block, each entry proven caught by hand.

## 18b113. A Service Plan's Links Name This Org's Entries — Its Visit Template And Covered Job Types, The List Itself Stored, The Legacy Seed Skipping What Exists (hard rule)

**Origin (§0.223, 2 Nov 2026 — batch 4b-3, step D; Jeff: "Start step D", JD1-JD4 each the Recommended).** The plans endpoint stored a plan's visit template and covered job types as sent — another org's, or none — and wrote the covered types as JSON text inside a jsonb column; the legacy "Create N plans" made ids from the label, so a re-press overwrote every seeded plan and another org's seed of the label refused this one's.

1. **A plan's `visitTemplateId` and `coveredJobTypes` name entries of THIS org's job templates and job types lists** (`linkIds.js` NOUNS `jobTemplate`, `jobType`; `_links.mjs` LISTS) — any entry with its own text id; the list the org STORED (no unsaved default is effective: the settings GET answers the stored list or none), so a built-in seed id counts only where the org saved it. If 4b-4 ever makes defaults effective, `idsReadApart` follows it.
2. **Held is what the plan stores** — a create holds nothing: an id this org holds is answered 409 `idInUse` with its plan before any link or percent is asked, nothing written (§0.291, §18b134 rule 15), and a new plan's every link is asked; the update reads the plan before every write (404 before anything is asked). A plan stored as JSON text reads back as its list through drizzle, so its ids are held.
3. **The list itself is stored** (`coveredToStore` — guide §18b62 rule 4), never its JSON text; the GET always answers a list (`coveredJobTypesOf`), so a screen is never handed a string.
4. **The legacy seed makes only what is missing** (`legacyPlansToCreate`): a label a plan of this org stands for — its name by `nameKey`, or the old button's id — is skipped and counted; labels of one name make one plan; new plans take random ids; the press re-reads the plans, checks the org after the answer and fails closed on a bad read.
5. **A stale covered type shows as itself** on the plan form ("Deleted job type (<id>)"), as a stale template does; since §0.320 the template's option is disabled (§18b153); the covered type stays a chip a click takes off (§18b101 rule 4). Both read the tab's settings copy while the plans are read fresh, so "Deleted" can name an entry another Admin added since this tab loaded — the words are filed (OPEN_ITEMS, Left by §0.320 (b)).
6. **The guard.** tests/plan-links.test.mjs, tests/dispatch-links.test.mjs THE GUARD, tests/sales-links.test.mjs, tests/integration/plan-links.itest.mjs; the harness's §0.223 block, each entry proven caught by hand.

## 18b114. A Settings Save Writes Only Its Keys, Each With A Revision Token Compared In The Write — Every Other Writer Merges Only Its Own (hard rule)

**Origin (§0.224, 2 Nov 2026 — batch 4b-3, step B-1; Jeff: "Start step B", J-B1 "Three commits", J-B4 "Re-read settings once", J-B15 "Retry, then refuse", the rest each the Recommended).** The settings PUT rewrote the whole `extra` and every column from its own read; the nightly lead scoring, Train now and integration requests wrote the whole `extra` back from a read made earlier. A save landing in another's gap was put back, a stale tab's teams list renamed the holders back (§0.222), and after a removal a stale tab met the 404 naming the member.

1. **A writer writes only its keys**, merged in SQL into the row as it stands (`_settingsRevs.mjs` `extraMerged` for the PUT — the seeds under the row, a key the PUT no longer keeps dropped by its own list; `extraPatched` for every other writer). Never a whole `extra`, never the columns unsent. The PUT keeps its `const extra = {` list as text (J-B2) and picks what it writes from it (`writtenKeys`): what was sent, plus what it derives — never integrationRequests.
2. **Every key carries a revision token** (`extra.revs`, 16 random bytes), set anew for every key a writer writes, merged NESTED and last (`revsBumped` — a top-level merge of `revs` would wipe other keys' tokens; a `jsonb_set` on a missing parent writes nothing). The GET answers them. A key with none reads as `null`; a body never writes them (`bodyKeys`).
3. **A save names the token it loaded for each key it sends** (`ifRevs`; a key with none as explicit `null`, never left out — a key left out reads as "none" and fails closed). A token that moved is a 409 `{ error, code: 'stale', stale: [keys] }`, nothing written: straight after the read (before the shape, name and link checks — a stale tab after a removal meets this, not the 404), and again in the write (`setWhere` comparing the tokens the SERVER read, for every key written or sent, in the same statement). The 409 carries no values (J-B4): the screen reads settings again.
4. **A write refused writes nothing anywhere**: a member renamed with a team only while the list as written carries THIS save's teams token; no roster reset, no audit.
5. **Tried again, twice at most, on a fresh read** (J-B15): a save naming no tokens at all (Q6 — accepted unchecked), and one whose own keys did not move (lost only to a key the server derived, or to an org's first insert). The count lives inside (`handle(event, retry)`), never in the runtime's arguments — it calls `handler(event, context, callback)`.
6. **The answers carry the tokens** of what the caller holds: the PUT's 200 those of the keys SENT (never a derived key's — the screen does not hold its value); a member's removal the lists' (`removeWithLists` → the DELETE, the revoke, the clear); Train now the rules'. A restore mints every key's token, never the file's (J-B13).
7. **Every other writer is guarded on what it read** (Train now on the rules — refused, `'config-changed'`, when they changed while it trained, J-B9; integration requests on no request stored; the restore's clean-up on each list as it landed; the QA seed on each key still missing) and **says whether it landed** (`.returning`).
8. **The guard.** tests/settings-revs.test.mjs (R7: every `update`/`insert` of the settings row in a function file, a script or a db script is one named, with its reason), the pins in settings-links, train-now, connected-apps and qa-seed; tests/integration/settings-revs.itest.mjs (the handler called as the runtime calls it; the seams through the real handler); the harness's §0.224 block, each entry proven caught by hand.
9. **The screens (§0.225, step B-2).** A save sends its list with the token read from the same binding as its draft — a handler's from the render's `settings.revs` that built its list, a window's from the snapshot it took when it opened (`base`: the list and its token, re-based on the list it lands, or on the latest after a refusal) — never `prev`, a ref or an updater, never read at send time. It goes through the one sender, `src/Tabs/settings/shared/saveSettings.js` (`putSettings` throws a stale refusal with `.stale`; `writeSettings` answers it and never throws; named no tokens, either sends no `ifRevs` — the panels B-3 converts, Q6). A stale refusal reads the latest once (`takeLatestSettings`, the load's own projection `settingsAsLoaded`: values and tokens one set, the roster's team names by that list's since §0.408) and says so — an edit window closes with the words on the page, a new entry stays open on the latest, a Delete or Assign says it in place, the CSV on the page until its ✕ — and is never re-applied, but for an addition no screen drafted (the invite's and import's teams: `addToSettingsList`, once, a second refusal said — J-B6) and the profile's move, owed to the next Save changes (J-B7; its words never Reload). A save that lands merges the tokens it answered key by key (`revsAfter`), a Delete's and Assign's before any member row goes out; a removal's answer merges its lists' (`settingsAfterRemoval`). The guard: tests/settings-saves.test.mjs (S1-S8), team-membership (C3b, C5), member-profile-save (R19-R19c), late-answers' write points, settings-revs.itest.mjs's sender case against the handler, and the harness's §0.225 block, each entry proven caught by hand.
10. **The draft panels (§0.226, step B-3a).** A Settings panel's tokens come from `usePanelRevs(settings, setSettings)` as the panel opened (`opened`, the render its draft was seeded from — `reopen()` where an effect re-seeds the draft), never read at send time: `putSettings(<payload>, opened)`. A save that lands calls `landed(<its answer>)` straight after the copy is set. A stale refusal's catch opens with `if (e.stale && await panelStale(e)) throw e;` — AdminView's one handler reads the latest and, only while the panel that asked is still open, empties the guard's slot, clears App's unsaved flag, says `PANEL_CHANGED` above that card and re-mounts it on the latest; unread, the panel keeps its draft and says the server's words. Both leave guards say `LEAVE_STALE` when the thrown error carries `tookLatest`, with no "Save them" line and a neutral Continue once nothing is left. Every guarded save of a Settings panel is `once(…)`, so the guard's Save while the panel's own is out shares its outcome (the Sales Manager shares by its own ref until B-3b). A panel's API key, refused, is cleared and asked for again (J-B12). No settings URL outside the sender and the app's load (Connected apps' two GETs until B-3c; the Sales Manager's and Edit brand's direct PUTs until B-3b). The guard: tests/settings-saves.test.mjs (S1-S12), save-buttons' `AFTER_SAVE` rows, late-answers' `settles` list, settings-revs.itest.mjs's B-3a case, and the harness's §0.226 block, each entry proven caught by hand.
11. **The optimistic screens and the screens outside AdminView (§0.228, step B-3b).** A screen that saves on each click (Pipelines, the holiday calendar) sends with `usePanelRevs`' `opened` and keeps one save in flight: a second change while one is out is refused with `STILL_SAVING`, never sent behind it; the gate opens on a landed save only when the merged tokens reach the render (`useEffect(…, [opened])`); on a stale refusal only after `panelStale` answers false — never while the latest is being read; on any other refusal at once. Since §0.375 nothing is rolled back: the copy is set by the answer (§18b189 rule 1). A window that saves (Edit brand) is handed its value's token by the panel that opens it, handles its own stale refusal (the latest re-seeded, its words, open) and cannot close while saving. A screen outside AdminView (the Sales Manager) takes a draft's token when the draft begins, never at send time; refused, it reads the latest, drops the refused draft and throws with `tookLatest` (and `partial` when an earlier part landed) so the leave guard says so; each save it can be asked for twice — its own button and the guard — shares one flight, and the draft's controls lock while it is out. The guard: tests/settings-saves.test.mjs (S1-S12's B-3b cases), settings-revs.itest.mjs's `spiffs` case, and the harness's §0.228 block, each entry proven caught by hand.
12. **Connected apps, and every screen after it (§0.229, step B-3c).** No settings screen loads its own copy: it reads the `settings` prop (AdminView mounts only once the org's settings are in), with an empty fallback for every key an org with no row lacks; the only settings GET outside the sender is the app's load (`useSettings.js`; settings-saves S1). A screen that saves a value the server derives a further value from (the web form's link) sends with `opened`, merges with `landed`, then reads the latest (`takeLatestSettings`) and `reopen`s on its tokens — or says it could not (that branch leaves the token ahead of the value: filed, Low). Words that ask the user to type something again are said only when something was typed (Slack's URL, compared with the stored one). A value no token covers (`integrationRequests`, outside `REV_KEYS`) is set on the copy by an updater, only in the org that asked. The guard: settings-saves (S1-S12's B-3c cases), late-answers, connected-apps, lead-intake, and the harness's §0.229 block, each entry proven caught by hand; settings-revs.itest.mjs's `webToLead` case covers the key the panel sends (the server and the sender).

## 18b115. A Settings Value Stored In More Than One Shape Is Read Through One Rule — Every Reader, With A Guard (hard rule)

**Origin (§0.227, 3 Nov 2026 — Jeff: "Fix it first").** The pain points library is a flat list of names in the app's default and categories once saved in Settings; the panel read it as categories and threw on the default, the Settings card counted whatever the top level held, and the deal window judged the shape by its first entry.

1. **One rule per value**, in `src/utils` (`painPoints.js` `painPointGroups`, `painPointCount`): it answers the one shape the screens draw, from every shape the value can be stored in — the app's default, a legacy column's list, what the screen saves — and leaves out what it cannot read rather than throwing.
2. **Every reader goes through it** — the screen that edits the value, any count of it, any picker that offers it. A reader's own fallback (the value holds nothing) stays the reader's; the shape is the rule's.
3. **Reading writes nothing.** A stored shape changes only when an Admin saves; opening a screen never converts the value.
4. **The guard.** tests/pain-points.test.mjs THE GUARD (every read of the value in src through the rule — dotted, bracket and destructured; the readers listed), the rule run on each shape, the readers' lines pinned; the harness's §0.227 block, each entry proven caught by hand.

## 18b116. Every Layer In A Tab Takes Its Escape In The One Order — useLocalLayer, A Stack In App, One Close For All Four, And No Shortcut Under A Layer (hard rule)

**Origin (§0.230, 4 Nov 2026 — Jeff: "Escape in tabs (§4.1)", ten answers, every one the Recommended; docs/design/escape-tabs/).** Of about 73 layers drawn inside the tabs, most had no Escape; the few that had one left it unmarked, so App closed a layer of its own or the undo toast on the same keypress; and App's letter and number shortcuts fired over every one — typing "837" in the Reports delivery dialog's time picker sent "3" to Tasks, and the dialog and its draft were gone. The shortcuts list ("?") opened under the rails. Two layers — the notifications list and the follow-up card — never closed by themselves.

1. **A layer drawn in a tab, or portaled out of one, calls `useLocalLayer(open, { onClose, dirty, busy, place })`** (src/hooks/useLocalLayer.js) at the top level of a module-scope component. Its place is where it draws: `'tabLayer'` drawn in the tab (inside `.app-container`, under every layer outside it, over the header's panels — the header is sticky at 150, its own stacking context); `'tabPopover'` portaled to the page at **12000**, over every rail and window. A shared control's popover takes `'tabPopover'` wherever it is hosted (the time picker, in a tab or a rail). A layer standing for an app place names it (`place: 'leaveGuard'`).
2. **App holds them in a stack, in a ref** (`tabStackRef`; src/utils/tabLayers.js): in the order opened, out by id; register and unregister stable; App re-renders only when a place goes empty or not empty. A layer registers in a layout effect, and only when `open` changes. It takes an Escape — document, capture phase — while it is the top of its place and nothing above the place is open, **decided at key time** (`localLayerBlocked`): within one keypress React has re-rendered before a later listener runs, so only the mark (`e.defaultPrevented`) guards anything after the hook. It marks what it takes.
3. **One close for Escape, ×, Cancel and the backdrop** (Jeff: "All four ask") — the `requestClose` the hook returns: nothing while `busy` (a save is out); while `dirty` (typed work) App's confirm asks "Discard changes?" — **Discard** / **Keep editing** (`showConfirm`'s fourth argument, its words) — and the layer stays; else the layer's own close. Discard runs the layer's close as it stands then and never while a save is out; the focused field lets go first, so Enter cannot submit under the confirm. A search box or a filter draft is not typed work. Typed work is measured against what the layer opened with — taken the render it opens (a ref set when it opens, cleared when it closes: `newJobBaseRef`, `editBaseRef`, §0.231), so a dialog opened with a template's or a deal's fields asks only about what was changed since.
4. **A control inside a registered layer that owns an Escape is a layer of its own**, nested, registered with its host (the time picker's list; a picker inside a dialog): the hook marks first, so a control's own `onKeyDown` after it would act on the same keypress. No `onKeyDown` Escape inside a registered layer unless it leaves a marked one — an inline edit's Escape is written `if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true))`, every one in Settings since §0.232; and since §0.233 every inline Escape in src, in a layer or not, reads the mark — a search box under a layer clears on an Escape the layer took (tests/tab-layers.test.mjs `inlineEscapes`).
4a. **A frame is not a layer** (§0.232): a shared window shell (`IntModal`, `DataModal`) draws no Escape of its own — each window drawn in it calls `useLocalLayer` and hands the frame the one close; a hook that opens a menu (`useRowMenu`) registers it, so every panel it serves takes the Escape. A layer that stands at an app place (Settings' own leave guard, `place: 'leaveGuard'`) is portaled to where that place draws.
4b. **A layer hosted in several places has a place of its own** (§0.233): the document picker, opened from the deal window and both record rails, stands at `docPicker` — its z in ESCAPE_ORDER, its flag in App's `openLayers` — portaled, so every host draws and holds under it; never a list of its own of what is above it.
5. **No shortcut fires while any layer is open** — App's, a tab's, a popover (`anyLayerOpen`: the order's `topLayer` over App's layers and the stack) — **nor on a key a control already took** (`e.defaultPrevented`); "?" still toggles the list; Ctrl-K holds too (Jeff: "Off while open").
6. **A layer that never closes by itself closes on a click outside it** (Jeff: "Close on outside click") — the notifications list (not on the bell, which toggles it), the follow-up card (as its Skip) — or shortcuts would stay held.
7. **The guard.** tests/tab-layers.test.mjs: the stack and the close run; a nested pair and a popover over a rail run press by press; the hook and App read; each converted layer pinned; THE GUARD — every fixed position (a literal, a ternary, a computed style), portal, class index.css draws fixed, floating absolute box (a position, a z and a shadow) and outside-click listener or hook under src/Tabs and the components they import belongs to a component that registers, or is named: KNOWN (a later batch, by file, component and line text, each with its count), SERVES (a listener whose layer registers elsewhere) or NOT_A_LAYER (its reason); a name that no longer matches fails, and so does a KNOWN entry whose component now registers — each batch strikes its own (§0.231); a component calling a hook that registers registers, and every component that draws a frame registers (§0.232); a popover portaled at 12000, a tab's layer not portaled; `useLocalLayer` only at a component's top level; the shapes as they were. tests/escape-order.test.mjs holds the two places in the order. The harness's §0.230 block.

## 18b117. A Customer's Document Names The Org That Sent It — One Identity Rule, Read By The Caller's Org, Never The App's Name (hard rule)

**Origin (§0.234, 9 Nov 2026 — OPEN_ITEMS §2.3, Jeff: "Quotes branding"; docs/design/quote-branding/, his five answers each the Recommended).** Every org's quote preview printed "ACCELEREP", a San Francisco address and an "Accelerep signature" line; its PDF "ACCELEREP CRM" and "Generated by Accelerep CRM"; its email "Accelerep" and a link into the CRM; the dispatch customer emails "an account on Accelerep" and a preferences link. The PDF's address branch read a `companyProfile` from the request body that its one caller never sent; Edit brand's default was the app's own name and contact line, stored as an org's brand by an untouched Save. A customer's reply went to the one shared sender.

1. **One rule for who the org is** — `src/utils/orgIdentity.js` `orgIdentityOf(profile, clerkOrgName)`: the Company profile's display name, else the org's own name in Clerk (Q1), else none — never the app's name, never a stand-in that names someone; the address lines, phone and support email as the Company profile holds them. The screen hands it the settings and `organization.name`; the server `_orgIdentity.mjs`.
2. **The server reads it by the caller's org** — `orgIdentityFor(orgId)` / `identityOfRow(orgId, row)`: the org's own settings row; Clerk asked only when the profile names no one, and a Clerk failure is no name, never a refusal. Nothing a customer document prints about its sender comes from a request body.
3. **Customer and member are two audiences.** What goes to an org's CUSTOMER — a quote's preview, PDF, print copy and email, the dispatch emails and SMS, the status page, the web form — names the org and carries no app name, no "account on" the app and no link into it (the customer has neither). What goes to the org's own MEMBERS (digests, alerts, approval notices, report deliveries) is the product's and keeps its name — `send-email.mjs` `layout` for members, `customerLayout` for customers.
4. **Sent as the org.** An email to a customer shows the org's name on the one verified sender address (`mailFromAs`) and replies to the org — a quote to the rep who sent it, a visit email to the org's support email (Q3); each only when well formed and not one of the roster's placeholders (`emailOrNull`, `isPlaceholderEmail`). A visit email with none asks for no reply rather than sending a reply into the void; a quote whose sender has none is refused, saying one must be added, nothing sent (§0.293 — Jeff, 23 Nov: "give an alert that an email address must be added"; a failed read of the sender is a 500, §18b138). A malformed reply address is never sent: Resend refuses the whole email. `emailOrNull` is a reply address's check, not one address's — a comma, a semicolon, `?`, `#`, `&` pass it; a recipient a rule mails is `oneAddress` (§0.343, §18b173).
5. **A brand is a look** (Q2): Edit brand holds colours, fonts and a mark; who the org is lives in Settings → Company profile alone (`brandLook` drops the name and contact line a brand saved before held). A Settings sentence says only what prints (R5); the look itself is filed (OPEN_ITEMS §3.5).
6. **A module that reads its own files at run time stays outside a function's bundle.** pdfkit reads its standard fonts' metrics from `__dirname + '/data/'`; bundled into quote-pdf, `__dirname` was the function's folder and every PDF answered 500 (§0.234). netlify.toml `[functions."quote-pdf"]` keeps it external (`node_bundler = "esbuild"`, `external_node_modules = ["pdfkit"]`), pinned by tests/customer-docs.test.mjs. A test that renders through `tsx` cannot see this — prove such a function through `netlify dev` (or the deployed site) before trusting it.
7. **The guard.** tests/customer-docs.test.mjs THE GUARD — every customer-facing renderer's printed text (string literals, template text, JSX text, read by the parser, comments excluded) holds no app name or address, and a quote's no link into the app; the rule run; the wiring pinned. tests/integration/quote-branding.itest.mjs renders the PDF and reads it back, captures the email's Resend request, and keeps two orgs apart. The harness's §0.234 block, each entry proven caught by hand.

8. **The rep a customer reads is the deal's** (§0.260, 17 Nov 2026; Jeff, 16 Nov: "A"): the quote PDF's Rep is the deal's Sales Rep as stored (`repOf`, _quotePdf.mjs), who made the quote only when the deal names none — a version a Manager or an Admin made never names them to the customer; who made a row stays on the app's own screens. tests/quote-pdf-pages.test.mjs "REP", tests/integration/quote-branding.itest.mjs.

## 18b118. A Generated Document Lays Out Its Own Pages — Nothing Drawn Below Its Floor, Every Text Placed By Position Bounded To Its Lines (hard rule)

**Origin (§0.235, 9 Nov 2026 — Jeff: "Fix it here", then "Real pagination").** The quote PDF (§0.234 made it render) laid one page out by fixed y positions and never started another itself. pdfkit starts a new page for any text drawn below the page's bottom margin, so the quote number in the footer made a second page of its own on every quote — seen on dev the day §0.234 was pushed, reading back Karen's real quote — and a quote of 18 lines or more, or with long notes, came out as one fragment a page (a 25-line quote: 31 pages; probed on localhost, nothing written). The local browser check of §0.234 had read the PDF's text back without counting its pages. An independent review of the first cut found the same mechanism in what it had not bounded: a long product name on a page's last row gave its tail a page of pdfkit's own; a wrapped quote name printed over the org's address (§0.234 had put the address under it); a long opportunity name ran past its divider.

1. **The layout decides every page break; the library never does.** A builder that places content by position keeps a floor (`CONTENT_BOTTOM`, above the footer band) and asks before each piece whether it fits (`fits(h)`); when it does not, it starts the page itself (`newPage()`) and carries on from the top (`CONTENT_TOP`). Nothing of the body — no text, no box — is drawn below the floor.
2. **A piece's height is what it holds, not a constant.** A table row is as tall as its product name (counted in lines — `heightOfString` lands a hair off a whole line, and a ceil of the hair grew every row a point), the header band as tall as its quote name; what a second line takes moves what is under it down.
3. **Every text placed by position is bounded to its lines** (`height` and `ellipsis`): a product name three lines, a quote name and a meta value two, a footer text one. Unbounded, a long one runs over its neighbour, or past the margin, where the library gives its tail a page of its own.
4. **What repeats goes with the break.** A table's rows continue under its column header drawn again; a block that reads as one (the totals and the four figures) moves whole; a heading never stands alone at a page's foot — it goes with its first line.
5. **Text that flows is wrapped by the layout, line by line** (`wrapLines`), each line checked against the floor and drawn as measured (`lineBreak: false`, no width) — the library's own wrapper re-measures each word with its trailing space and can push a line's last word below it. Every character and its spacing kept (aligned terms stay aligned); a word wider than a line broken where it must be; what pdfkit cannot print made printable (`printable`: a tab as four spaces — pdfkit 0.18 writes a code below 0x10 as one hex digit and garbles the rest of its run).
6. **The footer goes on every page** (`bufferPages`, then each page in turn), with "Page i of N" when there are more.
7. **Count the pages and read the positions when you read a document back.** A check that reads a generated document's text proves what it says, not how it lies: read it back page by page (the Pages tree's order) with each text's position and each box, and assert the page count, what each page holds, that nothing of the body sits in the footer's band, that a continued page starts at its top, and that no two lines of one column overprint.
8. **The layout is a module a unit suite can render.** `netlify/functions/_quotePdf.mjs` (pdfkit and the identity rule, no database) holds the layout; `quote-pdf.mjs` is its handler — so the harness, which runs unit suites only, grades the pages. tests/quote-pdf-pages.test.mjs renders quotes of every length from 0 to 45 lines with and without a deal discount, long product names at every place near a page's foot, long quote and opportunity names, and long notes, and reads each back; the harness's §0.235 block, each entry proven caught by hand.

## 18b119. A List A Row Holds Is Added To On The Server — Never Written Back Whole From A Screen's Copy; An Undo Keeps The Owner It Was Stored With (hard rule)

**Origin (§0.236, 9 Nov 2026 — OPEN_ITEMS §1 item 4, §4.2; docs/design/deal-data, Jeff's four answers, each the Recommended).** A deal's team notes and its stage history were each written whole from the browser's copy of the deal — the deal list as loaded when the page opened. A tab left open wrote both back on any save of the deal (the deal window, the Closed Lost dialog, the Pipeline board's drag) and erased every note a colleague had posted, and every stage move made, since; two posts at once kept the later list. The browser named a note's author and time, and the server let anyone who could save the deal rewrite any note on it. A contact's delete Undo re-created it owned by whoever pressed Undo when it had no owner.

1. **A list a row holds is changed by operations, applied on the server to the list as stored** — a note's post, edit and delete (`{ op, id?, text? }`, `src/utils/dealNotes.js`), each by compare-and-set: the write names the list it read (`notesStill`), and one that meets a list moved since reads it again and applies the operation to that. Two writers at once both land; nobody retries.
2. **A whole list in a body is refused** (400), single or bulk — never merged, never trusted. A screen's save sends the row without it (`dealBody`); THE GUARD (tests/deal-data.test.mjs) parses every deal PUT in `src`. Since §0.252 a create too (OPEN_ITEMS §4.2; Jeff, 16 Nov: "Refuse non-empty, all 3"): a deal create, single or bulk, naming an entry in its notes, stage history or close-date history is refused (400, nothing written — a batch whole, before any read, its answer the first such list in its words and every row naming that one); absent, null and an empty list, as every screen sends, are taken (`createListRefused`, src/utils/dealCreate.js; tests/deal-create.test.mjs, tests/integration/deal-data.itest.mjs).
3. **What a list derives from the row's own change is the server's, appended in the write itself** — a stage move's history entry from the stored stage (`stageMoveOf`, `historyWith`: SQL appends to the column as stored, so no read-then-write window), as the CSV import's (`applyStageChanges`) always was. A body's history and stage date are ignored; the move's day is the member's own where it is within a day of the server's (`moveDayOf`).
4. **A save's update never carries the lists it did not change.** The single PUT's `set` leaves out the notes and the history: a row read at the start of a request is already old by its write.
5. **Who wrote an entry is the server's** — the author's member name and id, the time, the entry's id; only its author edits or deletes it, by id (an entry from before the rule by its author name). The screen offers the same by the same function (`mayChangeNote`).
6. **A delete's Undo keeps the owner the record was stored with, by id** — a member of THIS org, else none and the owner's name with it; never the caller, never a name looked up again (`restoredOwner`; the account's since §0.198). For any role that may delete the record; a forged mark gains nothing a create naming any member does not already give.
7. **A refusal answers what is stored**, and the screen shows it — a note deleted since, another's note — never its own guess.
8. **Prove a race by making it happen.** An integration test runs the writers at once and asserts both landed (tests/integration/deal-data.itest.mjs: two posts, six moves); proven by hand to fail with the compare removed and with the append read-then-written (two moves at once did not overlap — six did).

9. **A deal's people likewise (§0.364).** Reports' add and remove are `{ id, people: { op: 'add', contactIds } | { op: 'remove', contactId | name } }`, alone in the body, applied by `applyPeopleOp` (src/utils/dealPeople.js) to the ids and the text as stored, compare-and-set on both, three tries. The text stands in the ids' order, each person by their own entry or a fresh label, then the names no id accounts for — a viewer who holds none of them reads names by position. An id added is one the caller may read. A change already made is a 200 that writes nothing. Any other save writes `contactIds` and `contacts` only when it names them.
## 18b120. A Link In A Message Opens What The Message Is About — One Link Shape, One Reader, The Record's Org Named (hard rule)

**Origin (§0.237, 9 Nov 2026 — OPEN_ITEMS §1 item 5, §4.5; docs/design/email-links, Jeff's four answers, each the Recommended).** Of every link into the app the members' messages carried, one was read (an approval email's `?quote=`, §0.158). "View Deal →", "View All Tasks →", "View Full Pipeline →" and every "Manage notification preferences" opened Home; deal alerts, texts and Slack buttons were handed their deal and linked the bare app; no link named the org its record lives in, so a member of two orgs landed in the wrong one.

1. **One builder, one reader.** A message's link into the app is built by `appLink` (`src/utils/appLinks.js`) and read by App.jsx's one reader (`takeAppLink`) — never written by hand in a template (THE GUARD, tests/app-links.test.mjs: no `?deal=`, `?tab=`, `?quote=` or `/settings` in netlify/functions). A new place a link can open is a new kind, in both.
2. **A message about one record links that record, naming its org.** A template handed a deal's or a task's id takes the org too and links them (THE GUARD reads every email, text and Slack template). A place (the Tasks tab, the Pipeline tab, the Notifications tab) is a kind with no id.
3. **The member's own reads decide what opens.** The reader looks the record up in the server's own list for this member, after the org check — never the id alone, never another record. What the list lacks says so (a notice), never a blank Home.
4. **A link to another of the member's orgs switches to it**, once, by Clerk's own membership list; an org they are not in is a notice, never entered.
5. **A link survives the sign-in screen** (the tab's sessionStorage, taken once, dropped once used, replaced by a newer link; one that does not read drops the kept one) and **leaves the address bar once used**, its own parameters alone.
6. **Links already in inboxes keep working**: the reader reads the shapes it replaced.
7. **A message to a member closes with the org's preferences link** — the layout takes the event's org (`layout(title, body, { org })`), so its Notifications tab is the org's whose event it was.

## 18b121. An AI Request Asks The Model The Admin Chose, From One List, Once More On The Fallback — And Only For The Roles "Available To" Names (hard rule)

**Origin (§0.238, 9 Nov 2026 — OPEN_ITEMS §3.1, batch 1; docs/design/ai-scoring, Jeff's four plan decisions and the batch's four answers, each the Recommended).** Settings → Features & AI saved a model, a fallback, "Available to" and a daily token budget, and nothing read them: every score asked Haiku 4.5, and any member who could edit a deal scored it. The scorer read `content[0].text` from a 600-token reply, which the 5.5 models — thinking first, thinking counted in `max_tokens`, able to refuse — would have failed on every score. Every failure answered "AI scoring service unavailable", and a failed call wrote no audit row though the deal had left the app.

1. **One list** (`src/utils/aiModels.js`). The models the app offers, their labels and their words live there alone (THE GUARD, tests/ai-models.test.mjs: no model id written in netlify/functions or src outside it — Ask AI's own `REPORT_PROMPT_MODEL` named with its reason). A request reads its model through `modelOf` / `fallbackOf`: a stored id off the list — a panel's old default, a restore, a hand-made save — runs as the default, never as itself.
2. **An answer is read by its type, and judged by one rule** (`src/utils/aiCall.js` `attemptOutcome`): the first `text` block; a refusal, a stop at `max_tokens`, a body that does not read are outcomes, never a 500. Busy (429, 5xx, 529, a timeout, a dropped connection), a model the key cannot call (404), a refusal or an unreadable answer go once more to the fallback — the same key, the same prompt; a refused key (401, 403) or request (400) does not, the second would fail alike. The attempts share the function's time from the request's start (`attemptTime` — at most `ATTEMPT_MS` each, `BUDGET_MS` in all of a synchronous function's 60 seconds, not configurable): the fallback gets what is left and none when too little is, so the write and the audit row always land. A body still arriving when the time runs out is busy.
3. **The request asks at effort low for JSON that matches the score** (`output_config.format`), with room for thinking; it sends no sampling parameter and no thinking switch (the 5.5 models refuse both).
4. **The score keeps the model that answered**, and so does each earlier score in its history.
5. **One audit row per request, whatever came back** — `ai.deal_scored` naming the model that answered and, after a fallback, the one that failed and why; `ai.deal_score_failed` naming every attempt. The deal left the app either way (§18b42). A cause carries Anthropic's status, type and message — never the key.
6. **A failure says why**: the answer is 502 with the cause in words (`causeWords`: the key, busy, the model by name, declined, unreadable, the request), which the deal window shows.
7. **"Available to" is an allowlist of roles by its stored label** (`aiAccessOf`, `mayUseAi`): All roles → Admin, Manager, Sales Rep; Admin + Manager only; Admin only; absent → All roles; any other value → Admin only. It is asked on the server before the key and before a cached score (ai-score.mjs — 403 `ai_role`), and before anything is sent from Ask AI (report-prompt.mjs — the built-in reader, `reason: 'role'`); a role it leaves out is sent no Ask AI request and offered no Refresh, and the deal's "AI read" tab says who may ask in place of its Explain button. What a deal keeps of an answer still shows.
8. **A value the settings PUT stores is one the list holds** — a model, fallback or "Available to" named anew off it is refused naming the field, nothing written; a value the row already holds is never asked again (`aiSettingsRefused`). The reader still reads through rule 1, for a restore writes the blob as it was.
9. **The key check is the key's, now** (ai-models.mjs, an Admin's): the list's models the org's own key lists, asked as the panel opens and again after every save that changes the key; never cached across orgs or keys, never the key in the answer. The panel reads it over the settings it loaded, and a check that failed is never "no key" (`aiKeyState`, `aiKeyCheckWords` — §0.293).
10. **A control that enforces nothing comes out** (§18b64.1): the token budget, the residency, retention, PII and governance controls and the Reset dialog left the panel; the panel's save leaves their fields out (`aiSettingsToSave`, §18b64.5) — nothing is deleted to clean up. The BYOK switch too (§0.293 — a stored key was used whatever it said).
11. **The org's own key, or nothing is sent** (§0.293, 23 Nov 2026 — Jeff: "I'm building this where a customer uses their own AI key. So no key provided stop"). No request to Claude goes out on a key of the site's, for any org: none stored is `no_key`, one that cannot be read `key_unreadable` — said apart (`AI_KEY_WORDS`), nothing sent, no cached answer handed out, no audit row; after the role and the org's own switch, so off is said as off. One helper (`_aiKey.mjs`), the caller's org's settings row; a new file that asks Anthropic is named in THE GUARD (tests/own-key.test.mjs). A screen that says what is sent says when nothing is.

## 18b122. A Deal's Close-Date Moves Are Recorded By The Write That Makes Them, From The Date As Stored — And A Screen Sends A Date Only When It Was Changed There (hard rule)

**Origin (§0.239, 10 Nov 2026 — OPEN_ITEMS §3.1 decision 3; docs/design/close-date-history, Jeff's Q1-Q4 and the review's "Open with the date empty").** AI scoring batch 2 learns from close-date moves, and nothing recorded one: no audit row, no history, so nothing could be backfilled. The stage history's pattern would have passed on two faults: the deal window sent its whole form — an undated deal opened on today and any save dated it; a window opened before a move elsewhere wrote the old date back — and a move's "from" was read before the write (an import's stage history worse: its lists written whole as read, a save landing between lost).

1. **A move is decided in the write, in SQL** (`closeDatesWith`, opportunities.mjs): the date as stored at that moment against the one written — `IS DISTINCT FROM`, so a date set where there was none and a date cleared are moves (Q1) — appended to the list as stored, never one read. In `ON CONFLICT DO UPDATE` the table's column is the stored row and `excluded` the written one; one expression serves a single save and a whole import batch (`bulkUpsert`'s `extraSet`).
2. **An entry is `{ from, to, date, timestamp, author, authorId, source }`**: the dates as stored, the member's day within a day of the server's (`moveDayOf`), the server's time, the caller's member name and app id (`resolveCaller` — never Clerk's), `deal` or `import`. A stage entry names the same id and source (§18b119 rule 5); an import's stage move is appended in the write the same way (`importStagesWith`), never a list built from the read.
3. **Only the server writes it**: the key is never in `sanitize`; a single save or an import row naming it is refused (400), nothing written; `dealBody` strips it and THE GUARD fails a deal PUT that names it; a create makes none.
4. **A save that does not name the date keeps it as stored** — and its quarter — never the copy read. A screen sends a date only when it was changed there (the deal window's `closeSeed`, the `leaveOut` rule); a record stored with no date opens empty, never on a value it does not hold, so whatever is picked is the move recorded.
5. **One audit row per move** (§18b42): `opportunity.close_date_moved` "from → to", the move this write made by its time; one row per import batch, counting only the rows written.
6. **A restore keeps a deal's histories entry by entry** (`restoredHistories`): the shape the server writes, else dropped. It checks the shape, not who made an entry — say so wherever it is described.
7. **A list a row holds reads anything not a list as none** (`listOf`), and a stored date as the column holds it — an entry the server wrote is never hidden by its own reader nor dropped by a restore.
8. **The column is additive** (§18c): `db/apply-close-date-history.mjs` — checks only without `--apply`, read back, its `--test` path refusing the shared app database's host; applied before any code that names it runs, local `netlify dev` included.

## 18b123. A Day Count Is Calendar Days, Through One Helper; A Refusal Is Said Until It Is Read; A Message Names Who Acted By Name (hard rule)

**Origin (§0.240, 10 Nov 2026 — the five findings of §0.238's dev checks; docs/design/five-findings, Jeff's five answers).** A deal moved this morning read "-1d"; the deal health called a deal closing today "1 days overdue"; a link refusal wore the undo toast's ✓ and left in five seconds; a deal email printed the mover's Clerk id; a rep was emailed about their own edits; any save could move a deal's created date.

1. **A day count a member sees is whole calendar days** — `calendarDays(from, to)` (signed) or `daysSince(day)` (never below 0), `src/utils/dateLocal.js`. Never a stored day read at noon or as UTC midnight and divided against now — floored, ceiled, truncated or rounded: each is one off around noon, an evening, or a clock change. A count a scan cannot see as such (a bare division against a threshold) is written with the helper too. THE GUARD: tests/date-local.test.mjs's count scan, with named exceptions for instant ages (hours, minutes).
2. **A close date of today reads "today"**, overdue from the next morning. A countdown is signed; an elapsed count never below 0.
3. **The server's own day counts are the member's day**, not UTC's — filed (OPEN_ITEMS §4.2); until then, a new server count says which day it counts from.
4. **A refusal is said as an error** — ⚠, kept until closed — never under the undo toast's ✓ or its timer. A read that failed is said apart from a refusal ("couldn't be opened… reload") and keeps what the member asked for, so a reload tries it again.
5. **A message names who acted by their member name** — "Someone" when the caller has no member row — never a Clerk id; and a member is not told of their own act, by owner id (`!!` both sides — the null === null collision) — a text as an email (`ownAct`, §0.303, §18b146). A name is never compared to an id.
6. **A value the record keeps from its making is the server's once it exists** — a deal's created date: no save names it; a create keeps a real day it names, else the server's day. **A date that marks a stage follows the stage** — a deal's won date: dated by the move into Closed Won unless the save names a real day that is not the stored one, cleared by a move out.
7. **An AI answer that reads but leaves out what the screen shows first is asked once more** (§18b121 rule 2) — a blank recommendation — and kept when no answer brings it, said so in the audit row; what is blank is not drawn (a heading over nothing, an empty chip).

## 18b124. A Quote's Money Is Worked Out Once — Its Tax Rate Stored On The Quote, Never Inside The Deal's Revenue, And Carried To The Job's Invoice To The Cent (hard rule)

**Origin (§0.241, 10 Nov 2026 — OPEN_ITEMS §3.2; docs/design/sales-tax, Jeff's Q2-Q5, then "Round each line" and "Credit lowers tax" after the second review).** A quote carried no tax anywhere, and its money was worked out five times — the server's stored totals, the screens' copy (which left out the deal discount), the PDF's, the email's rows (reading `li.qty` and `li.unitPrice`, which no line carries: every row Qty 1 at the list price) and the QA seed's. The quote PDF printed the quote the request body carried, past a sign-in check. A quote's deal discount never reached its job, and every job line was marked taxable. The first review found rows that did not add up, tax worked out on an unrounded base a cent off the invoice, and number boxes saving a mistyped rate as no tax; the second, a credit floored on the quote but not on the invoice.

1. **One copy of a quote's money** — `quoteTotals` (`src/utils/quoteTotals.js`, pure). quotes.mjs `calcTotals` (what is stored), the Quotes tab's `calcLineTotals` (a thin wrapper adding the cost and the margin), `_quotePdf.mjs`, quote-email.mjs, `quoteDiscountJobItems` (src/utils/invoices.js) and the QA seed read it; none keeps a loop of its own. THE GUARD: tests/quote-totals.test.mjs (the arithmetic, and the pre-tax figures against `calcTotals` as it stood at `3ec2427`), tests/quote-tax-screens.test.mjs and tests/quote-tax-docs.test.mjs (no copy in the tab, the PDF or the email).
2. **A line is priced as the job prices it**: a quantity that is not a positive number reads 1; the net price to the cent, then times the quantity, to the cent — so a row's Qty × Unit Price is its Total and the rows are the Subtotal. The deal discount shown is the subtotal less the total as shown, never rounded on its own.
3. **The total stays pre-tax.** `totalValue` is what an accept writes to the deal's `arr` (`syncToOpportunity`), and every revenue figure, card headline and "Total quoted" reads it; the tax sits beside it (`taxAmount`; `grandTotal` is `totalValue` plus `taxAmount`), said on a card as a note.
4. **The rate is stored on the quote.** A create that leaves `taxRate` out takes the org's default (one naming null stores none — a New version relies on it) (`quoteDefaults.taxRate`, read only through `defaultTaxRateOf` — clamped, for the blob is stored as sent); a save that leaves it out keeps the stored one (one naming null or blank takes the rate off). The default is never read again, so a change to it never reprices a quote. `taxAmount` is the server's, null with no rate. A rate a request names that is not null, blank or a number 0-100 is a 400 naming `taxRate`, nothing written — never stored as no tax.
5. **A rate a member types is refused in words, never sent and never rounded**: one rule for the builder and Settings (`taxRateFromInput`, `src/utils/quoteMoneyRows.js`) — blank is none, 0-100 to two places, a third place (8.875) refused. A rate field is `type="text" inputMode="decimal"`: a number box hands the code '' for "8,25", which saved as no tax without a word.
6. **What is taxed.** A line with no `taxable` flag is taxable (`lineTaxable`) — in the totals, the edit lock and the job alike, so a quote written before tax never reads as changed (an Approved one would fall to Draft, a Sent one's save be a 409). The base is to the cent: every line taxable, the total itself; a mix, the taxable lines' share after the deal discount, rounded; none, 0. A taxable credit lowers it, below 0 too, as an invoice's does. An exempt quote is taxed 0 whatever its rate; a new quote's switch is the deal's Dispatch customer's (`customerForDeal`, this org's rows; none or two: off).
7. **The edit lock holds the tax**: `taxRate` and `taxExempt` are terms (`QUOTE_TERMS_FIELDS`); the rate is compared through `cleanTaxRate` ("8.25" equals 8.25) but none is apart from 0 — none prints no tax row, 0 prints "Tax (0%)". A New version copies the rate (none named as none — left out, the server would fill the default and an untaxed quote's version would come back taxed), the switch where it is set (none: the deal's Dispatch customer's, as on a create), and each line's flag. THE GUARD: tests/sales-tax.test.mjs (the lock, RUN), tests/integration/sales-tax.itest.mjs.
8. **The totals block is one list of rows** (`quoteMoneyRows`): Subtotal, Deal discount (where not 0), Tax (rate%) or "Tax exempt", Total — to the cent — on the builder, the preview, the compare columns, the print copy, the PDF (each row bounded, §18b118 rule 3) and the email. A quote with no rate that is not exempt shows no tax row.
9. **A customer's document prints the stored quote**: the quote PDF takes `{ quoteId }` alone, reads the quote in the caller's org, and answers 404 unless the deal's read rule (`dealAccess` canRead) lets the caller see it — the quote email's rule. An unsaved edit is not in it. THE GUARD: tests/quote-tax-docs.test.mjs (WIRING), tests/org-scoping.test.mjs (quote-pdf.mjs scanned as every tenant reader), tests/integration/sales-tax-docs.itest.mjs.
10. **A quote's tax carries to its job's invoice to the cent**: each job line keeps its quote line's Taxable (`quoteLineToJobItem`); the deal discount becomes discount lines — the taxable part what takes the taxable items to the quote's taxable base, the rest untaxed, each only where not 0 (`quoteDiscountJobItems`); a new invoice's rate is the quote's, 0 when exempt or none, unless the request names one (`invoiceTaxRateOfQuote`). Invoice money rounds half up with the float's noise off (`roundCents`). THE GUARD: tests/quote-tax-docs.test.mjs PARITY (ten thousand seeded quotes of every kind, the invoice the quote to the cent).
11. **The columns are additive** (§18c): `quotes.tax_rate` numeric(5,2), `quotes.tax_amount` numeric(12,2), `quotes.tax_exempt` boolean, `products.taxable` boolean — nullable, no default (`db/apply-sales-tax.mjs`: checks only without `--apply`, its `--test` path refusing the shared app database's host); tests/integration/_schema-guard.mjs requires them. A rate with three places needs a wider column — a type change, not additive: Jeff's go (OPEN_ITEMS §3.2).

## 18b125. A Save Writes Only What It Names; A Percent A Request Names Is In Range Or Refused; A Day Shown For An Instant Is The Member's Day; A Refusal Is Said; A Copy Sends Only What Is Missing (hard rule)

**Origin (§0.242, 10 Nov 2026 — the items §0.241 filed; docs/design/save-cleanup, Jeff's "Parts 1-4 now" and Q1-Q6, each the Recommended).** The products PUT was an upsert of the body: a body leaving out the name or the list price failed the insert's NOT NULL, every Price Book edit wiped the minimum price (the form never sent it), and an id the org did not hold made a product the audit called "updated" — the `sanitize` full-row wipe CLAUDE.md names, a fourth time, beside the export schedule and GDPR request PUTs, which wrote the body alone. A backup schedule save that left out the failure address blanked it. "Custom / Variable Price" had no column, and a refused Price Book save closed the form without a word. No deal discount, line discount, default tax rate or service plan discount a request named was range-checked. Day labels sliced an instant to its UTC day — a quote saved after 6 pm Central read tomorrow — or read a stored day as UTC midnight, the day before. The review found a New version of a quote holding an out-of-range discount refused, a held value that is not a number asked again, and the date guard blind to a keyword before a group, to `??` and to template strings.

**Since §0.243 (10 Nov; Parts 5-6, Q7 "Send only what's missing (Recommended)"):** rule 5 the class, rules 7 and 8.

**Since §0.245 (11 Nov; the refusal sweep, Parts 1-4 — docs/design/refusal-sweep, Jeff's "Parts 1-4 now (Recommended)" and Q1-Q20 "All Recommended (Recommended)"):** rule 5's press notice, a section's own banner, a window's words and the record window's house words; rule 9.

**Since §0.246 (11 Nov; the refusal sweep, Parts 5-7 — Jeff's "proceed", its Q9-Q17 "All Recommended (Recommended)"):** rule 5's timers, a refusal's place beside the control pressed, a loop's words, a landed answer that cannot be read, and one request at a time.

**Since §0.247 (12 Nov; the refusal sweep, Parts 8-9 — Jeff's "lets proceed in that order", its Q13, Q18 and Q19 "All Recommended (Recommended)"; after the Admin check, "Name the unread (Recommended)" and "Fix in this batch (Recommended)"):** rule 5's plain words in every catch (scan iv), a read that failed said and never counted, a health score naming what it could not read, and a screen reading its server's answer shape; rule 9's flag put back on the row as it is now, a banner cleared by the id it speaks of, and a file never saved after an org switch.

**Since §0.248 (12 Nov; the refusal sweep, Parts 10-11 — Jeff's "Start Parts 10-11", its Q13 and Q20 "All Recommended (Recommended)"):** rule 5 in the record windows, the merge screens, Dispatch and Service plans — the ok check before the body, the server's words with their ref, a failure in plain words, a 403 the role's sentence, a landed answer that cannot be read taken as landed (said where the server minted what it made), and an empty state, count or Create only over a read that landed. THE GUARD's scan (iii) counts a check only where it encloses the read — the condition guarding its branch — or stands before it in a block that holds the read, never inside an earlier statement's own block, branch, function or try; BODY_FIRST's named reads name their check, pinned in the same function.

**Since §0.249 (13 Nov; the refusal sweep, Part 12 — Jeff's "Start Part 12", its Q4 "All Recommended (Recommended)"; the design's last Part):** rule 5 over the rest of src/ — Settings' Users, Audit log, MFA, Lead scoring and Connected apps, the Quotes, Reports, Sales Manager, Pipeline and Leads tabs, the header, ModalLayer, App's calendar and Settings loads, the document uploads, the bulk importer and the outage banner — with Q4's one sentence for a request that never reached the server, a read not yet landed said as checking and never as none, state handed out only for the org it was read in, and the maybe rule on the quota board, the Audit log's destination writes, the document record step and the Sales Manager's saves: only a 4xx in the server's own words proves a write wrote nothing; any other answer says it may have been saved and to reload the page to see whether it was (every other save still says "Not saved" over any refused answer — one rule is Jeff's call, OPEN_ITEMS §2.4). THE GUARD's scan (iii) reads every source under src/ (`SWEPT = srcFiles()`; each read still before its check named in `BODY_FIRST` with its reason, a named check read from the function holding its arrow where it must be, `outer`); scan (iv) reads its explicit list (`MESSAGE_SCANNED`); every floor is its measured count.

**Since §0.250 (14 Nov; the maker items, OPEN_ITEMS §4.6 — Jeff's "Start the maker items", his four answers each the Recommended):** rule 2 the class — quotes, deals (all four paths, and the single PUT's insert half) and saved reports' `ownerName`, a report named by its maker's live name, a backup restore keeping a file's maker; a taken report id a 409, as products'.

1. **A save writes only the columns it names.** A PUT reads the stored row in the caller's org and updates the keys the body names, by id and org; an id the org does not hold — none, or another org's — is a 404 and nothing is written; a create is the POST, past its checks. Where a row is merged instead, it is `sanitize({ ...existing, ...data })` over the row read in the org; an org's one row (the backup schedule) takes each field the body names, else the stored one, else the default. In products.mjs a body naming nothing writes nothing (:143) and an audit row follows only a real write (:150); the merged export and backup PUTs still stamp `updatedAt` and audit every save. A screen sends only what changed (`productChanges`, src/utils/productChanges.js) — never a key it does not show, never '' over a stored none. THE GUARD: tests/put-upserts.test.mjs (every insert and upsert in a PUT or PATCH block named with its reason and count; the POST and helper upserts listed; none new, none stale), tests/products-write.test.mjs, tests/integration/save-cleanup.itest.mjs.
2. **Who made a row is the server's.** No body names it — a body that names one is answered as any other (no 400): its value is dropped (products' and quotes' allowlists, deals' `sanitize`) or written over (the creates' stamp, the saves' stored one, each after the body's keys); a create stamps it, a save keeps the stored one, and no screen sends one. Products, export schedules and GDPR requests since §0.242: the products POST stamps the caller's name (the column's stored values, read 10 Nov, were names: 6 of 18 rows, the rest none) and products' allowlist leaves `createdBy` out; the export PUTs merge `createdBy: existing.createdBy`. **Since §0.250, quotes, deals and saved reports** (Jeff, 14 Nov: "Start the maker items", his four answers each the Recommended). **Quotes**: `'createdBy'` is off ALLOWED_FIELDS; the POST stamps `(await getCallerName(auth.userId, orgId)) || null` after the body's keys — the caller's member name on this org's roster, none when it names none, never the body's (it fell back to `data.createdBy`); a New version is a POST, so its maker is whoever made it, never the copy's; the PUT keeps the stored one (`createdBy: existing.createdBy`). **Deals, all four paths**: opportunities.mjs's `sanitize` builds no `createdBy`; the single POST stamps the caller's member name (`creatorName`, read before the insert by `resolveCaller` — a failed read stores nothing, since §0.292; the create email's own-create check compares the owner id with the same read's); the bulk POST (an import's new deals) stamps the importer's on every row, never a row's own; the merged single PUT and the bulk PUT (`partialRows` over the stored rows) write only the keys `sanitize` builds, so the stored maker stands; the single PUT's upsert carries the stored maker in its insert values (`createdBy: existing.createdBy ?? null`, never in its `set`), so a save that lands as an insert — the deal deleted between the PUT's read and its write — keeps it (that a PUT can re-create a deal at all is filed, OPEN_ITEMS §4.6). `dealBody` is unchanged: a deal's save may still carry the list copy's `createdBy`, from which the server builds nothing. **Saved reports' `ownerName`**: `ownerId` was already the server's (the caller's Clerk id on the POST, the stored one on the PUT); the POST now stamps `ownerName: (await getCallerName(userId, orgId)) || null` after the body's keys, and the PUT keeps `existing.ownerName` (it took a body's over a stored none). **A report is shown by its maker's live name** (Q1): every answer — the GET's, the POST's and the PUT's — passes its rows through `makersNamed` (saved-reports.mjs): one read of this org's roster (`clerkUserId` and `name`, `eq(users.orgId, orgId)`), mapped in JS by `namedByMaker` (src/utils/reportMaker.js) — the name of the member of THIS org whose Clerk id is the row's `ownerId`, else the stored name, else none; a Clerk id that is a member of two orgs reads this org's name, one with no row here the stored one. Nothing is written by the naming. A roster read that fails answers the stored names (never a 500 over a create or save that landed, nor over the library's GET): a failed read here is not said, by design (display only; the flat `{ reports }` / `{ report }` answer carries no per-row flag) — the stored name or none, as before §0.250. The scheduled report's email and Slack post already named the owner by the roster (report-deliveries.mjs `ownerOf`). **A taken report id is a 409** (Q4): the POST inserts with `onConflictDoNothing` on the id — this org's or another's — and answers "That report id is already in use.", nothing written, no audit row (as products since §0.242). **The screens send no maker** (Q2): the deal window's create (useOpportunities.js), the import's create row (`buildOpportunityRow`, importRows.js), New quote and New version (QuotesTab.jsx), the report builder's save and Activity history's "Save as report" (ReportsTab.jsx — neither `ownerId` nor `ownerName`); the library card reads `r.ownerName || '—'`, never the viewer's name. Where a 2xx answer names no row, a screen names the viewer only on its own create, in its own list, and a save in place keeps the stored row, its config merged as the server's `configFor` merges it (`keptInPlace`). **A backup restore keeps the file's maker** (Q3; backup.mjs unchanged): a restore puts deals, quotes and products back as the file has them — it is not a create (saved reports are not in the backup). A maker stored is the member's name in this org, from `getCallerName` (a deal's single create: `resolveCaller`, since §0.292) — never a Clerk id or an app id in these columns (several of the house's other makers hold Clerk ids — export schedules, GDPR requests, Dispatch jobs, quote-to-job, invoices, API keys and more; documents and schedule blocks hold names — one rule wanted, OPEN_ITEMS §4.5); rows written before a path took its maker from the server keep what they were sent, none backfilled. THE GUARD: tests/maker-deals.test.mjs, tests/maker-quotes.test.mjs and tests/maker-reports.test.mjs (§0.250), tests/products-write.test.mjs and tests/put-upserts.test.mjs (§0.242); against a database, tests/integration/five-findings, quotes-access and saved-reports (§0.250) and save-cleanup (§0.242).
3. **A percent a request names anew is none or a number 0-100, or it is refused naming the field and nothing is written** — a quote's deal discount (`dealDiscount`) and each line's (`lineItems`, the refusal naming the line), the org's default tax rate (`quoteDefaults`), a service plan's discount (`discountPercent`) — before the totals, a deal's sync or any write. One rule: `percentRefused`, `samePercent`, `cleanDealDiscount`, `lineDiscountRefusal` (src/utils/quoteTotals.js). A value the row already holds is never asked again (§0.204) — the same by meaning when both are numbers, else the same text, so a held value that is not a number, re-sent as it stands, stands; a New version's held values are its source versions' (this deal's quote number in this org, as `resolveQuoteNumber` verifies it). Readers keep their clamps, and none is added (Q3). A screen refuses a typed percent in the server's own words, the typed value kept and nothing sent (the quote builder's line discount, Q4 — as §18b124 rule 5). THE GUARD: tests/percent-ranges.test.mjs (the rule RUN; each refusal's place by scan), tests/products-write.test.mjs (the builder), tests/integration/save-cleanup.itest.mjs.
4. **A day shown for an instant is the member's local day** — `dayOf` (src/utils/reportPeriod.js) for an instant, `parseLocalDate` (src/utils/dateLocal.js) for a stored day, read at local noon — never an instant's string sliced (its UTC day), never a stored day handed whole to `new Date` (UTC midnight, the evening before west of Greenwich), never `timeZone: 'UTC'` on a member's screen. A file named by its day takes the member's day (`todayLocal`). A corrected label keeps its look (Q5). THE GUARD: tests/date-local.test.mjs — INSTANT_SLICE (through `||` and `??` chains; a keyword before a group is no call) with TEMPLATE_SLICE, DAY_AS_UTC and UTC_ZONE, each with self-tests; the seven calendar sites are named exceptions until the Outlook question is answered (OPEN_ITEMS §3.5). A noon appended to a value that may be an instant is not one shape: fixed by hand where found (Reports' opened label) and pinned by a string.
5. **A refused save is said in the server's words, and its form closes only on success** (§18b123 rule 4) — the Price Book: `handleSaveProduct` answers `{ ok, error | quiet }` (else "The server returned N."), the form stays open with the words until saved or cancelled, and the error state nothing drew (`productModalError`) is gone. THE GUARD: tests/products-write.test.mjs. **Since §0.243 (Part 5), the class.** A refusal's words are read through one helper, `readRefusal(res)` (src/utils/refusalWords.js): the server's `error`, with ` (ref <requestId>)` when it sent one, else "The server returned N." — never undefined, never a parse error's, never throwing. A response's `ok` is checked BEFORE its body is read, so a success's answer is parsed as sent and a page that is not JSON is never "Unexpected token '<'"; in the create paths (an API key, a webhook, an automation) the org is checked after every read, before anything is done. A failure that threw is said by `failureWords(e)`: an Error thrown plain (readRefusal's words, or a screen's own) passes as said, a request that never reached the server is "The server could not be reached.", anything else "Its answer could not be read." — never a raw `e.message`. An error state is drawn where it is set — kept until closed (a banner with a Close; a retry that lands clears the one about its own row), brought into view when its control sits far from it — and a read that failed is no count: "—", or words saying it could not be read, never 0, "Never" or "No … yet". A control that opens what a save makes opens it only when the save landed, on the saved record's id (New quote). THE GUARD: tests/refusals-said.test.mjs — (i) every useState matching /error|refus/i is read in its own function outside its setter, or, handed out by a hook, read under the key it is handed out by, in a file that took it (a destructure of the hook or the context, or props), scope-aware; (ii) no `throw new Error(<expr>.error)` without fallback words (two named); (iii) in the files the sweep owns, no body read before its response's ok check (one named: the restore's answer, §0.205). Its known limits are written in its header. **Since §0.245 (the refusal sweep, Parts 1-4).** A refusal at a press with no error place of its own — the Pipeline's stage drag, the Tasks tab's ✓ and Snooze — is a press notice (`pressNoticeOf(title, words)`, src/utils/pressNotice.js: its own id per press), drawn bottom-left by ModalLayer, "⚠ <title> — <what>: <why>", kept until its ✕ and cleared by an org switch — never the ⚠ toast, one slot a later toast replaces, never a timer (Q1). A section or a window that has an error place says it there: Reports' "Contacts on this deal" on one banner with a Close, cleared by a landed change and by picking another deal (Q6); Export's two windows inside the open window, above their buttons, the window open until a save lands or it is closed (Q8); a delete's refusal on the panel's banner, never the load's error (which drew in place of the whole page); never `window.alert`. A record window's refused or unsent save says the house words — `readRefusal` before the body, `failureWords` in the catch (the deal window, Q3). A task write's answer is read once, by `taskWriteAnswer` (src/utils/taskWrite.js): the ok check first, a landed answer that is not JSON still landed, never throwing. A control a member's role is refused every time is not offered: the Kanban drag only under `canEditCrm` (Q2; KanbanView's `canEdit` defaults false). THE GUARD's `SWEPT` gains Parts 1-2's files (KanbanView.jsx, useOpportunities.js, pressNotice.js, TasksTab.jsx, taskWrite.js; ReportsTab waits for Part 12, ExportDetail swept since §0.243); tests/refusal-sweep.test.mjs RUNs each Part's handlers against a 403, the server's words with a ref, a 502's page, a request that never left and an answer after an org switch. **Since §0.246 (the refusal sweep, Parts 5-7).** **No refusal on a timer**: an error stays until its Close or the next attempt, and a success's timer clears only that success — `setSaveState(s => (s === 'saved' ? 'idle' : s))`, the Sync's `m === done` — never a later refusal (Q10); "Not synced" too. **A refusal is said beside the control pressed** (Q9, Q11): by each report template's Save and above the Duplicate list (`SaveRefusalNote`, module scope), the report builder's line with a Close, one banner at the top of Activity history for its three "Save as report" buttons, the holiday Sync's red line with a Close, a PDF not made under that quote's Download PDF (drawn only while that quote is shown). **Where several screens share one state, the refusal is tied to the screen it was pressed on**, read at the press — SavedReportsTab's `savePlace`, read through a ref as the save begins, stored beside the words (`saveErrorAt`), and every place that draws a refusal or "Error — retry" asks `refusalHere` — never drawn beside another screen's control; one answered after the member moved on waits on the screen it came from (clearing it on a screen change would leave a late refusal said nowhere). With the 4 s timer gone, one refusal stood beside every Save of the tab (§0.246's review). A step that shares an error line clears it as it opens (the time-off conflict step, §0.246's pane check). **A loop of writes says each one not done, by name and why — never only a count** (Q12): time off's unassigns, `notFreedWords` (src/utils/dispatchUnassign.js) — each job by its title and the server's words or `failureWords`', each reason's own full stop dropped and one ending the list (never ".;"), on a banner above every Dispatch view kept until its Close; a second save's words added after the first's, never over them; the audit row's count kept beside it. The save still answers as landed — a throw would keep the dialog open, and a second press re-saves the block and re-sends every unassign. **A landed write whose answer cannot be read still finishes what the member asked, when it can, and says so**: a time-off block that landed (2xx) with an unreadable answer still returns its jobs, the banner saying "The time off was saved, but its answer couldn't be read. Refresh to see it." (with none to return, the dialog says it); never a list handed undefined. **One request at a time where a second press would race** (as rule 9): Duplicate disabled while a report save is out (a double press made two copies); Download PDF while one is out ("Making PDF…", `pdfBusy`). **A hook's writes never reject**: one ok-first reader answers `{ ok, error }` (`answered`, src/hooks/useCoachingNotes.js), so a dialog awaiting it never hangs on "Saving…"; a failed load is the hook's error, handed out and said where the list is drawn (`coachingNotesError` — Home's "Notes from your manager", Sales Manager's "Recent coaching"), never hidden as none (Q17); a refusal at a press with no error place is a press notice (Home's "Mark read", Q1). **A file a press asks for is said when it is not made, and nothing else opens on its own**: the quote PDF answers through `quotePdfOf` (src/utils/quotePdfAnswer.js, ok first, never throwing), and the print copy (`printQuoteCopy`, module scope, its lines to the cent) opens only from "Print a copy instead" (Q14, Q15). A control whose write would be refused every time and says nothing is removed, not wired (Quick Log's calendar box, Q16 — the grant is read-only; real meetings are OPEN_ITEMS §3.6). A test that awaits what a mutant can leave unresolved races it (`outcome()`), never a bare await — the harness has no per-run timeout. THE GUARD's `SWEPT` gains src/utils/quotePdfAnswer.js, src/hooks/useCoachingNotes.js and src/Tabs/HomeTab.jsx (ReportsTab.jsx waits for Part 12, CompanyCalendarDetail.jsx for Part 9); tests/refusal-sweep.test.mjs Parts 5-7 and tests/settings-saves.test.mjs S10 RUN them, with the harness's §0.246 blocks. The rest of the sweep — the design's Parts 8-12 — was filed (built since: §0.247-§0.249). **Since §0.247 (the refusal sweep, Parts 8-9).** **A catch never shows its `e.message`**: every catch in the swept files says `failureWords(e)` — a request that never left is "The server could not be reached.", never "Failed to fetch"; a page that is not JSON "Its answer could not be read.", never "Unexpected token '<'" — and the shared Settings sender says `refusalWords(res, body)`, the server's words with their ref, else "The server returned N.", never "HTTP N"; a role refused every time says the role's sentence (the fleet's Deletes, "Your role cannot delete vehicles.", Q13). **A read that failed is never a count, "none", "No X yet", "all healthy", nor a passing or failing check — it is said, and its count is blank or "—"**: one ok-first reader of a settled answer (`answerOf`, src/utils/settingsCards.js — none for a refusal, a rejected settle or a body that is not JSON) and counts built only from what was read (`liveCountsOf`); Recently changed, Approval tiers, the corporate calendars and Crews' pickers say their failed read in place of the rows or the empty words, and where a Close would bring the empty words back a separate unread state keeps them away (`orgCalsUnread`; the integrations panels' `loadFailed`, their counts "—"). **Nothing is decided from a list not read**: no migration over an unread equipment list, its Save refused in its own words (Job templates); a stored row's Remove waits for its usage read, while a row only in the draft stays removable — no record can hold it (`typeRemovable`, Property types); a held link reads as held, never "Unknown vehicle", "Not in fleet" or "0 in fleet" over a read that failed (`heldVehicleLabel`, `heldClassLabel`, `vehicleCheckOf`). **A health score names the checks it could not read** (Jeff, 12 Nov: "Name the unread (Recommended)"): it counts only the checks read, the tile says "N checks could not be read: …" (`unreadChecksOf`, `unreadSentenceOf`), and Needs attention never says "All checks passing ✓" while one is unread (`allClearOf`); a check that does not apply (hidden, snoozed, dismissed) is not unread, and while the reads are out nothing is called unread (a "still reading" state is filed, OPEN_ITEMS §4.3). **A screen reads an answer in the server's shape, pinned by a test that reads the function file — and the API page too** (Jeff, 12 Nov: "Fix in this batch (Recommended)"): the Webhooks screen and the Settings overview read `subscriptions` / `subscription` from 11 May 2026 (`5772f63`, the overview `0940a34`) while webhooks.mjs answered `webhooks` / `webhook` and, to a PUT, `{ success: true }` — no endpoint was ever listed, and a create's and a Pause's next draw threw, in prod; tests/refusal-sweep.test.mjs `webhookShapes()` reads the GET, 201 and PUT keys from the function and pins every reader to them, a src scan refuses any `.subscription(s)` reader, and the customer-facing API page (public/api-docs.html) is pinned to the same keys. A landed answer that names nothing, or cannot be read, is landed: an endpoint made is never offered Create again — the list is read again, and a secret not read is said, never a placeholder. THE GUARD gains scan (iv), tests/refusals-said.test.mjs `caughtMessagesOf`: over `SWEPT` plus CompanyCalendarDetail.jsx, no catch clause's parameter has its `.message` read — `e.message`, `e?.message`, `(e && e.message)`, in a template, `catch ({ message })` — unless named (`CAUGHT_MESSAGES`, none), an argument of a `console.*` call exempt, a floor of 35 catch clauses; it reads only a catch clause's own parameter (its other shapes filed, OPEN_ITEMS §6). `SWEPT` gains AdminView.jsx, settingsCards.js, ApprovalTiersDetail, CompanyCalendarDetail, DispatchJobTemplatesDetail, DispatchPropertyTypesDetail and DispatchCrewsDetail; tests/refusal-sweep.test.mjs Parts 8 and 9 RUN them, with the harness's §0.247 blocks. The rest of the sweep — the design's Parts 10-12 — was filed (built since: §0.247-§0.249). **Since §0.249 (the refusal sweep, Part 12).** **On the quota board, the Audit log's destination writes, the document record step and the Sales Manager's saves, a write's answer that proves nothing is said as maybe** (the main session's decision, from the review's fix round 2 on — the quota board's rule since §0.203; not put to Jeff): only a 4xx carrying the server's own non-blank string `error` proves nothing was written — each server read for it sends its worded 4xx before its write (audit-stream.mjs, documents.mjs, spiff-claims.mjs, users.mjs, settings.mjs, coaching-notes.mjs) and may answer a 500 after it (the audit write, the caller's name; documents.mjs writes with no transaction) — and says "Not saved — <refusalWords(res, body)>" (or the handler's own "Not deleted" / "failed"); a 5xx, a gateway's page, a wordless 4xx, a JSON null body or a request that threw after it may have left says it "may have been saved" (added, removed, sent, deleted) and to reload the page to see whether it was, with refusalWords' words and their ref, and the screen marks that state not known — a row "Not known" with its Pause off, a list's count withheld, a file let go so a second press cannot write it twice. On the Audit log, a DELETE's 404 in the server's words proves the row gone (`destGone`, "The destination was already removed."); a coaching note's Delete does not yet (OPEN_ITEMS §4.5). Three copies of the predicate, not merged: `destRefusedOwn` (AuditDetail.jsx), `recordRefusal` (src/utils/documentsStorage.js), `ownRefusal` (SalesManagerTab.jsx — every answer on the tab, except a 403, which keeps its role sentence: "Not saved — only Admins can change <label>.", a forecast call's only when wordless, the commission tiers' and SPIFFs' always). A request that threw is a maybe on the quota board, the SPIFF claims, the Audit log's destinations and the document record step; a forecast call, the commission tiers and SPIFFs and a coaching note's Delete say it "Not saved" / "Not deleted" in Q4's sentence. Only those screens hold the rule: every other save still says it not done ("Not saved — " or its own "Not …") and readRefusal's words for any refused answer, a 5xx included (the header's profile save; every `dbWrite` caller), and Q4's sentence (`NETWORK_ERROR`) for a thrown one; one rule is Jeff's call (OPEN_ITEMS §2.4). **One sentence for a request that never reached the server** (Q4): `NETWORK_ERROR` (src/utils/storage.js) is "The server could not be reached.", failureWords' own; nothing under src/ tells a member "Network error" or "check your connection" (tests/refusal-sweep.test.mjs's two src WIRING tests — `NETWORK_WORDS` and dbFetch's console line named), and the outage banner never says "Database connection lost" (listLoads.js loadsBanner since §0.294; tests/refusal-sweep.test.mjs, tests/list-loads.test.mjs). **A read not yet landed is never none**: "Checking…" (the calendar, `calendarRead`; the claim requests, `requestsLanded`), a control that needs it off with a title saying why (the Audit log's Export and Add). **State is handed out only for the org it was read in** (`calendarHere`, src/hooks/useCalendarState.js — a switch's first frame draws nothing of the last org's), and **only the latest read is kept** (`calendarReadGen`). **One batch at a time where a second would race** (RecordDocuments' `sending`), every file checked before any is sent, each named by its outcome. **A landed answer that cannot be read is checked against a read of its own where one exists** — the invitation import's roster read again, exact only where it proves it (`unreadOnRoster`, src/utils/importReceipt.js). THE GUARD: `SWEPT = srcFiles()` — scan (iii) reads all of src/ (192 reads, 25 still before their check, each named in `BODY_FIRST` with its reason; a named text is one line of its file; a `check` may be read from the holding function, `outer`); scan (iv) reads `MESSAGE_SCANNED` (`CLEANED`, 54 files, with CompanyCalendarDetail.jsx; 188 catch clauses) — its widening to all of src/ is filed (OPEN_ITEMS §6); each floor its measured count, and every source walk's floor in tests/ too. tests/refusal-sweep.test.mjs's Part 12 RUNs each handler, with the harness's §0.249 blocks. The design's twelve Parts are built; what the sweep leaves is filed (OPEN_ITEMS §1 item 6).
6. **The column is additive** (§18c): `products.custom_price` boolean, nullable, no default (`db/apply-product-custom-price.mjs`: checks only without `--apply`, its `--test` path refusing the shared app database's host); tests/integration/_schema-guard.mjs requires it. A custom-price product stores a list price of 0; a list price none is refused for any other.
7. **A copy from an old list sends only what the table does not hold** (§0.243, Part 6; Q7 "Send only what's missing (Recommended)"). Dispatch's "Import from the old settings list": since §0.291 the POSTs are creates (they were upserts, and a row sent again replaced an edited vehicle's details, a unit's check-out): a row the table holds is answered `idInUse`, left as it is and counted "already in the tables"; two entries of one id are said. `planImport(legacy, held)` (src/utils/legacyDispatchImport.js) answers only the rows whose id the held table of the same kind lacks, planned against a read made at the press (`readHeld`), never the panel's earlier load; with no answered read the plan is not known (`known: false`) — nothing sent or counted, the press refused in words. The card counts what is still to import and goes once all are in (`importCardShows`); a refused row is said in the server's words. Kin: §18b113 rule 4 (the legacy plan seed makes only what is missing). Two presses at once write nothing over each other (§0.291). THE GUARD: tests/legacy-dispatch-import.test.mjs.
8. **A form saves only from values it read** (§0.243's second fix round): the backup schedule is drawn and saved only once a GET answered it (`scheduleRead`, BackupDetail.jsx) — until then the Retention card says "—", the form says it could not be read and offers no Save, and the save refuses in words; a save sends only the fields changed from the schedule as read (`scheduleChanges`; backup.mjs keeps every field a body leaves out, rule 1). The client's defaults were drawn as stored and, on a save over a failed read, written over the real schedule. THE GUARD: tests/refusals-said.test.mjs (5b, RUN).
9. **An optimistic change puts back only its own copy** (§0.245; the review of 11 Nov). A screen that shows a change before its answer keeps the copy it put in the list and, refused or unsent, puts back by identity (`o === shown ? before : o`) — never by id, which overwrote a list read again since or a later change of the record: the Closed Lost dialog, the Kanban drag, the Tasks tab's ✓ and Snooze; Export's Delete puts back only its own row, where it stood, never doubled. **A chain of optimistic copies of one record puts back where the chain began**: a second Kanban drag made while the first is unanswered begins from the first's copy, never stored, so each copy names its chain's start (`dragBase`, a module-scope WeakMap in KanbanView.jsx) and a refusal puts back that — two refused drags left the card in the first drag's never-stored stage, which the deal window would send with its next save. **One save at a time where a second would race**: a buyer persona per contact (`personaSavingRef`, ReportsTab.jsx) — a pick while one is out sends nothing (two refused picks left the chip on the first pick, never stored); a second pick said nothing (filed, OPEN_ITEMS §4.2). **An answer for a record no longer shown writes nothing and says nothing**: "Contacts on this deal" takes its deal before the await and, after it, before any banner or list write, returns when another deal is shown (`shownOppIdRef`) — as an answer after an org switch (§0.175). THE GUARD: tests/refusal-sweep.test.mjs — each RUN (in order and reversed; a list read again since; one save at a time; an answer after another deal was picked) — with the harness's §0.245 blocks. **Since §0.247.** **An optimistic flag change puts back only the flag, on the row as it is now** — `{ ...r, active: rule.active }`, never the press's copy of the row, so an Edit saved while the toggle was out survives a refusal; a landed answer that names no row flips the current row, and one that cannot be read is landed; where the PUT merges, the toggle sends only `{ id, <flag> }` (Export's schedules, whose whole-row send wrote back over an Edit) — Automations', Export's and Webhooks' Pause / Resume. **A banner is cleared by the id it speaks of, never a name** (names are not unique): a ref holds the row the words are about (`errorRule`, `errorSched`), set by a refusal and cleared by that row's landed retry or Delete and by the Close. **One request per row**: a ref is the synchronous guard (`busyRules`, `busyScheds`, `busyHooks`) and `busyIds` draws it — dimmed, `aria-disabled`, titled "Saving…"; a press while out closes its menu and sends nothing. **A file asked in one org is saved only while that org stands**: checked after the fetch and after the body, before the file (`saveSnapshotFile(id, askedOrg)`, Backups; the ad-hoc export) — nothing saved or said after a switch. THE GUARD: tests/refusal-sweep.test.mjs's Part 8 review-fix RUNs (an Edit saved meanwhile survives; a same-name banner of another row survives; one press at a time; a switch at the fetch and at the body), with the harness's §0.247 blocks.

## 18b126. A Test Waits By Turns Of The Event Loop, Never By The Clock (hard rule)

**Origin (§0.251, 15 Nov 2026 — Jeff: "Stop, speed up first").** The full harness run on `5a4665a` measured about 35 s a mutant — some 70 h for 6,104 entries. Every mutant reruns all of SUITES, and one suite, tests/refusal-sweep.test.mjs, held SUITES' wall at 35.4 s: 32.6 s alone, about 4.5 s of it work. On Windows a timer waits for the system tick — `setTimeout(f, 0)` averaged 15.4 ms here — and the suite set 1,746 zero timers (its `settle()`, six a call, and a stub's answer) and 86 of 60 ms (a "still pending" race); settings-saves and late-answers did the same on a smaller scale. Waiting by `setImmediate` turns, the suite takes 2.4 s and SUITES about 9.9 s. tests/merge-undo.test.mjs had waited so since §0.207.

1. **A test waits by turns** — `await new Promise((r) => setImmediate(r))`, as many turns as the chain needs (refusal-sweep's `settle()` six, `tick` one). A turn runs after every promise already settled and every `process.nextTick`, as a zero timer did, without the clock.
2. **"Still pending" is a count of turns, never a time:** race the promise against 50 turns (`outcome()`, `p12cOutcome`). A time costs its whole wait each time the promise is pending, and a few timer turns are fewer than fifty.
3. **A stub answers on a turn**, never on a zero timer (the fake XMLHttpRequest's `send`).
4. **A test that needs time to pass names its use of the clock** with its reason in THE GUARD's `NAMED` list — one today: tests/auth-gated-loads.test.mjs stages the token 150 ms after the load, beside storage.js's 100 ms poll for it. A fake handed to code under test (a property, a parameter, a local declared at a function's top level or by `var`, a binding from another module) is not the clock, nor is a fake installed over the global; a local declared only inside an inner block does not shadow the clock (rename it, or name the use); a test that fakes the global with node:test's `mock.timers` and calls it directly names the call, saying so.
5. **A swap from the clock to turns is proved, not assumed:** count the suite's timers by delay and caller (only the test's own waits may be on the clock), and probe `process.getActiveResourcesInfo()` after each new wait — a file request, module load or socket outstanding there is work a turn can return before, which a timer's 15 ms might have let land.

6. **An integration suite's wait on the database is bounded by a deadline, never a count of tries** (§0.313) — read by `Date.now()`, no timer set: items 1-5 stand (this is a wait on another process, not on this one's promises, and THE GUARD below still refuses a timer): it ends the moment the database answers, or the thing awaited settles; on a failure it says how long it waited and what it saw. A count of tries is a time that depends on the pooler — §0.285's lock test ran out of 400 on CI, 30 Nov. THE GUARD: tests/itest-waits.test.mjs (a counted loop that stops on something and awaits, in any *.itest.mjs; one named with its reason).

THE GUARD (items 1-5): tests/test-waits.test.mjs — every test module under tests/ parsed (tests/**/*.mjs but fixtures/); every use of the clock refused, whatever its delay — the global `setTimeout` / `setInterval` (called, optionally too, through `.call` / `.apply`, by a computed or template key, taken into a name, or destructured out of the global object), node:timers / node:timers/promises (`setTimeout`, `setInterval`, `scheduler.wait`, `promises`, under any local name, imported, destructured, or reached by `import()` or `require()`), `AbortSignal.timeout` and `Atomics.wait` — but a use named with its reason, each named use found exactly once; the old waits and every shape §0.251's two reviews found refused by example, fakes, `setImmediate` and text standing; the three suites' waits pinned by count.

## 18b127. Every App Window Closes By One Close — Never While Its Own Save Is Out; The Deal And Lead Windows Ask Before Dropping Typed Work; Among The Draggable Windows Escape Is The Top One's (hard rule)

**Origin (§0.252, 16 Nov 2026 — OPEN_ITEMS §4.1, found in §0.251's dev check as Karen; Jeff, 16 Nov: "Deal + lead", "Fix all in this batch").** A new deal with its name, account and rep filled closed at once on Cancel. Escape closed the deal window while its save was out — App's handler never read the save — and the user window and the coaching note the same; the two imports' and the two merge reviews' ×, the SPIFF claim's backdrop and ×, the lead window and the activity rail closed mid-save by one path or another. With "+ New Rep" open over a deal, one Escape closed the DEAL window under it, its typed form with it. Four review rounds (each finding checked by a skeptic) found the same class deeper: the deal window's own save closing it while a team note or a History-tab log was out, a tab switch dropping a log's answer, the record rails' ×, Discard, Back and moves, Quick Log, the document link picker and the document rail's Share.

1. **One close per window** — its ×, every Cancel, its backdrop, Escape, Back, a move to another record and a tab that holds an answer go through it (the deal window's `closeDeal`, the lead window's `closeLead` — `useCloseRequest`; a rail's `leaveRail` / `railHeld`). A save that lands closes through the window's own close, never through this one.
2. **Nothing while a save of its own is out** — the save, import, upload or submit the window shows the answer to: the deal window's deal save, its team note's post, edit and delete (`sending`, once confirmed), its History tab's logs (counted by the window, `activitiesOut`) and its Documents batches (`docsOut`, from `RecordDocuments`' `onBusy`); a rail's save, the contact rail's duplicate check and its Documents batches. One exception, Jeff's: the task rail's Escape and backdrop still close while a Complete press is out (13 Oct: "Let it close" — the press then says only what did not land); its × and Discard hold while its save is out. The press is marked and does nothing; a second press of the save sends nothing (a ref where two presses could land in one tick — Quick Log, the contact rail's check, the link picker, the document rail; the deal window by its `saving`, the SPIFF claim by its busy mark); the window's own save waits for its others (the deal's landed save closes the window and their answers went nowhere).
3. **Typed work asks first** (the deal and lead windows; Jeff's "Deal + lead") — "Discard changes?", Discard / Keep editing (`DISCARD_MESSAGE`, `DISCARD_LABELS`, as the tabs' layers ask), the field let go of first; Discard re-checks the save. Typed work is measured against what the window opened with, taken the render it opens — the form, the Account, Site Name and Sales Rep text, the contacts, a note being written, a note's Edit against the text it opened with (none once the note is gone), an activity typed in the History tab; the lead form any field filled or an owner picked. A search box is not typed work.
4. **Among the draggable windows an Escape is the one drawn on top's** — the last in the list of open windows (`useDraggable`'s `onTop`, read when the Escape comes; §0.403). The deal and user windows take their own Escape on document after the form's own (the @mention list marks its own); the imports and the lost reason through `useEscapeLayer`, whose hold may be a function read at key time. A window opened while another is open starts above it.
5. **A count a window holds comes down from the work itself** — the log's and the batch's own `finally` — so a tab or window closed under it never leaves it held for good; after an org switch the old host's setter changes nothing (tests/late-answers.test.mjs names it).

THE GUARD: tests/window-closes.test.mjs — the order and the close decision run, the "+ New Rep" case included; every listed window's close paths pinned (the deal window, the lead, user and coaching-note windows, both imports, both merge reviews, the SPIFF claim, the four record rails, Quick Log, the link picker, the document rail); every `useDraggable` window's Escape asks `onTop`; an order check also asserts its strings present (an `indexOf` of -1 passed an order alone — the harness found two, 16 Nov). tests/escape-order.test.mjs holds the deal and user windows as `own` listeners and the coaching note as a layer; App has no draggable or coaching-note case.

## 18b128. A Window Opens On Its Starting Values; What A Save Makes True Elsewhere Follows The Save (hard rule)

**Origin (§0.253, 16 Nov 2026 — OPEN_ITEMS §4.2; Jeff: "When the deal saves", "One at a time").** A lead's Convert set the new deal's values 50 ms after the deal window opened — the form, taken as it mounts, never had them — and marked the lead Converted on the press, before any deal: a Cancel left a Converted lead with no deal. Its bulk form looped every selected lead into the one window.

1. **A window's starting values are handed to it as it opens** — a seed it reads at mount (`newDealSeed`), never a value set after it has mounted; the window clears the seed as it takes it, and whenever one is set while it is open, so the next opens blank. The seed is org-bound.
2. **What a save makes true of another record follows the save** — the lead is marked Converted once the deal lands, through that record's own endpoint (its rules, its stamps), never on the press and never in the deal's body; a refusal is said, the save kept; an answer after an org switch changes nothing.
3. **One window, one record** — a bulk action that opens a window acts on one record, in the table's order, never one already done; the rest stay selected, and what it said stands only for the selection it was said of.

THE GUARD: tests/lead-convert.test.mjs — both creates and `markLeadConverted` run; the seed's wiring and the bulk Convert pinned.

## 18b129. A Mutant Is Graded By Its Likely Tests First — The Rest Of SUITES Only If They Pass; Each Suite Proven Green Alone (hard rule)

**Origin (§0.254, 16 Nov 2026 — OPEN_ITEMS §6, recommended 4 Nov; Jeff: "Do option 1 harness improvements").** Every mutant ran all of SUITES, about 10 s; a full run took 18 h. Nearly every mutant is caught by a test that reads, imports or runs its file.

1. **A mutant's SUITES run in parts, stopping at the first that fails** (scripts/_likely.mjs): its likely tests — the SUITES tests that read, import or run its file (scripts/_scope.mjs `filesOf`), and the file itself when it is a suite — under `SLOW_MS` alone, then the slower of them, then the rest. The parts split SUITES, each test in exactly one, so a survivor has run every test: the verdict is the full suites'. A wrong guess costs time, never a grade.
2. **The baseline proves every suite green alone as well as together**, and refuses to grade otherwise — a part is graded as the full run would grade it only then. "Baseline: green." is printed once both are.
3. **A run reads only its exit code, the watchdog's (§18b181):** node started without a shell (cmd.exe stops a command at 8,191 characters), its output not kept (a kept output overrunning its buffer threw, read as CAUGHT), with no test runner's context (`NODE_TEST_CONTEXT`: a run under one exits 0 over a failure).
4. **A change to the grading is proven by a sample graded both ways** — each entry by the full SUITES and by the parts, every verdict the same — before it is used.

THE GUARD: tests/mutate-likely.test.mjs — the parts, the verdict, a run's options and a real run, each suite alone, and both runners line by line.

## 18b130. A Deal's Score Is The Server's, Kept On The Deal — One Number For Every Member; A Model Learns From One Org's Own Closed Deals, Measured As They Were (hard rule)

**Origin (§0.256, 17 Nov 2026 — OPEN_ITEMS §3.1 batch 2; docs/design/deal-score, Jeff: "All recommended").** The health score was worked out in the browser from the activities each screen held, and a rep's list holds only their own and the unassigned, so one deal read differently for its rep and their manager (OPEN_ITEMS §4.2). The plan's model learns from closed deals; a closed deal looks closed, and a model shown the close learns nothing it can use on an open one.

1. **A deal's score is written by the server alone** (netlify/functions/_dealScore.mjs): no sanitize names `dealScore`, no body, file or screen writes it; a restore lands a deal with none and scores the org.
2. **Every write that can move a score scores its deal again in the same request**, and the answer hands the score back — a deal's create, save and import (the row), an activity's create, edit (the deal it names and the one it named) and delete (`dealScores`, which the screens take). Since §0.376 a quote's accept, a contact merge and its Undo, an Admin's clear of the activities and a save that changes a stage's weight too (§18b190 rule 4). A failure after the write landed is logged and left to the nightly pass.
3. **The screens read the kept score through one reader** (`dealScoreOf`, App.jsx), behind the org's Deal scoring switch, coloured by its band — never a threshold of their own.
4. **An org's model learns from that org's closed deals alone**, each measured on its last open day from what is dated strictly before it — never the stage name, won or lost date or loss reason; a deal with nothing known before its close does not teach. The model is `settings.extra.dealModel`, the server's key (`SERVER_KEYS`): the PUT keeps the stored one, a restore drops a file's.
5. **A model's accuracy is measured on deals held out of its training**, never on the deals it fitted, and Settings says it in those words.
6. **A kept score is compared key by key, never as text** (`sameDealScore`): the database hands a jsonb object back in its own key order, and a score read as changed is rewritten on every pass. A pass that changed nothing writes nothing; Train now loads the screen's deals again once it lands.

THE GUARD: tests/deal-score.test.mjs (the rule, run; a deal closed won and closed lost measures the same) and tests/deal-score-server.test.mjs (one writer; every write rescored; the model the server's; one reader on screen); tests/integration/deal-score.itest.mjs (another org's model, deals and scores untouched).

## 18b131. Claude Explains The Server's Number; It Never Sets One — Claude's Earlier Own Scores Stay Its Own (hard rule)

**Origin (§0.257, 17 Nov 2026 — OPEN_ITEMS §3.1 batch 2B; docs/design/deal-score/DESIGN-2B.md, Jeff: Q1-Q4 the Recommended).** After §0.256 a deal showed its win chance, a probability, beside Claude's own 0–100 health judgment — two numbers on two scales on one screen, Qualification's healthy 10% beside Claude's 70.

1. **The deal's number is its win chance, the server's** (guide §18b130). Claude is handed it — the number, its band, its parts and every factor with its effect — and asked to explain it; the schema asks for no score and no verdict, and the prompt says never to state another. The scorer works the number out again before it asks, and refuses a closed deal before anything is sent.
2. **An explanation names the number it explained** (`explains`), and a screen says when the deal's number has moved since — "Explained at 42% — now 50%" — never asking Claude again by itself.
3. **Claude's own earlier scores are its own**: kept, listed apart as Claude's, never shown or read as the deal's number, never answered from the cache as current. An explanation never enters the history of scores.
4. **One number on every screen** — no screen reads `aiScore.score` as the deal's (the report's "AI score" metric, Claude's stored own scores, named).

THE GUARD: tests/ai-explain.test.mjs (the shape, the moved words, the scorer's order, no screen reading Claude's number); tests/integration/ai-score.itest.mjs (the prompt, the schema, a closed deal, an own score no cached answer).

## 18b132. An Alert On A Probability Fires On A Fall Into Its Worst Band, Never On A Level — And Each Recipient Can Turn It Off (hard rule)

**Origin (§0.258, 17 Nov 2026 — OPEN_ITEMS §3.1 batch 2C; docs/design/deal-score/DESIGN-2C.md, Jeff: Q1-Q3 the Recommended).** The score-drop alert fired every week on any deal "below 40": a level. On a win chance — a probability, where Qualification's best is 10% — a level mails every early deal weekly, for the same silence and stalls the stale and stuck alerts already name. It had no switch a rep could reach.

1. **The server notes a band's last move on each write of the score** (`withBandChange`: the band it left and when); the note is not part of "the same score" (`sameDealScore`), so no deal is rewritten for it alone.
2. **The alert fires on a fall into Critical from a better band**, within the window its recipient's alert hour covers, once a week per deal; a deal already there, or first scored there, gets no mail for it.
3. **Its words say the number, the stage's usual and the cause costing the most** — never a number off another scale. A trigger's stored key stays when its meaning moves, so saved automations keep working, relabelled.
4. **Every alert a member receives has a switch in their profile panel**, on by default as the server's default; the company's own post (Slack, the log, an automation) is not the member's to switch.

THE GUARD: tests/win-alert.test.mjs (the notes, the fall, the words, the switch); tests/integration/win-alert.itest.mjs (the hourly pass: a fall alerted once, a level not, a switched-off rep's email not, org B's apart).

## 18b133. Every Logged Recommendation Gets A Verdict — Each Type Its Own Rule, Judged By A Pass That Runs (hard rule)

**Origin (§0.259, 17 Nov 2026 — OPEN_ITEMS §3.1 batch 3; docs/design/deal-score/DESIGN-3.md, Jeff: Q1-Q5 the Recommended).** The recommendation log was built to say whether a deal moved after an alert — its PUT judged each row — and nothing ever called the PUT: every alert stayed "pending", and Reports' resolve rate counted nothing. The score-drop row had no rule, so it would have read "ignored" whatever happened.

1. **A writer of a new log type names its rule** in recommendation-log.mjs `checkResolved` — what on the deal resolves it, and in what window — and `verdictOf` when it is judged; a type with no rule is a type no one can learn from.
2. **The pass runs**: each night after the scores (score-deals-batch.mjs `judgePending`, org by org — a row whose read fails stays pending, the rest kept, and the pass says so, §18b138); the PUT runs the same pass for its caller's scope. A pass no caller reaches is a finding, not a feature.
3. **A next action Claude gives is logged once, when it is given** — a fresh explanation with words, never a cached one — and resolved by what happens on the deal within 14 days (an activity, a stage move), never by a button.
4. **Rows that are not recommendations** (the renewal ledger) and rows past 30 days are left as they are.

THE GUARD: tests/next-steps.test.mjs (the window, the pass and where it runs, the logging); tests/integration/next-steps.itest.mjs (every rule against the database, org B apart).

## 18b134. A Write Whose Answer Proves Nothing Says It May Have Been Saved — Only The Server's Own 4xx Is "Not Saved"; A Create Keeps One Id (hard rule)

Origin: §0.261 (18 Nov 2026; Jeff, 16 Nov: "A"; 18 Nov: Q1-Q4 "Recommended" — docs/design/unknown-save). The app said "Not saved" over a thrown request, a 5xx and a gateway's page — but every function's 500 carries words ("Internal server error") and about 40 write paths can answer it after they committed, and a connection can drop after the server wrote. A second press after a lost answer then made a second record.

1. **Only a 4xx whose body says why in the server's own words proves nothing was written** (`heardRefusal`, src/utils/refusalWords.js). Anything else — a throw, any 5xx, a page, a wordless 4xx — may have landed: dbWrite, taskWriteAnswer and the hooks' readers answer `unknown`.
2. **An answer that proves nothing keeps the change on screen** — a card where it was dropped, a row ticked, a form open with its typing, a deleted row off the list — **and says it may have been saved** (`maybeSaid` / `writeRefusal`: "<X> may have been <done> — reload the page to see whether it was: <words>"), kept until closed. The server's own refusal keeps its "Not …" and its put-back.
3. **A create keeps one id across its presses** — given when its form opens, or at its first press, kept until it lands. **A 409 with `code: 'idInUse'` is an earlier press that landed** (`landedBefore`): the screen reads the list again and closes as saved. The server says `idInUse` only for an id its OWN org holds (`ownIdTaken`, _lib.mjs: by id and org, a yes or no) — another org's id gets the words alone; an action already done says `already`. A create whose id is the server's holds its button after an answer that proves nothing (a deal's team note), or rests on a uniqueness the server refuses (a member's email).
4. **Rows a bulk write may have saved are `maybe`, never "did not save"**, and no second run is offered over them (their ids were that run's).
5. **A refusal never hands the member a raw error's text** (Q4): an invitation's failure is Clerk's own words or "The server could not finish this invitation (ref …)".
6. **A put-back is the pressed row's own changed fields, and only while the row still shows them** (§0.262, LeadsTab `saveLead`): never a list as it stood before the press — a bulk press's other rows may have landed meanwhile, and a newer change to the same row stands.
7. **A create pressed with no form of its own keeps its id by what it sends** (§0.262: `createQuote`, the report saves' `heldReportIds`, a lead Request's `heldRequestIds`): after an answer that proved nothing, the same body pressed again sends the same id; another body, a landed save or the server's own refusal gives the id up. A create with a form keeps its id for the form's opening (`newProductId`, rule 3). A 409 `idInUse` is read as landed only for an id held so — the row read again by its id and shown as stored.
8. **An action answered already done (`code: 'already'`) is done** (§0.262, a lead request's Approve or Deny): the list read again and the server's words said — never "not approved" over a request that is approved.
9. **A send whose answer proves nothing says it may have gone and to check before sending again** (§0.262, Reports' Send now): a second press sends again, and a reload would not show where it went. A step before the send that failed is said as that step's ("Schedule not saved … Nothing was sent.").
10. **A screen whose saves throw carries "may have written" through the throw** (§0.263, src/utils/refusalWords.js): `writeRefusalOf` reads the refused body once (`heard`, its words, a role sentence only for the server's own 403); `refusalError(words, heard)` throws it; a catch says `thrownSaid(e, subject, verb)` — the server's own refusal and words said in full (`saidError`) as they are, anything else, a thrown fetch included, the may-have sentence. A step that sent nothing throws `saidError`, never a bare Error a catch would read as may-have.
11. **A batch of writes says the ones that may have landed apart from the ones refused** (§0.263, time off's return of jobs: `maybeFreedWords` beside `notFreedWords`) — never "not returned" over a job whose answer proved nothing.
12. **A shared sender carries the rule for its callers** (§0.264, settings/shared/saveSettings.js): putSettings throws the server's own refusal (`unknown: false`) or the may-have sentence in full (`maybeSettingsError`, `unknown: true, said: true`); a panel that prefixes its own "not" words says them only for the server's refusal (`settingsSaid`); writeSettings answers `unknown`; a leave guard says a may-have save as may-have ('unknown'). A 403's role or permission sentence is the server's own 403's only (putSettings, dbWrite's refusalFrom) — a wordless 403 proves nothing.
13. **A create the server names holds its button after an answer that proved nothing** (§0.264: API keys, automations, webhooks, a backup run, invitations and a Resend) — its id is not the screen's to keep, so a second press would make a second; the server's own refusal re-arms it, and a landed answer that cannot be read is landed. The hold is the panel's, not the window's (§0.266): a window opened again starts held, saying why, until the panel is opened again and reads its list afresh; a Resend's page reads its list each time it opens.
14. **A press refused as stale after one whose answer proved nothing first asks whether that press landed** (§0.265: the teams and territories windows, their Deletes, Assign, the member profile's owed move). The landed press moved the token, so the stale refusal is its own, not another's change: the screen reads the latest once, and when it already holds what this press sends — the entry as sent (`listHolds`, src/utils/settingsRevs.js), the entry gone, the member listed and the team still on the list — the change is in: nothing written again, the latest and its token taken, the follow-on writes (the member rows) sent as a landed save sends them. A window changed since the lost press, whose latest holds that press's entry, makes its press once more on the latest list with that list's token — once; refused again, the latest read and said. Neither held: another's change, said as before. Never put the list a press built over the latest it found landed.
16. **A delete-like press after one that landed finishes quietly** (§0.271: twelve paths — Delete, Revoke, Disconnect, Cancel, Undo, a note's delete, a Send back). The server keeps its honest answer — a delete of nothing is no success — and says why with a code: 404 `code: 'gone'` (nothing of that id in this org) or 409 `code: 'already'` (done already); `landedBefore` reads both as an earlier press that landed, and the screen does as a 2xx does — the row off, nothing said. The same status with no code is still the server's own refusal. "Gone" must mean the outcome holds: a plan visit's Undo is gone only when no decision stands for its occurrence; an invitation's Revoke whose invitation was accepted is "already joined". Deletes that answer 200 for a row not there (documents, automations, quotes and others) already finish quietly — the house rule, kept. Since §0.273 the CRM's five deletes too (accounts, contacts, deals, activities, tasks): a row gone already comes off, nothing said, and never joins the press's Undo — its re-POST would bring back what someone else deleted; the id goes encoded (`encodeURIComponent` — a reserved character would ask for another id and read a live row as gone); and a Delete of a row its own Undo is still re-POSTing is not sent (src/utils/restoring.js `undoWhileOut`, `isRestoring`) — said, the row kept.
15. **A create sent again writes nothing** (§0.290 Dispatch's job, customer and location, §0.291 its technician, vehicle, equipment unit, schedule block and service plan — they were upserts, and wrote the create's values over another member's change made in between). The server reads the row it holds first, by id and org, before any link: 409 `code: 'idInUse'` with the row as stored; the insert does nothing on its id alone (never on any conflict: a number taken meanwhile is the retry's) and, when it wrote nothing, looks again after the retry; another org's id is the words alone. The screen reads it as its own create only for the very id sent (`heldCreate`), takes the row as stored into every copy it saves from — never a row built from its form — and never moves the view. New Job's job, the customer form and §0.291's five forms say so when it stands otherwise than sent; a form (New Job's aside) changed since becomes an edit of the row as stored with those changes over it (`overStored`, `keptSaid`), saved by its Save, never written by itself — a time off so kept returns no job yet, and one that stands otherwise returns only the jobs inside it as stored; the Jobs editor's corrected address, which no job names yet, is saved onto the one made in the same press. An id that may have landed is kept through a later press's refusal (`askHeld`). A new form holds every field it shows, so a field another member set since is told; its compare reads a value as the server stores it — a login by its member, an interval by its cadence, an all-day block with no hours, a decimal column as its number (`DECIMALS`), never any text that looks like one. A form's answer reaches it alone: its own busy, its Cancel, Delete and other rows held while its press is out; the customer and technician forms' answers are said above the views when the form is gone (the vehicle, equipment and plan panels say theirs on the panel only). Still upserts, by design: a job's line item (its only edit) and a plan visit (one decision an occurrence).

THE GUARD: tests/unknown-save.test.mjs (the test and its words RUN; every create's idInUse by this org; every file under src/ that writes swept, or named with its Part — every Part swept since §0.264 — PENDING empty — or exempt with its reason; each create's kept id; Part 3's put-back, kept ids and words RUN); tests/integration/link-ids.itest.mjs (idInUse in this org, the words alone for another's).

## 18b135. A Rep's Write Carries Its Owner In Its Own SQL — The Check Before It Is Not Enough (hard rule)

**Origin (§0.275, 20 Nov 2026 — OPEN_ITEMS §4.8, §0.273's found (1); Jeff: "Delete ownership race", then "Whole class").** Every write a rep's ownership check gated read the owner (assertOwnership, bulkUpsert's read), then ran with the id and the org alone in its filter: an Admin or Manager reassigning the row between the read and the write let the rep delete or save over a row no longer theirs. A census found thirteen such writes a rep reaches.

1. **A write an ownership check gates names the owner in its own SQL** — `ownerWriteFilter` (_lib.mjs) in its WHERE, an upsert's setWhere, a compare-and-set beside its own condition; bulkUpsert applies it itself. It is mayMutate in SQL (`ownerMayWrite`, _bulk.mjs): unassigned (blank) for anyone, an owned row for its owner by app id. None for an Admin or Manager.
2. **A batch of several statements opens with the claim** (`ownerClaim`): the row, in this org, still the caller's or nobody's, locked for the batch — else the whole batch aborts (22012, `claimRefused`). Never the filter on its first statement alone: the rest of the batch would still run.
3. **A write that touched no row is answered by `missedWrite`**: 403 while the row stands (another's since the check), the caller's own 404 when gone — never a 200, and never code that reads the missing row.
4. **The check stays.** assertOwnership answers first and keeps a refused caller from learning anything the write's path reads; the filter closes the window after it.
5. **A new check is a new gated write**: tests/owner-writes.test.mjs counts each file's checks, and fails until the write it gates takes the filter and is named there. A DELETE no rep reaches (an Admin-only gate after its check) is named with that gate; opened to reps, it takes the filter.
6. **A row owned by a name or decided on a status holds what its check read** (§0.276, the SPIFF claims): the write compares the values as read (`eq(col, existing.col)`), never a re-normalisation in SQL — SQL's trim and case are not JS's; a move a screen decides on its own copy sends what it saw (`fromStatus`), held in the write; a miss is read again and said — the check's words, or 409 naming what it is now, the screen reading its list again.
7. **A write decided on a whole record's read claims the record as read** (§0.277, the quotes): `rowAsRead` — its last edit as text, locked for the batch — opens the batch, the owner's claim after it, locks always in that order (quote, then deal: opposite orders deadlock); a write that sends something that cannot be taken back (an email) is claimed first and put back, guarded by its own mark, if the send fails; every writer of that record stamps its edit, or the claim cannot see it.
8. **A single write decided on a read claims the row as read in its own WHERE** (§0.278, a technician's job update): `updated_at::text = <the stamp read>` beside the id and org — one statement, so the database re-checks it on the row as it stands; a miss is read again and answered by what stands (gone or no longer theirs: the role's read refusal; what was sent already stored: 409 `already` with the row, compared on the row as stored, never a normalised copy; else 409 changed). Every `return missed…(…)` is awaited: a promise returned unawaited from a handler's try settles after it, skipping the catch (THE GUARD scans every function file).
9. **A batch decided on several reads claims each, the shared row first** (§0.279, a lead request's approve): one `ownerClaim` per row the decision read, compared as read (`is not distinct from` the value read), in one fixed order that takes the row two writers can share (the lead) before the rows each holds alone (its request, its requester) — else two writers each hold their own and wait on the other's: a deadlock, a 500. A claim that fails aborts the batch; the miss is read again and answered in the checks' own words, the role's refusals before "changed". A single-row write decided on a status carries the status in its own WHERE (a cancel's and a deny's `status = 'pending'`).
10. **A screen's press names what its screen loaded** (§0.280, the Quotes tab — a server's claim guards only its own read-to-write window, never the copy a screen has held since its load): the server hands out each row with its stamp (its last edit as text — `STAMPED`, never a JSON date a server may read in its own zone) and a press names it back (`ifStamp`); a row changed since is refused 409 `stale` with the row as it stands, nothing written, and the screen shows it. A press that already landed is done — `already` — only when the row holds everything it asks AND its last recorded change is the caller's; another member's same move is a change. A save sends only what changed from the form as it opened, never a status it did not ask for; a refused editor keeps what was typed. A body naming no stamp is decided as before.
11. **A move a screen offers is the server's rule too** (§0.281, a technician's job card): one list of moves, read by the buttons and the write (`techMoves.js`), judged from where the row stands as read — never only where it goes; any other move refused with the row as stored, which the screen shows. A status the row already holds is done only when the row holds everything the press names (`already`), else refused — a late press with stale boxes never writes over another's. A screen's lists are drawn by components at module scope, or a press remounts them and loses what they hold.
12. **A record a merge keeps for its Undo is not deleted from under it** (§0.282, a merged-away contact or account): a Delete of one merged away is refused 409 `merged` while its merge can still be undone — asked before the write, in the write's own SQL (`notMerged`) or a batch's opening claim, and again on a miss — in words naming the record it lives on in where the caller may read it; once that record is gone the merge can never be undone, and the Delete goes through (refusing would strand it). The screen reads its list again rather than put the stale row back, and its Undo reads again too.
13. **A write that decides on the row it replaces reads that row in its own statement, locked** (§0.285, the office's job update): a history's from-status, a notice's `before` or an audit's move decided on a read before the write records what the writer saw, not what it replaced — read it `for update` in a with-list the update joins (`officeWrite`), one statement: two statements in a batch take a snapshot each, and a row deleted and made again between them is written with nothing read. A value a write adds to what a row holds is added in the write's SQL — a token minted only where none is held (`coalesce`), a trail appended to what is stored, in its stored shape — never written back from a caller's read.
14. **A screen's save sends what it changed, and a status move where it saw the row** (§0.286, every Dispatch office save — `src/utils/jobChanges.js`): the body is the changes from the screen's copy, each field compared by one rule per column (`sameJobValue`) — an editor's form built on both sides by one builder (`editorFields`), a press's intent compared with the row as stored; a status move names `fromStatus`, held in the write's own locked read — refused 409 `stale` with the row when the row moved since, `already` with the row when a press sent again finds every value held; a press whose meaning is a status names it whenever it sends anything. The screen puts every row an office write answers with into each copy it diffs against (one adopter; the technician's card still updates the Jobs view's copy alone), keeps an unreadable landed press as sent there too, and rebases an open editor onto the row as stored after every answer that holds it (landed, 'already', 'stale'; an unreadable landed one as sent) — only while it still shows that row. A status a write stores is one of the row's own.
15. **A save names every value it relied on, as it was stored when its screen read it** (§0.289, the Dispatch office's time and crew — `seenOf`, `fromAppointment`, `fromCrew`): not the form's reading of it (an end worked out from a start, an empty slot read as a default), and not only what it sends — a crew chosen for a time relies on the time. A value that is several columns is named and compared whole, with each column a press works from (the length). The write's locked read holds them; a row held in more than one shape (a list, JSON text of one) is compared as the screen reads it, every shape run against the database. A row the screen did not read as stored — no id, or moved by a press whose answer proved nothing (`_maybe`, set by the week drag alone) — names no time and no crew (a press still names its status; the drag not even that). 'already' is judged by values: the job standing where this press would have left it — all it sent held AND all else it named as seen (`pressLanded`); another member's same crew at another time is 'stale', their whole same change still reads 'already', so a screen files no audit row for a drag on it. A refusal re-seeds what the screen would send next (a builder's picks, start and day; a value shown whole, never half typed and half stored); its words say what moved, and never "Nothing was saved." over a step that was.

THE GUARD: tests/owner-writes.test.mjs (the predicate rendered and decided as mayMutate decides, every shape; bulkUpsert; every gated write in the six CRM functions); tests/integration/owner-race.itest.mjs (the race staged inside the check, after it has passed, on all thirteen; an Admin's write landing; a rep's own, unassigned and blank-owned rows saving).

## 18b136. A Pin Holds Only While Its Line Is There — An Order Pin Holds Its Earlier Line Present; A Floor On Code Stands At Its Count (hard rule)

**Origin (§0.287, 23 Nov 2026 — the survivor of the scoped run before the push of §0.284–§0.286; Jeff: "Scoped run and push").** A mutant deleting lead-requests' `if (!denied) return await missedRequest(...)` survived every suite: its pin read `deny.indexOf(LINE) < deny.indexOf('await writeAudit(')`, and a line that is gone has index -1, before everything. The floor that had caught it (`seen >= 15`) had one to spare once §0.286 added a sixteenth. The review then found the same hole on the six CRM wipes' Admin gates — deleting any passed every unit test (the members' wipe has no outer gate to stand in: its gate deleted failed check-fnscope, its return deleted passed).

1. **An order pin holds its earlier line present, in the same assert** — `s.includes(x) && s.indexOf(x) < s.indexOf(y)`; for a position held in a const, `at >= 0 && at < ...`. The earlier side is the left of `<`, the right of `>`; a missing later side already fails. An assert before it in its block holds it too; one after it does not (a return between skips it).
2. **A floor on a count of code a deletion lowers stands at its count** — and a batch that adds to it raises it, saying the new count and why beside the floor and in its holder (refusal-sweep's G5 table). No guard makes a floor rise with its count. A floor with room passes a deletion. Floors on the files a walk reads, lengths, timings and scores keep their room.
3. **A slice asserts both its anchors, the end after the start** — a missing end runs to the file's end, and every pin on the slice reads the wrong text.
4. **A gate inside a branch, whose name a request-wide gate may also bind (the six CRM wipes'; users.mjs has none), is pinned by its position** — every org-wide wipe opens with its own `requireRole(auth, ['Admin'], headers)` and its return, read straight after the branch opens (tests/one-delete-path.test.mjs). A presence pin whose text occurs twice in its slice holds neither copy (OPEN_ITEMS §4.6).

THE GUARD: tests/order-pins.test.mjs (every order pin over tests/ and tests/integration/, its floor the pins judged, a RUN test of each rule); tests/one-delete-path.test.mjs (the seven wipes); tests/refusal-sweep.test.mjs's G4 and G5 (each listed floor no lower than the count last measured for it — they do not see a count that has grown since; OPEN_ITEMS §6).

## 18b137. Who May Do What Is Run, Not Read — A New Gate, Method Or Function Is Asked As Every Role (hard rule)

**Origin (§0.288, 23 Nov 2026 — OPEN_ITEMS §4.6; Jeff: "Pin the gates").** Twenty-six gate returns could each be deleted with all 201 suites passing: the unit suites never ran a handler.

1. **A new function, method or gate gets its answers in tests/gates/answers.mjs** — its plain line per method, and an aimed request in tests/gates/requests-*.mjs for each 401 or 403 the plain lines do not reach, and the caller it lets through where there is one. The test names a function not listed, an answer that changed and a refusal no request reaches; it does not see a missing let-through request, or a refusal with another status.
2. **A changed line there is a changed right** — read it against the rule before changing it, never to make the test pass.
3. **A refusal comes before any write, raw statement, stored file, Clerk write or send** — save one named with its reason (`afterWrite`: a write whose own WHERE or claim touches nothing, four today) — and a caller sign-in refused asks the database nothing (the public and scheduled functions named in PUBLIC).
4. **A request's rows are the rows as stored**: the fake answers a statement the columns it names, so a check that reads its owner from the wrong column fails.
5. **What it does not read needs a suite of its own**: what a 200 holds (a GET's is run by tests/row-matrix.test.mjs, §18b141; most writes' answers and a sign-in's masks by no matrix), SQL filters, a write that touched no row, a bulk write's forbidden rows, 400s and 404s no aimed request asks, rules keyed on managedReps, one part of a condition, scheduled functions past their off switch, sign-in.

THE GUARD: tests/gate-matrix.test.mjs.

## 18b138. A Read The Server Decides On That Fails Is Never An Answer (hard rule)

**Origin (§0.292, 23 Nov 2026 — OPEN_ITEMS §4.6; Jeff: "Keep working").** `resolveCaller` answered a database error as a caller with no roster row: a create was stored with no owner, a list came back short. Beside it other helpers answered one as their default — an org's approval rules the built-in ones, a quote sent without its approval. §18b19's "a lookup that feeds a decision fails closed" was written; each helper's catch read fine on its own.

1. **A read that decides, or whose value is stored, throws when it fails** (a maker's or approver's name read by `getCallerName` apart — a label, rule 2) — to the handler's own 500, before any write. Its default is for a row that is not there, never for a read that failed. No catch, no `.catch(() => none)` around it, save one that turns the failure into a refusal of its own (ai-score's 503 `no_win_chance`) and the alerts' dedupe, by Jeff's choice (rule 6).
2. **Who the caller is comes from `resolveCaller`** (and `getCallerId`, `assertOwnership`, `ownerWriteFilter`, `stampOwnerId` over it): nulls are a member with no row here, a failure throws, a failure is never cached. **`getCallerName` is a label** — none on a failure — and nothing decides on it: a name that decides (a SPIFF claim's, a recommendation's, who is told of a deal) is read from `resolveCaller`, and compared by id where the row has one.
3. **A read after a landed write never undoes it**: a label, a rescore, a notice, an audit row, a webhook keep their own catch. What a later step needs and could refuse the save is read before the write (a quote notice's actor, §0.292).
4. **A pass over many rows or orgs settles each on its own, then says what it could not do** — kept rows kept, the failures counted, the answer a 500 (`judgePending`, score-leads-batch, score-deals-batch; since §0.309 quote-reminders by org and report-deliveries by report); never a 200 over a read that failed. **Netlify retries a 500** (state §0.101), so a job answers one only where a retry finds what it sent recorded — a reminder's audit row (written best effort), a report's stamp — and sends it no second time, save one whose row or stamp failed to write after it went (OPEN_ITEMS §4.5, left by §0.309 (c)). The digest since §0.310: its record of what it sent (digest_sends, by member and digest, for the member's own day) is asked before each send — a failed read the member's, counted, never mailed blind — and written the moment the email went (Jeff, 26 Nov: "A"). pipeline-alerts' overdue and renewal scans since §0.311: each failed read said, each org's renewals on their own — the ledger the record (the overdue row before the rules; the renewal email and post before theirs), save what its row did not record and what the retry's own ledger read cannot find (rule 6; OPEN_ITEMS §4.5, left by §0.311 (a)). **The alert job's 500 is retried by no one since §0.348**: it runs in a background function, which answers no one, under a lease that refuses a replay. Its retry is its next pass, 15 minutes on (four an hour), which sends only what the ledger has not recorded; a ledger row that failed to write is counted and said (§18b178 rules 9-10). Not yet held: a failed read of an org's Slack settings, answered as not connected (left by §0.292 (d)).
5. **A screen that cannot read who it is for says so**: the app's profile load is asked once more, then said (`readMyProfile`) — by the banner and what waits for it since §0.296, "could not be read again" when this org's profile is held (§18b139 rule 10).
6. **A dedupe is the one read whose failure is an answer, by Jeff's choice** (§0.293, 23 Nov: "Send alert again"): an alert or a reminder not known to have gone goes again, the org's rules with it (pipeline-alerts.mjs `wasRecentlyAlerted`, task-reminders.mjs `wasReminderSent`; held by tests/own-key.test.mjs) — never skipped on a failed read, and no other read takes this shape without his word.

THE GUARD: tests/failed-reads.test.mjs (every function as every role, the caller's read rejected; each other read rejected alone); tests/integration/failed-reads.itest.mjs.

## 18b222. A Press That Changes Nothing Here Asks The Latest List; A Member Is On One Team; A Territory's Figures Are Counted, Never Stored (hard rule)

**Origin (§0.408, 22 Dec 2026; the batch plan's step 61; Q54 "A").** The team and territory lists' writers each decided from the tab's own copy, by app id alone, and two columns drew numbers nothing counts.

1. **"Already so" is asked of the latest list, never of this tab's copy** (`listToSend`; `addToSettingsList`'s second try). A copy that needs a change is sent with its token, as before; one that needs none proves nothing. Unread is said, and what would follow the list does not go on. An unchanged list is never sent to provoke a refusal: it mints a token and makes every other tab stale.
2. **A list entry gone is not an entry already right**: a team the latest list lacks answers `missing`, and is said with the member's name.
3. **A member is on one team's list** (`joinedOnce`, `teamsWithMemberOn`): the members whose rows a save moves are the members it takes off every other list, in the same write. By either id off, by app id on (§18b112 rule 5). One person may head two teams.
4. **Whoever no listed team holds is under Unassigned, said why**: a deleted team, a team that does not list them, an invitation. A member is never nowhere.
5. **A figure per territory is counted when the page draws** (`territoryFigures`), by the rule Reports' coverage reads (`dealTerritories`: the deal's own territory, else each its owner stands in; a deal nobody owns, none). Unread, it is a dash and the load's words, never 0.
6. **A profile names one territory; a list may hold a member of two** (§18b179): a save writes the profile only of one added there or whose profile names no territory that lists them, and clears it only where it names this one or none of the list.
7. **A window that stays open after a member's refusal carries what it has written**: the next Save compares with the entry as it opened and as every landed save of the window left it (`landed`, `moved`), never with the opening alone; a member whose row's last answer proved nothing is sent again whatever this copy says (`unsure`) — a member stayed on the name or the team between.
8. **A sentence that joins two lists is said only of two read together**: "their team does not list them" comes from the roster and the teams list, so the page reads both before it says it, reads both again once the list's token has moved, drops an answer its own save has passed, and says a read that failed; "None" waits for it. A stale refusal takes the list alone, and Assign then undid another tab's move.
9. **A rename or a Delete reaches whoever its list holds, whatever name their copy has** (`heldByTerritory`), but never one whose profile names another entry of the list, or whom another lists too.
10. **An import edits the stored list in place**: exact spelling first, then any case; a row two entries fit is refused by its number; a blank cell keeps the stored value (§18b106 rule 8).

THE GUARD: tests/member-page.test.mjs (UP18-UP31, TP1-TP9), tests/team-membership.test.mjs C1-C4, tests/settings-saves.test.mjs S3 and S7, tests/report-scope.test.mjs.

## 18b221. A Page About One Member Reads Them Again, Asks Before It Drops What Was Typed, And Their Email Is Clerk's (hard rule)

**Origin (§0.407, 22 Dec 2026; the batch plan's step 60; Q52, Q53).** The member's page was filed twice as telling no leave guard, showed the roster of the sign-in, and drew two cards from keys nothing sets.

1. **A page inside a Settings panel has ways out of its own**: its crumbs ask through `askLeave` as the nav does (§18b63 rule 4). An answer landing after the page closed asks nothing and closes nothing (`here`).
2. **A save the guard ran says what happened to it**: a part that landed throws `partial`; the dialog never says "did not go through" over it, nor "still here", nor "not saved", with nothing left to save; it never says to reload, which would lose what the page still owes.
3. **A pick the server refused goes back**, and the list it came from is read again before it is offered again.
4. **An answer that proved nothing still owes what follows the write** (§18b134): a team saved without an answer keeps its list move owed, so the next press finishes it; until the row is read again the pick on screen is sent whatever the page holds.
5. **A joined member's email is the address Clerk signs them in with** (Q52 A): the row follows Clerk's primary, asked at the write; nobody types it, the member included. Only a verified address is ever taken as a person's when Clerk names no primary.
6. **A figure on a second screen is the first screen's rule**, its colour too: `quarterFigures` over `quarterAttainment`, `paceTone` for the Sales Manager and the Teams page.
7. **A table made of one grid a row names its columns once**, and the one that gives way is `minmax(0, 1fr)`: a bare `1fr` grows to its words, and that row leaves the header. The older tables of this shape are filed (OPEN_ITEMS "Left by §0.407").

THE GUARD: tests/member-page.test.mjs (UP1-UP18), tests/profile-panel.test.mjs, tests/member-field-writes.test.mjs MF14-MF15, tests/first-sign-in.test.mjs.

## 18b220. A Member's Save Writes What It Changes, At The Write; An Address Is One Member's (hard rule)

**Origin (§0.406, 22 Dec 2026; the batch plan's step 59; Q7, Q10, Q48-Q51).** §18b95 and §18b96 kept the login link, the access and the quota out of a stale save's reach one key at a time; every other key was still written back as read.

1. **A save of a member writes the difference and nothing else**: `memberSet(held, clean)`, both sides by `sanitize`; the profile's keys through `profileWith`, merged in the UPDATE itself. A new write of `users.profile` that is not a create uses `profileWith`, never a profile read earlier. Nothing changed: nothing written, no audit row.
2. **Fields that are one value are written together** (`ONE_VALUE`: the name with First and Last, a team with its id, a manager with their id), so two saves at once never store half of each.
3. **What is the member's own is changed by their own save alone** (`OWN_KEYS`); another's save keeps it on the merged row, never by dropping the key from the body.
4. **An address is asked when a write names it anew** — of the org's members in any case, and of its completed erasures (`addressRefusal`, _memberAddress.mjs). One the row holds is never asked again, its capitals aside.
5. **Members are found by address through `membersAt` alone**: the unique index reads capitals apart, the rule does not.
6. **A refused sign-in says why with a code** (`deactivated`, `addressTaken`, `erased`), its words kept with the organization they were said for. A sign-in is judged at the person's primary address, or at another they have verified that an invitation went to (`clerkAddressesOf`) — never the first Clerk lists — and links the row as it was decided on: a role or a Deactivate saved meanwhile stands.
7. **A row of a batch that failed says whether it may have happened** (`maybeSent`), and a screen that finds no mark reads it as maybe.
8. **An invitation is accepted by its person's first load alone**: the Clerk sync leaves an open invitation as it is (linked there it stayed off, and its person was refused as turned off before that load could run).
9. **A save's many audit rows go ten at a time**: a destination is read again before each later round; a row it asked to have later (429) goes again after a second; one round counts one failure at most once the endpoint has answered.
10. **A removal takes the member out of what names them in its own transaction**: the teams' and territories' lists, and who reported to them.

THE GUARD: tests/member-field-writes.test.mjs (MF1-MF13), tests/first-sign-in.test.mjs, tests/audit-stream-send.test.mjs; tests/integration/member-field-writes.itest.mjs.

## 18b219. What Interrupts A Member Is Theirs (hard rule)

**Origin (§0.405, 22 Dec 2026; the batch plan's step 58; Q44-Q47).** §18b93 closed this for the task popups; the badges and the bell's deals had not been asked.

1. **A number on a tab counts the member's own and the open pool**, by owner id in the org — an Admin's too; under the Viewing slice, the rep's.
2. **An entry in the bell opens what it names**, and is not made for a member who would do nothing about it.
3. **What a member dismissed or read is kept by member and org** (src/utils/alertMemory.js) and named with what would make it news again — a task's id with its due date. It is neither read nor written before the profile is known, or the first draw writes nothing over it.
4. **A popup's words are of a height the screen has**: long ones scroll in their box, or Dismiss leaves a phone, which has no Escape.

THE GUARD: tests/bell-badges.test.mjs, tests/task-alerts.test.mjs; tests/log-fields.test.mjs reads the two popups' tasks too.

## 18b218. A Menu Is AnchoredMenu (hard rule)

**Origin (§0.404, 22 Dec 2026; the batch plan's step 57).** §16's menu rule was written out by hand at about eighteen sites, and each had missed a different part of it.

1. **A menu that hangs from a button is `<AnchoredMenu anchor={element} onClose={…}>`** (src/components/ui/AnchoredMenu.jsx), `align="right"` for a row's ⋯. It holds the portal, the place, the Escape, and the closes; a caller gives its width and what is in it.
2. **The caller keeps the button it was opened from, and a second press puts that back to null** — the menu lets a press on its own button through, so the button alone decides.
3. **Its height is measured, never guessed.**
4. **A small centred dialog is HouseDialog** (src/components/ui/HouseDialog.jsx): it clips, and what it holds scrolls inside it.

THE GUARD: tests/anchored-menus.test.mjs — it fails on a hand-placed menu it does not name.

## 18b217. What Is On Top Is What Is Asked (hard rule)

**Origin (§0.403, 22 Dec 2026; the batch plan's step 57; Q43).**

1. **A band, not a counter**: the windows' z is their place in the list of the open ones, from 10000; nothing climbs, and what must stand over every window has a z above the band.
2. **A window's own refusal is drawn inside it**, never as a layer of its own that has to win a z.
3. **A shortcut asks what is over the page before it acts**, and a key held with Ctrl, Cmd or Alt is the browser's.
4. **A crash's notice stands beside the layers, not in their place** — or what they hold takes the Escape unseen.
5. **A confirm says what can be undone, and only that.** "Cannot be undone" where there is no Undo; the words are held against the Undo in the code (UK5).

THE GUARD: tests/behind-dialogs.test.mjs, tests/window-closes.test.mjs, tests/escape-order.test.mjs.

## 18b216. The Tab Drawn (hard rule)

**Origin (§0.402, 22 Dec 2026; the batch plan's step 56).** Four effects moved a member off a tab after it had been drawn, each for its own tab, and two tabs had none.

1. **Which tabs a member has is one rule** (`tabOpenTo`, src/utils/tabRule.js): the header, the phone's bar, the tab drawn and a refused press all answer by it, held to each other for every role and switch.
2. **The tab drawn is worked out in the render, never put right by an effect after it.** `activeTab` is the answer, `askedTab` the state; an effect that writes it back does so only over the tab its render was asked for (`now => now === askedTab ? … : now`), or it undoes a link's move in the same commit.
3. **A press that cannot be met is refused where it is pressed, before anything closes**: before the leave guard, before a window that holds typed work.
4. **Nothing is drawn from a default role or default switches** — a nav is empty until both were read.

THE GUARD: tests/tab-rule.test.mjs.

## 18b215. A Form Is What Was Typed Over What Is Stored (hard rule)

**Origin (§0.401, 22 Dec 2026; the batch plan's step 56).** The profile panel's form was a copy, filled in two places; one of them forgot a key, and each read of the profile wrote over the typing.

1. **Keep only what was typed; draw the row under it** (`profileShown`), so there is no copy to fill, to forget a key in, or to go stale.
2. **Send only what was typed** (`profileSaveOf`), with the fields that make sense only together sent together; after a save, drop what landed as sent and keep what was typed since.
3. **A save the member did not make says nothing to them**, and is asked once, never at every press.
4. **A close keeps only what WENT OUT and is not known to have landed** (`keptOnClose(typed, unproven)`) — never "typed, and the row holds the same": a field typed back to what was stored looks alike, and stands over a later change.
5. **Two saves of one row go one after the other** (`takeTurn`, AppHeader.jsx) where the server reads the row, merges and writes it whole: at once, the later write puts the other's fields back, both answered 200.

THE GUARD: tests/profile-panel.test.mjs.

## 18b214. A Load That Is Slow, Refused For Good, Or Another Member's (hard rule)

**Origin (§0.400, 22 Dec 2026; the batch plan's step 56).**

1. **An endpoint that refuses by `verifyAuth` hands on its `code`**, or the screen cannot tell "access turned off" from "sign in again". tests/app-shell.test.mjs AS2 names the list endpoints.
2. **A wait has a limit after which it says so** (`LOAD_WAIT_MS`, `sayIfSlow`): "not answered yet", with Try again — never "failed", which was not seen; an answer that comes later still counts.
3. **Another member is another app** (PerMember.jsx): their sign-in remounts everything, so no hook has to remember to empty itself.
4. **What is shown once is given its place before it is asked for**: the window opens at the press and waits, so no move in between can lose it.

THE GUARD: tests/app-shell.test.mjs, tests/list-loads.test.mjs.

## 18b213. The Keys Of A Typed List (hard rule)

**Origin (§0.399, 22 Dec 2026; the batch plan's step 52).** Enter over an open list saved the form around it, and Escape shut the panel the list was in.

1. **A list a member types into takes its keys from one hook** (`useListKeys`): `onKey` and the `combobox` words written out on the input, `list` on the box that scrolls, `row(key)` on every row that can be picked. A row not for the keys (the account picker's Create) has no `row()`.
2. **`open` is true only while the list is DRAWN** — never "asked for": a list no one can see swallows the Enter and the Escape. A flag a detail tab or a move can leave standing is cleared by an effect on that tab, not by each press that opens it.
3. **A list drawn inside its host names that host** (`host`, its place in ESCAPE_ORDER; `onTop` for a draggable window): its Escape comes just before the host's, and never while something is drawn over the host. 'tabPopover' is for a popover portaled out to the page — a list in a window is not one.
4. **A pick clears the row chosen**, and so does other text: Enter never picks a row the member did not just choose.

THE GUARD: tests/list-keys.test.mjs.

## 18b212. The Lists A Member Types Into (hard rule)

**Origin (§0.398, 22 Dec 2026; the batch plan's step 52).** The matcher's rule (src/utils/searchMatch.js) held for the lists that cut; the lists that never cut drew a book of business on one letter.

1. **Every list filtered by typed text asks the matcher** — `matchSearch` where it cuts, `rankMatches` where the list is the view itself (a drawer, a catalogue) — or is named in G3 (tests/search-match.test.mjs) with its reason. A tab's own table search stays the table's.
2. **A cut is counted where it is made**: "N more — keep typing", or "N more like it, not shown" where nothing is typed to narrow it.
3. **In a list of ticks a ticked row is never cut away** (`keep`), and one ticked since the list opened stays while it is open, unticked too (`useTicked`): a row that leaves under the pointer is pressed as another.
4. **A foot kept in view is one box** (`position: 'sticky', bottom: 0`): two sticky feet draw over each other.
5. **A warning that lists records opens the one pressed**, each by a button naming it; never one button for the first.
6. **A new unit test file goes in SUITES** (scripts/mutate-import.mjs) in the batch that adds it, or the harness calls what only it catches a survivor; tests/mutate-scope.test.mjs holds it.

THE GUARD: tests/typed-lists.test.mjs, tests/search-match.test.mjs.

## 18b211. The Task And Activity Panels, And Quick Log (hard rule)

**Origin (§0.397, 22 Dec 2026; the batch plan's step 51; Jeff, 15 Dec, Q9 A: send only what changed).** The panels' half of §18b210.

1. **An edit sends the fields that no longer hold what the panel opened with** (`untouchedTaskFields`, `untouchedActivityFields`, src/utils/taskForm.js, over leaveOut.js's `untouchedKeys`), and again those that went out on an answer that proved nothing — the rule of §18b193 and §18b195.
2. **The Status, the completed flag and the day are one**: all sent or none, judged from the task as opened (`taskSaveOf`), never from the list's copy of now.
3. **A record gone from the member's list is said and never sent**: a PUT with no row to edit is no create.
4. **Notes logged for a task name everyone on it** (`logContactIds`); a contact is drawn by their name now, a chip's stored name only where the list lacks them (`chipLabel`, `contactsNamed`).
5. **A contact typed and not picked is the one contact of that text or a refusal**, on every panel that logs or edits (`contactTyped`). **Quick log sends what its panel shows** (src/utils/quickLog.js): notes, the contact typed as the one record of the name or a refusal, a held deal drawn as itself; every control held while a log is out; its draft is its own — no other save touches it.
6. **A done task stands on the day it was done** (`doneWhen`, src/utils/taskStatus.js), at the clock of its last save only on that same day; a move of its date (Snooze) sends the date alone.

THE GUARD: tests/log-rails.test.mjs.

## 18b210. A Task's And An Activity's Save (hard rule)

**Origin (§0.396, 22 Dec 2026; the batch plan's step 51).** Both PUTs were upserts of the whole row as read, so whatever another member saved between the read and the write was put back.

1. **The PUT is an `update` of the one row** — id, org, and `ownerWriteFilter` in its WHERE — **setting the keys the body names and what was decided of them** (links, owner). A row gone since is a 404, never made again.
2. **A pair is named together**: an activity's `contactIds` and `contactId` are written both or neither. Who logged it is never written.
3. **What runs once is claimed in the write's batch**: `completed = false` and no `completed_date`, read off the rows the claim returned, never off the row read before it.
4. **The day a task was done is that claim's memory.** A blank one in a body never empties it; a completion that names none is given the server's day.
5. **A delete's Undo puts back what only the server wrote** (an email's envelope) — on `restore: true` alone — and the screen takes the row answered, only over the very copy the Undo put back.
6. **A blank list is an empty list; a blank Status is `statusOf` the row.**

THE GUARD: tests/log-writes.test.mjs, tests/integration/log-races.itest.mjs.

## 18b209. Two Writes Of The Account Tree (hard rule)

**Origin (§0.395, 22 Dec 2026; the batch plan's step 50).** Each write that places an account decided on the tree as read, and two at once could together break the parent rule.

1. **A write that places an account, or removes one, opens its batch with `treeLock(orgId)`** (_links.mjs) — before a name's lock and any row's claim, so two of them queue and never deadlock.
2. **One that decided on the tree asks the tree again in that batch**: `placeStill(orgId, placeRests(tree, …))` for a move, a restore, a create under a parent and an import; the two records' own parent and tier for a merge. It aborts by 1/0 (`batchLost` reads that, a conflict and a deadlock alike).
3. **A lost race is judged again once, on the rows as they stand** (`event.placeAgain`): the member gets the real refusal, or the save lands; a second loss is a 409 `stale` in words. Never a 500, never a loop.
4. **A PUT writes the keys its body names and what was decided of them**, never the rest of the row as read (rule of §18b125, now the accounts and contacts PUTs too).
5. **A delete asks for an open deal by id in its own batch, after the claim that holds the row** (`noOpenDealOn`, `noOpenDealNaming`, _openDeals.mjs), the stage rule `isOpenDeal`'s; and that claim holds the row's stamp as read (`stampStill`), since a merge hands over deals that name it with no id.
6. **An account merged away holds no deal by its name**, in either direction (`sitesMade`); a deal taken up is named in the write's own SQL (`nameNow`), never from the read.
7. **A bulk Overwrite's cells a row does not name stand as stored**: `stands: cellsStanding(rows, …)` on accounts and contacts, the owner's name and id together (deals: `standing`, _stage.mjs).

THE GUARD: tests/tree-races.test.mjs, tests/integration/tree-races.itest.mjs.

## 18b208. A Merge And The Invoices (hard rule)

**Origin (§0.394, 22 Dec 2026; Jeff, 15 Dec, Q38 A).** An account merge left the merged-away account's draft invoices on it.

1. **A merge moves a draft invoice and no other** (`isDraft`, merge.mjs): the move's own WHERE asks it, and so does the Undo's, so one sent in between stays on the account it was sent under.
2. **What a merge leaves on purpose it counts, and says**: `invoicesLeft` in the answer, `invoicesLeftWords` (src/utils/mergeUndo.js) in the audit row and the toast.
3. **A new table with an account's id on it** is moved by the merge, or left by a rule of its own with words that say so: `idTargets`, the update beside it, `nothingLeft` and `TABLE_BY_NAME` go together.

THE GUARD: tests/merge-owner.test.mjs MO15.

## 18b207. A Stored File And The Links On It (hard rule)

**Origin (§0.393, 22 Dec 2026).** A file was served as the type a request had named, and a link was drawn by the name its record had when it was linked.

1. **A stored file's type is its own ending's** (`fileExt` and `typeOf`, documents.mjs), never a request's, and every signed link out names it (`ResponseContentType`): the signature of an upload covers no content type, so what R2 stored it under proves nothing. A document's `ext` is its current file's.
2. **Where a file is kept is the server's own.** A row goes out through `shown`; only the upload's own answer carries `storageKey`. A file is asked for by its document's id and version.
3. **A document's link names no record to a role that reads none of the CRM** (`linkShown`, `crmReadScope`): a Technician's says its kind and `withheld`. Everyone else keeps the stored name, as guide §18b91 rule 4 has it.
4. **A screen draws a link through `useShownLinks`** (src/utils/documentLinks.js), never `l.name`: the record's name now, a merged-away one as the record it was merged into. No merge moves a link; its × takes off every link the chip stands for (`ids`).
5. **What may have landed is read again one row at a time.** An answer that lays a whole list over the screen's drops what was made while it was out.

THE GUARD: tests/document-files.test.mjs.

## 18b206. A Dispatch Form's Edit Sends Its Changes (hard rule)

**Origin (§0.392, 22 Dec 2026).** The customer form sent every field it had opened with, and put a merged account's link back after the merge was undone.

1. **An edit of a record copied into a form sends the fields that differ from the copy it opened with** (`techChanges` for Dispatch's technicians and customers, `jobChanges` for its jobs, `untouchedKeys` for the CRM rails). `opened` is set wherever the draft is: opened, taken over from an earlier create, saved.
2. **The fields of a save of unknown end go again** (`unsure`), until an answer proves what is stored or the form is opened afresh.
3. The screen's own copy after a landed save with no readable answer is the whole form, never the changes alone.

THE GUARD: tests/create-resend.test.mjs V6 and V12 (the form's own code, run).

## 18b205. A Merge Keeps An Owner By Id, Writes Only The Rows It Logged; A Contact's Name Is Carried To Their Deals (hard rule)

**Origin (§0.391, 21 Dec 2026 — the batch plan's step 47 part 2).** A merge read its owner off a name, moved rows it never logged, and a renamed contact kept the old name on every deal.

1. **The kept record's owner is one of the two records' pair** — the name it stores and its owner id, together (`ownerPairOf`) — chosen by the id sent, never by the name where an id was sent. An id neither record holds is refused. The log's `resolvedFields` holds both, and the Undo puts both back or keeps both.
2. **A question whose two answers read alike is no question**: two members of one name are told apart (`memberLabels`; else "(1 of 2)").
3. **An account merge's updates name the ids it logged** and the account they were read on; its batch asks last that nothing of the org is left on the record merged away (1 / 0 → the 409). A new table holding an account id joins the moves, that question and the tests.
4. **A write of a contact's name or title ends in `renameOnDeals`** — the before and after rows, after the save landed; a failure there never fails the save. A new endpoint that writes a contact's name calls it.
5. **Text the app rewrites is never proof that a person changed something**: a deal's `contacts` text follows its contacts' names, so an Undo — or any "is it still as I left it" — compares the ids, and builds the text again (`dealParted`). The first build compared both, and one retitled colleague kept a deal on the wrong contact.
6. **A write over what was read says which rows it missed**, and those are read again: a miss left alone kept the old name for good, since the next save finds nothing changed.

THE GUARD: tests/merge-owner.test.mjs MO1-MO14; tests/contact-merge.test.mjs CM11, CM15-CM17; tests/integration/merge-undo.itest.mjs I33-I37 (real rows, two orgs, the races).

## 18b204. A Contact Merge Moves Every Column That Names The Contact, Together, Over What It Read (hard rule)

**Origin (§0.390, 21 Dec 2026 — the batch plan's step 47).** A contact merge moved a row's one contact id and left the lists and the text beside it; it wrote deals and org charts over whatever stood.

1. **A row's people are one thing**: the columns that name them (an activity's `contactIds` and `contactId`; a task's `contacts` and `contactId`; a deal's `contactIds` and `contacts`) are worked out together by one pure rule each (mergeLinks.js) and written in one statement. A new column naming a contact joins its rule, `namesContact` and the tests.
2. **Written over what was read, logged as `pair`** — `{ id, old, new }`, every column in each — and undone while every column still holds `new`; else all are kept and the row counted once. A list compares by its JSON, none and a JSON null alike (`asLogged`).
3. **The batch asks last that nothing of the org still names the record merged away** (1 / 0 → the claim's 409). A row linked in between is never left behind and never moved unlogged. What the question matches, the rule must move: a shape one reads and the other does not is a merge refused for good.
4. **Old logs stand**: the `id`, `jsonbArray` and `jsonbObjArray` branches of the Undo stay. Code before this batch does not know `pair`: rolled back, it would undo such a merge without its people.
5. **A deal's text is written by `applyPeopleOp` alone**; its `named` operation is the server's — `peopleOpOf` refuses it from a request — and adds nobody.
6. **A screen that reads whom a row names reads `logContactIds`**, never `contactId` alone, and shows a merged-away one through `keptRecord`.

THE GUARD: tests/contact-merge.test.mjs CM1-CM14, CM5b; tests/integration/merge-undo.itest.mjs I30-I32 (real rows, two orgs, the races); tests/hook-deps.test.mjs.

## 18b203. A Merged-Away Record Is Never Saved Over, And An Undo Puts Back What Was There (hard rule)

**Origin (§0.389, 21 Dec 2026 — the batch plan's step 46; OPEN_ITEMS §4.8 "Found in §0.282" (a), (b); §4.2's re-tiered parent).** A stale tab's save landed on a record merged away, which no list shows; an Undo put a merged-away record back live; an Undo put a business unit under a business unit.

1. **A PUT of a merged-away account or contact is refused** while its survivor stands in the org: 409 `merged`, nothing written, the survivor named only to a caller who may read it (`mergedPutRefusal`, `survivorSeenBy`, _mergedDelete.mjs). The one PUT let through is an Admin's marked restore naming a parent — a delete's Undo putting a lifted sub-account back.
2. **The check is held in the write**: `notMerged` in the contact's UPDATE, in the account's claim (every role's), and in a bulk write through bulkUpsert's `only`. A check by a read alone loses to a merge that lands after it.
3. **A bulk write says which rows it left out for a merge** (`merged`), apart from `forbidden`, only for rows the caller may save; one the write itself skipped is read again to say which it was (`mergedApart`). The screen reads its list again when it hears either.
4. **A restore's merge mark is the answer's, and the server proves it**: the client re-sends the mark the DELETE answered, the survivor posted first; the server writes it only while merge_log and the survivor bear it out in this org, in the insert's own SQL. A mark that is not borne out is not written: live, never hidden with nothing to lead to it.
5. **A restore under a parent re-tiered since is refused only when the tier changed**: the DELETE answers the parent's tier; an unchanged legacy shape (UKG's 13) goes back as stored. Within one press, a parent the press itself lifted is no change.
6. **A single PUT is an UPDATE by id and org** (contacts, since this batch; products and quotes before): an upsert re-creates what was deleted while it was out.

THE GUARD: tests/merged-puts.test.mjs MP1-MP17; tests/stale-deletes.test.mjs (the screen's Undo); tests/integration/merged-delete.itest.mjs (the races, the Undo and the merge still undone, two orgs); tests/integration/owner-race.itest.mjs (a contact deleted since).

## 18b202. A New Lead Goes Where The Org's Lead Routing Says (hard rule)

**Origin (§0.388, 21 Dec 2026 — asked at the browser check of 21 Dec, step 6: two leads Jeff made went to the round-robin's members and left his Mine list; Jeff: "Is there a selection in setrtings for auto assign round robin or manually assign new leads … If not, lets add it"; Jeff, 21 Dec: "All three", "Features → Lead routing", "The lead window only", "Admins only").** The lead window sent an Admin's or a Manager's new lead to the round-robin's next member unless the window picked one, and no setting chose otherwise.

1. **One setting of the org's, `settings.leadRouting`**, read only through src/utils/leadRouting.js (`leadRoutingModeOf`, `cleanLeadRouting`): `roundRobin`, `me` or `unassigned`. None saved, or a value off the list, is `roundRobin` — as every lead window ran before.
2. **The server keeps it the settings way**: the GET answers it as it runs; a PUT naming a value off the list is a 400 in words (`leadRoutingRefused`, `field: 'leadRouting'`), nothing written; written only when named, with its revision token (`REV_KEYS`); an Admin's alone, as every settings save.
3. **A lead window's owner is `routedOwnerOf`'s**: the window's own pick first ("Reassign manually" by id; "Leave unassigned"), then the setting — the round-robin's member, the maker by app id (`myIdHere`; none here — the pool, said), or the pool. Sent by id (`ownerId`); the pool as the blank `assignedTo` and no owner. Drawn tagged Auto, You, Lead routing or Manual, its words by `routedOwnerWords`, naming the setting as an Admin's.
4. **It reaches the lead window alone**: a Sales Rep's new lead is hers whatever it says (the server's rule); the web form's leads land unassigned; the lead import keeps its own rule (an Admin's or a Manager's blank row the pool, a Sales Rep's hers).
5. **Features draws it as a choice, not a switch**: three radio buttons (`LeadRoutingRow`, module scope), the stored one marked, sent with the panel's Save and its tokens, held while a save is out; the flags' count leaves it out (`TOGGLE_DEFS`).

THE GUARD: tests/lead-routing.test.mjs LR1 (the rule), LR2 (the endpoint through the real handler: the GET, a refusal in words and nothing written, a save of another key writing none, a Manager's and a Sales Rep's 403), LR3-LR4 (the lead window mounted: each setting's owner shown and sent, the window's pick over it, Reset, no member row here, a Sales Rep's lead), LR5 (Features mounted: live, the three, the stored one, a choice saved with the panel, the filters, held while out); tests/settings-saves.test.mjs S10, tests/settings-links.test.mjs S12, tests/settings-revs.test.mjs, tests/row-matrix.test.mjs.

## 18b201. Every Pipeline Is One Press Away On The Pipeline Tab (hard rule)

**Origin (§0.387, 21 Dec 2026 — found at the browser check of 21 Dec, step 4: Jeff made a pipeline and a deal in it and found "no place visible to select a pipeline" — "I have no way to navigate to that pipeline and see the deals under it"; Jeff, 21 Dec: "A row of pipeline chips", "Add a Show button").** The board shows one pipeline. The only way to another was the Filter panel's Pipeline box, and nothing on the tab said there was one; a deal saved into another pipeline was said by the one-slot toast for 5 seconds, with no way there — Jeff did not see it.

1. **While the org has two or more pipelines the Pipeline tab draws a row of them** above Smart views (`pipelineChipsOf`, src/utils/pipelines.js): one chip per pipeline in the org's order, the one shown marked by its id, a press on another showing it (`setActivePipelineId`) — the one shown does nothing. With one pipeline, no row.
2. **A chip counts what pressing it shows**: the open deals of that pipeline (a deal naming a pipeline the org lacks counts in the default, as the board draws it) under Mine / All, the Viewing slice, the filters and the smart view as they stand — one scope (`scopedTo`) and one filter chain (`filtersKeep`) for the board and the chips, never a copy.
3. **A deal saved into a pipeline the board is not showing is a press notice** (`elsewhereNoticeOf`, `withElsewhere`, src/utils/pressNotice.js): "“Name” is in the X pipeline." with **Show X**, kept until its ✕ or its Show — never the one-slot toast and never a timer; beside what stands, a refusal too; a later notice of the same deal replaces its earlier one. Its callers answer in the org they asked in (useOpportunities.js, `stillOrg`), and the notices are the org's (`useOrgBoundState`).
4. **Show goes by the pipeline's id** through the guarded tab switch (`pressShow`: `setActiveTab('pipeline', { pipeline })`, `pendingMoveOf` / `arrivalOf`) — the pipeline set only as the move is taken, never on Stay here or in an org since left; the notice dropped once taken. A pipeline gone since is said ("That pipeline is no longer here."), nothing to press; a renamed one shows its name now.

THE GUARD: tests/pipelines.test.mjs PC1 (the chips by value), PC2 (the notice, one per deal, its id; Show by id, the guard holding it, a pipeline gone; the notice as drawn), the saidElsewhere RUN (beside what stands, no timer); tests/pipeline-views.test.mjs PV20 (the row mounted: counts under the slice, a filter and a smart view; the marked chip; a press; one pipeline no row); tests/viewing-slice.test.mjs VS9 (the move's pipeline through the leave guard and an org switch).

## 18b200. A Move To Closed Won Asks Why It Was Won (hard rule)

**Origin (§0.386, 21 Dec 2026 — found at the browser check of 21 Dec, step 1: Jeff closed a deal won and "it never asked me for a reason won. It only popped up the spiff claim process"; Jeff, 21 Dec: "Yes, ask for a reason", "Cancel puts it back", "These eight", "Reason only", "Ask and offer SPIFF").** A deal could hold why it was won since §0.372, but only the deal window asked, by a select drawn when Won was pressed and none while the org's list was empty; a card dropped on Closed Won asked nothing.

1. **Every move into Closed Won a member makes on a screen asks first** — the deal window's save that moves into it (`movesIntoWon`, src/utils/closeReasons.js: a new deal saved won, or Won pressed on a deal not stored won) and a drop on the board's Closed Won column. One dialog (WonReasonModal.jsx) asked through one asker (App.jsx `askWonReason`), one question at a time; it saves nothing of its own.
2. **Its answers**: a reason, sent in the same request as the move; Skip (`''`), the move with no reason — and never a blank over a reason an earlier press of unknown end may have stored; Cancel (`null`, × and Escape too), nothing moved — the window open with everything typed, the card in its column. An org switch answers Cancel; an answer after one sends nothing.
3. **The reasons are the org's "Reasons won"**, else the app's own eight while that list is empty (`wonReasonsOf`, `DEFAULT_WON_REASONS`); Settings names the eight while it is.
4. **While it asks, the window under it is the dialog's** — inert, its saves refused, its close held — and the dialog takes the focus once placed: a window drawn hidden takes none. A board drop's answer takes the drop again from the deal as it stands then.
5. **The SPIFF claim comes after the win lands**, a new deal's too (useOpportunities.js's create, `onDealWon`).
6. **On a phone a window opened over another stands one step above it** (`windowZ`, useDraggable.js), its click catcher over the window under it; one step, never more.

Left: OPEN_ITEMS "Left by §0.386" — a file's, an automation's and the API's wins ask nothing.

THE GUARD: tests/deal-window.test.mjs DW7, DW9, DW21-DW27 (the window's ask, Skip, Cancel, the org switch, the window held, App's asker run, the dialog answered once and focused as drawn, the phone's order); tests/refusal-sweep.test.mjs (the board's drop: asked first; Cancel, Skip and a reason; a deal gone or won since; an org switch; the deal as it stands sent); tests/lead-convert.test.mjs (a new deal saved won offered the claim); tests/escape-order.test.mjs, tests/window-closes.test.mjs, tests/org-switch-reset.test.mjs, tests/activity-view.test.mjs (its layer, its close, its reset, the page held under it).

## 18b199. "All Open" Draws This Quarter's Wins on the Board (hard rule)

**Origin (§0.385, 20 Dec 2026 — found at the grouped browser check, 20 Dec: two deals dragged to Closed Won in Jeff's Chrome were saved, the SPIFF prompt came up, and the column showed neither and totalled $0; Jeff, 20 Dec: "This quarter's wins").** The Pipeline tab's default view — "All open stages", no smart view — took every closed deal off the list the views draw (PipelineTab.jsx, since April 2026). The Kanban board draws a Closed Won column whatever the filter, so that column always read 0 and $0, and a deal dragged onto it was saved and vanished. Only a smart view ("Recently touched") or a Stage filter naming Closed Won showed a win.

1. **On the desktop board, "All open" is the open deals and this fiscal quarter's wins** (`inAllOpen(deal, { board, quarter })`, src/utils/pipelineViews.js): a win counts where `wonThisQuarter` reads it — stage Closed Won and its close day (`closeDayOf`: the won date, else the day it moved, else its forecast close) inside `currentQuarter(fiscalStartOf(settings.fiscalYearStart))` — the rule Sales Manager, Home's quota card and Reports read; never every win ever, never the calendar's quarter. An old saved view's `__allOpen__` is the same rule.
2. **Every other view keeps the open deals alone**: `board` is `pipelineView === 'kanban' && !isMobile` — the List, the Funnel, the Forecast and a phone's cards draw no win under "All open"; their header and "Showing N of M" are as they were.
3. **The header says the open deals, none too** (`openKept`): under "All open" the open part stands beside the wins — "0 open deals · $0K total pipeline · 1 won deal · $3K won" — never left out because a win was drawn; weighted and commit stay the open deals'. A Stage filter asking for Closed Won alone still says its wins alone.
4. **A closed card is neither stale nor overdue** (KanbanView.jsx `open`, by `standsOpen`): its day count and its past close date are drawn muted, as the Stalled chip counts no closed deal.
5. **A drop dates the win as the server does**: the board's copy of a deal dropped on Closed Won takes today's won date, one moved out of it none (opportunities.mjs's move); the request still names the stage and its day alone — the server stamps the date. So a card dropped on Closed Won stays in the column at once.

Left: OPEN_ITEMS "Left by §0.385".

THE GUARD: tests/pipeline-views.test.mjs PV17 (the rule: the quarter's first and last day, the day before, the moved day, no quarter handed in, the board alone), PV18 (the board mounted: the column holds this quarter's win and totals it, the open figures as before; the List, Funnel, Forecast — "Showing 3 of 3" — and a phone the open deals alone; an old saved view; the org's fiscal start decides the quarter), PV19 (the open part with no open deal, a saved "All open stages" too; a won card's marks muted, an open one's red; a Stage filter of Closed Won alone); tests/touch-drag.test.mjs TD9 (a drop onto Closed Won dated today, one out of it none, an open move as it was; the request names no won date); tests/list-view-closed.test.mjs and tests/deal-account.test.mjs H4 (the lines).

## 18b198. An Account Move Answers Only What Its Caller May Read (hard rule)

**Origin (§0.384, 20 Dec 2026 — the batch plan's step 46 part 2, its move-answer item: OPEN_ITEMS §4.6 "Left by §0.298" (d); Jeff, 20 Dec: "Keep fixing items that you can").** The accounts single PUT that moves an account under a new parent answers the screen two lists — `retiered`, every account below it whose tier the move changed, and `liftedDeals`, every deal moved up off an account the move made a site. It answered both whole, whoever owned them: a Sales Rep moving her own account was handed the new tier of a colleague's unit under it and the account and site of a colleague's deal — rows her own GETs never show her. The writes themselves were right; only the answer reached past her read rule.

1. **The answer is read by the caller's own rules** (`moveSeenBy`, accounts.mjs): a re-tiered account is answered where `crmReadScope` reads it — every account for a role that reads the whole CRM, for a Sales Rep her own by owner id and the unassigned (`!ownerId`; never by a stored name); a lifted deal is answered where `dealVisibleTo` reads it, with `dealReadContext` — the deals GET's rule, the Admin's unassigned-deals switch included.
2. **The writes are every role's alike**: the re-tier and the lift run over the whole branch whatever the caller may read — the house parent rule is the org's, not the caller's (§18b105); only the answer is cut. The screen's list keeps what it holds of the rest until its next read.
3. **The owners are read with the tree**: the org's tree read the move already makes carries each account's `ownerId`; a lifted deal's `.returning` carries its `ownerId` and `salesRep` for the rule and strips them from the answer — no new statement for an account, one settings read for the deal rule, only where something was re-tiered or made a site.

Left: OPEN_ITEMS "Left by §0.384".

THE GUARD: tests/move-answer.test.mjs (the handler on the gate engine — a rep's answer her own and the unassigned re-tiered accounts and her own lifted deal, the keys answered; an Admin's every one; the writes equal for both; the moved account itself made a site, nothing re-tiered, its deals cut alike, the unassigned one with the switch on); tests/integration/accounts.itest.mjs ("§0.384 —" — a rep's move on the database: the colleague's unit still made a site and the colleague's deal still moved up, neither answered); tests/account-parent.test.mjs (the answer's two lines).

## 18b197. An Account Delete's Open Deal Is The One Account Its Name Reads As, The Twin It Was Let Go By Held In Its Batch; The Lift Answers What It Lifted; The Undo's Date Reads Alike Under Every DateStyle (hard rule)

**Origin (§0.383, 20 Dec 2026 — the batch plan's step 46 part 1: OPEN_ITEMS §4.2 "The account delete guard reads a deal with no `accountId` by name", "A delete's batch can miss a sub-account added inside its own transaction", "Left by §0.316" (c); Jeff, 20 Dec: "Keep fixing items that you can").** The account delete's guard — the screen's (useAccounts.js) and the server's (_openDeals.mjs) — read a deal with no account id by exact name equality: an open deal named after two accounts kept both from being deleted, while the Accounts tab's own rows (§18b170, Jeff's "Neither twin") gave it to neither, and a deal typed in another case kept none. The delete read the sub-accounts it answered in one statement and lifted them in another, so one added between the two was lifted but left out of the answer, and the Undo never put it back. And the delete answered its created date as `created_at::text`, which follows the session's DateStyle and prints infinity and BC years — a shape the restore refuses, so one such row refused its whole Undo (§18b149).

1. **An account's open deal is one rule** (`openDealHolding`, src/utils/dealHolds.js — the screen and the server): an open deal linked by its account id holds that account, the id as it stands (a link to a merged-away account is not followed; a merge moves its deals' links); an open deal with no id holds the account `accountForDeal` finds for it (§18b101) — the ONE live account whose name reads as the deal's (case, spacing and punctuation aside, `searchKey`), or the one live account a name only merged-away accounts have leads to — never either of two live accounts of one name. A name is resolved only for a deal whose name could lead to the account (its own, or one merged into it).
2. **A press is judged in the order it sends** (`keptInOrder`): each ticked account against the accounts left once those going before it are gone — two twins of an open deal's name ticked together, the first goes and the second is kept, said in the confirm ("Kept — open deals: …"), as the server will answer.
3. **The twin a delete was let go by is held in its batch** (`tiesOf`, `tiesStill`, _openDeals.mjs): where an open deal with no id is let go only because a twin of its name stands, the batch's first statement locks the account and every twin it rests on, live in this org, in id order — two deletes of twins at once queue, never deadlock — and divides by zero unless, for each such deal, one twin still stands by the name it was read by; nothing is deleted then, and the guard is asked again (`tieRefusal`): the deal's refusal where it holds the account now, else a 409 `stale` in words.
4. **The clear reads every name** (`openDealOfEvery`): every account of the org goes, so an open deal linked to any, or with no id naming any of them as a name is read — live or merged away, twins too — refuses it.
5. **The lift answers what it lifted, as it stood** (accounts.mjs): one statement lifts the sub-accounts still naming the deleted account and answers each from its own row before the write (`update … from accounts stood … returning stood.parent_account_id, stood.account_tier`), both rows held to the caller's org; no separate read of them. The answer, the count, the tiers written and the Undo are that answer's.
6. **The created date reads alike under every DateStyle** (`createdAtTextOf`, _restoredAt.mjs — the accounts, contacts, tasks and activities deletes): `to_char(created_at, 'YYYY-MM-DD HH24:MI:SS.US')`, none for a date outside years 1-9999 (either infinity among them) — its Undo dated the Undo, as a restore naming no date is, never refused whole (§18b149 rule 1 moved).

Left: OPEN_ITEMS "Left by §0.383".

THE GUARD: tests/delete-holds.test.mjs (the rules run — by id, twins, one twin left, a merged-away name, a link to a merged-away account, closed deals, send order, the clear, the ties; the server on the gate engine — the 409 and its words, the deals and accounts reads in the org, the hold first in the batch with its SQL and parameters, a refused hold asked again both ways, no hold with no tie, the clear, the lift's SQL and answer, an Undo naming no date); tests/stale-deletes.test.mjs (§0.383 RUN — two twins ticked together on the screen as written); tests/integration/accounts.itest.mjs ("§0.383 —" — twins on the database, both twins deleted at once leaving one, case and spacing, the clear, infinity and DateStyle); tests/restore-created.test.mjs (the date's SQL); tests/gates (the hold's two requests).

## 18b196. A Merged-Away Record's Rail Says So And Leads To The One It Was Merged Into; Lookups Read Live Records First (hard rule)

**Origin (§0.382, 21 Dec 2026 — the batch plan's step 45, its merged-away items: OPEN_ITEMS §4.7 "A merged-away account's rail says nothing of the merge, and four routes still open one", "A merged-away contact's rail prefills itself into every Log button and + Add Task", "A record matched by name or email can be a merged-away one" (its client screens), §4.4 "Left by §0.339" (f), §4.2 "Left by §0.381" (b); Jeff, 18 Oct, D10: "Approve; fix the list"; 20 Dec: "Keep fixing items that you can").** A merged-away account or contact stays in the app's whole lists, so links name the record it was merged into through it (§18b101) — and the rails drew one as live: its own name over the survivor's counts and deals, its Edit and Save (an edit landed on a row no list shows), a contact's Log buttons and + Add Task prefilled with it. Four ways reached one: the account rail's "Open existing" (its near-name check read the whole list, a merged-away name offered with Create anyway), the contact's Company chip where the survivor is outside the list, Back to a parent merged away, and a rail open when its record was merged elsewhere and the list read again. The lead window's duplicate line named the first contact of an address, merged away too.

1. **A merged-away record's rail says so** (`mergedRecordOf`, src/utils/pickLink.js): "“Acme” was merged into “Acme Corp”." with an Open “Acme Corp” button — the live record it was merged into, followed through later merges while the list holds it (`survivorOf`). One the member's list lacks, or a chain that leaves the list, loops or names none, is "… was merged into another account." with no button: a record the member can't open is never named (§18b101 rule 3, §18b192).
2. **It is neither drawn as live nor edited**: in view, its words in place of the tabs — no counts, Prep, Edit, Log buttons, + Log Activity, + Add Task or Documents, so nothing new is prefilled with it (§18b91 rule 5 kept by withholding); a rail editing a record that is merged meanwhile holds Save, says so above the form (`mergedSaveWords`) and keeps the typing, and its handler refuses whatever presses it. Checked against the list as it stands, every render — not only how the rail was opened.
3. **Every way in follows the merge**: Back's parent from an account opened anew is its parent by id where the list holds it, one merged away as the record it was merged into, else none (`parentStackOf`, App.jsx's opener); the account rail's near names for a new account are live accounts only (`nearNameAccounts`) — a merged-away one of a near name offered as the record it was merged into, once, saying "“Zenith Labs” was merged into it" when only that name is near; never the new account's own row; so Open existing never opens a merged-away rail and Create anyway is never offered on a name only a merged-away account had. The Company chip's fallback lands on the rail that says so.
4. **A lookup by address reads a live contact first** (`contactOfEmail`, the lead window's duplicate line): a live contact of the address, in any case; else the one contact merged-away ones of it were merged into; two such, neither.
5. **The server is not this rule's**: a PUT onto a merged-away row is still accepted (the batch plan's step 46, `4.8/stale-put-merged-away`); this rule holds the screens.

Left: OPEN_ITEMS "Left by §0.382".

THE GUARD: tests/merged-rails.test.mjs (the five rules run on merged-away rows, chains and a survivor outside the list; both rails mounted — merged in view, merged while editing; the near-name warning and Open existing mounted, a create answered with nothing proved; the lead window's finder run as written); tests/merged-away-lists.test.mjs (`mergedRecordOf` and `nearNameAccounts` resolvers, App's opener named, the lead window's read named).

## 18b195. A Contact Edit Sends Only What Changed; A Contact The List Lacks Is Said, Never Saved (hard rule)

**Origin (§0.381, 21 Dec 2026 — the batch plan's step 45, its stale-contact-rail item: OPEN_ITEMS §4.2 "A screen loaded before another change saves its old copy" (the contact rail); Jeff, 15 Dec, ANSWERS-2 Q9: "A" — "Send only what changed"; 20 Dec: "Keep fixing items that you can").** The contact rail sent every field but an untouched Company from the copy it opened on: a Phone change put back the notes, the title and the managers and direct reports another member had set since. A rail on a contact the list lacks was titled "New Contact" and given an id of its own, so an edit whose contact left the list was sent as a new contact — a second copy of the person.

1. **An edit sends only what changed**, on the account rail's pattern (§18b193): the save as the rail opened (`contactSaveOf` over `contactSeedOf`, src/utils/contactForm.js — one seed for the open and Discard) is compared field by field with the save pressed, and each field holding it is left out (`untouchedContactFields`). One compare serves both rails (`untouchedKeys`, src/utils/leaveOut.js): a list or an object is one value by what it holds, none and blank one value. Never judged there: the id, the Company and its account (the link rule, §0.198) and the owner keys (`ownerSaveOf`).
2. **What went out on an answer that proved nothing goes again**: the hook answers `{ unproven: true }` for any refusal but a 4xx in the server's words, and for a throw; the rail then sends those fields, the Company and the Owner pick (`again`) on the next Save even when typed back. A landed save, a refusal in words, or Discard and Edit again starts afresh. An unreadable landed edit shows the list's row with what was sent laid over it, never the rail's whole copy.
3. **A contact the list lacks is never sent**: an edit whose contact left the list holds its Save, says so above the form and keeps what was typed; its handler refuses too, whatever presses it. Only a new contact is given an id of its own.
4. **A rail on a contact the list lacks says so** (`HIDDEN_CONTACT`, one line: no monogram, tabs, empty form or Edit), and the × still closes it. A merged-away contact stays in the list and is not this rule's (step 45, next).
5. **Back returns to the rail it came from**: to a contact, that contact; to the account a contact was opened from, that account's rail, this one closed — as the account rail's Back does (§0.381's review; it only emptied the stack).

Left: OPEN_ITEMS "Left by §0.381".

THE GUARD: tests/contact-rail.test.mjs (the rail mounted: what an edit sends, sent again, Discard, the Company picked back, a contact gone and one the list lacks; the rule alone; the hook mounted with its answers; Back to an account and to a contact).

## 18b194. Two Accounts Of One Name In A Merge's Words Are Told Apart (hard rule)

**Origin (§0.380, 21 Dec 2026 — the batch plan's step 44, its merge items: OPEN_ITEMS §4.2 "Two sub-accounts of one name, one level and one parent read alike in a merge's refusal" and "The merge window's summary names a pair of one name alike"; Jeff, 15 Dec, ANSWERS-2 Q24: "A"; 20 Dec: "Keep fixing items that you can").** §18b110 told the records a refusal names apart by their cards' tags, their level or their place — but two of one name, one level and one parent still read alike ("“Kid” (unit of “Plant”)" twice), so nobody could tell which to move; and the window's summary named a pair of one name bare: "linked to “Shell” to “Shell” … Then “Shell” is archived."

1. **Twins are told apart by their owner** (`namesApart`, src/utils/accountParent.js): where two records the words name read alike after §18b110's rule, each says its owner as the screens draw it — by owner id through the roster, their name now (`ownerShownOf` / `ownerWords`; a former member "(former member)", a typed name "(not a member)") — or "unassigned": “Kid” (unit of “Plant”, owned by Karen Rep).
2. **Else by their place among them, by id**: where the owners read alike too — one owner, two members of one name, or no roster read — "1 of 2 of this name", counted over the ids sorted, so the number is the same whatever order the rows came in (Activity History's words, recordChoices.js). A tagged record (survivor, archive) is never another's twin: its tag is its place.
3. **The summary names the two merged as their cards do** (`summaryNames`, src/utils/mergeWindow.js): the record merged away and the survivor by the name it will have — tagged (survivor) and (archive) where they read alike, case and outer spaces aside; else their names.
4. **The server reads its members only when it refuses** (merge.mjs `placementWords`): the org's members by `memberNamesOf`, in this org, after the placement refusal is known — a merge that goes through reads nothing more. The names are a label (§18b138's exception for a label read): a failed read gives the numbers, never a 500.
5. **The window says what the server will**: it hands `mergeWarning` the roster by app id only once the team list was read (`loads`), else none — the numbers, as the server's words when its read fails.

THE GUARD: tests/merge-twins.test.mjs (the namer run on twins, owners and numbers; the refusals and the warning; the summary; the window mounted; merge.mjs run on the faked database, its member read failing too).

## 18b193. An Account Edit Sends Only What Changed; An Account The List Lacks Is Said, Never Saved (hard rule)

**Origin (§0.379, 20 Dec 2026 — the batch plan's step 44, its rail items: OPEN_ITEMS §4.2 "A screen loaded before another change saves its old copy" (the account rail), §4.1 "The account rail's Escape reads the rail stack of an older render", §4.8 "Save on an account rail whose account has left the screen's list" and "Back from a sub-account's rail to a parent the user can't open"; Jeff, 15 Dec, ANSWERS-2 Q9: "A" — "Send only what changed"; 20 Dec: "Keep fixing items that you can").** The account rail sent every field from the copy it opened on: a Phone change put back a name, notes or an industry another member had saved since, and a name put back renamed every deal and contact of the account again. Every Save also wrote the Vertical box over a stored industry. Escape, once a sub-account was opened, closed the whole rail where the × went back. An edit whose account left the list while open was sent as a create of its id — answered "already stored" and read as saved, or the account made again after a delete — and a rep's search could open a sub-account whose parent she cannot open, its Back drawing an empty account.

1. **An edit sends only what changed**, on the deal window's pattern (§18b186): the save as the rail opened (`accountSaveOf` over `accountSeedOf`, src/utils/accountForm.js) is compared field by field with the save pressed, and each field holding it is left out (`untouchedAccountFields`). Never judged there: the id, the parent (its link rule, §0.198), the tier (the server reads it only on a move, and the hook lays a move's own tier over it) and the owner keys (`ownerSaveOf`). The industry rides with the Vertical box as before, so an untouched box leaves a stored industry as it is. The name is asked against the org's other accounts (§18b192) only when the save sends it.
2. **What went out on an answer that proved nothing goes again**: the hook answers `{ unproven: true }` for any refusal but a 4xx in the server's words, and for a throw; the rail then sends those fields, and the Owner pick (`again`), on the next Save even when typed back; so does the Parent, picked back to the one the rail opened on. A landed save, or Discard and Edit again, starts afresh. An unreadable landed edit shows the list's row with what was sent laid over it, never the rail's whole copy.
3. **An account the list lacks is never sent**: an edit whose account left the list holds its Save, says so above the form, and keeps what was typed; only a new account is given an id of its own.
4. **A rail on an account the list lacks says so** (`HIDDEN_ACCOUNT`, one line, no tabs, no Edit), and Back and the × still work. App's opener stacks a sub-account's parent for Back only when the list holds it. The rail's Escape listener is made again whenever the stack changes, so it goes back as the × does.

Left: the merge windows' words for two records of one name, the account's own tasks list and the task rail's Back (they wait for Jeff), and the contact rail's stale save (step 45) (OPEN_ITEMS "Left by §0.379").

THE GUARD: tests/account-rail.test.mjs (the rail mounted: what an edit sends, sent again, Discard, Escape, an account gone and one the list lacks; the hook run as written; App's opener run from its line).

## 18b192. An Account's Name Is One Live Account's In Its Org (hard rule)

**Origin (§0.378, 20 Dec 2026 — the batch plan's step 44, its name items: OPEN_ITEMS §4.6 "The accounts POST checks no name" and the picker's missing audit row, §4.8 "Twins are still easy to make" (the picker's Create and a rename) and "With Create off, a partly typed name reads as refused"; Jeff, 15 Dec, ANSWERS-2 Q22: "A" — "Refuse new duplicates"; Q23: "A" — its words; 20 Dec: "Keep fixing items that you can").** The dev org held INEOS and Ineos; nothing on the server asked a name, the picker's Create checked only the caller's own list, and a rename asked nothing at all.

1. **A create or a rename to a name another live account of the org has is refused**, 409 `code: 'nameTaken'`, `field: 'name'`, nothing written. One name is the same letters in any case, spaces at either end aside (`accountNameKey`, src/utils/pickLink.js; on the server `lower(btrim(name))`). Live is not merged away; the row itself never counts, so a second press of a create that landed passes and is answered `idInUse`.
2. **Who may open the account is told which it is**: its name and id to an Admin or a Manager, and to a Sales Rep for her own account or one nobody owns (`nameTakenWords`); anyone else reads only "An account of this name exists that you can't open — ask an Admin."
3. **The write holds what was asked**: its batch opens with an advisory lock on the org and the name's key, then the check again (`accountNameStill`, netlify/functions/_links.mjs) — two creates of one name at once wait for each other, and the second finds the first. An abort re-reads the twin and names it; none found, the request runs once more (its ownership check first), then a rep's claim riding the batch answers for itself (`missedPut`), else the words "being saved at the same moment". The twin read answers what its SQL matched — never filtered again by a second key.
4. **What stands is left**: pairs from before the rule stay, and a save naming a pair's name as stored, in any case, asks nothing. A blank name (stored "Unnamed Account") and an Admin's restore of a deleted account ask nothing.
5. **The screens ask first and read the server's refusal**: the account rail asks its list before the near-name warning — a new account's twin shown in the warning box with Open existing and no Create anyway, a rename's said in the bar — and reads the list again on the server's `nameTaken`, as the picker's Create does. The picker's Create writes its audit row; with Create off, a name a listed row matches shows the row and no refusal beside it.

Left: the imports (the batch plan's step 106, Q23's words), a merge's Undo bringing back a name a create took meanwhile, and the rest of step 44 (OPEN_ITEMS "Left by §0.378").

THE GUARD: tests/account-names.test.mjs (the endpoint run on the faked database, its SQL read; the picker mounted; the rail's lines run as written); tests/integration/accounts.itest.mjs "§0.378" (the races on Postgres).

## 18b191. A Field Read Off A Record Is One Its Table Has; A Deal Is Open By One Rule (hard rule)

**Origin (§0.377, 20 Dec 2026 — the batch plan's step 43, its items needing no decision: OPEN_ITEMS "Activity fields no column holds", the drawer's "Show all", "Left by §0.339" (e) but the lead's last touch and (h), "Left by §0.337" (b); Jeff, 20 Dec: "Keep fixing items that you can").** The Accounts and Contacts tabs drew a VIP badge and a DNC badge from `isVip` and `isDnc`, and a size from `employeeCount`: no account or contact has any of them. So the badges never showed, even on a record flagged Do Not Contact, and the size never showed either. A contact's role was read the same way. Two rules said whether a deal was open: the Accounts rows read the two closes by their exact names, while the contact rail and the delete check also took "closed won", "Won" or "lost" in any case as closed. The same deal could be open on its account's row and closed to the check.

1. **A field read off an account or a contact is a column it has**, a fallback to one, or recorded with why (tests/log-fields.test.mjs, over tasks and activities since §0.339). An account's size is `totalEmployees`, drawn by `employeesShown` (a whole number grouped, free text as stored, a blank none). Do Not Contact is `doNotContact`, read by `flaggedDoNotContact` (true alone). Both are in src/utils/accountFacts.js.
2. **A deal is open unless it is in a close, by the close's exact name**: `isOpenDeal` (src/utils/stageOrder.js). Every reader asks it: `dealOpen`, `standsOpen`, contactDeals.js, the report engine, the Quotes tab, and on the server the delete checks, the pipeline drop and the pipeline move. A stage is stored only in its org's spelling (§0.299); a restore lands a close spelt another way as the close (`closeSpelt` in `restoredHistories`).
3. **A control that does nothing is wired or removed.** The drawer's "Show all" sat under a list that already drew every sub-account.

THE GUARD: tests/log-fields.test.mjs (accounts and contacts), tests/contact-deals.test.mjs (the readers are one function), tests/pipeline-views.test.mjs PV16 (mounted), tests/account-records.test.mjs, tests/deal-history.test.mjs.

## 18b190. A Batch Writes Only The Cells Its Rows Name; What A Write Was Judged By Is Asked Again In The Write (hard rule)

**Origin (§0.376, 20 Dec 2026 — OPEN_ITEMS §4.2's "An import's stage entry made in a race", "A deal's account by name", "Four writes move a deal's learned inputs", "Left by §0.302" (d), "Left by §0.300" (a) (e), "Left by §0.299" (g) and "Left by §0.297" (h); Jeff, 20 Dec: "Keep fixing items that you can").** A batch's rows share one set of columns, so a row that leaves a cell out carried the value read for it. A deal changed between an import's read and its write was put back as it had been, with a history entry for a move nobody made. A deal written just after an Admin renamed a stage was stored under the old name.

1. **The stored value of a cell its row does not name stands, in the write's own SQL** (`bulkUpsert`'s `stands`, `standing` in _stage.mjs). The stage of a row that moves none is such a cell. A column the write appends to, or derives from another, asks the same (`noneOf`). What must match a value read (the owner and its name) is a pair decided before, and the write holds the owner itself.
2. **A list a value was judged by is asked again by the batch that stores the value** (`stagesStill`: the list's text as read, held until the batch ends; else 1 / 0 and nothing lands). The request is tried once more on the list as it stands, then refused in words. An error read by its code is the claim's alone (`claimRefused`, 22012).
3. **A refused claim is never split row by row.** A batch isolates a bad row by halves; a refused claim is every row's, so it is thrown while nothing landed, and said on the rows left once something has.
4. **A write that moves what a score reads scores those deals again**, after it landed and caught on its own. Its answer hands back what it wrote on a record of another screen (an accepted quote: the deal's revenue and score), and that screen takes it.

THE GUARD: tests/deal-writes.test.mjs; tests/integration/deal-writes.itest.mjs (each race staged between the read and the write).

## 18b189. A Page That Saves On Each Press Shows The Change Once It Is Saved; It Offers Only What Something Reads (hard rule)

**Origin (§0.375, 20 Dec 2026 — OPEN_ITEMS §4.2's "Left by §0.297" (b) (c) (g), "Left by §0.299" (f) and the dead code of (e), "Left by §0.302" (a) (b) and "Left by §0.312" (e), §4.3's "A refused Rename stage", "Settings keyed by a team's NAME" and "Pipelines and Company calendar set the app's copy before their save lands"; the batch plan's step 39, its colours left for Jeff; Jeff, 15 Dec, Q17: "A" (take out the per-pipeline stage lists and the team-to-pipeline rules); 20 Dec: "Keep fixing items that you can").** Settings → Pipelines kept a stage list for each pipeline and rules sending a team's deals to a pipeline. Nothing read either. It drew each change before the server had it, and put it back on a refusal. No screen could rename a pipeline, and deleting one meant moving its deals by hand, one at a time.

1. **A change made by a press is shown when its save lands, or may have landed.** Until then the page says "Saving…" and takes no second change. There is nothing to put back: not the values, not the tokens. A refusal leaves what was typed in its field, with its reason. An answer closes only the field it was sent from: one opened since stays.
2. **A setting nothing reads is taken out of its page**, and what is so is drawn in its place: here the company's own stages, read only, with the picked pipeline's open deals in each. What was stored is left as it is.
3. **A press that empties a thing is beside what waits on it**: a delete held up by open deals offers "Move its open deals…" (`openDealsIn`, `moveDeals`, `movedWords`, src/utils/pipelines.js). Each deal is sent as its id, its new pipeline and the one it was counted in (`fromPipeline`), 400 at a time; the server leaves one moved or closed since as it is. The answer says how many moved and how many did not, and a partly refused move leaves its window open. A count that does not add up proved nothing, and is said as "may have".
4. **A save refused over a stage reads the stages and the deals again** (the server's `field: 'stage'`; the board's drop, a deal's edit and a new deal). The screen that sent it was behind.
5. **A drop lands anywhere the row can be seen to be**: the space between two cards belongs to the card above it.

THE GUARD: tests/pipelines-page.test.mjs; tests/settings-saves.test.mjs; tests/touch-drag.test.mjs; tests/refusal-sweep.test.mjs; tests/integration/deal-pipeline.itest.mjs.

## 18b188. A Screen Says What It Shows; A Press Reaches What It Shows; A Finger Holds Before It Drags (hard rule)

**Origin (§0.374, 20 Dec 2026 — OPEN_ITEMS §1's "Filed by B5", §4.1's "A selection outlives the view that made it", §4.2's "Left by §0.312" (a) (b) (c) (f), "Left by §0.301" (b, filed as a question) (d), "Left by §0.300" (d), "Left by §0.299" (i) and the Kanban touch drag, §4.8's sticky header; the batch plan's step 38; Jeff, 15 Dec, Q12 to Q16: "A" each (the header describes what is shown; a Closed Lost column only when the Stage filter asks for it; a long press drags; both drop edges kept; the list in its own box); 19 Dec: "Only ticked rows you can see (Recommended)").** The smart views' chips counted the whole board, "My commit" was everyone's, the header counted deals no card on the screen held, and Delete (N) took rows a filter hid. A finger could not move a card at all.

1. **What a Pipeline view shows is decided in one file** (src/utils/pipelineViews.js): the smart views (`inPreset`), the header's parts (`shownParts`), each view's own share of the filtered deals (`drawnIn`), the List's open quarter (`quarterShown`) and the rows on screen (`rowsOnScreen`). The header, the caption, the chips, Delete and the views read it. A figure beside a view is read off `drawn`, never off the list the view was handed.
2. **The header names each kind by itself**: open deals, then won, then lost, those that are there (Jeff, Q12). Weighted and commit count open deals alone, here, in the List's quarters and in the export.
3. **The Closed Lost column and the funnel's row stand only while the Stage filter names Closed Lost** (`lostColumnIn`; Jeff, Q13). No card is dropped there: a deal is lost with its reason, in its window (`dropStagesOf`).
4. **A press on ticked rows reaches the ones on screen**, by one rule on Accounts, Contacts, Pipeline and Leads (src/utils/tickedRows.js): the open quarter's, the opened stages', the cards drawn, the accounts in a lane of the Business Book (`inBook`). The hidden ones stay ticked, and the bar counts them (`hiddenTicksWords`). Select mode stays on while one is hidden.
5. **A tab's Mine / All is kept for the org on screen** (src/hooks/useTabScope.js, all five tabs). The one choice kept before, for every org, is read until one is made in this org.
6. **A finger holds a card half a second, then drags** (src/utils/touchDrag.js; Jeff, Q14): a swipe before that scrolls. The touch's listeners are native and not passive, its end is the card's own, and the drop is `dropStageAtPoint`'s. **A hold let go where it began moves nothing and scrolls nothing**: the board scrolls at its side only once the finger has moved, or the next column comes under a still finger and takes the deal.
7. **A drag is ended by the node it began on** (`dragend`, once, on the card's own node) as well as by the document: a card drawn anew mid-drag fires its end where neither React nor the document hears. A drag carries its own type and id, never text (`carryDrag`, src/utils/dragData.js): Firefox starts none that carries nothing, and text could be dropped into a field.
8. **A box that scrolls opens each of its lists at the top**: give it the list's key.

THE GUARD: tests/pipeline-views.test.mjs; tests/touch-drag.test.mjs; tests/board-drop.test.mjs.

## 18b187. What Follows A Save Is The Server's; A Press Reaches The Rows In View (hard rule)

**Origin (§0.373, 20 Dec 2026 — OPEN_ITEMS §4's Leads items, "Left by §0.298" (f), "Left by §0.343" (p), "Left by §0.366" (p), the Cockpit's search and "···"; the batch plan's step 35; Jeff, 15 Dec, Q11: "A" (offer Create); 19 Dec: "Ask first (Recommended)", "Two work, remove ··· (Recommended)", "Only ticked rows you can see (Recommended)").** A lead was marked Converted by a second request the browser sent once its deal's answer came, so an answer lost, or dropped at an org switch, left the lead as it was, nothing said. A press on ticked leads reached the ones a filter hid. Four controls were drawn and did nothing.

1. **What must follow a save is done by the request that saves** (opportunities.mjs `leadMarkedConverted`): the deal's create names its lead beside the deal (`fromLeadId`, never stored on it), and once the deal is stored the server marks the lead through leads.mjs's own handler, as that caller — its scope, its one conversion, its rules — and hands the lead back (`lead`). Its rules and the deal's run at the same time: each event has its 29 s, the request 60. A lead it could not mark is not in the answer; the screen then asks the leads endpoint as before, and says a refusal (`markLeadConverted`).
2. **A press on ticked rows acts on those in the list on screen** (`tickedIn`, src/utils/tickedRows.js since §0.374), in its order. One a filter, the search or Mine hides stays ticked, left as it is, and the bar says how many; with none in view it offers no press. Accounts, Contacts and Pipeline too since §0.374 (src/utils/tickedRows.js; §18b188 rule 4).
3. **A press on several says one notice**: each reason with the leads it was given for (`bulkRefusedWords`), since a reason can name one lead's new owner. A press on one says its own.
4. **A group's "See all" is that group** (`LEAD_GROUPS`, `inLeadFilter`): one reading of each filter for the chips, the groups, the table and the Cockpit. Never the nearest chip.
5. **A resource withheld from a caller is answered as one that is not there** — one status, one sentence, whatever withholds it (lead-requests.mjs's POST: a colleague's lead, none, an unassigned one the org hides from reps). Who reads a whole list is `crmReadScope`; `canSeeAll` is who may write.
6. **A refusal that has the row as stored hands it back, and the screen shows it** (an Approve, Deny or Cancel of a request already resolved: `leadRequest`; `takeResolved`); a heard 404 takes it off.
7. **A list read again is not drawn over a press answered while it was out** (`requestsChanged`): it is read once more.
8. **A record made from a typed name belongs to that name** (AccountPicker `onCreateAccount`, `typedNow`): what was typed for it stays, and an answer that comes after the field was given another name or pick leaves the field alone.

THE GUARD: tests/leads-tab.test.mjs; tests/lead-claims-server.test.mjs; tests/integration/opportunities.itest.mjs and lead-requests.itest.mjs for the lead and the one answer as stored.

## 18b186. An Edit Sends What Was Changed; A Window Fits Its Screen; A Reason Comes From The Org's List (hard rule)

**Origin (§0.372, 20 Dec 2026 — OPEN_ITEMS §4.1 and §4.2's deal-window items, "Left by §0.300" (g), "Left by §0.369" (k); the batch plan's step 34; Jeff, 15 Dec: "A" (send only what changed); 19 Dec: "Make it work (Recommended)", "Company's own list (Recommended)", "Save it").** The deal window sent every field but its links, dates and stage from the copy it opened on, so one member's save put back the next steps another had written since. It opened 1,100 px wide on any screen, dropped an activity typed in its History tab, and asked why a deal was lost from a list written in the dialog's own file.

1. **An edit leaves out every field that holds what the form opened with** (`untouchedFields`, src/utils/dealForm.js, over `leaveOut`). A field the window judges for itself (a link, a date, the stage, the owner) is named in that file's THE_WINDOWS, one the save works out in THE_SAVES: a new field of the deal form needs neither unless it is one of those. Two members on one field: the later save wins (Jeff, Q9). No stamp, no server check.
2. **A field sent in a save whose answer proved nothing goes again** (`wentOut`, from `{ unproven: true }`), though it was put back to what the form opened with: the first may have landed. The Sales Rep too (`ownerSaveOf`'s `again`). After a refusal in the server's words, nothing is remembered.
3. **What follows a landed save cannot unsay it** (`afterLanded`, useOpportunities.js): a throw there is logged, and the window closes.
4. **A draft typed in a tab is held by the window, not the tab** (`useActivityDraft`), and the window's own Save stops at it, saying so, for a landed save closes the window.
5. **A value typed is kept as typed and refused in words**, never cut to one that passes. The deal form is `noValidate`: the browser's own bubble stops a press before our words can.
6. **A record made from another window comes back by id, once, for the record that asked** (`newContactSeed` → `madeContact`, each naming `forDeal`, both org-bound). The rail clears the seed and any kept draft when it closes.
7. **Why a deal was won or lost comes from the org's lists by one rule** (src/utils/closeReasons.js): the app's own eight lost reasons only while the org has none, and since §0.386 its own eight won reasons too (§18b200). `won_reason` stands only while the stage is Closed Won, in the single save's `sanitize` and in the bulk write's own SQL.
8. **A window is never larger than its screen** (`fitsScreen`, `keptOnScreen`, useDraggable.js), for every window that sizes itself by `useResizable`; it keeps the size asked for and takes it back. Nothing in a window's header scrolls sideways: the window's touch rule stops the swipe, so a narrow header wraps.
9. **A press in a window is run, not read off the source** where it can be: tests/helpers/mounted.mjs mounts a component with no DOM, its effects run. Reach for it before pinning a line.

THE GUARD: tests/deal-window.test.mjs; tests/integration/deal-stage.itest.mjs for the two reasons as stored.

## 18b185. A Refusal Has A Line Of Its Own, Beside What Was Pressed; A Save's Sender Says Whether It May Have Landed (hard rule)

**Origin (§0.371, 19 Dec 2026 — OPEN_ITEMS §4.2, §4.3, §4.5, §4.6 and §4.8, "Left by §0.315", "Left by §0.359" (b); the batch plan's step 33; Jeff, 13 Dec: "Headers for Managers too, the rep under each territory"; 19 Dec: "Yes, mark read only (Recommended)").** The Sales Manager tab said every save's answer on one status line, drawn on two of its four sub-tabs. A forecast call refused on the Forecast tab flipped back to the old figure with no word; a SPIFF claim's "Changes saved" took the place of a refused SPIFF save's message.

1. **One line per control** (`say(tab, key, msg)`, `RefusalLines`): a refusal is filed under the sub-tab it was pressed on and a key of its own — a call's member, quarter and figure; a claim's id; a note's id. Pressing the same control again replaces or clears its own line, never another's. It is drawn beside the control on its own sub-tab and over the page on the others, until its ×. `saveState` is left to the Administration cards' own saves.
2. **A save another module sends is judged by its `unknown`** (writeSettings, the coaching hook), never by its words put back into a body and compared. `ownRefusal` is for an answer the tab reads itself.
3. **A landed save takes the record as the server answers it**, for the fields that save may change and no others: a forecast call takes `forecastCalls`, so another Manager's call shows too.
4. **Send each figure as it is pressed; order the answers, not the requests.** A Best case held back behind a Commit was lost unsaid by a reload or an org switch. Two calls of one member out at once each put only their own figure on the screen's copy. Only the same figure typed again waits, so the last typed is the one stored.
5. **A draft that landed is not sent again** (`landedDrafts`): the leave guard holds the drafts of the render it was pressed in, and a card's own Save may have landed one since.
6. **"Mark read" is any member's** (coaching-notes.mjs, `isAppRole`): the PUT's one action, it writes the caller's own stamp on a note they can see, merged in SQL onto the marks the row holds then. Every other write there keeps the gate.
7. **No component is made inside the tab**: SubTabs, TeamTab and AuditTab are at module scope, handed every name they read.

THE GUARD: tests/sales-manager-saves.test.mjs; tests/gate-matrix.test.mjs for who may mark a note read; tests/integration/coaching-notes.itest.mjs for two members marking at once.

## 18b184. A Quota Is Read Two Ways, Actual And Pace; One Health Score And One Commit, Wherever They Show (hard rule)

**Origin (§0.370, 19 Dec 2026 — OPEN_ITEMS §4.2, "Left by §0.328" (d), (g) and "Left by §0.349" (o)-(r); the batch plan's step 32; Jeff, 15 Dec: "Can we show both tracks? Actual and Pace?"; 19 Dec: "First 14 days (Recommended)", ""Behind pace" (Recommended)", "14+ days in one stage (Recommended)", "One figure on both (Recommended)").** A rep's wins were measured against the whole quarter's quota, so a rep exactly on track read 10% in week two and lost 25 health points for it. The health score was written out twice, Sales Manager's and the Monday digest's ("mirrors frontend logic"), and they had come apart: one rep, two scores on one morning. Commit was two figures: $0 on Sales Manager where no call was typed, the rep's commit deals on Home, and the call a Manager typed shown to the rep nowhere.

1. **Actual is `quarterAttainment`** (src/utils/pipelineReport.js): the quarter's wins over the whole quarter's quota. **Pace is `paceOf`** (src/utils/quotaPace.js): the same wins over the part due by today. Where a rep's quarter attainment shows, both show.
2. **What is due**: the quota times the share of the quarter's days gone, today counted, so the last day's Pace is the Actual. A company that sets quotas by month is paced by its plan's months. Every reader hands the day in — the browser's, or the manager's own in the digest (guide §18b169); the module never reads the clock.
3. **Pace counts against no one for the first 14 days** (`EARLY_DAYS`), and the screen says why (`earlyWords`). A win of nothing is 0% of any amount, so Pace alone would flag every rep on the first Monday.
4. **A plan with no quota this quarter is not no plan** (`state: 'zero'`, `'none'`): the first takes nothing off the score and reads "No quota this quarter".
5. **One health score, `repHealth`** (src/utils/repHealth.js): it is handed rows already narrowed to the member by id (§18b179) and answers figures and a band, never a colour. Its words are `HEALTH_WORDS`. A screen maps bands to its own colours; none compares a score with a number of its own.
6. **Commit is `commitOf`** (src/utils/forecastCall.js): the call typed, a 0 too, else closed plus the open commit deals closing in the quarter, drawn as an estimate. It is the whole quarter's figure, wins included: a bar or a gap subtracts Closed before it adds Commit.
7. **A team's percent is its sums divided, never the mean of its reps' percents.** One deal won of one and ten of forty averaged 63%; the team won 11 of 41.

THE GUARD: tests/quota-pace.test.mjs — HP7 runs `buildRepStats` and the digest over the same rows, at two hours of the day, and holds them to one answer; tests/integration/digest-attainment.itest.mjs.

## 18b183. Who Sells Is One Rule: Every Sales Rep, And Any Member Who Owns A Deal; Their Quota Is An Admin's To Set (hard rule)

**Origin (§0.359, 15 Dec 2026 — found on prod by Jeff: "I just closed won a deal … Still shows $0 closed for Jeff"; Jeff, 15 Dec: "build A").** Sales Manager and the Monday digest listed role-`User` members. An Admin's deals counted in no row and no total, and no screen said a deal was left out.

1. **The members a sales ledger lists are `sellersOf(members, deals, { orgId })`** (src/utils/sellers.js): every Sales Rep, and any other member who owns a deal of the org by owner id, at any stage, whatever their role or standing. Sales Manager, the Monday digest and the coaching dialog read it; Pipeline's Rep box offers the same owners (`repChoices`). A new list of reps reads it, never `userType === 'User'` — a total that leaves out an owner says so.
2. **A Manager's are their own team's** (`teamMemberIds`, §18b179), narrowed after the rule, on the tab and in the email alike.
3. **The server asks the same before it saves for such a member**: `PUT /users?quotas=true` and `?forecast=true` take a Sales Rep, or a member who owns a deal of the caller's org (`dealOwnersAmong`; a read that fails throws). **A quota for a member who is no Sales Rep is an Admin's alone** — a Manager is on their own board; a forecast call is an Admin's or a Manager's, asked again in the write's own SQL.
4. **What stays the Sales Reps'**: the "no territory" warning, and a Manager's claims list — a Manager who sells never decides their own claim.
5. **A note is addressed by name only to one who works the CRM** (`canCoach`): an active Admin, Manager or Sales Rep, never the viewer. Any member may mark a note read since §0.371 (§18b185 rule 6); whether a Read-only member, a Dispatcher or a Technician may be coached by name is filed, OPEN_ITEMS "Left by §0.371" (a).
6. **A row can leave the board while a figure is typed for it** — its last deal moved on. The save leaves that figure out and names the member, and throws so the leave guard stays; sent, the server would refuse every other rep's with it.

THE GUARD: tests/sellers.test.mjs; tests/record-owner.test.mjs and tests/refusal-sweep.test.mjs "§0.359".

## 18b182. A Function Waits For The Work It Starts; An Event's Rules Have Their Time, And The Save Answers The Row They Left (hard rule)

**Origin (§0.358, 15 Dec 2026 — found in the real-post check on the dev site: a TEST rule's webhook ran minutes late and failed, or never ran; batch plan step 3a; Jeff, 15 Dec: "Yes, record it", "Build the rules fix").** Netlify freezes a function the moment it answers. Work started and left — "fire and forget" — runs only if a later request wakes the same instance, its clocks spent across the freeze. A local run never shows it.

1. **Nothing is left running when a function answers.** Every promise a function starts is awaited — a rule dispatch, a webhook dispatch, an audit row, a mail, a "last used" stamp. What may fail without failing the caller is awaited with its own catch. Work too long for the request goes to a background function (§18b178), never to a promise left behind.
2. **What the caller waits for is bounded.** `dispatchAutomations` gives an event's rules `EVENT_RULES_MS` (29 s: the rules' read, one action of every kind at its worst, the run log) when it is handed no finite deadline; an action that no longer fits, and every one after it, is skipped and said in the event's own words. The hourly job hands its own (§18b178 rule 8). Every mail sent on the way is bounded too — one sent before the rules and never answered would stop them all. A new step in a save's path is added to AW6's sum.
3. **A save that fires rules answers the row as they left it** (`asItStands`, netlify/functions/_afterRules.mjs): a rule can change the deal it ran on, and the screen's next save sends what it holds. Read in the org, after the write has landed, and asked the caller's own read rule as it stands — never compared by owner: a reassignment meanwhile is what an Admin must see, and not a rep's to read. A failed read, a row gone or one they may not read answers the row as written.
4. **What a person waits on goes first**: the org's own Slack notice of a web lead is sent before its rules.

THE GUARD: tests/awaited-work.test.mjs (AW1-AW8).

## 18b181. Every Mutant's Run Is Bounded — A Run Past Its Time Reads HUNG, Never Caught; A Test Never Awaits What A Mutant Can Leave Pending (hard rule)

**Origin (§0.357, 14 Dec 2026 — OPEN_ITEMS §6 since §0.215; "Left by §0.345" (e), tests/outbound.test.mjs hung under a mutant; batch-plan ANSWERS.md Q3, Q4; Jeff, 14 Dec: "Start the hang fix").** The harness ran node --test with no time limit and read any throw as a failing test. A mutant that loops, or leaves pending a promise a test awaits, stalled the run with its mutant on disk — and Node 24 keeps a test awaiting a promise that never settles alive with nothing else running.

1. **A mutant's runs go through the watchdog** (scripts/_bounded.mjs, spawned by scripts/_likely.mjs `runSuites`): at its limit it ends node's whole process tree — taskkill /T /F on Windows (libuv ends an attached child with its parent, never a detached one), the process group elsewhere — and exits only once node has, so the mutant comes off only after nothing it started runs. Its exits: 0 pass, 1 a failed test, 124 HUNG, 125 UNENDED (no answer: the tree not seen to end, stopped, never started, called wrongly). Nothing that is no test's answer exits 1 — a 1 is CAUGHT.
2. **Each mutant has `HANG_MS`, 10 minutes, shared by its parts** through one deadline; a part with no time left is HUNG unrun.
3. **HUNG is its own outcome, never caught**: printed with the mutant's name and listed in the summary; the run exits non-zero on a survivor or a hang, and a hang is fixed — its test made to fail in words — in its own commit first, as a survivor is. UNENDED stops the run, the mutant restored, naming it and the hangs so far. A baseline that hangs is red.
4. **A test awaits only what answers**: a send a mutant can leave pending is awaited through `settled` (tests/helpers/settled.mjs — setImmediate turns or a deadline read between them, never a timer, §18b126), which fails in words; a fake whose loop never yields a turn caps itself (an assert on its count; React's own stop is 50 nested updates). A loop in the code under test is ended by rule 2 alone.
5. **A test of linear time climbs to its size** (§0.360, 16 Dec): a tenth of the input first, held to a bound the slow reading misses there, then the whole — a mutant whose time grows with the square took about 8 minutes at the full size and read HUNG under load; it fails at the tenth in seconds.

THE GUARD: tests/mutate-likely.test.mjs (the verdict and HUNG over one deadline; a run's options; a real hang ended whole — a detached process under it too — before the run returns, the same under withMutant; the watchdog's exits; both runners line by line); tests/mutate-scope.test.mjs.

## 18b180. A Figure Is Read Off The Whole List, Never The Rows A Panel Cuts It To (hard rule)

**Origin (§0.352 and §0.353, 14 Dec 2026 — found in §0.351's browser check: Sales Manager's Stuck Deals tile read 8 of 12; Jeff, 14 Dec: "Yes, fix the tile", then "Fix the other figures in one batch").** A panel that lists some rows cuts its list and draws those. Every figure the panel shows about the list — a count, a total, a tile, a header, a flag, a bar's scale, an email's "more rows" — read off the cut said what was drawn, never what there is, and never above the cut.

1. **Keep the whole list and cut only the rows.** `xAll` holds every row in the order drawn; `x = xAll.slice(0, X_SHOWN)` the rows; every figure reads `xAll`. The cut's size is a module constant (`STUCK_SHOWN`, `RISK_SHOWN`, `RHYTHM_SHOWN`, `LOAD_SHOWN`, `ACT_TYPES_SHOWN`, `LOSS_REASONS_SHOWN`, `INDUSTRIES_SHOWN`), exported for its test.
2. **A panel that holds more than it draws says so** beside its count of all: " · the 8 longest shown", " · the 5 most at risk shown", " · the 8 busiest of N reps shown", "The 8 lightest-loaded of N reps shown"; under a panel of shares — each row a % of the whole — `CutNote`'s "The 6 most logged types of 7 shown"; nothing when it draws every row.
3. **A flag or a scale over the list reads the whole list** — the Coaching flag reads every rep in scope (the quietest are the ones a busiest-first cut drops); a bar's scale is the whole list's largest, so a cut sorted lightest first never draws a full bar for a light row.
4. **A server cut is counted before it is made.** `runReport` hands out `groups`, the count before its limit, read only through `groupsOf` — the builder's footer and a delivery's "more rows"; the words never promise rows "in the app" past what the app lists (`moreWords`: "… 644 more rows; the app lists the top 200").
5. **THE GUARD** (tests/cut-figures.test.mjs): every list cut for display in src/ and netlify/functions/ — a name bound to a cut whose rows are drawn into markup — may only be drawn (a map into markup, through a slice, filter or sort; the list handed to markup) or decide what is drawn (its length compared or tested, its first row, a hook's dependency); every other use is a read named in `HELD` with why it is the cut's own figure, or the test fails. A list made from a cut row for row (map, sort, reverse, slice, toSorted, a spread copy, `Array.from`) is the cut; a filter of it kept under a name is a read, and drawing it marks the cut drawn. A map in markup followed by a figure (a length, a reduce, a spread) is a read. A cut a server builds into an email or a post draws no markup: its figure is held by its own test (CF4). A cut a helper makes and hands back is not followed — src/utils/searchMatch.js `capMatches` hands its own count of the rest (`more`), the one figure its callers draw.

THE GUARD: tests/cut-figures.test.mjs (the walk and its ledger; the shapes it finds and leaves; CF1 Reports' Deals at risk, CF2 the rhythm grid and the Coaching flag, CF3 the Distribute Leads rail, each rendered past its cut; CF4 a delivery's "more rows" over 669 groups; CF5-CF7 the three panels of shares; CF8 `groupsOf`, the builder's footer and the words); tests/record-owner.test.mjs MR4 (the Stuck Deals tile, §0.352).

## 18b179. Which Records Are A Member's Is One Rule: Their Owner Id, On Every Screen And Job; A Name Is A Label (hard rule)

**Origin (§0.349, 13 Dec 2026 — OPEN_ITEMS "Left by §0.328" (c), §1 item 8; Jeff, 13 Dec: "Rep-deals rule", then "All Recommended (Recommended)" — option A on all fifteen questions of docs/design/rep-deals/DESIGN.md §9, recorded in ANSWERS.md).** Which deals are a rep's was decided four ways: Home by the stored name, an unassigned deal every rep's; Reports by `salesRep || assignedTo`; Sales Manager by either name, so one deal could count for two reps; the digest by owner id. About sixty sites across the screens and functions decided "whose" by a stored display name, while every record the client holds carries its owner id (docs/design/rep-deals/MAP.md). A rename moves no record (users.mjs writes only the users row), so a renamed member's records fell off their figures, two members of one name pooled, and a name typed for nobody counted as somebody's. B1 built the rule and THE GUARD with no behaviour change; B2-B13 move the sites onto it, one batch each (DESIGN.md §3).

1. **A record's member is its owner id** (`src/utils/recordOwner.js`, pure): the `usr_` app id the six owned tables carry (`ownerIdOf`, trimmed; blank is none), never the display name beside it (`salesRep`, `assignedTo`, `author`, `accountOwner`, `assignedRep` — `OWNER_NAME_KEYS`, frozen, which _ownership.mjs re-exports as `OWNER_NAME_COLUMNS` for the writes that resolve a typed name). Both ids must be known: an unknown caller never meets an unassigned row, and a Clerk id handed in matches nothing (`memberIdOf`). A set of members is built only by `memberIdSet`, which never holds a null; `inMembers` matches nothing on an empty set. An org named (`{ orgId }`) is asked — named as null, or a record with no org, fails closed. The app-id check is one copy (`isAppUserId`; _ownership.mjs and activityView.js import it), and the scheduled jobs' `ownedBy` (_jobRoster.mjs) is the rule (`recordsOf` in the member's own org).
2. **"Unassigned" is decided by each reader, by a named function**: a figure counted against a member (a quota, an attainment, a leaderboard row, health) reads `isOwnedBy` / `recordsOf` — an unassigned record is nobody's (Q1); a Mine list that shows the open pool reads `isMineOrOpen`, one that does not `isOwnedBy` (Q3); the "Unassigned" of a filter or a group is `hasNoMemberOwner` — no owner, a removed member's id, or a name typed for no member, one meaning everywhere (Q2).
3. **Whose a record is, drawn, is the owner's current name, by id** (`ownerShownOf` over `rosterById`; `ownerWords`, Q4): a removed member's record reads "Name (former member)", a name typed for no member "Name (not a member)", none "Unassigned"; a file's cell is the plain name (`ownerExportName`), so an import sends it back as today. No stored name is rewritten.
4. **A figure against a quota reads `quarterAttainment` over the rule's deals, and a person is found by id** — a picker's value an id, its label the name (B2-B12). Each batch adds the readers its screens need when it first uses them (`repChoices`, `memberChoices`, a team's and a territory's member ids — not in B1; since B3 a team's and a territory's: `teamIdOfMember`, `teamMemberIds`, `territoryNamesOf`, `standsInTerritory`, src/utils/teamMembership.js, rule 8).
5. **Records that hold only a name stay matched by name, held and said** (Q14 A): a SPIFF claim filed before its `rep_id` (since §0.367 one with an id is its member's by id, rule 18; the name read only until the backfill), the recommendation log, the alert ledger and the public API's filters — each a HELD line with its why. The Manager narrowing by `managedReps` names stays as it is (Q11 A: no row holds the list); the three ways a Manager is narrowed are named under "Roles live in Clerk, not the database".
6. **THE GUARD** (tests/record-owner.test.mjs): every `.js`, `.jsx` and `.mjs` under src/ and netlify/functions is parsed (@babel/parser) and walked with its bindings. A decision keyed on a record's stored name, or on a member's name, team or territory — shapes D1-D8: compared, looked up in a set, handed to a membership predicate, a person found by it, a lookup keyed by it, a query on its column, unassigned decided by it, and on a screen an owner id decided by hand — — read through String(), a trim, a case, a key helper (`nameKey`, `resolverKey`, `searchKey`) and either side of `||` / `??` / `?:`, its key a registry read, a literal name key or one every call hands in — fails unless HELD, each entry its count, the batch that removes it (or kept) and why. The ledger is a ceiling on its entries and its sites (`CEILING`, 140 entries holding 182 sites at B1, 136 holding 178 at B2, 125 holding 167 at B3 — fourteen moved onto the rule, three kept added with Jeff's words; 115 holding 151 at B4 — the Viewing slice's ten and Pipeline's dead Team filter; 111 holding 147 at B5 — Pipeline's five moved onto the rule, one kept added with Jeff's words; 102 holding 138 at B6 — Accounts' Owner filter, its Unassigned and its Mine, and Contacts' and Leads' Mine, moved onto the rule): each batch lowers it by the entries it removes; raising it is Jeff's call, said in the guard with his words. Its reach is stated in its header; a name reached another way is a batch's own pin.

7. **Home is the member's own (B2, §0.350; Q1, Q3, Q5, Q6, Q7 A).** `myIdHere` (App.jsx) is the member's app id once their row is the active org's, else null — nothing is theirs before. Home reads every loaded record, never the Viewing slice: its deals and activities through `recordsOf(myIdHere, rows, { orgId: activeOrgId })` — the greeting's pipeline, the quota card, + Commit, Closing this quarter, deals advanced, Worth Your Attention, the This week activities — and its tasks through `isMineOrOpen` — the plate, the greeting's overdue and today counts, still open and done this week, the member's and the open pool. The quota card is `quarterAttainment(member, theirDeals, currentQuarter(fiscalStart, now))`; its words say the percent as it is, its bars stop at full. The feed names an activity's owner by id (`ownerWords`). Pinned reports and the deal links read `visibleAllPipelines`, unsliced since B4 (§0.354, rule 9); the SPIFF list stays by name until B13 (by id since §0.367, `claimsOfMember`; a claim with no id by the member's name until the backfill). A row a screen adds takes the stored row the server answers (the History tab's log since §0.350), so it carries its org and owner.

8. **Sales Manager reads the rule (B3, §0.351; Q1, Q9 A; Jeff, 13 Dec: "List, then name", "Under every list", "Fix in B3", "One rule everywhere", "Member's side only", "Move it in B3").** `buildRepStats(rep, …, period, orgId)` reads each rep's deals, activities and tasks through `recordsOf(rep, rows, { orgId })` — the digest's input, so a rep's Closed, Quota and attainment are Home's — and the red flags' lost deals the same list; Administration's yearly won is `isOwnedBy(o, u, { orgId: activeOrgId })`. A roster row carries no org: the org is `activeOrgId`. The viewer is found by `myIdHere` (`rosterById`). **A team's members are decided from the member's side:** their team id, the stored team name only where they hold none (`teamIdOfMember`, `teamMemberIds`); the team's own list is not read. The Monday team digest picks a Manager's reps by the same rule (`teamRepsOf`, over the org's teams list read in the manager's org; a users row holds the team id in `profile.teamId`). **A territory's members are its list's** (`holdsMember`: an app id or a Clerk id), **else the name on the member's profile** (`territoryNamesOf`, `standsInTerritory`); a rep on two lists is drawn in each group, each group's header counting them, the board's total once; every label of a rep's territory — the Forecast row, the Team card, the export, a board row's subtitle (the group it sits under) — reads that rule, never the profile field alone. Stuck Deals and its tile read the deals the reps on screen own, in the org (`memberIdSet`, `inMembers`), each named as its owner is now (`ownerWords`). Left by name: the 1:1 task's assignee as written (the SPIFF claims by id since §0.367, rule 18). (The Viewing slice is set by id since B4, rule 9.)

9. **The Viewing slice is one rule (B4, §0.354; Q5 A; Jeff, 14 Dec: "Add the banner (Recommended)", "Hide mine, say so", "Follow the slice").** `viewingRep` is a rep's app id, set only as the move Sales Manager's Pipeline and Their pipeline ask for is taken (since §0.368 a move as data, `setActiveTab('pipeline', { viewing: rs.rep.id })`, rule 19; until then `setViewingRep(rs.rep.id)` before the move) and cleared only by a banner's Clear or an org switch. It narrows the Pipeline board and the Tasks tab alone — to the rep's own records by owner id in the org (`slicedTo`, src/utils/viewingSlice.js, over `recordsOf`), whatever Mine or All says — and the phone's TASKS badge, which counts what the Tasks tab shows. Each says so: `ViewingBanner` (module scope) — "Viewing <pipeline | tasks> for <name>", the rep's current name by id (`viewingNameOf`; "Unknown member" for an id no member holds; on Tasks, which waits for no team, "a member" and why until the team is read), and a Clear. App narrows no list it hands out by the slice: `visibleAllPipelines` and `visibleTasks` are the role's (`isRepVisible`), so Home, Reports and Quick log never read it. Under a slice the Tasks tab's words are the rep's ("What's on <name>'s plate"), and the viewer's own calendar is neither drawn nor counted, said instead ("Your calendar is not shown while viewing <name>"). The Viewing bar stays drawn nowhere — its old file, ViewingBar.jsx, deleted in §0.368 — its rebuild filed (DESIGN.md §6). Tasks' Mine is the rule too (`isMineOrOpen`, the member's own and the open pool, in the org); a task kept from the copy sent carries the org it was sent to.
10. **Pipeline's filters are the rule (B5, §0.355; Jeff, 14 Dec: "Owners of deals", "Match nothing, say so", "Open as it is, Reset to All", "Hold it in the ledger").** The Rep box offers members by app id, by their current name: every active rep and every member who owns a deal the role sees in this org, in any pipeline, whatever their role or standing — never a name off a deal, never an "Unassigned" choice; namesakes told apart by email (`repChoices`, src/utils/repFilter.js). "Me" is the viewer by id, matching nothing while they are not known here (`repIdsOf`); the Rep and Territory filters are `inMembers` in the org, a territory's members its list, else the profile's name (`territoryIdsOf`); Mine is `isMineOrOpen`. The box opens on the filter as it stands — none is All reps, for every role — and Reset is All reps. A saved view (this browser's, per org) stores ids; an old view's name is the ONE member of exactly that trimmed name, else held — matching no deal, its chip greyed with why, the name drawn disabled in the box, the board saying so, the view's other filters applied still (`repEntryOf`, `viewFiltersOf`; the one kept ledger entry). A held value is drawn as itself, disabled (§18b153). The board says when the filter can match no deal (`repFilterNote`): a held rep, "Me" or Mine with no member record, Mine over another member, a Rep filter on anyone but the rep the Viewing slice shows. The Rep column, the phone card and the export name the owner by id (`ownerWords`, `ownerExportName`). A deal kept on screen from what was sent carries the org it was sent to.
11. **An account's owner is its owner id; its Assign Rep is a name of its own (B6, §0.356; ANSWERS.md Q10 A, Q3 A; Jeff, 14 Dec: "Add Assign Rep filter", "Separate columns", "None, say why", "Pipeline's rule + you").** The Accounts tab's Owner box offers members by app id and current name — for a role reading the whole org (`crmReadScope` 'all'), every active rep, every member who owns a live account it sees here, and the viewer; for any other, the viewer alone (`ownerChoicesOf`, src/utils/accountOwner.js). The Owner filter is `isOwnedBy` in the org — an Assign Rep is never the owner — and Unassigned is `hasNoMemberOwner` (`ownerFilterHolds`); the Assign Rep, a typed name with no id, has its own box and filter, by that name (`assignRepHolds` — the one name decision B6 keeps, out of THE GUARD's reach and pinned by tests/account-owner.test.mjs). The Owner cell, sort and search read the owner by id in Q4's words, the Assign Rep only where there is no owner at all (`ownerCellOf`; since §0.368 also where the owner is a former member with no name left, its hover saying so — ANSWERS-2 Q5 A, rule 19); the export's Owner column is the owner alone (`ownerExportName`) and the Assign Rep its own column, so a file sent back moves no owner. Mine is the rule in the org — Accounts and Contacts `isMineOrOpen`, Leads `isOwnedBy` — and a viewer with no member record here sees none, the list saying why (`mineNoteOf`). A tab that draws an owner by id waits for the team (`TAB_LISTS`). A copy kept from what was sent carries the org it was sent to; an import reads its rows back once every request has answered, never while a later one is in flight.

12. **Reports holds a member's records by id (B7, §0.361; Jeff, 14 Dec: Q8 "Their own records by id only", Q9 "Both", Q12).** Two sets of member app ids, null for no narrowing (src/utils/reportScope.js): the role gate (`gateIdsOf` — an Admin and a Dispatcher the whole org, a Manager their team by team id and themselves, anyone else themselves; a viewer with no member record here nobody, told so) and the Rep / Team / Territory slice on top of it (`sliceIdsOf`, `bothIds`). Every list the tab reads — deals, activities, leads, tasks, Activity History's deals and tasks — is `recordsIn` that set in the org; a pick the choices no longer hold is none (`pickIn`). A row a member who sells in scope (`sellersIn`, §18b183), whose plans are the scope's quota; "per rep" and the activity grid the active reps. A Dispatcher, who is sent no quota, reads none — their own included — and is told who does. The builder's Accounts source holds the accounts the set owns and every account holding one of its deals (a Sales Rep's their own), while which account a deal stands on is read from the whole list (`allAccounts`): a narrowed list must never decide where a record belongs, only whether it is drawn. A row kept on screen after a write carries the owner id and the org the server gave it, or is read back — a list read by id misses one that has neither.

13. **Reports counts as every other screen does (B8, B9, §0.362; Jeff, 13-14 Dec: ARR only, Q2, Q10, Q11, Q13, Q14).** A figure set against a quota counts the wins of the members whose quota it is, by owner id (`teamWonOf` over who sells, §18b183) — an unassigned win is in Closed won and in nobody's attainment; with no quota in view, every win. Money is `arr` alone. A deal's period is `periodDayOf` (pipelineReport.js): a closed one the day it closed, an open one its forecast, else its creation — on the tab, in the builder, and in a saved, pinned or emailed report. A report reads the same records wherever it is run: `roleGateOf` and `reportDataIn` (reportScope.js) are Home's, held to the tab's by a parity test. A box of members is by app id, its labels their names now (`memberChoices`); a member with no name is not offered where a name is what the server is asked for. What a save says ("Saving…", "✓ Saved", a refusal) is tied to the place it was pressed, and a landed one closes only the screen still showing what it saved. No deal stores a competitor: who a deal was lost to is read from its reason (`lostToOf`), and no win is counted against one. tests/report-scope.test.mjs, tests/report-saves.test.mjs, tests/home-pins.test.mjs.

14. **Activity History, and a report on one record (B10, §0.363; Jeff, 14 Dec: Q6, Q8; 16 Dec: "Make them work").** Which records a member may pick — the history's pickers and the report builder's record filter — is `historyListsOf` (reportScope.js) under the role's gate, never the slice: a rep's own by id, a Manager's what their Reports reads, the whole org's for an Admin and a Dispatcher. A report names a record by its app id (a filter of kind `record`, op `eq`); the name beside it is a label, `whereLabel` draws the name it has now, and no prompt is offered or may name one (`filtersFor(source, { records: false })`). Whose a log is has one rule for the screen and the report — `belongsToAccount` for an account, `contactLogs` for a contact, the log's `opportunityId` for a deal — read over every deal and contact the viewer may read, so a new reader of `runReport` hands in `linkDeals`, `contacts` and `allAccounts`. A deal on a timeline, and in the tiles beside it, is `dealDayOf` (historyEvents.js). A member's address is looked up by owner id, only for a role whose directory holds emails. An Activity report by month cut to what fits keeps its latest months (`cutRows`, one rule for the builder, Home and a delivery; §18b180's count stands over it). A drawn test of a screen that keeps what it works out uses tests/helpers/keptReact.mjs: renderToStaticMarkup mounts afresh, so a stale list of deps passes every test. tests/history-report.test.mjs, tests/history-screen.test.mjs.

15. **A report's members, and what an email holds (B11, §0.364; Jeff, 14 Dec: Q14).** A report's Owner, Assigned to and Rep read the owner id on the org's roster (`ownerReader`, reportQuery.js): drawn and grouped under `memberLabels` — the name now, namesakes told apart by their place, never by email — and filtered by the bare current name, a name nobody has said. Every reader of `runReport` hands in `settings.users`. An emailed report runs over `reportDataIn` under `roleGateOf`, the lists its owner's GETs give them (`loadReportData`), only those `listsReadBy` names: a new field that reads another list adds it there. A scheduled run takes its slot by compare-and-set on the schedule as read BEFORE any send and stamps its own keys in SQL after (`claimSlot`, `stampRun`); the slot goes back only when nothing went and every failure is `refused` (`outcomeOfSend`) — a new send on that path says how it ended. A save of the report writes its schedule only when the body names it.

16. **The owner a save names (B12a, B12b, §0.365; Jeff, 13 Dec: Q12 A, Q13 A; 17 Dec: "Refuse it", "Fix it now", "Say it, fix later").** Origin: until §0.365 the name typed decided, over a roster each warm function cached 30 s — a deactivated member or an open invitation could be given records, a name for no member stored a record owned by nobody, and a Sales Rep could hand a deal on. One rule decides it for a deal's create, save and bulk PUT, a task, a lead, a contact and an account's `accountOwner` (`decideOwner`, src/utils/ownerDecide.js, pure; read by `ownerDecided` / `ownersDecided`, _lib.mjs, over a roster read fresh each request and the caller read fresh): an `ownerId` named anew decides, else the name (`membersNamed`, trimmed, any case); the member is of this org, active and joined (an open invitation refused whatever its flag), their roster name written beside the id; a name the record holds is never asked (`sendsHeldName`), nor the owner it has (a deactivated owner keeps their records); an id named anew beside a name that is not that member's, the held name too, is a 409 `stale` — until §0.366 the name decided, every edit screen sending the stored id beside it — since §0.366 the pickers send ids (rule 17) (DESIGN.md B12a's equal-id rule departed). A refusal is the rule's own code and words (`OWNER_WORDS`, `ambiguousWords`: 400 `notMember`, `noOne`, `invited`, `inactive`; 409 `ambiguous`, `stale`; 403 `ownerGate` in `dealGate` / `leadAssign` / `leadReassign`), answered before any write (`ownerAnswer`, held in `refusal` so the gate matrix reads it). A Sales Rep's deal names only themselves — a blank keeps it, an unassigned deal she can see she may take; a lead keeps §0.58's gate. A bulk save decides every row over one roster read and is refused whole by the first kind of `OWNER_REFUSAL_ORDER`, naming its records (`rowsRefusal`) — when any row's owner is decided or named, every row it writes carrying both columns, its stored ones where nothing was decided (`rowsWithOwners`); a row the read rule hides is an id of no record — asked of nothing, never written. A deal a rep may not read is never answered (`mayReadDeal(ownerAsWritten(row))` after the write rule), and for a rep whose org hides unassigned deals the write's own filter is her rows alone (`readHeldWrite` over `ownerOnlyWrite`; §18b135 rule 1 narrowed). Every name a write stores, and every decision a name keys, reads the caller fresh (`resolveCaller(…, { fresh: true })`); a cached read is a label, named in the GUARD's ledger with its why. A screen offers as owner only who may own (`ownerPicksOf` / `mayOwnRecords`, src/utils/ownerPicks.js), a held one drawn as itself (§0.320). Left on the older name rule, filed: the contact and account bulk PUTs (OPEN_ITEMS "Left by §0.365"; activities and the bulk POST imports too until §0.369 — rule 20). THE GUARD: tests/owner-decide.test.mjs, tests/owner-picks.test.mjs; tests/integration/owner-ids.itest.mjs on the database, its own orgs.

17. **The owner a picker sends (B12c-B12f, §0.366; Jeff, 17 Dec: "Keep edits, name owner", "Check whole file", "Reps + lead owners", "Same as owner pickers", "Leave it", "Screen only, file it").** Origin: after §0.365 every screen still sent the owner's name with the stored id beside it, so the name decided — a window opened before a reassignment undid it on save, a record named for no member read as typed text, and a refused later part of a deals CSV left the earlier parts saved. The deal window's, the task rail's and the contact rail's owner pickers are one select of members by app id (`OwnerSelect`, src/components/ui/OwnerSelect.jsx; no free text), the Leads pickers and the lead window lists by id, all over one composition (src/utils/ownerPicks.js): a deal's, a contact's and a lead's Pipeline's rule + you (`ownerOptionsOf` over `ownerChoicesOf`), a task's every member (`taskOwnerOptionsOf`), the round-robin every active joined rep and every lead owner, the viewer never added (`leadRouteOptionsOf`, counted by owner id — `leadRoutingOf`), each kept by `mayOwnRecords`; a Sales Rep's contact picker herself alone (`ownerBlankOf`; the server still takes any active member — filed). A value the options leave out is drawn as itself, disabled (`heldOwnerOption`; a name no member holds `HELD_NAME`, never a member); a none with no blank offered the disabled placeholder. A save sends what `ownerSaveOf` builds — untouched, neither key; a pick `{ ownerId, fromOwnerId }`, the owner it opened on, never the name; a create its pick with the name blank — and the server refuses an update naming the owner anew from an owner it no longer has: 409 `stale`, nothing written, `current: { ownerId, name }` and the record's own words (`decideOwner` step 5b, `OWNER_WORDS.moved`), asked after the rep gate and every endpoint's ownership and read rules, so `current` reaches only a caller who may save the record; a pick of the owner it has now is taken whatever its from. A screen refused so keeps the pick and every edit and adopts `current` as the owner it opened on (`adoptedOwnerOf`); its second Save gives the record to the pick. The deals CSV import asks the server's dry run of every part — `?check=true` on the bulk POST and PUT, the bulk branch's own refusals in their own order, answered `{ checked }` before its first write, a single body a 400 (`CHECK_LIST_WORDS`) — before it sends a row (`precheckDealImport` over `checkBulk`); a refusal is "Nothing was imported." with the file's rows (`precheckWords`), an answer that proves nothing `CHECK_UNPROVEN`. A reassignment text goes by the id sent and the id landed. THE GUARD: tests/owner-pickers.test.mjs, tests/owner-picks.test.mjs, tests/owner-decide.test.mjs; tests/integration/owner-picks.itest.mjs on the database, its own orgs.

18. **A SPIFF claim's member, worth and moves (B13 and the SPIFF claims endpoint hardening, §0.367; rep-deals ANSWERS.md Q14 A; batch-plan ANSWERS-2.md Q4 A; Jeff, 17 Dec: "Go (Recommended)", "Once, after prod ship 2 (Recommended)", "Org-wide, screen by id (Recommended)", "Server works it out (Recommended)", "Won deal, active, own (Recommended)", "Status forward only (Recommended)").** Origin: a claim named its rep by name alone, so a renamed rep lost her claims from Home and her Manager's list and a new member taking a removed one's name gained them; a claim was read by whoever could read its deal, a Dispatcher's every one among them; the server stored whatever amount, multiplier, ARR and names a request sent, on any deal at any stage and any SPIFF; a rep could re-point her pending claim and a Manager move any status to any other. A claim is its member's by app id, `spiff_claims.rep_id` (nullable, `spiff_claims_org_rep_idx`; db/apply-spiff-rep-id.mjs, applied before any code named it), one rule for the server and the screens (src/utils/spiffClaims.js): whose — `isOwnClaim` by id, a claim filed before the column by the name it holds, trimmed and in any case, until the backfill after prod ship 2 (two kept ledger entries); drawn — the member's current name by id (`claimRepNameOf`); who reads — `claimReadOf`, an allowlist: an Admin and a Manager every claim of the org, a Sales Rep her own (the GET narrowed in SQL to `rep_id` hers or none, then `isOwnClaim`), every other role none, no statement run — a claim no longer follows its deal; what it is worth — `claimFigures`, from the SPIFF and the deal as stored, to the cent (flat its amount; pct the deal's ARR times the percent, none with no deal or ARR, a negative ARR refused naming the deal; multiplier rounded to three places, then above 0 to 999.999, its amount 0), a SPIFF the rule cannot read a 400 pointing to the SPIFF board, the body's figures, names, status and times unread. A new claim names an active SPIFF and, where it names one, a Closed Won deal (a claim with no deal still allowed; rep-deals Q14 A) — a Sales Rep's own by owner id, asked before its stage (403 `notYourDeal`) — and its member: a Sales Rep's herself, read fresh (her body's `repId` and `repName` unread; no row or no name a 403), an Admin's or a Manager's the member picked by id, any member of the org, deactivated or invited too, asked as a `member` link (none a 400, `CHOOSE_MEMBER_WORDS`); the deal held as read in the batch (`dealAsRead`, else 409 `stale`), the pair by `pairFree`, a holder the caller may not read answered as the pair alone (`held`). After filing the status moves forward only — pending to approved or rejected, approved to paid (`CLAIM_MOVES`, else 409 `move`) — held in the write from the status it moves, a `fromStatus` other than the stored a 409; the time and the approver the server's; the note a rep's own while pending, a Manager's or an Admin's any time; the deal, SPIFF, member and figures fixed — named with another value a 400 in words (`fixedFieldRefusal`), sent back as stored nothing (`sameStored`); no PUT builds a row. A Manager's reach stays org-wide on the server; Sales Manager narrows a Manager's list to their team's Sales Reps by id (`claimInMembers`). The claim window is offered on a Closed Won save only where a press could land (`mayOfferClaim`); an Admin's or a Manager's picks the member by id — active, joined Admins, Managers and Sales Reps, opened on the deal's owner, a held one sent only while their row exists (`claimRepOptionsOf`, `claimRepSendable`) — and sends no figure (`claimBodyOf`) under one id per deal, SPIFF and member (`claimKeyOf`), adopting only its own 201, else reading the claims again, a `held` pair kept for the session (`spiffPairsHeld`); Home's card is `claimsOfMember` by `myIdHere`; Sales Manager adopts the claim an Approve or a Reject answers; a claim with no amount, or a multiplier claim with none, reads a dash. THE GUARD: tests/spiff-claims.test.mjs, tests/record-owner.test.mjs (MR3, MR4, the ledger), tests/spiff-rep-id.test.mjs; tests/integration/spiff-claims.itest.mjs on the database, its own orgs, with spiff-double, spiff-race, sales-links and in-org.

19. **The slice's move, a new record under it, an account's Owner and its owner drawn (the rep-deals follow-ups A1-A4, §0.368; batch-plan ANSWERS.md Q16; ANSWERS-2.md Q5 A; rep-deals ANSWERS.md Q2 A, Q3 A, Q5 A, Q10 A; Jeff, 18 Dec: "Screen only, file it (Recommended)", "Reports line (Recommended)", "Use "Closed won"").** Origin: Sales Manager set the Viewing slice before its guarded move, so the leave guard's Stay here left the board's next visit sliced with no banner; under a slice New deal and New task opened on no one, the viewed rep's list left unsaid; no screen could change an account's owner, and an account edit sent its stored owner whole, so a rail opened before a reassignment wrote the old owner back; an account's owner was drawn by its stored name in the header's search, Meeting prep and the merge and duplicate cards, and the merge windows compared stored names. **The slice is set only as its move is taken:** a press asks for the board with it — `setActiveTab('pipeline', { viewing: <the rep's app id> })` — a move as data (`pendingMoveOf`, src/utils/viewingSlice.js) that the leave guard holds and App's `arrive` takes (`arrivalOf`): at once, or by the guard's Save changes and continue / Discard changes and continue; Stay here drops it and sets none; a move pressed in an org since left does nothing; a `viewing` that is no app id clears the slice, never sets one by name; a plain move leaves the slice as it stands. No screen sets the slice itself (Sales Manager holds no `setViewingRep`). **Under a slice** a new deal made on the board (its two buttons, N, O) and a new task made on the Tasks tab (its button, T) open on the viewed rep by id (`sliceSeedOf` — on the screen the slice is drawn on alone; null elsewhere, which clears a seed left from before); the window decides whether it offers them and, where it does not, says why once the team was read — the deal's Sales Rep empty and required, the task the viewer's unless another is picked (`sliceSeedNoteOf`; the team unread, the load's words); a seed's owner keys never ride the task form (`seedOwnerOf`), so a create sends the picker's owner alone. **An account's Owner is picked on its rail by id**, on the contact's rule (`ownerOptionsOf` over the org's live accounts; `ownerBlankOf`: a Sales Rep herself alone and no Unassigned — the server not gated, filed; an Admin's or a Manager's edit Unassigned too; a create on the viewer): an untouched Owner names neither owner key (`ownerSaveOf`, `leaveOut`; useAccounts sends `sentBody` and keeps `shownRow`), a pick `{ ownerId, fromOwnerId }`; a stale pick is the 409 with `current`, the rail open with every edit, `current` adopted as its from (`currentOwnerOf`, `adoptedOwnerOf`). The Assign Rep stays a typed label (Q10 A); a name its suggestions leave out is said as kept, never as "not an active member" (`HELD_LABEL_WORDS`). **An account's owner named beside other facts is one line by id** (`accountOwnerLineOf`, src/utils/accountOwner.js): the member's name now in Q4's words; with no member owner and an Assign Rep, "<owner words> · Assign Rep <X>" — the header's search rows, Meeting prep, the merge and duplicate cards and Reports' glance; a task popup's owner `ownerLineWords`; the Owner cell draws a former member's account with no name left as its Assign Rep, the hover saying so (ANSWERS-2 Q5 A). The merge windows compare owners by id (`ownerCase`, src/utils/mergeWindow.js): one owner id is no conflict whatever names it was saved under, a survivor owned by id is never filled from the record merged away; what is sent is unchanged — the stored name, merge.mjs's pick by name filed. Under Mine with Owner Unassigned, Accounts says how many accounts a former member owns are under All (`mineNoteOf`'s `formerOwned`); no list changes (Q2 A, Q3 A). **Every owner select is one composition** — fed by `ownerOptionsOf` / `taskOwnerOptionsOf`, the SPIFF claim's "Claim for" named on its own rule (rule 18) — and the four record pickers (the deal window's Sales Rep, the task rail's Assigned To, the contact rail's Assign Rep, the account rail's Owner) are held while the team is not read: disabled, the load's words beside each, the stored owner said in them (`heldOwnerOption`'s `unread`). **Reports' Performance says the won deals no member owns** to an Admin or a Manager reading the whole company — "Closed won includes N won deals ($X) with no member owner — they count toward no one's attainment.", one deal "it counts" (`noOwnerWinsLineOf`, `showsNoOwnerLine`, src/utils/reportScope.js); no figure moves. THE GUARD: tests/viewing-slice.test.mjs VS7, VS8; tests/owner-picks.test.mjs (WIRING, the unread hold, the slice note); tests/owner-pickers.test.mjs (the task rail's seed, the account rail run as written); tests/account-owner.test.mjs AO1, AO6; tests/merge-undo.test.mjs T25; tests/report-scope.test.mjs.

20. **Every import row's owner, and who logged an activity (the rep-deals follow-ups B, §0.369; the batch plan's step 31; batch-plan ANSWERS-2.md Q100 A; rep-deals ANSWERS.md Q4 A, Q10 A; Jeff, 18 Dec: "All four imports (Recommended)", "Refuse whole file (Recommended)", "As creating one (Recommended)", "Pick on the import (Recommended)", "offer the same choice on contacts and accounts imports").** Origin: the four CSV imports' bulk creates resolved an owner by name (`stampOwnerIds`) — a name for no member or for two saved the row owned by nobody, said on the Results; a deactivated member or an open invitation was taken; a Sales Rep's deals or leads file could name anyone — while a deal's blank Sales Rep and a new contact were the importer's by a rule of their own (`importerOwners`), and only the deals import was checked before its first write; an activity's author was the name a screen sent, resolved by name, and an edit naming another moved it. **Every row of a bulk create is decided by the single saves' rule** (rule 16): `ownersDecided(rows, { entity, …, create: true })` in leads.mjs, opportunities.mjs, contacts.mjs and accounts.mjs — a Sales Rep's deals and leads naming only herself, contacts and accounts not gated, as their single saves; a file naming anyone who cannot own records is refused whole, nothing written, every row of the first kind named (`rowsRefusal`, `GATE_ROWS`); no bulk create answers owner names. A row naming no owner is decided by `importBlankOf`: a lead as creating one (an Admin's or a Manager's none, a Sales Rep's hers — the pool can hide it from her); a deal, contact or account sending a null `ownerId` beside a blank name none — an Admin's or a Manager's alone, a Sales Rep's a 403 in the record's words; an account asking nothing an Admin's or a Manager's none, a Sales Rep's hers; anything else the importer's by id. **Asked before the first write** (src/utils/importCheck.js): the deals and leads bulk POSTs' `?check=true` (every refusal of the bulk branch, `{ checked }`, a single body a 400 — `checkNotListOf`), the contacts and accounts bulk POSTs' `?check=owners` (the owners alone — their rows link records an earlier part makes; a `?check=true` there a 400 in words, `checkOwnersOnlyOf`, never a write); the leads, contacts and accounts screens ask by `precheckImport` (the deals by §0.366's `precheckDealImport`) before any row, any company the contact import makes, or the accounts' first level — a refusal "Nothing was imported." naming each row by its row in the file (`_row`, never sent), an org switch stopping it. **A blank goes where the import says:** an Admin's or a Manager's deals, contacts and accounts imports draw "Rows with no Sales Rep go to", "Rows with no Account Owner go to", "New contacts go to" (`BLANK_CHOICE`) — an `OwnerSelect` of who may own that record, and Unassigned; the deals' and contacts' open on Me, the accounts' on Unassigned (Jeff, 18 Dec: "Unassigned"); a Sales Rep sees none, her blanks hers. The choice lands on new rows naming no owner alone — an app id or null, never a name (`blankOwnerIdOf`, `blankOwnerKeysOf`); with no id known nothing is sent. It is drawn and sent from one value (`blankChoiceOf`; a held one drawn as itself, §0.320), and while the team is unread the choice and the Import buttons are held (`choiceUnread`). Each import says what a blank and a named owner do (`importOwnerWords`). A company the contact import makes is the importer's by id, whatever the choice (Q100 A). **An activity is logged by its caller** (`activityOwnerOf`, src/utils/activityOwner.js): a create the caller's app id and roster name, read fresh, the body's `author` never read, another `ownerId` a 400; an edit never moves it (the pair out of the SET, another `ownerId` a 400); an Undo the stored owner by id in this org, any status; no screen sends either key, and the dialog draws the owner by id. Not built: a member's rename carried onto the names records hold (rep-deals Q4 A — a stored name is history) and the Assign Rep by id (Q10 A). THE GUARD: tests/import-owners.test.mjs (RULE, HANDLERS, SCREENS, GUARDS, DRIVEN); tests/integration/import-owners.itest.mjs on the database, its own orgs; tests/owner-kept.test.mjs; tests/import-links.test.mjs; the gate matrix's lines.

THE GUARD: tests/record-owner.test.mjs (MR1 the rule on made-up rows — two members of one name, a renamed member, a wrong-case name with no owner, another org's row carrying the member's id, a null caller, a Clerk id, a removed member, a name typed for nobody; MR2 `ownedBy` agrees; MR3 Home rendered on MR1's org — a renamed member's win, a namesake's, an unassigned and another org's row, an Admin's plate, the slice, an unknown member, the words past 100%; MR4 Sales Manager rendered — every sub-tab as an Admin and a Manager: a rep's figures Home's, a renamed rep, a namesake, the viewer by id, the Manager's team by id and by name, the territory groups, chips, totals and labels, Stuck Deals; MR5 the team and territory readers; tests/job-roster.test.mjs the digest's team rule, one with the tab's; MR6 in SUITES; THE GUARD and its teeth; tests/viewing-slice.test.mjs VS1-VS8 the Viewing slice, rules 9 and 19; tests/pipeline-filters.test.mjs PF1-PF5 Pipeline's filters, rule 10; tests/account-owner.test.mjs AO1-AO6 Accounts' owner and the Mine lists, rules 11 and 19; tests/report-scope.test.mjs Reports' gate and slice, rule 12, its no-owner line, rule 19; tests/import-owners.test.mjs the four imports' owners and an activity's, rule 20). tests/job-roster.test.mjs's NAME_KEYED stays, the jobs' own.

## 18b178. The Hourly Alert Job Runs In The Background Under A Lease, Each Org In Its Own Share Of The Time; Every Send Is Bounded; Four Passes An Hour (hard rule)

**Origin (§0.348, 9 Dec 2026 — OPEN_ITEMS §1 item 7.6, batch D; Jeff, 9 Dec: "Fix it, own batch", "Background run", "Failed (500)", "Perishable first", "Say it, don't resend", then on its review "Tick every 15 min", "Text anyway" — each Recommended).** The hourly alert job ran as the scheduled function itself, which Netlify stops at 30 seconds, and had no deadline of its own. It went through every org's deals in one loop, then the overdue tasks, then the renewals. No email or text it sent had a time limit, and neither did the org's rules. One org's slow mail service, text service, Slack or rule webhook could use up the function's whole time; Netlify then cut it off mid-run, so whatever came after, including other orgs' alerts, never ran, and nothing said which. How long one tenant's endpoints took decided whether another tenant was alerted.

1. **The run is a background function's, under a lease.** pipeline-alerts.mjs is scheduled every 15 minutes. It signs its tick for this job (`JOB_TRIGGERS['pipeline-alerts']`: its own header and derived key) and hands it to pipeline-alerts-background.mjs through the one dispatcher (`dispatchJob`). The background function then:
   - checks the tick (another job's tick is a 403);
   - checks the site (`JOBS_ENABLED`);
   - takes the lease (`pipeline-alerts.lease`);
   - runs `runPipelineAlerts` at the tick's own instant, its time `BACKGROUND_BUDGET_MS` (12 minutes) counted from the tick, stamped on the job's heartbeat;
   - gives the lease back, whatever the run did.

   A run with no deadline (`started` or `budgetMs` not a number) throws.
2. **Every alert is planned and priced before any send.** `planDeals`, `planTasks` and `planRenewals` run over the run's first read, each org on its own; `itemCostMs` (src/utils/alertShare.js) prices each item:
   - a deal alert: the rep's mail and text (each only when it goes), its ledger row, the Slack post, its rules as their gate asks, and the manager's copy (`followMs`). The rules' gate (`rulesGateMs`) is their worst case but never more than `RULE_FLOOR_MS`, two statements and one costliest action; the engine bounds the rest one action at a time (rule 8);
   - an overdue task: its ledger row, then its rules;
   - a renewal notice: its mail, then its ledger row;
   - the org's renewal post: the post, then its ledger row.

   The prices are the bounds. They are one list, src/utils/jobTime.js: `DB_STEP_MS` (1 s a statement — an allowance, since no statement has a timeout of its own), `MAIL_TIMEOUT_MS` (5 s), `SMS_TIMEOUT_MS` (5 s) and `SLACK_TIMEOUT_MS` (4 s), plus `ACTION_MS` for each rule action. The job, the rules engine, the backups and send-slack all read it.
3. **Each org gets its own share, fewest items first.** `orgOrder` sorts the orgs by item count, ties by id. Each turn's end is `alertShareOf(left, orgsLeft)`: what is left of the run, split evenly among the orgs still to go. A share is never below `ITEM_FLOOR_MS` (the turn's own reads `TURN_READS_MS`, a ledger read and one whole alert) unless less than that is left, and never past the run's deadline. Time an org leaves unspent passes on to the orgs after it. How many other orgs have something to say decides how much time each gets. While the floor is left, it never decides whether an org's first alert can start.
4. **An org's turn reads its own rows again**, by its org and the ids planned: its people, its active rules on the job's events, its planned deals and their activities, and its planned tasks. So a deal closed, moved or deleted, a member deactivated, or a rule switched off since the first read is not alerted. A momentum candidate's stages are read once, in the turn, and only with room for the read (§18b146 rule 1). A turn read that fails ends that org's turn and is said; every other org goes on.
5. **An item passes two gates before anything of it is sent.** First, room for its ledger read. Then, once the ledger says it was not said this week, room for its whole price. An alert already said is counted as skipped; the org's renewal post never was, as before. An item that does not fit ends the org's turn: it and every item after it are counted, never sent in part. The counts are `notExamined` deals, tasks and renewals, plus the perishable among the deals (win-chance falls and momentum candidates).
6. **Perishable first** (Jeff: "Perishable first"): within an org, a win-chance fall goes first, then a momentum candidate, then the rest, in their order (`byRank` over `SIGNAL_RANK`).
7. **Every send is bounded and says how it ended.** One reader decides how a send ended (`outcomeOfSend`, src/utils/sendOutcome.js): a 4xx, or no service here, is known not sent; any other throw (no answer in time, a 5xx, a dropped connection) means it may have gone. sendSms throws `status` with the status Twilio answered, and `notSent` when the service or the number is missing.
   - The rep's mail goes before the ledger row. A mail not known to have gone leaves no row, and the alert goes again at the next pass.
   - A text and the manager's copy go once the alert is recorded. One that may have gone is counted (`mayNotHaveGone.texts`, `.managerEmails`) and never sent again (Jeff: "Say it, don't resend").
   - A manager's text goes even when their email failed (Jeff: "Text anyway").
8. **The rules spend only the org's share, less what follows them.** The job calls `dispatchAutomations(orgId, event, data, { deadline, clock })`. When an action no longer fits (`actionMs` plus a statement), the engine skips it and every action after it, and the run says so in fixed words (`TIME_RAN_OUT_WORDS`). A rule mail carries `MAIL_TIMEOUT_MS`. An event's own dispatch hands no deadline and has `EVENT_RULES_MS` (since §0.358, §18b182 rule 2).
9. **The run says what it could not do, as a 500** (Jeff: "Failed (500)"):
   - orgs out of time and orgs not started, counted, with what was not examined (`outOfTimeWords`: the perishable ones "may not come again");
   - an alert said whose ledger row could not be written (`unrecorded`: it may be said again at the next pass);
   - every failed read before it (§18b138 rule 4).

   The body is `{ emailsSent, smsSent, overdueFired, skipped, orgs, orgsOutOfTime, orgsNotStarted, notExamined, mayNotHaveGone, unrecorded }`; a 500 adds `error`.
10. **Four passes an hour** (Jeff, on its review: "Tick every 15 min"). Netlify retries a scheduled function's 500, but a background run answers no one: the trigger's call is answered 202 at once, and the lease and the signed tick refuse a replay. So the job ticks every 15 minutes, as the backups and the exports do, and each pass sends only what the ledger has not recorded. A failed read, an org that ran out of time, or a rep's mail not known to have gone is tried again within the member's alert hour. `SCHEDULED_JOBS` holds the cadence (`*/15 * * * *`, 900,000 ms), held to netlify.toml; the health check calls the job stalled after 40 minutes.

THE GUARD: tests/alert-share.test.mjs (AS1-AS18: the plan, the arithmetic, an org's share against a slow one, the sends' endings, the engine's deadline, a DST hour, an org not started, the turn's re-read, the overdue rule's re-check, the momentum read's gate, the ledger's "already said", a ledger row not written, the hour's second pass, WIRING); tests/pipeline-alerts.test.mjs, tests/slack-alerts.test.mjs, tests/agreement-renewals.test.mjs, tests/automation-events.test.mjs (the plan's and the sends' lines); tests/job-heartbeat.test.mjs (the cadence, held to netlify.toml); tests/job-roster.test.mjs; tests/gate-matrix.test.mjs with tests/gates/ (the background function's ticked refusals and a run of its hour); tests/row-matrix.test.mjs; tests/integration/job-heartbeat.itest.mjs (the background function's lease); tests/integration/scheduled-job-orgs.itest.mjs.

## 18b177. A Webhook Subscription Posts Through The One Sender, Counts Its Failures In SQL And Pauses After Ten; Every Save Is One Rule's; Every Screen Reads One Status (hard rule)

**Origin (§0.347, 9 Dec 2026 — OPEN_ITEMS §1 item 7.6, batch C; "Found by §0.336's map" (a)-(d), "Left by §0.345" (c); Jeff, 9 Dec: "Check where it connects", "Error, say the status", "4 s, pause after 10" — each Recommended).** Settings → Webhooks posted the org's records with fetch to any address that began `https://` — a user name and password in it, a loopback, link-local or private host, a name resolving to one — followed redirects, waited 10 s, and recorded only the last status, fire-and-forget, so a post could land on a row edited since. Nothing counted failures: a dead endpoint was posted to forever. The screen called an endpoint Failing by its own reading of the status (400 and up — a redirect or a post that never answered read healthy), and the Settings card by a second copy of that reading. A body that was no JSON, or no object, was a 500; an edit naming an address checked only its prefix; the PUT answered no row, so the screen guessed what the server wrote; "Send test event" did nothing; and the event list was copied into the screen by hand.

1. **Posted by the one sender** (§18b175): `postOutbound(sub.targetUrl, { headers, body })` in `dispatchWebhook` (netlify/functions/webhooks.mjs) — every matching active subscription at once, the address checked again before each post, no redirect followed, 4 s in all, the answer's body never read; delivered only when answered 200–299. It never throws; its log names the subscription and how the post ended, never the address.
2. **One record per post, in SQL** (`recordSetOf`, `recordPost`): one statement, held to the row's id, its org and the address it was sent to as read — a post in flight across an address edit records nothing on the edited row. The count is `coalesce(failures, 0) + 1` in the statement, never read and written back, so posts at once each count. A delivery records its status and clears the count and the words; our own lookup failing (`unreached`/`lookup`, §18b175 rule 4) records its words and is not counted; every other ending records its words (`outboundSentence` — never the network's text, never the address) and its status (0 when none answered) and counts.
3. **Ten counted failures in a row pause it** (Jeff: "4 s, pause after 10"): the statement whose count reaches `MAX_CONSECUTIVE_FAILURES` on a row still active sets it inactive, stamps `paused_at` and stores `pausedWords(reason)` — the limit a parameter of the SQL, the words the sender's module's, no copy. A record landing after the pause keeps the pause and its words — a delivery its count too; a counted failure goes on counting (two posts at once can both land after the pause: the count is every counted failure since the last delivery or resume, the pause's words the reason it paused). Only the statement that paused it sees its own pause (`not active and paused_at = now()`, returned), and only it writes the `webhook.paused` audit row: no member (userId none), the host and the words, never the path or the query. The failures count in the order the records land; two posts at once count in the order their answers arrive (said on the API page).
4. **Every save is one rule's** (`subscriptionWriteOf(body, stored)`, src/utils/webhookSubs.js — `{ ok, value }` or `{ ok: false, status: 400, error }`): a body that is no JSON, or no plain object, is a 400 in words; a create names a name (text, trimmed, at most the column's 255 characters by code point), an address and at least one event, each once, each one of `WEBHOOK_EVENTS`; an edit writes only what it names — a field is named when it is not undefined, and a null is named and refused; an address named anew is `checkDestination`'s, stored as it checked it (`value`); one the row holds (`sameDestination`) is never asked again, nor written — an Admin can still pause, rename or delete a subscription whose stored address the rule now refuses. A PUT's id is non-empty text and `rotateSecret` is true or absent, else a 400; an id this org does not hold is a 404. Nothing is written on a refusal.
5. **A resume starts the count again, decided in SQL; a new address starts fresh**: `active: true` sets the count, the words and the pause stamp to none only where the row is inactive as the statement finds it (`case when active then … else 0 end`), so a press on a row already active — a stale screen — clears nothing. An address named anew clears the count, the words, the last status, the last attempt and the pause stamp: nothing of the old address's posts stands for the new one.
6. **The PUT answers the row as stored** (`{ success, webhook, newSecret? }`, `subscriptionView` — never the secret, its first 12 characters masked); the screen adopts it when it names the endpoint pressed, else (a 200 whose body cannot be read) takes the flag as the server writes it, a resume clearing the count.
7. **One status, read by every screen** (`subscriptionStatusOf(row)` → `{ kind, label, reason }`, the row as the endpoint hands it — `failures` as stored): an address the rule refuses first, paused or not ("Not sent", or "Paused" when paused; its words + "Delete this endpoint and add it again with a public https address." — a resume would only refuse again); paused by its own failures (inactive with `pausedAt`: "Paused", the stored words + ". Resume to send again."); paused by an Admin ("Paused"); failing (its stored words; a row no post has recorded on since §0.347 — `failures` none — by its status alone: 0 "The last post was not answered", else the sender's words for that status); resumed since its last post failed (a count, no words: "Active", "Resumed — it sends again with the next event." — never read by the old row's fallback); active; never fired. Not delivering is three kinds (`FAILING_KINDS`, `subscriptionFailing`): the screen's callout and the Settings card's count read it, and no other file reads a subscription's `lastStatus`. The screen shows the word in its Status column and the reason under the address, wrapping; the New endpoint window checks the address by the one rule and says `DESTINATION_HELP` and `DELIVERY_TERMS` (built from `DELIVERY_TIMEOUT_MS` and `MAX_CONSECUTIVE_FAILURES` — no copy) beneath the box; "Send test event" is gone; the boxes are grouped from `WEBHOOK_EVENTS`, the one list (the endpoint re-exports it).
8. **A failed statement is logged in fixed words and its driver's code**, never its message — drizzle's lists the statement's parameters, here a signing secret and an address's path and query: the record's catch, `dispatchWebhook`'s, and the handler's (`serverErrorBody` handed fixed words, the request id the caller is given).
9. **The columns** (db/apply-webhook-failures.mjs — nullable, no default, applied before any code that names them runs): `failures` integer (none read as 0), `last_error` text, `paused_at` timestamp. No backfill: a row recorded before reads by its status (rule 7).
10. **Left:** a cap on subscriptions per org and a refusal of a duplicate address, the two events never fired (`task.overdue`, `spiff.claimed`), the signing secret stored in plain text, editing a subscription's address on the screen, the audit stream's own pause audit row, and every other endpoint handing `serverErrorBody` the whole error (its statement's parameters logged) — OPEN_ITEMS "Left by §0.347".

THE GUARD: tests/webhook-subs.test.mjs (WB1 the write rule, WB2 the status, WB3 the record's SQL, WB4 WIRING, WB5 `dispatchWebhook` on the gate engine, WB6 the endpoint on the gate engine — its refusals, a row gone before the write, the logs); tests/outbound.test.mjs OUT13 (one post, no fetch); tests/refusal-sweep.test.mjs Part 8, 9a, 9g (the screen's Pause / Resume, the card's count, every reader of the endpoint's keys, the API page); tests/audit-coverage.test.mjs (`webhook.paused`); tests/gates/rows.mjs (the GET's fields); tests/integration/webhook-subs.itest.mjs (IT-SUB1-IT-SUB6 on the test database: the tenth failure pauses once; posts at once each count and one audit row; a delivery after a pause keeps it; a lookup failure not counted; an edit in flight records nothing; a resume and a new address; every save refused whole; org B never touched or shown).

## 18b176. A Rule's Webhook Posts Through The One Sender, Its Address Named Anew An Admin's Alone, One Per Rule, Read By A Manager As Its Host Alone (hard rule)

**Origin (§0.346, 9 Dec 2026 — OPEN_ITEMS §1 item 7.6, batch B; "Found by §0.336's map" (a), (d); Jeff, 9 Dec: "Check where it connects", "Error, say the status", "Admin-only when named", "One per rule", "Hide it from Managers" — each Recommended).** An automation rule's webhook action posted the event's record with fetch to any address its rule held — `http://`, a user name and password in it, a loopback, link-local or private host, a name resolving to one — followed redirects, waited 10 s, and wrote fetch's own error text on the run (it can carry the address: a reachability oracle). A web-form lead fires it. Any Manager could set the address, and a rule could hold any number. An answer of 500 read as done.

1. **Posted by the one sender** (§18b175): `postOutbound(p.url, { headers, body })` in dispatch-automations.mjs's `case 'webhook'` — the address checked again before every post, a name resolved and dialled only at an address it checked, no redirect followed, 4 s in all. A blank address (none, or whitespace) is a skip, never dialled ("webhook: skipped — no url").
2. **How it ended, in fixed words** (Jeff: "Error, say the status"): done only when answered 200–299 (`outboundDelivered`); every other ending an Error on the run, said by `outboundSaid` — "the endpoint answered 500", "the endpoint answered 302 — redirects are not followed", "not sent — the address is not allowed", "not sent — the endpoint could not be reached", "no answer within 4 s — it may have arrived" — never the address, never the network's own text. A run line stored before (fetch's text) is shown in fixed words, "webhook: failed — the endpoint did not confirm it" (`runErrorShown`, the runs GET, for every role) — with it any part that followed up to the next action's line, since before §0.343 the parts were joined raw and an old line's text could hold the separator; the engine's own words are read from the sender's list of endings (`OUTBOUND_WHYS`, src/utils/outboundOutcome.js), never a copy; nothing stored is rewritten.
3. **An address named anew is an Admin's alone** (Jeff: "Admin-only when named"): a save — create or edit — naming a webhook whose address the stored rule's webhooks do not hold, as written (`webhooksNamedAnew`), by anyone but an Admin is a 403 `field: 'actions'`, "Fire webhook (action N): only an Admin can set or change a webhook's endpoint URL.", nothing written (`webhookRoleRefused`, the caller asked first). Keeping, moving or removing one, and every other part of a rule — its name, trigger, conditions, other actions, the toggle — stay a Manager's.
4. **One per rule, its address the one rule's** (Jeff: "One per rule"): a save holding more webhooks than `WEBHOOKS_PER_RULE` (1) where the stored rule held fewer is a 400 naming both; a rule stored with more keeps saving while its count does not grow. An address named anew that is blank, or that `checkDestination` refuses, is a 400 in the rule's words after "Fire webhook (action N): ", nothing written; one taken is stored as the rule parses it, a held one exactly as held (`webhookUrlsStored`, §0.358); one the stored rule holds is never asked again — the sender refuses it at each run, said on the run, and the editor says it beside the box ("This rule's webhook is not sent until the address is changed.") (`webhookUrlsRefused`, the screen's Save and the server's one rule).
5. **A Manager reads the address as its host alone** (Jeff: "Hide it from Managers"): every rule the endpoint hands to anyone but an Admin — the GET, a create's and an edit's answer — shows each webhook's address as `https://host/…` (`ruleShownTo`, `maskedWebhookUrl`; no user name, password, path, query or fragment); an address the rule refuses as `…` alone (`MASKED_REFUSED` — its host could read as one that passes); none, a blank or a value that is no text as stored. What they were shown, sent back, is the stored value (`webhookUrlsUnmasked`, each held one once, in order, read before the role check) — an unchanged save is never a change. Where it cannot say which they kept — two or more stored on one host, shown alike, some sent back and not all — the save is a 400 in words, "an Admin removes one of them" (`webhookSendBackRefused`). A save by anyone but an Admin that names actions holds the actions it was judged on in the write's own SQL (`is not distinct from` the stored list): an Admin's change in between is never written over with the address it took off — missed, a 409 `code: 'stale'`, nothing written.
6. **The audit row names a host, never a path or a query** (`webhookAuditWords`): " · webhook to hooks.example.com" on a create; added, removed or "moved from a to b" on an edit that changed one; nothing on an edit that kept it.
7. **The editor** (AutomationsDetail.jsx): `HOOK_HELP` under the box — what it posts and when, the address rule, no redirects, an answer outside 200–299 or none within 4 seconds an Error, one per rule, unsigned (Settings → Webhooks signs); a refused address said beside the box in the rule's words, one the stored rule holds "not sent until the address is changed", a Manager's `…` "not sent until an Admin changes it" (`webhookAddressWords`, src/utils/automationEvents.js — run by the tests, never the rule asked a second way); Save refuses as the server does, on the Actions step.

THE GUARD: tests/rule-webhook.test.mjs (RULE WH1-WH6, SERVER WS1-WS3 — the endpoint on the gate engine, ENGINE WE1-WE4 — the sender's network leg faked, WIRING); tests/refusal-sweep.test.mjs (the editor's Save, RUN); tests/rule-mail.test.mjs ST5; tests/gates/answers.mjs (four aimed requests: who may name a webhook's address, and a Manager's save missed as `stale`); tests/integration/rule-webhook.itest.mjs (IT-HOOK1-IT-HOOK3 — the endpoint on the test database: a Manager's send-back keeps the stored address, an Admin's change between a Manager's read and write leaves the Manager's save a 409 with nothing written).

## 18b175. An Address The Server Posts To Is Checked By One Rule, At A Save And Before Every Send, And Posted By One Sender That Dials Only What It Checked (hard rule)

**Origin (§0.345, 9 Dec 2026 — OPEN_ITEMS §1 item 7.6, "Found by §0.336's map" (a)-(d); Jeff, 9 Dec: "Check where it connects", "Error, say the status", "Admin-only when named", "4 s, pause after 10", "Fix it, own batch", "One per rule", "Hide it from Managers", "443 or 1024–65535" — each Recommended).** Three features post an org's records to an address someone typed: an audit stream destination, a webhook subscription and an automation rule's webhook. Only the audit stream checked the address, by a host list that missed an IPv4 inside an IPv6 literal (`https://[::ffff:127.0.0.1]/` was taken — the parser writes it `[::ffff:7f00:1]`), and checked nothing at the send; a name that resolves to a private address was never asked; every post followed redirects; and the run log kept the network's own error text. The server could be made a probe of its own network. Batch A (§0.345) is the rule, the sender and the audit stream; a rule's webhook (§0.346), the subscriptions (§0.347) and the hourly job's time share (§0.348) follow.

1. **One rule for the address** (`checkDestination`, src/utils/outboundUrl.js — pure, no import, read by the screens and the server): text, starting with a scheme, a URL, https alone, no user name or password, port 443 or 1024-65535, 2,048 characters at most, and a public host — an IP literal judged by `addressRefused` (every IANA special IPv4 block, multicast and reserved; an IPv6 address carrying an IPv4 — mapped, compatible, SIIT, NAT64, 6to4 — judged as that IPv4; else global unicast `2000::/3` alone, less `2001::/23`, `2001:db8::/32`, `3fff::/20`), a name refused when it is, or ends in, a local suffix (`LOCAL_SUFFIXES`; one root dot taken off first) or has one label. Its words name the field ("Endpoint URL …") and never the address. No other file holds a range or a local name (THE GUARD, tests/outbound-url.test.mjs OU9).
2. **Asked at a save on an address named anew, a held one never asked** (`sameDestination` — the same text, or the same address once parsed; since §0.358 whitespace inside is refused, kind `space`, before the scheme is asked, and a held address with a space is not the same as its corrected spelling, so a correction is one named anew); asked again before every send, so a held address saved under an older rule is never sent.
3. **One sender** (`postOutbound(url, { headers, body })`, netlify/functions/_outbound.mjs): the address checked again; an IP literal checked before anything (Node dials a literal without a lookup); a name resolved by a resolver of its own per post (c-ares, `new Resolver({ timeout: DNS_TRY_MS, tries: 1 })`, cancelled by the post's deadline) and the lookup Node dials through answers only addresses it checked — one refused address refuses the post whole, never an empty answer, never one after the deadline (`checkedLookup`); no redirect followed (a 3xx is an answer, not a delivery); one deadline over it all, `DELIVERY_TIMEOUT_MS` (4 s); `agent: false`; the answer's body never read; it never throws. No other file under netlify/functions or src imports `https`, `http`, `dns`, `net` or `tls` (OUT13).
4. **How a post ended, in fixed words** (src/utils/outboundOutcome.js): `answered` (a status), `refused` (the address, or the request could not be made — nothing left), `unreached` (before the TLS handshake: the name not found, the name's own servers failed it or never answered, our resolver failed, the certificate, the connection, the deadline — known not delivered) and `unknown` (after the handshake: it may have arrived). Delivered is 200-299 alone (`deliveredStatus`). The words (`outboundSaid`, `outboundSentence`) never hold the address, an address it resolved to, or the network's own text. Our own resolver failing (`unreached`/`lookup` — it refused us, a bad answer, a throw) is said and never counted toward a pause (`outboundCounted`); the name's own servers failing it or never answering (`dns` — SERVFAIL, a timeout) is the endpoint's and counted, else a dead domain would cost every audited write its lookup with no end (the review's finding). `postOutbound` never throws, whatever it is handed; outside a test run its pieces are Node's own (`networkDeps(env)`, OUT14).
5. **Under `node --test` the network is never reached by default** (`networkDeps`: `NO_NETWORK`, `NO_LOOKUP`); a suite stands in for the network leg by `replaceOutboundNetwork` (the gate engine's answers `G.outbound`, counted as a write) or hands `httpsNetwork` its own pieces; a test that runs Node's own request dials only a socket on this machine, whatever the lookup passes on.
6. **The audit stream** posts through it (_auditStream.mjs `attempt`), records on the row by its id, its org and the address it was sent to (an edit in flight records nothing on the edited row), and a held destination the rule refuses reads Failing, its row saying so on the panel; a PUT asks only what it names (`validateDestination(data, existing)`); a body that is no JSON is a 400 in words; an audit row names a destination by its host alone (`destinationCreatedWords`, `destinationChangeWords`, `destinationRemovedWords`).
7. **Left:** a rule's webhook posts through it since §0.346 (§18b176), the subscriptions since §0.347 (§18b177); the success path over real TLS is proven only by a real send from the deployed dev site, required before any prod ship (OPEN_ITEMS "Left by §0.345").

THE GUARD: tests/outbound-url.test.mjs (OU1-OU9), tests/outbound.test.mjs (OUT1-OUT13), tests/audit-stream-send.test.mjs (SS1-SS5 — the stream run on the gate engine), tests/audit-stream.test.mjs (AS-V1, AS-V2, AS-S1, AS-A1, AS-R1); tests/integration/audit-stream.itest.mjs (IT-SEND1, IT-PUT1, IT-SEND2 on the test database).

## 18b174. A Rule's Run Says What It Did — An Action Failed, Error; None Done And One Skipped, Skipped; Some Of Each, Partly Done; A Rule's Slack Post Says How It Ended (hard rule)

**Origin (§0.344, 9 Dec 2026 — OPEN_ITEMS "Left by §0.343" (m), (z); Jeff, 9 Dec: "Fix z", then "Skipped, grey dot", "Read them the same", "Fix (m) too", "Partly done", then on its review "Fix it in this batch", "Read them as Error" (each Recommended but "Partly done")).** A run's status was `success` unless an action threw: a run whose every action was skipped read "Success", a green dot over its red skip lines and "0 actions" (seen 9 Dec on a TEST rule's run in Accelerep QA); a webhook that never reached its endpoint left the run Success; and a rule's Slack post that failed — refused, timed out, its settings unread, its address no Slack webhook — was said "skipped — Slack is not connected", `sendSlackToOrg` answering `false` for every failure.

1. **A run's status is one rule** (`runStatusOf({ failed, done, skipped })`, src/utils/automationEvents.js): an action that failed — it threw, or answered `status: 'error'` (a webhook not answered 200–299, or not sent — since §0.346, §18b176) — makes the run `error`; else none done and one skipped, `skipped`; some done and some skipped, `partial`; else `success`. A count is a whole number or none. The engine (netlify/functions/dispatch-automations.mjs) counts and writes by it, no other status; a run whose conditions were not met is stored `skipped` before any action.
2. **A stored run is read by the same rule** (`runStatusShown`): a stored `success` — one stored before §0.344 too — is read again from its `actionsExecuted` and its lines: a skip line (`runLines`' `skipped`, `<type>: skipped — `) a skip, a `webhook: ` line that is no skip a failure (before §0.344 a webhook wrote a line only when it failed). Any other status as stored. Nothing stored is rewritten.
3. **The words and the dot** (`runStatusWords`): Success, Partly done, Skipped, Error — an unknown status as stored; the dot green, copper (`T.warn`), grey, else red. The run history draws both by `runStatusShown`, never `run.status`.
4. **A rule's Slack post says how it ended.** `sendSlackToOrg(orgId, message, alertType, said)` keeps its boolean for every caller and never throws; a caller that hands `said` is told `{ outcome, why, status }` — `off` (no settings row or no webhook; switched off, `why: 'disabled'`; an alert unticked, `'alert'`), `sent`, `refused` (Slack's 4xx and its status — kept when its body cannot be read; the settings read failed, `'settings'`; a saved address that is no Slack webhook, `'address'` — `sendSlack` marks it `notSent`, nothing fetched) or `unknown` (a 5xx, a timeout, a lost connection — it may have been posted), by `outcomeOfSend` (src/utils/sendOutcome.js). The engine hands one: `sent` is done; `off` a skip in `slackRunWords`' words ("Slack is not connected / switched off for this workspace"); any other ending is thrown in its words — "not posted — Slack refused it (N)", "… — the workspace's Slack settings could not be read", "… — the saved Slack address is not a Slack webhook", "may have been posted — Slack did not confirm it" — the run an Error. An ending not told is not known: a fake of the sender tells its ending too.
5. **Left:** ~~a webhook answered with an HTTP error still counts as done~~ — closed by §0.346 (§18b176: done only when answered 200–299); a Slack failure stored before §0.344 reads "not connected" — it cannot be told apart ("Left by §0.344" (a)).

THE GUARD: tests/rule-mail.test.mjs (STATUS ST1-ST6, SLACK SL1-SL4 — the engine run with the database, Resend and Slack faked; `sendSlackToOrg` run with its settings read and Slack's answer faked); tests/integration/dispatch-automations.itest.mjs (Partly done and Skipped on the test database).

## 18b173. A Rule's Email Goes Where Its Author Meant — Never A Web-Form Lead's Own Address, One Address Alone, Its To Never Merged, Its Run Saying Whom By Kind; lead.converted Once Per Lead (hard rule)

**Origin (§0.343, 8 Dec 2026 — OPEN_ITEMS §1 item 7.5, "Found by §0.336's map" (e); Jeff, 8 Dec: "Skip it, say why", "Every event, Convert too", "Check the address first", "Say To isn't merged", "Run says whom it mailed", "File all, fix re-convert now", then "Refuse at Save too", "Close it now", "Leave it, file the edge", "Small send-outcome module", "Clean run lines" (each Recommended but "File all, fix re-convert now")).** A `lead.created` rule's send_email with no To mailed the lead's own address, and the public web form hands a stranger's typed address to it: a visitor chose whom an org's rule mailed, from the app's sender. The map (five finders, a completeness critic, two skeptics a finding — 45 findings, 43 upheld by both) found the same path took any text as an address, merged nothing in a To while the editor's merge line said otherwise, wrote no recipient to the run, and fired `lead.converted` again on every move back into Converted — a body naming `convertedAt: null` cleared the key a fix would use.

1. **Never a web-form lead's own address.** On an event dispatched `{ outside: true }` (the form's `lead.created`; a Convert of a `lead_web_` lead, `{ outside: fromWebForm(lead) }`), a send_email with no To and a lead's address is `{ skip: "a web-form lead's address is not mailed by a rule" }` from `mailRecipient(triggerEvent, params, data, outside)` (src/utils/automationEvents.js). It is said on the run (`send_email: skipped — …`, the run Success), never the owner in its place, and the rule's other actions run. A typed To is the Admin's and is sent. A web-form lead with no address falls to its owner. The key is the dispatch's flag, never the id: a member's create naming a `lead_web_` id is mailed (filed, "Left by §0.343" (t)). The engine reads `outside` in two places alone — the rule post and this rule — counted by the guard (W5).
2. **One address alone.** Every address a rule's send_email hands Resend is `oneAddress`'s (src/utils/orgIdentity.js): a plain ASCII dot-atom without `!` `%` `?` `#` `&` `{` `}`, one `@`, a host of letter-digit-hyphen labels, a local part of at most 64 and a whole of at most 254, never a placeholder (`emailOrNull`). Else it is skipped in its kind's words ("the To typed / the lead's own address / the record's owner's address is not one email address that reaches someone"), never sent, never handed to another recipient. The engine's one `sendEmail` sends `one.to` of its one `mailAddressCheck(who.kind, to)`, the statement straight after it `if (one.skip) return …` (SCAN S1).
3. **The To is sent as typed.** No merge reads into it. The editor says so under To ("Sent as typed — merge fields are not filled in the To. …"; the box "one email address, or leave blank"), and the send_email merge line reads "Merge fields (Subject and Body only):". A save naming a send_email whose To, named anew, holds `{{` — or is not one address — is a 400 `field: 'actions'`, nothing written: "Send email (action N): the To is sent as typed — merge fields are not filled in it. Type an email address, or leave the To blank." / "Send email (action N): the To is not one email address that reaches someone. Type one email address, or leave the To blank." The editor refuses it at Save on the Actions step. A To the stored rule holds (trimmed) is never asked; the toggle is never asked (`mailTosRefused`, the screen's and the server's one rule).
4. **The run says whom, never the address.** Each send_email line names its recipient by kind from one table (`MAIL_KIND_WORDS`: the To typed, the lead's own address, the record's owner) and whether it went by `outcomeOfSend` (src/utils/sendOutcome.js, import-free; exportRun.js re-exports it): "sent to …", "not sent to … — the mail service refused it (N)", "… — the mail service is not set up", "may have been sent to … — the mail service did not confirm it" (`mailRunWords`). The send's own words — a refusal's body, a send that never reached the service — go to the function log alone. Each failed action is its own part, in order (`notes`), a part holding ` · ` kept one (`runPart`). The run history draws a line each, a sent mail as information, the rest as warnings, never cut (`runLines`).
5. **lead.converted once per lead.** It fires on the save that is the lead's first conversion (`firstConversion`, src/utils/leadConversion.js: the stored row not Converted and holding no converted date). That save claims the conversion by its own statement in the write's batch — `update leads set converted_at = today` where the id, the org, the owner filter the write carries, no date and not Converted — and the webhook and the rules fire only when the claim returned its row, so two saves at once fire once. The date is the server's, the day in UTC: stamped on that save, held in the write's own SQL (`coalesce(nullif(btrim(converted_at), ''), $n)`), never cleared or moved. A create, an import row or a save naming any but the stored one is a 400 `field: 'convertedAt'` in words (`convertedAtRefused`; a batch whole, naming its rows), nothing written; the stored one named again is taken. What it does not cover ("Left by §0.343"): a lead created or imported Converted is not dated and fires once on its first move back in (r); a lead put back by a restore from before its conversion, or deleted and created again by id, fires again (s); a lead whose date a past save cleared cannot be told apart from one never converted (u).

THE GUARD: tests/rule-mail.test.mjs (WEBFORM, ADDRESS, TO, RUN, SCAN — the engine run with the database, Resend and Slack faked); tests/lead-converted.test.mjs (the leads endpoint through the gate engine, PURE, WIRING, API PAGE, and its scan of every function naming the date or the event); tests/refusal-sweep.test.mjs (the editor's Save); tests/integration/dispatch-automations.itest.mjs; tests/integration/leads.itest.mjs (RACE: two saves at once, one firing).

## 18b172. A Scheduled Export Runs On Its Own Slot — Its File Stored 7 Days, Its Admins Emailed A Link, Recorded Before Any Mail And Sent At Most Once; An Erased Person Left Out Of Every Export (hard rule)

**Origin (§0.342, 8 Dec 2026 — OPEN_ITEMS §1 item 7.4, part 4e; "Found by §0.337's map" (11); Jeff, 8 Dec: "Picked Admins", "Stored, emailed link", "Like Backups", "Every export", "At most once", "Next slot after save", "It stops", "7 days", "Its recipients", "Yes, once", "Accept all", "Production only first", then "Skip the presser", "Refuse it", "Keep direct download", "Accept all" — each Recommended).** Nothing ran a schedule. The page promised a manual trigger, deliveries and "Active" that nothing provided. An Edit turned a paused schedule on, and a body could write its status. The cadence was free text. An Email destination named no one. The ad-hoc file's record was written after it, by a call that swallowed its failure. The build found the stranded sweep comparing a slot as text (every failed slot made final) and the Download's erasure check reading `dsr_queue`'s own `created_at` (every erasure read as after every run).

1. **The cadence is one rule** (src/utils/exportSchedule.js): Daily, Weekly on a weekday, or Monthly on day 1-28, at a time in UTC — the backup rule's primitives, never a copy. No fallback: a value it cannot read is none, said in words, and the schedule is held — nothing run, nothing written. A slot is due only strictly after `active_since` (set on a create, an Enable, a cadence change and a takeover) and after the last counted slot; a stamp it cannot read is not due. A missed slot runs once, the latest only.
2. **An export's file is one rule** (netlify/functions/_exportRun.mjs `buildExportFile`), for Download now, Run now and a slot alike. It reads by its scope's plan (src/utils/exportRun.js `READ_PLAN`) in one read-only moment under its own statement timeout. It writes every column but the org's id, each date the database's instant. A CSV is `BYTE_ORDER_MARK` + `csvText`; JSON carries no mark. No other file builds an export.
3. **A slot is claimed by its own id** (`slotRunId`, `xr_` + a hash): a second claim writes nothing. A failed slot is claimed again only while in this org, the job's own, before its send mark (`mail_state is null`), and under 3 attempts. The cross read's counted slot is that rule's negation (`countedSlotRow`): one source. The claim's batch asks the schedule is still due — a pause or an edit between the read and the claim divides by zero (22012), and nothing is written. A Run now's id is the screen's (`run_` + UUID); it never counts as the slot, and a second press of it is a 409 `idInUse` in this org.
4. **The record comes before any mail.** A run is marked, with its audit row, in one batch before the first `sendEmail` (`markRun`); a record not written sends nothing. A mark the time would not cover removes the stored file and fails the try. The ad-hoc file's `export.run` row and a Download's `export.downloaded` row are each a throwing insert (`recordAuditAs`) before the file or the link leaves.
5. **A schedule emails the Admins picked** (`recipient_ids`, by app id, up to 10), its maker by default. Each recipient is checked again at the run as an active Admin of this org with an address that reaches them (`recipientStanding`); one who is not is skipped and named by member name, never an id. A Run now skips the Admin who pressed it (`exportRunnersOf`); a slot emails everyone picked. The email holds none of the file's records — a link to Settings → Data → Export (`appLink` kind `exports`).
6. **At most once.** Mails go out together, each caught and bounded; one the time does not reach is not tried. An email is known not sent only on a 4xx the mail service said or no call made (`outcomeOfSend`); anything else may have gone. A run is `sent`, `partial` (the missed named) or failed ("may have been sent") (`settleOf`). A run whose `mail_state` is set is never claimed or mailed again.
7. **It stops.** A maker with no record here, no longer a member, deactivated or no longer an Admin stops the schedule (`stopSchedule`, `failure_kind = 'maker'`): nothing runs, no one is mailed, said on the row and audited once. Another Admin's save takes it over (the maker held in the write's own WHERE — a missed takeover a 409 `stale`); the maker's own save, once an active Admin again, ends it too. No Admin left to email stops as `recipients`; an unreadable cadence as `setup`.
8. **A failed run tells its Admins once** (`notice_state`: `queued` in the settle's own statement, `marked` before the send — never again), never the presser, with no data. A run left `running` 15 minutes is swept failed; one left more than a day gets no notice, and its audit row says so. A failed slot the claim can no longer retry is made final, its notice queued — the slot compared as an instant, never as text.
9. **Run now runs once** (export-schedules.mjs POST `?run=1`, `{ id, runId }` alone), on a paused schedule too, inside a 50-second budget of Netlify's 60-second function.
10. **A save writes only what it names** (`scheduleSaveDecided`; no `sanitize`). A server field named is refused in words, nothing written. `enabled` travels alone. A field named anew is checked; a held value is never asked again. A save clears only the failure it resolves (`failureClears`, in the UPDATE's own CASE). The screen asks the same rule first (`exportScheduleRefusal`), says it beside its field, and sends only what changed (`exportScheduleChanges`).
11. **A run's file is kept 7 days, under `exports/<orgId>/<runId>.<ext>` alone** (_backupStore.mjs `exportKeyOf`, re-checked by every head, delete and link). A Download is a 300-second signed link, Admin only, read by id AND org, its record first. It is refused as `noFile` (409), `expired` (410), or `erased` (410) when a completed erasure came after a non-accounts run. The page follows only an https link (src/utils/signedDownload.js `downloadByLink`, Backups' too). The sweep removes each file before its key is cleared, by id AND org, in the statement that records it.
12. **Each job's tick is its own** (_jobTrigger.mjs `JOB_TRIGGERS`: a header and a derived-key purpose a job): a tick signed for one job is a 403 "another job's tick" at another's background. One dispatcher hands a tick over (_jobDispatch.mjs `dispatchJob`). export-schedule-runs.mjs is scheduled every 15 minutes and only dispatches; its background checks the tick, then the site's switch, then takes its own lease.
13. **One read across orgs** (export-schedule-runs.mjs `schedulesToVisit`): timing and flags only — no record's value. Each org is then run by its own id: notices, stranded slots, the stale sweep, each due schedule (deferred whole while its worst case, `exportRunMs`, does not fit), the 7-day sweep. An org that failed makes the run a 500.
14. **An erased person is left out of every export** by the backups' one plan (`exportPlan` over `erasedPlan`), counted in the run's record. An accounts file reads no erasures.

THE GUARD: tests/export-schedule.test.mjs (the cadence, the save rule, the stop, the state); tests/export-run.test.mjs (the read plan, the counts, the runners, the outcomes, the ids, the names); tests/export-schedule-runs.test.mjs (the tick, the dispatch, the background, the due rule, the time, every statement held to its org — ES-SQL1, the cross read pinned — ES-SQL2, the order, the claim, the stop, the 7 days, the keys, ES-ST1, ES-R1-R12 — R12 the bare-column subquery scan); tests/export-screen.test.mjs (the page's words, fields, picker, save, Run now, toggle, rows and Download, rendered and run); tests/written-selects.test.mjs WS8; tests/integration/export-schedules.itest.mjs X1-X11, X2b, X15 (the whole path on the test database, org B touching nothing of A).

## 18b171. A Backup Is A Stored File Of The Org's 19 Tables, No Credential In It — Downloaded By A Short Signed Link, Its Record First; Restored By Adding Back What Is Missing; Every Org Backed Up On Its Own Schedule (hard rule)

**Origin (§0.340, 7-8 Dec 2026 — OPEN_ITEMS §1 item 7.4, part 4d; "Found by §0.337's map" (9), (10), (23) and the backup Download's audit row; Jeff, 7 Dec: "The document store", "Build it now", "Everything restore takes", "Remove it", "Log every export", "Add back missing", "Every org", "All, newest kept", "All three, add weekday", "Leave every one out", "Inactive, no login", "Age out + policy", "Member's own time", "As decided + guard", "Skip and count", "Age out too").** A backup was a row with no file: its Download rebuilt today's data under a past snapshot's id, its Restore handed that over, no job took one, nothing aged out, the Download wrote no record, and the page promised automation, point-in-time restore, a region, encryption and notices that nothing provided. **§0.341 (8 Dec — "Left by §0.340" (b)-(d); Jeff: "stay with 90 day deletion policy", "Backup ceiling now", "skipping a wider set of erased people", "Leave them out", "Say it in words", "Refuse it", "raise the time limit").** The newest snapshot was kept for ever and an unreadable retention deleted nothing, against the policy's 90 days; an erased person came back by a technician's, a logged email's or a quote's copy of their address, and every new snapshot held them; any workspace's file restored; a completed erasure could be reopened or deleted; and every org's snapshot had to fit the scheduled function's 30 seconds. Its review found a person's column read whole while the logs were read by token, and the restore saying it left out and cleared rows it never wrote.

1. **A snapshot holds the 19 tables a restore takes** — one list, src/utils/backupRestore.js `CRM_TABLES` and `DISPATCH_TABLES`, read by the snapshot, the restore and the page alike; every other table with an org is named left out with its reason (`LEFT_OUT`), and the page's Holds and Not in a snapshot lines are built from the same lists. A table is added to a snapshot by adding it to the restore.
2. **No credential is in a file, and no restore lands one** (`CREDENTIALS_OFF`): the AI keys, the Slack webhook, the web form's token, `integrationRequests` and a job's `publicToken` — taken off when the file is built (`snapshotRows`) and again on every restore, a file's or a stored snapshot's (`ownSettings`, `withoutJobTokens`). A column of the 19, or a settings key or sub-key, whose name reads as a credential is named stripped or kept, with its reason.
3. **A file's key is `keyOf(orgId, id)` alone** — `backups/<orgId>/<id>.json`, from the row's own org and id; every store call re-checks the stored key is that one and is bounded; a row is read by its id AND the caller's org. Ids are opaque — never a time. Since §0.342 an export run's file shares the store under a key family of its own — `exports/<orgId>/<runId>.<csv|json>` (`exportKeyOf`, `checkedExportKey`) — never a backup's or a document's (guide §18b172 rule 11).
4. **A Download is a short signed link to the stored file, Admin only** — its audit row (`backup.downloaded`) written by an insert that throws, before the link is signed; no file passes through the function; its name in the member's own zone (`backupFileName`).
5. **A restore adds back what is missing** — never overwrites or removes; its own `import` row written before its first insert and settled after; every date written per value as text (`restoredDateOf`), one it cannot read counted; a member it brings back lands inactive with no login, named (`membersLanding`); an erased person — the subject of a completed Erasure request of the org — left out by the one plan (rule 9) and counted by what the restore did (`erasedLanded`: a row this org already holds was not written, so it is said still here, never left out or cleared); a file naming another workspace, or none, refused in words before anything is read or written (since §0.341); a stage, pipeline or owner the org lacks counted and said.
6. **Every org is backed up on its own schedule**, the default (Daily, 03:00 UTC, kept 30 days) where none is saved; the schedule is one rule, src/utils/backupSchedule.js, for the PUT, the job, the health check and the page; its slots are UTC; a value the job cannot read runs on its fallback and is said (`readSchedule`); a field a save names anew is checked (`scheduleRefusal`), a held one never asked again.
7. **The job settles each org on its own, by its own id**: a slot claimed by its own id (a second claim writes nothing; a failed slot again while under 3 attempts); a failure set failed in the one batch that records it, a mail marked before it is sent; retention never deletes the newest stored ready snapshot or a running row, removes each file before its row and records its rows in the batch that deletes them; no snapshot outlives 90 days (`RETENTION_CEILING_DAYS`, since §0.341 — the newest stored ready one is spared only while younger, in retention's read and the visit order's alike), an unreadable retention read as 90 and said; each step starts only while the time left covers it and the record it owes; any org that failed makes the run a 500.
8. **A time a member sees is their own** (`backupWhen`); the health check measures the newest stored ready snapshot by the org's own cadence (`backupsHealthy`).
9. **What an erasure leaves out is one plan** (src/utils/backupRestore.js `erasedPlan`, since §0.341 — the restore's and every new snapshot's): the person out whole, by every address column of a contact, lead, member, technician or Dispatch customer, each read by the one reader (src/utils/emailAddresses.js `fieldAddresses` — whole tokens, never a substring; an erasure's Subject one address, `subjectAddress`); what hangs on a left-out customer by id; a record theirs alone; their links cleared on a record that stays; members' names, free text and phones untouched. A left-out record this org still holds takes nothing with it; an address an active member holds is never left out. A snapshot reads the org's completed erasures in its own transaction. Never `emailAddressesIn` (it cuts and drops addresses) but for the form inbound stored, on To and Cc alone. Since §0.342 the same plan leaves an erased person out of every export from Settings → Data — Download now, Run now and a scheduled run (`exportPlan`; guide §18b172 rule 14).
10. **A completed erasure stays as it is** (export-dsr.mjs over src/utils/dsrRules.js, since §0.341): its notes alone change; never reopened, edited or deleted, the rule in each write's own WHERE, which holds the type, status and subject its checks read; its Subject asked only as it moves into completed; marked completed only when no active member holds its one address, the records here holding it counted and said; a save naming only what is stored is `already`, first, and again after a missed write whose re-read holds it; a save writes only the keys it names.
11. **The job runs in the background, one run a site at a time** (since §0.341): the scheduled function signs its tick (`{ at, site }`, a key derived from `SETTINGS_ENCRYPTION_KEY`, netlify/functions/_jobTrigger.mjs) and hands it to backup-runs-background.mjs — exactly 202 dispatched, else stamped; the background checks the tick before anything (each refusal a 403 with its own code), then its site's switch, then takes the site's lease (one upsert, by the tick's time, a holder dead at 17 minutes), runs 12 minutes from the tick and gives the lease back; the trigger's stamp never over a run started since. Every compare of a tick's time is a drizzle operator on a Date built in JS. Since §0.342 each job's tick is its own: `JOB_TRIGGERS` names each job's header and key purpose (`x-backup-run` keeps its own), `signTrigger` and `verifyTrigger` name the job, and another job's tick is a 403 "another job's tick"; the dispatch is one, _jobDispatch.mjs `dispatchJob`, backup-runs.mjs's `dispatchRun` its wrapper (guide §18b172 rule 12).

THE GUARD: tests/backup-tables.test.mjs (the 19, every other org table left out with its reason, every credential-shaped column, settings key and sub-key stripped or kept — a stripped one in no file and landed by no restore); tests/backup-store.test.mjs (the store's keys and re-checks, the snapshot, the restore's rules, one org's pass held to its org as SQL, the job's one cross-tenant read named, the record before the link, retention, the sweep, the mails, the run's time, the visit order); tests/backup-schedule.test.mjs (the schedule's one rule); tests/backup-screen.test.mjs (the page says what is true, the windows, the Download, the schedule form, the health check, the GDPR words, the policy); tests/integration/backups.itest.mjs K1-K10 (the whole path on the test database, org B touching nothing of A); since §0.341 tests/backup-store.test.mjs BS38-BS54 (the reader, the plan, the restore's reads and counts, another workspace's file, every new snapshot, the GDPR request, the trigger, the tick, the lease, the background, its time and order), tests/integration/backups.itest.mjs K11, K12, K14 and tests/integration/job-heartbeat.itest.mjs K13 (the lease on Postgres).

## 18b170. What Belongs To An Account Is One Rule — Its Own, Its Deals' And Its Contacts'; A Touch Is Done, Up To Today; A Row Rolls Up Its Sub-Accounts (hard rule)

**Origin (§0.339, 7 Dec 2026 — OPEN_ITEMS §1 item 7.4, part 4c; "Found by §0.337's map" (17); Jeff, 7 Dec: "Account, deals, contacts", "Neither twin", "Done, up to today, any type", "Roll them up", "Every account reader", "Fix them", "Move them out").** The Accounts tab matched an account's activities by `a.company` and its tasks by `t.account` — no row has either — and its deals by name, so nothing logged on the account itself warmed it, twins shared each other's deals and a renamed account lost its own; the rail, Reports' timeline and the Contacts card each read the account another way.

1. **One rule, src/utils/accountRecords.js.** A log (an activity or a task) belongs to an account when its own `accountId`, its deal's account or one of its contacts' accounts names it (`belongsToAccount`, `logAccountIds` over `accountLinks`); a log may belong to two. No screen matches a log, a deal or a contact to an account by a name field.
2. **A link is read by id.** A deal's or a contact's stored `accountId` is its account — one merged away is the one it was merged into; an id the caller's list does not hold stands for itself, never another account. Only an unlinked deal or contact is read by name, on the ONE live account of that name — none when two share it ("Neither twin").
3. **A touch is a log done, on a day not after today** (`touchDayOf`): an activity by its date, else the day it was made; a task done by its Status — the status first — on its day (`taskDay`). Every type counts.
4. **A row rolls up** every live sub-account beneath it, each once (`familyOf`; a loop stops), and says how many; the rail and Reports' timeline read the account alone.
5. **A task's Status, completed flag and completedDate move together** (src/utils/taskStatus.js `statusMove`) on every press that sets the Status; a task is done for the first time once — an edit's first flip of the flag or a create that lands done, never a delete's Undo — and that once fires task.completed, its webhook and its rules (tasks.mjs `taskCompleted`).
6. **A log stores the account it is about**: Quick Log the deal's account, else the contact's — one the caller's list holds; a rule's follow-up task its task's, checked live in the org.
7. **A field read off a task or an activity is a column it has** — or a fallback, a built list's, or recorded with its reason (tests/log-fields.test.mjs).

THE GUARD: tests/account-records.test.mjs (the rule's cases — renamed, merged, twins, a family with a loop, a hidden account, a future log, a reopened task; the screens' lines run as written; the lanes; the module-scope scan); tests/log-fields.test.mjs (every field read off a log, src/ and netlify/functions/); tests/history-feed.test.mjs, tests/merged-away-lists.test.mjs (the readers on the rule); tests/integration/tasks.itest.mjs and tests/automation-events.test.mjs (task.completed once — a create made done, never an Undo, a replay or an open task).

## 18b169. A Day The Server Builds Is A Day In A Zone, The Screen's, Or A Stored Day At Noon — The Date-Local Guard Walks netlify/functions Too (hard rule)

**Origin (§0.338, 7 Dec 2026 — OPEN_ITEMS §1 item 7.4, part 4b; "Found by §0.337's map" (22), (24), (25), (32), (38); "Left by §0.337" (h); Jeff, 7 Dec: "Narrow the gate (Recommended)").** Every date-local scan walked src/ alone, so Settings → Data named its runs by the UTC day and nothing failed. A scheduled report worked out its period and its day counts on the function's clock, though each delivery stores its own time zone: a Chicago delivery at 7 pm on 31 Dec reported next year's fiscal year. The GDPR queue's "days remaining" were the server's milliseconds rounded on its own clock ("Due today" from 12 hours before the deadline to 12 hours after), and the create's audit row read "due 30 days remaining" for ever. A quote email's Valid Until read the stored day as UTC midnight and printed it on the function's clock. A Pipeline export record was taken from every role that reads the CRM, though only an Admin's or a Manager's screen offers the export.

1. **A day the server builds is one of three:** the day an instant falls on in a named zone (`dayInZone(at, timezone)`, src/utils/dateLocal.js — Intl in that zone, UTC for a zone no one knows, null for an instant no one can read); the day a screen sent, held within one of the server's (`moveDayOf`); or a stored day read at local noon (`parseLocalDate`) and printed on the same clock. Anything else is a line the guard names, with its why and its count.
2. **A scheduled report runs on its delivery's day, in its delivery's zone** — `deliveryToday(delivery, now)` (src/utils/reportDelivery.js: the zone's day as a Date at local noon) for the period and `today`, and `runReport`'s `timezone` for every record: an instant (`createdAt`) is placed in the period, its month and its age in that zone (`dayOf(value, timezone)`, reportPeriod.js; reportQuery.js `dayIn`, `monthOf(day, ctx)`, `sourceDayOf[source](row, ctx)`, `buildContext(data, today, timezone)`). Only an instant is read in the zone — a Date, or text that ends in a time with its offset (`…T23:30:00Z`, `…+05:30`); text with none ("1/1/2027", "2026-09-15 00:00:00") is the day as typed or imported, in any zone. A delivery naming no zone reads UTC on both sides. An age in days — in a stage, since an activity — is never below 0 (`ageDays`). The Reports tab passes no zone and reads the local clock, as before.
3. **The GDPR queue counts on the screen, to one stored day.** The create's due day is the day the screen sends (`today`, within one of the server's) plus 30 calendar days (`addDaysYmd`); the deadline is that day stored as its noon in UTC; the audit row names the day ("access · due 2027-01-06"). The server sends no words: the screen counts calendar days from its own day to the deadline's UTC day (`slaWordsOf`, src/utils/dsrSla.js — "N days remaining", "Due today", "Overdue" in the danger colour, the day in its title). A request made before §0.338 (creation + 30 × 24 hours) reads by its UTC day too.
4. **A stored day in a document is read at local noon** — a quote email's Valid Until is `parseLocalDate(quote.validUntil)`, printed on the same clock: the day as stored in any zone.
5. **A Pipeline export record is an Admin's or a Manager's** — `EXPORT_KINDS.pipeline` gated `['Admin', 'Manager']`, the roles the Pipeline tab draws its Export for (`canSeeAll`); a Sales Rep's, Dispatcher's or Read only's record is a 403, nothing written.
6. **The guard walks netlify/functions** by the src shapes — the UTC day (every spelling: split on 'T' or "T", slice, substr or substring to 10, after toISOString or toJSON, optional-chained or not; and in two steps, a name bound to an instant's text then cut), the three scans (a day shown for an instant, a stored day read as UTC midnight, `timeZone: 'UTC'`), the count (a floor, or a rounding against now, opened on the line or the line before) — and by the shapes the browser never needs: a calendar field read in UTC (`getUTC*`) or on the function's clock (`getFullYear`, `getMonth`, `getDate`, `getDay`), a midnight set (`setHours(0, …)`, `setUTCHours(0, …)`), a formatter or label naming no `timeZone` (`Intl.DateTimeFormat`, `toLocaleDateString`, `toLocaleTimeString`, a `toLocaleString` handed date options — the options read across lines to the call's close), a stored day compared as UTC midnight (`new Date(x.date) >= since`), and a src/utils helper handed no day (`todayYmd()`, `currentFiscalYear(start)`, `taskFromAction` with no `now`, `todayLocal()`). Every call on a line is read, each to its own close — a noon label clears only its own call (`callsIn`); a Date's own words count as a label (`toString`, `toDateString`, `toUTCString`), and so does a date name's `toLocaleString` handed nothing or an options name; a formatter naming `timeZone: 'UTC'` by its literal is the UTC day; a stored day compared through `getTime()`, by a snake_case column or through `Date.parse` is a stored day compared; a month key (`slice(0, 7)`) and any split on 'T' are a UTC cut; a chain continued on the next line is read whole; a binding ended by a line end or a comma is a binding. An hour alone names no day. Each line it takes is named in `SERVER_UTC_DAY`, `SERVER_CLOCK`, `SERVER_COUNT`, `SERVER_DAY_COMPARED` or `SERVER_HELPER_CLOCK` with its why and its count; most say OPEN_ITEMS §4.2.

THE GUARD: tests/date-local.test.mjs (§0.338 — the server's scans and their named lines, each shape held by a line it must take and one it must not); tests/server-days.test.mjs (`dayInZone` in children on Chicago's and Tokyo's clocks; a delivery's day and runReport's records in a UTC child; the GDPR words, the deadline's UTC day on Chicago's clock, the server's and the screen's lines pinned in order; the quote email's Valid Until in a Chicago child; the Pipeline record's roles); tests/integration/export-record.itest.mjs (the GDPR create: the screen's day plus 30 in the audit row and in the deadline read back through the driver, a day too far from the server's the server's, nothing in another org; the Pipeline record per role).

## 18b168. Every Export Is Recorded; Every CSV File Carries Its Mark And Is Read As UTF-8 Or Refused; Every Imported Row Named By Its Row In The File (hard rule)

**Origin (§0.337, 7 Dec 2026 — OPEN_ITEMS §1 item 7.4, part 4a; "Left by §0.332" (b), (c), (d), (i), (j); "Found by §0.337's map"; Jeff, 7 Dec: "Log every export (Recommended)", "Take it off (Recommended)", "Accepted the invite (Recommended)", "Screen sends its day (Recommended)", "Every CSV file (Recommended)", "Everything now", "Buyer Persona (Recommended)", "Refuse in words (Recommended)").** Three exports built in the browser logged nothing while the Users card said they were logged and expired; no CSV carried a byte-order mark, so Excel on Windows garbled accents, and every importer read a code-page file as UTF-8, its accents silently "�"; the importers named a skipped or refused row by its place in a list; five export fields were always empty (the Users export's Phone, Title, Joined and Last active; the Contacts export's Role), MFA was misread by email, and two files held relative words; Settings → Data named its run by the UTC day and its maker by a Clerk id.

1. **An export built in the browser is recorded before its file is saved.** It asks `recordExport({ kind, format, rows })` (src/utils/exportRecord.js) → audit-log.mjs POST `?export=true`; the server checks the body (`exportRecordRefusal` — a kind of `EXPORT_KINDS`, a format its screen makes, a whole count of rows, no other key), the role (`mayExport` — the gate of the screen that makes it), and builds the whole row (`exportEntryOf`, netlify/functions/_exportAudit.mjs) in the caller's org, streamed. Only the 201 saves the file; a 4xx in the server's words says it could not be recorded, any other answer that it may have been — nothing saved either way; after an org switch the press saves nothing and says nothing. A new browser export adds its kind and gate to `EXPORT_KINDS` and asks the record first. Since §0.342 the server's export is recorded before its file leaves: the ad-hoc run's `export.run` row by a throwing insert (`recordAuditAs`) — a record that fails marks the run failed, "Its record was not written — no file was handed over.", and hands nothing over; a stored run's file is downloaded only after its `export.downloaded` row (guide §18b172 rules 4, 11).
2. **Every CSV file the app hands a member is `csvFile`** — the byte-order mark, then `csvText` (src/utils/csvCells.js); a server's CSV payload carries `BYTE_ORDER_MARK` itself — since §0.342 built in one place, `_exportRun.mjs` `buildExportFile`, for Download now, Run now and a scheduled run (guide §18b172 rule 2); JSON never. `parseCsv` takes one leading mark off.
3. **Every importer reads its file by `readCsvFile`** — the bytes decoded as UTF-8 with `fatal: true`, decided by the bytes, never by a "�" in the text — and refuses null with `NOT_UTF8` before anything is shown or sent. No FileReader, `readAsText` or `.text()` in an importer.
4. **A row is named by its row in the file** — parseCsv's `row`, counting a blank line, never its place among the rows kept: the lead plan (`planLeadImport`), the account, contact and deal plans and the member import (`rowNumbers` aligned to the rows kept, each conflict and refusal by its row), Territories (`planTerritoryImport`: a name too long refused before anything is sent, no name and a repeated name skipped and said), Pain points (`planPainPointImport`: a header only by its words, no category said). Pasted lead text is read on its button, a tab-separated header refused in words.
5. **An export field is filled from what the row holds, or not offered** — the Users export's Phone, Title, Joined (the Clerk membership's day) and MFA by the member's Clerk id (an unlinked row by its email; `clerkMembers.js`), no Last active; Contacts' Buyer Persona by its name; a day written as a day, never "3d ago"; the Audit JSON every field of each event.
6. **A server's run is named by the screen's day** (`today`, within one of the server's: `moveDayOf`), its maker by name (`runsNamed` over `namedRuns`, `runByWords` — never a Clerk id; a failed name read answers the runs unnamed), a run's name and format the server's (`RUN_FORMATS`), its JSON without the org's id. Since §0.342 a scheduled run is named by its schedule (`runByWords`: `Schedule "<name>"`, or "A schedule since deleted").

THE GUARD: tests/export-records.test.mjs (§0.337 — the mark and the UTF-8 reader run on real bytes, each importer's read pinned in order; the record's refusals, gates and entry run; `recordExport` run against every answer; every browser export's order — the record, the org check, the file — and each tab's call with its kind; the fields; the runs; the rows run through each plan); tests/csv-cells.test.mjs (every importer reads by `readCsvFile`); tests/gates/answers.mjs and tests/gates/rows.mjs (the record per role, the runs' roster read by org); tests/integration/export-record.itest.mjs (the record written in the caller's org, each refusal writing nothing); since §0.342 tests/export-schedule-runs.test.mjs ES-E3 (each export's record before its file, link or mail).

## 18b167. The Slack Test Posts Its Template Alone — A Request's Own Words Refused, The Org Named By Its Own Read (hard rule)

**Origin (§0.336, 7 Dec 2026 — OPEN_ITEMS §1 item 7.3, "Left by §0.329" (e), "Left by §0.330" (c); Jeff, 7 Dec: "Refuse in words (Recommended)", "Name the org (Recommended)", "File all, queue after batch 4 (Recommended)").** The Admin's "Send test message" (Settings → Connected apps → Configure Slack) reached send-slack.mjs's POST, which read `{ type, webhookUrl, text, blocks }` from the body and posted `text || slackTemplates.test({}).text` with `blocks` as given — to the typed Slack URL or the org's saved one. So a request could post any mrkdwn as the app (`<!channel>`, a link under a false label), a block saying `verbatim: false` kept Slack's parsing and a rich_text or image block went out unmarked (`slackVerbatim` marks only mrkdwn objects, and keeps an object's own false), a `blocks` that was no list was a 500 or a false "not configured", `type` was read and never used, and the template's org-name slot was never filled. The app's one caller sends only `{ webhookUrl }`. The map (five finders, a completeness critic, two skeptics a finding; 32 findings, 31 upheld by both) confirmed it and filed the rest of the outbound class ("Found by §0.336's map").

1. **The test posts `slackTemplates.test` alone.** Both paths — the typed URL, checked by `validateSlackWebhookUrl` first (a 400 in its words), and the org's saved webhook (`sendSlackToOrg`) — post the template and nothing a request wrote. The template is text only.
2. **A body naming `text`, `blocks` or `type` is refused in words** (Jeff: "Refuse in words") — `TEST_BODY_FIELDS`, asked by `Object.hasOwn`, whatever the value (a blank, a null): 400 `{ error: testFieldRefused(field), field }` — "The Slack test posts its own message, so a request may not name "<field>"." — before the URL is checked, before any read and any post. A body that is no object (not JSON, `null`, a list, a string, a number) is a 400, `TEST_BODY_NOT_OBJECT`: "A Slack test takes an object, naming at most a webhook URL."; an empty body is `{}`, the saved webhook's test. No other key is read.
3. **The org is named by the org-identity rule, read by the caller's org** (Jeff: "Name the org") — `testOrgName(orgId)`: `orgIdentityFor(orgId)`'s name (the Company profile's, else the org's name in Clerk; §18b117), escaped into the mrkdwn by the template (`escapeMrkdwn`), never a body's. It is a label: a read that fails posts the test without the name, said in the function log — never a 500, never another org's. A typed URL is checked before the name is read.
4. **The guard's named payload** (§18b161 rule 6): send-slack.mjs's `{ webhookUrl: url, ...slackTemplates.test({ orgName }) }` is named in tests/markup-escapes.test.mjs `SLACK_NAMED` with its hash — the test template alone; the saved webhook's call is a template call the scan holds.
5. **What this does not decide** (OPEN_ITEMS "Left by §0.336"): the saved webhook's test answers every failure of `sendSlackToOrg` — no webhook, a failed settings read, a stored URL the check refuses, Slack's refusal, the timeout — as 400 "Slack is not configured for this workspace" (older; "Left by §0.292" (d)), and reads the org's name before it knows Slack is configured; the test not posted to a real Slack; and the outbound destinations and the rule mail the map found ("Found by §0.336's map", queued as §1 items 7.5 and 7.6).

THE GUARD: tests/slack-webhook.test.mjs (§0.336 — the handler's order pinned line by line, each earlier line held present: the Admin gate, the body read and its catch, both refusals, the URL and its branch, the URL check, then each branch whole — the typed URL checked, named, posted; the saved webhook named, posted; `testOrgName` whole; both refusals' words; no `text`, `blocks` or `type` read; the template's text); tests/connected-apps.test.mjs (the dialog sends only the typed URL); tests/integration/send-slack.itest.mjs (§0.336 — both paths post exactly the template, org A's name holding `<!channel>`, `&` and a false link escaped, an org with no name none; each field, sent with a value, blank and null, on both paths, refused and nothing fetched; the refusal before the URL check; every body that is no object refused in its words; a failed name read posts the test to the typed URL without the name; Slack faked, the test database).

## 18b166. Text Fits Its Column — What The App Builds Or Copies Is Cut, A List Name Or A Combined Value Over It Refused (hard rule)

**Origin (§0.335, 7 Dec 2026 — OPEN_ITEMS §1 item 7.2, "Left by §0.331" (a); Jeff, 7 Dec: "All 19 text cases (Recommended)", "Cut it to fit (Recommended)", "Refuse at Settings save (Recommended)", "Refuse in words (Recommended)").** A `varchar(n)` holds at most n characters, and Postgres fails a longer write whole (22001) — the endpoint's 500 with no reason, a rule's run an error, a merge or an upload that can never land. A rule-made task's default title (`Follow up — ${subject}`) was never capped, and the map found nineteen more of the class: text the server or a screen builds (a contact merge's log names, a document link's record name, a quote's `<deal> v1`, a report's `(copy)`, a converted lead's deal name, an inbound sender as author), a Settings list's names copied onto members, accounts and claims (territories, segment tiers, SPIFFs, an assignment rule's territory and rep, a restored team name, a Clerk territory), and two typed values combined or capped wrong (a member's First + Last; a rule's update_field value for Vertical, Territory or Team, capped at 500 where each column is 255). Its two reviews added industries, buyer personas, a team's territory, a quote's and a service location's names at the server, and the old dispatch lists' import.

1. **One module, src/utils/columnFit.js.** A character is what Postgres counts in a varchar — a code point (`charCount`; a surrogate pair is one). `fitText(value, max)` cuts to at most max characters and never splits a pair; `fitWithTail(base, tail, max)` keeps the whole tail (" v1", " (copy)", " #12") and cuts the base; `fitColumn(column, value)` cuts to a drizzle column's own `length` (a text column, none, as it is). `COLUMN_MAX` holds, by SQL name, the lengths a screen or a pure module needs; each is the column's in db/schema.ts, read by THE GUARD.
2. **Text the app builds or copies is cut where it is written, on the server, by the column itself** (Jeff: "Cut it to fit") — `fitColumn(table.col, value)` in the write: a rule's task title and assignee (dispatch-automations.mjs), a merge log's names (merge.mjs), a document link's record name and sub (documents.mjs), an inbound sender as author (email-inbound.mjs), a Clerk territory (users-sync.mjs), a SPIFF claim's names (spiff-claims.mjs; since §0.367 five — `repName`, `spiffName`, `opportunityName`, `account` and `approvedBy`), an account's territory, rep, segment, industry and vertical (accounts.mjs sanitize and applyTerritoryRules), a contact's buyer persona (contacts.mjs), a member's team and territory (users.mjs), a quote's name (quotes.mjs sanitize — never typed: every quote's name is the app's own), a service location's name (dispatch-customers.mjs create and save — the job's address, copied by New Job and the job editor, never typed). A screen that builds a name cuts it too, so what it shows is what lands: a quote's `<deal> v1` and a New Version's `vN`, a report's, a segment's, an industry's and a persona's `(copy)`, a converted lead's deal name. A saved report's and a deal's names are also typed, so those two are cut on the screen only — the server cannot tell a built name from a typed one (a stated departure; OPEN_ITEMS "Left by §0.335"). The old dispatch lists' import cuts each name, type, plate and category it copies (legacyDispatchImport.js).
3. **A Settings list's name named anew that is longer than the column it is copied into is refused at the Settings save, naming the list** (Jeff: "Refuse at Settings save") — `listNamesRefused(data, stored)` over `LIST_NAME_LIMITS`: territories (255), account segment tiers (100), SPIFFs (500), an assignment rule's territory and rep (255), a team's territory (255 — copied onto its members), industries (255, by `k`), buyer personas (255): a 400 `field: '<list>'`, "<A … name> can be at most N characters.", nothing written. A name the stored list holds under the same key — or, on a list whose screens read a plain-string entry as its name (`bare`: territories, segments, industries, personas), as a string — is never asked again; its copies are cut (rule 2). A team's name is the same rule since §0.222 (`teamNameRefused`).
4. **A typed value the app combines or caps wrong is refused in words** (Jeff: "Refuse in words"). A member's First + Last over 255 together: every save of the users endpoint that builds a name — `?me`, the create, the PUT — answers 400 `field: 'name'`, `MEMBER_NAME_TOO_LONG`, before its one-name check and any write (`memberNameDecided`); a name the row as stored already makes (one a restore filed) is cut, never refused. An automation's update_field value over 255 for Vertical, Territory or Team: refused at the rule's Save (the editor) and by automations.mjs's POST and PUT, 400 `field: 'actions'` (`updateFieldsRefused`); a stored rule's very value, sent again, is held; the engine skips a stored long value with its reason, never writing it (`updateFieldPatch` `tooLong`). A value that fits by characters is written whole — never cut by UTF-16 units (`STRING_FIELD_MAX`, derived by THE GUARD from the deal's varchar columns). A value a member types on a rail into a field the server also cuts as a copy — an account's Industry, Assign Rep and Territory, a contact's Assign Rep and Buyer Persona — is held to the column by the input itself (Jeff, 7 Dec: "maxLength on the inputs, keep the server cut"): each rail's `Typeahead` hands its input `maxLength`, and each field names its column's (`COLUMN_MAX[…]`, every key a file of src/ names one the module holds — THE GUARD); the server's cut stays for the copies. A browser counts `maxLength` in UTF-16 units, so an emoji takes two — the input is never longer than the column, only shorter.
5. **What this does not decide** (OPEN_ITEMS "Left by §0.335"): a file cell a CSV import sends into a field the server also cuts as a copy (an account's Industry, Territory or Assign Rep, a contact's Buyer Persona) — cut, not refused: the server cannot tell typed from copied, and the rails' maxLength (rule 4) does not reach an import; a held long territory or segment name's cut copies no longer equal the list's full name, so a screen joining by name misses them — the account rail's Segment select, `standsInTerritory` and `territoryNamesOf` still; the Territories page and the Segments count read them as held since §0.408, `asHeld` — (no org holds one — a census 7 Dec); a saved report's and a deal's typed names; an export run's typed name; a quote line's money too large for a job line's `decimal(10,2)`; and the reach of THE GUARD's scan.

THE GUARD: tests/column-fit.test.mjs — RULE (`charCount`, `fitText`, `fitWithTail`, `fitColumn` run), SCHEMA (db/schema.ts read whole — every `pgTable(` and `varchar(` accounted for — and every `COLUMN_MAX`, list limit and update_field length its column's; the list's `bare` flags; `STRING_FIELD_MAX` derived; every `COLUMN_MAX` key a file of src/ names one the module holds, and every one held read by a file of src/), SETTINGS, FIELD, MEMBER (each rule run), IMPORT (the old lists' import run), SITES (each site pinned in code with its comments taken out, each import a whole line), SCAN (every `.values()`, `.set()` and `.onConflictDoUpdate()` in netlify/functions: a built value into a varchar column is `fitColumn` of that very column or named — its reach stated in its header, each name read where it is declared, each object once, every rule held by a self-test case); tests/integration/column-fit.itest.mjs (ENGINE, SETTINGS, RULES, MEMBERS, ACCOUNTS, CONTACTS, LOCATIONS, MERGE, org B untouched); moved pins in tests/maker-quotes.test.mjs (quotes.mjs's sanitize run with `fitColumn`) and tests/create-resend.test.mjs (the location create run, the cut passed through).

## 18b165. A Print Window Runs No Script And A Link From A Stored Value Is Built By One Module (hard rule)

**Origin (§0.334, 6 Dec 2026 — OPEN_ITEMS "Left by §0.329" (a), (b); Jeff, 6 Dec: "Print windows + all links (Recommended)", "Show priced qty + refuse (Recommended)", "File it for later (Recommended)").** Every print copy — the quote's print copy, Reports' account and contact history Export PDF, the deal history Export PDF, the report tab's Export PDF — was written into `window.open('')`: an `about:blank` window that shares the app's origin and holds `window.opener`, under no Content-Security-Policy (the app sends none). Three stored values went into it raw: a quote line's quantity (quotes.mjs stored any value) and, in both history prints, an activity's type, cut to ten characters and upper-cased — `<script>/*` fits, and with a subject of `*/…//` it ran script as the Manager or Admin who printed a Sales Rep's history (worked out from code, never run). Every link built from a stored value was the value as typed: nine `mailto:` (a `?bcc=` or a comma in an email added a recipient the rep could miss) and three `tel:`, and an account's website and LinkedIn link drawn as stored — React 18.3.1 draws a `javascript:` href. The map (five finders, a completeness critic, two skeptics a finding) upheld all 29 findings.

1. **One print module, src/utils/printWindow.js.** A print page is built by `printPage({ title, style, body })`: a Content-Security-Policy meta before anything else (`PRINT_POLICY`: `default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:` — no script at all, inline handlers included), the title escaped, the caller's style and body as built. It is opened by `openPrint(html, features)`: the window cut off from the app (`opener` set to null), written once, closed, and printed from the app after 400 ms — the page holds no script of its own. A blocked window answers null and writes nothing; each press then says `PRINT_BLOCKED` (refusalWords.js) beside its button, kept until closed or the next press (since §0.363; three of the four said nothing, the fourth an `alert()`). No other file under src/ names markup by any name it goes by — as a member, a key, an attribute, a text naming it or a global: `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `createContextualFragment`, `setHTMLUnsafe`, `parseHTMLUnsafe`, `parseFromString`, `DOMParser`, `execCommand`, `insertHTML`, `srcdoc`, `dangerouslySetInnerHTML`, `__html`, and a document made or reached by a call (`createHTMLDocument`, `getRootNode` — the fourth review), any case (a key held in a const, a `.call`, a destructuring reach none of the old forms' rules — the second review) — but a read named with what holds it (the report tab's `el.innerHTML`); nor a document's `write` or `writeln` (on a document only — a scope's `write`, a Write tab and the clipboard's `write` are no markup, the third review); nor opens a document or a blank window. A document — the global, a node's `ownerDocument`, a frame's `contentDocument`, a window's `document` — is read where it is used: never handed on, never taken out by a pattern's key (`const { contentDocument: d } = frame` — the fourth review), never reached through its class (`Document.prototype.write.call(…)`), never read by a name held elsewhere (`document[k]`, `window[k]`), so its write is seen where it is written (a record's `r.data.document` is data). Every window opened — every `open(…)` call on any object but a document's and a request's (`xhr.open('PUT', u)`, its method first — any case, or a name holding it), and a global `open()` — is a literal https page or named, with `noopener`; the window by any of its names (the globals — `opener` too — a frame's `contentWindow`, a document's `defaultView`, a window's own `top`, `parent` and `opener` — on a window only: `rect.top` and a modal's `opener` are data, the third review) and its `open` are never handed on. src/ imports only the packages named, each with what it renders (`react`, `react-dom`, `react-dom/client`, `@clerk/clerk-react`) — a library that renders an HTML string holds its sink where no scan reads (the third review); a new one is named after it is read for that; no module is named by a value or a pattern (Vite's `import.meta.glob`), nor reached by a path out of src/ (`../../node_modules/…` — the fourth review).
2. **Every value in a print page is escaped.** A print page's style is a module constant (its only interpolations the `T` tokens); its body is markup whose every value is `esc` / `escapeHtml` (by what the name is bound to — the import from escapeMarkup.js, customerNotifications.js or historyFeed.js), a literal, or a piece built the same way (a const; a name declared bare and written in branches, each write held; a list of held pieces `.join`ed by a held separator; a `.map(…).join('')` whose every return is held — the third review), or named with why: the report tab's Export PDF prints the report as the screen drew it, `el.innerHTML` — React's own escaped text — under the page's policy. A number, a date and a colour are escaped too, so no reviewer has to ask whether a value can hold markup. printWindow.js is reached only by a static import read here — an `import()`, a re-export, a module named by a value or `import.meta.glob` is refused (a page no scan finds — the third and fourth reviews), and a namespace's member is called by its own name (`PW[k](…)` is handed on); a root path (`/src/utils/printWindow.js`, Vite's) is the module itself.
3. **One link module, src/utils/linkHrefs.js.** A link built from a value a member, a customer or a stranger wrote is the module's answer: `mailtoHref(to, subject, body)` — the address percent-encoded but its `@`, so `?bcc=`, `&cc=` or a comma stays inside one address; the subject and body URL-encoded. `telHref(phone)` — encoded but its `+`; null when none. `webHref(value)` — the value as typed when its scheme is http or https and a host follows its two slashes (`https:/x` and `https:?x` are a path on the app's own site to a browser — no link), `https://` before it when it names none (a website typed `example.com`; a leading `//` or `\` taken off), and null for any other scheme, read as a browser reads it (tabs, LF and CR anywhere and C0 controls and spaces at the ends set aside, any case; in one pass each way — a stored value of a long run of spaces must never freeze a screen) — the screen then draws the value as text, never a link. No other file under src/ writes `mailto:`, `tel:`, `sms:` or `javascript:`; every link a file lands — a JSX attribute, any case (`href`, `src`, `srcset`, a DOM element's `action`, `formaction`, `data`: React draws `HREF` as given); a props object's `href`, `src`, `srcset`, `xlinkhref` or `formaction`, any case; `setAttribute`; a write of `href`, `src`, `action`, `formaction`, `poster`, `ping`, `srcset`, `codebase` or `xlinkhref` on any object, by a property, a pattern or a `for…of` head (a data object's is refused too — build the object instead, the third review); the page's `location` — on a window or a document only (a job's `location` is data) — written or `assign`ed / `replace`d; a window opened — is none (`null`, `undefined`: no link drawn), a literal, a helper's answer, an https or app path the code fixes, a blob URL on an `a` or `area` href beside a download the code writes (in JSX what React keeps — the attribute alone, `true`, a text or a template; it drops `false`, `null` and `undefined`, and the anchor is a page link again, so a value read from data is none — the third and fourth reviews; in the DOM one its own block names — never one left out, `false` or chosen by a condition), or named with what holds it: the binding its name reads or the condition it stands under, of that same binding, never written inside it — the binding, a member of it, or the binding handed to a call (the fourth review: `data.url = …` inside the check) — never its text alone (the second and third reviews: a rebound `url`, a `data` rebound inside its https check). A props object — the second argument of React's `createElement`, `cloneElement` or `jsx` under any name it is imported by (`import { createElement as h } from 'react'` — the fourth review; the makers called where they are named, never handed on or taken out by a pattern), Object.assign's sources onto any object but a fresh one — is written out where it is handed: never one held in a name, never a spread, a computed key or a DOM link name in it (a component's own — a capitalised tag's `data` — is its prop) (the third review: `const props = { action: … }` passed whole). Object.assign onto a fresh object (`{}`, `new Image()`) reads its sources' link keys and leaves the rest data; onto anything else — an error a helper built too — it is an element's props: build the object first (filed). A link's name held in a const is the name (`const k = 'href'; el[k] = …`); it is never handed to `Reflect.set` or `defineProperty`; `setAttribute` and the location are never handed on, and no attribute node is used (`setAttributeNode`, `getAttributeNode`, `createAttribute`, `attributes` — the fourth review); SVG's `set` and `animate` are never drawn; no element that loads a page by a link (`iframe`, `object`, `embed`, `frame`, `script`, `base`) is made by name; no spread hands a link element what is not read. A module is trusted by its path from the repo's root, never its base name.
4. **The server refuses a LinkedIn address named anew that is no web address** (`linkedInRefused`, `LINKEDIN_REFUSED`: "The LinkedIn address must be a web address (https://…)."): the accounts single and bulk create and save, and an account merge, a 400 naming `linkedInUrl` (a bulk one its `ids`) before any write. A value the record holds, sent again as it stands — a save's own row, either record of a merge — is never asked again (an Admin's restore — a delete's Undo, the stored row back — keeps what it files, as a backup restore does). The website is not refused (older rows hold every shape); the screens draw any address that is no web address as text.
5. **A quote line's quantity** (Jeff: "Show priced qty + refuse"). Every document shows the quantity the line was priced at — `pricedQty`, `pricedQuantity(quantity)`: a quantity that is not a positive number is 1 — the print copy, the preview, the version column and the PDF; never the stored value. A quantity a save names anew is none (null, blank or left out — priced at 1) or a number above 0, to two places, up to 999,999.99 — sent as text, plain decimal digits only (`0x10`, `1e2`, `+5` read as numbers and are refused) (`quantityRefused`, `QUANTITY_MAX`), else quotes.mjs's POST and PUT answer 400 `field: 'lineItems'`, "Line N: quantity must be a number above 0, to two places, up to 999,999.99.", nothing written; a line the stored lines hold — the same product at the same quantity: by number only when sent as a number or plain decimal text (`0x10` over a stored 16 is refused — the second review), else the same text, a list or an object as stored — is never asked again (`lineQuantityRefusal`). The line editor says the same words at Save, the typed value kept.
6. **What this does not decide** (OPEN_ITEMS "Left by §0.334"): a document upload signs the content type its request names, so a Preview can open an HTML page on the file store's host (Jeff: "File it for later"); and the map's Low findings filed there.

THE GUARD: tests/print-links.test.mjs — RULE (`webHref`, `webAddressRefused`, `mailtoHref`, `telHref`, `linkedInRefused` run), WINDOW (`printPage` and `openPrint` run on a made-up window), ONE (no markup named, no document or blank window opened, outside printWindow.js; every other window https or named, with noopener; the window and the document never handed on; only the packages named), PRINT (printWindow.js by a static import only; every `printPage` and `openPrint` call by the import its name is bound to — an alias, a namespace, the module by its path; `openPrint` writes a page `printPage` built; `printPage`'s own keys, each once; its style a module constant — the `T` tokens by their import — and its body held, every name read by the scope it is bound in — a destructuring, a function or private method, a catch, a var, a for head, a pattern or `for…of` write), LINKS (no mail, phone or script scheme outside linkHrefs.js; every link a file lands held or named, a floor at the helpers' count), each with a self-test that runs the scan itself on every case the reviews found, each case tripping one rule by its one-word reason (a rule taken out fails its own case: 114 of 114, run by hand in the harness copy), QUANTITY (the rule run; every document the priced quantity; quotes.mjs's refusal before any write; the editor's at Save) and LINKEDIN (the five writes' refusals, each before its own write in its own method's block). The whole paths against the test database: tests/integration/save-cleanup.itest.mjs QUANTITY, accounts.itest.mjs LINKEDIN, merge-undo.itest.mjs I29.

## 18b164. Every CSV The App Writes Or Reads Goes Through One Module — A Formula's Start Guarded, Taken Off On Import (hard rule)

**Origin (§0.332, 4 Dec 2026 — OPEN_ITEMS "Left by §0.329" (g); Jeff, 4 Dec: "CSV formula guard (Recommended)", "Strip it on import", "Leave plain numbers", "CSV only", "Fix both here").** A spreadsheet reads a cell that starts with `=`, `+`, `-` or `@` as a formula. Settings → Data's export quoted a comma, a quote or a line break and nothing else, so `=HYPERLINK("https://evil.test","Open")` typed into the public web form as a name was a live link in the Admin's copy of the leads export. The map (five finders, two skeptics each, a completeness critic) found four CSV writers, each with its own cell escape and none guarding a formula — Settings → Data's export (`rowsToCsv`, export-runs.mjs), the tabs' one writer `exportToCSV` (App.jsx: Accounts, Contacts, Pipeline, the forecast ledger), the Audit log's Export CSV (a web-form lead's audit row names the visitor) and Settings → Users → Export (no quote doubled) — and four readers with four parsers, none stripping an apostrophe: the account, contact, deal and member import (CsvImportModal), the lead import, Settings → Pain points and Settings → Territories. And three older faults: the CsvImportModal parser dropped a doubled quote inside a quoted cell, Settings → Data wrote every timestamp in literal quotes (`JSON.stringify` of a Date), and Users' XLSX and JSON buttons wrote the same CSV text under another name.

1. **One module, src/utils/csvCells.js.** A writer builds its file by `csvText(headers, rows)` (each line ended CRLF), a row by `csvRow`, a cell by `csvCell`; a reader parses by `parseCsv(text)`. Every one imports its names from the module by name. No other file quotes a cell, joins a row on a comma, splits on one or parses a CSV.
2. **A formula's start is guarded.** `readsAsFormula(text)`: the text trimmed starts with `=`, `+`, `-` or `@` and is not a number alone (`/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/` — `-500`, `+5`, `3.25` stay numbers: Jeff, "Leave plain numbers"). `csvCell` asks it of the cell with its own leading whitespace and apostrophes set aside, and writes such a cell with a leading `'`, which a spreadsheet shows as text: `' =1`, a tab before `=1` and `'=x` typed as such are each guarded; `-5 ` stays a number — but in a row's first cell, which starts its line, a signed number alone is guarded too (rule 8, §0.333). Then the cell is quoted when it holds a quote, a comma, a CR or an LF, a quote doubled.
3. **A value as a cell's text** (`cellText`): null and undefined are empty, a Date its ISO instant (an invalid one empty), an object or list its JSON, else `String(value)`.
4. **The guard is taken off on import** (Jeff: "Strip it on import"). `cellOf(raw)` trims the cell and takes off a leading `'` only when what follows it is guarded by the same question — the writer's and the reader's answers never differ, so an export imports back as it was, trimmed as every imported cell is; an apostrophe the member typed before plain text (`'Acme`) is kept.
5. **One parser.** `parseCsv` gives `{ cells, row }` per record, each cell through `cellOf`. A cell whose first mark after whitespace is a quote is quoted: it holds commas, line breaks and a doubled quote (one quote). A quote anywhere else is the character itself, as a spreadsheet reads it (a stray `O"Neil` never swallows the rows after it), and so is an opening quote that never closes — the record is read again from it with that quote as the character, never the rest of the file as one cell. A record ends at LF, CRLF or a lone CR outside quotes. `row` counts blank records (Excel's row number, so a refusal names the row to fix); a blank record is left out. It reads in one pass, linear in the file: whether a cell holds more than whitespace is kept as it grows, never by a trim of the cell at each quote, and a quote's rewind point is the cell and record text, never a copy of the record (§0.332's third review: 200,000 quoted cells took 73 s, now 51 ms).
6. **CSV alone on Settings → Users → Export** (Jeff: "CSV only"): its XLSX and JSON choices are gone, the file is a `.csv`, and its preview shows the file's first lines as `csvText` writes them; a member's cell is its value (`cellsOf`), never a quoted string of the screen's own.
7. **What the guard costs, said.** A phone typed `+1 312-555-0116` exports as `'+1 312-555-0116` — text in a spreadsheet, the apostrophe taken off on import.

8. **A `;`-splitting Excel (§0.333; OPEN_ITEMS "Left by §0.332" (a); Jeff, 4 Dec: "Apostrophe after semicolons (Recommended)"; 6 Dec: "Guard signed first cell (Recommended)").** Excel opening a `.csv` splits it on the system list separator, a `;` in much of continental Europe: there a field starts at a line's start and after any `;`, runs on across the commas, and (read in code) a line break inside a quoted cell ends its record. So `csvCell` puts an apostrophe right after every `;`, CR or LF inside a cell that a formula's start follows — past whitespace other than a CR or an LF, apostrophes and double quotes (`""=1` after a `;` reads as an empty quoted start and then the formula), never past another of those marks, a number too (`BREAK_BEFORE_FORMULA`): `Bob;=1+1` is written `Bob;'=1+1`, a CRLF guarded after its LF. And a row's first cell, which starts its line, is guarded when it is a signed number alone too (`csvRow` hands `startsLine` to the first cell; `-1` then `5+cmd|…` was one field `-1,5+cmd|…`) — every other cell starts after a comma, inside that Excel's field, and keeps "Leave plain numbers". `cellOf` takes the guard after a mark off by the same question (`GUARD_AFTER_BREAK`) before its trim — a trim first took a leading line break off and left its guard — then the start's, by the first cell's question where `parseCsv` reads a record's first cell. A tab is no mark: a `.csv` is never split on one. What it costs, said: a note's line `- item` exports as `'- item` after its line break, a first cell `-1` as `'-1`; and a file from an older writer or another tool loses an apostrophe typed in exactly those places on import (Jeff's "Strip it on import"; the reader cannot tell its own guard from a typed one).

THE GUARD: tests/csv-cells.test.mjs — RULE (`readsAsFormula` and `csvCell` agree on every case), PARSE (and its linear test, §0.333's marks too), SEMICOLON and FIRST CELL (§0.333: the guard after a `;`, CR or LF, a signed first cell, each taken off on import, and what each regex leaves alone), ROUND TRIP (every hard value through `csvText` and `parseCsv` comes back as `v.trim()`), SERVER (`rowsToCsv` run: a timestamp its instant, a visitor's formula guarded, the org's id left out) and WIRING: every file under src/ and netlify/functions read as parsed — a `text/csv`, `.csv` or `csv` text, a doubled quote, a comparison or case with a comma, a row joined on one (a join, a template's `${a},${b}`, a `+ ','`) or cut on one (a split, or a match on a pattern holding one outside a quantifier's braces), a file made (a Blob, an object URL, a download), taken (a `files`, a file input, `getAsFile`) or read (a FileReader, a file's or blob's `text()`), and the module's calls, the module's only when imported by name from a path that resolves to it. The writers (WRITERS, each file built on its one pinned line, BUILDS, in code and not a comment), the readers (READERS), the files that only name, make or take a file (NAMES_ONE) and the commas that are no CSV (NOT_CSV) are each named with their marks exactly; a file that makes a file is a writer, one that takes or reads a file a reader. A self-test decides every branch of the scan on made-up sources.

## 18b163. A Merge Field Is Read In Once, From The Text Its Author Wrote — A Default Is Never Merged (hard rule)

**Origin (§0.331, 4 Dec 2026 — OPEN_ITEMS "Left by §0.330" (b); Jeff, 4 Dec: "Fix the {{field}} leak").** An automation rule left with no email subject, Slack message or task title built a default that spliced the record's own words in — `Automation: ${eventSubject(data)}`, `Follow up — ${subject}` — and then ran `renderMerge` over the result. A web-form visitor who typed `{{score}} {{email}}` as their name had the lead's fields read in, and a send_email left with no To on a lead event goes to the lead's own address: the visitor was mailed "Automation: 72 visitor@… lead_web_…" — the org's score of them and their lead's id. A rule-made task's title, stored with the visitor's words in it, was read the same way by a later rule's default on its `task.completed` or `task.overdue`.

1. **The author's text is merged; a default is handed back as written** — `mergedOr(template, fallback, data)` (src/utils/automationEvents.js): `template ? renderMerge(template, data) : String(fallback ?? '')`, the template read as `||` reads it. The engine's send_email subject and body, its send_slack message (trimmed first) and create_task's title go through it; create_task's notes are the author's alone (none when blank).
2. **A merge reads each field once.** `renderMerge` and the email templates' `renderTemplate` replace each `{{key}}` by a callback in one pass, so a value holding `{{x}}` — a visitor's, an import's, another member's — is written as it stands and never read again; nothing merges a merged string a second time.
3. **Every expander, what each use merges and who hands it text is named.** `CALLS`: every use of `NAMES` (`renderMerge`, `mergedOr`, `renderTemplate`, `renderForContact`, `taskFromAction`, `executeAction`, and the components `TemplatePicker`, `TemplateEditor`, `EmailTemplatesDetail`, `AdminView` — the Admin's templates travel down from SettingsTab, which reads the org's settings itself) — a call, a method call too, by its first argument as written (the rule's own param, or a template's own field — never a template literal or a `||` a record's words were spliced into); a component's use as `<Name attr={…}>` with the attributes, and children, that feed it (its destructured props that reach an expander; its own file's definition first, settled across files); a callback that does by the call it is handed to, its other arguments as written (`templates.map(…)`) — each name and text on one line, its line breaks one space, so CRLF and LF read alike. `WRAPPERS`: every function that hands an expander its own parameter, or anything read off one — a const or a destructure, an assignment (to a member too), a for-of, a callback handed to its method or beside it, a closure, thunk or lazy initializer reading it, an object a mutator, a member's assignment or `Object.assign` puts it in (an object held by a name — never a call's result, `db.update(t).set(…)`), a state its setter is handed it for, a getter it calls; a row a `find` or `filter` picks is the list's, never its test's (a test named elsewhere too); a hook's deps hand its callback nothing and are not what it hands back; a closure's own locals and its inner callbacks' parameters are its own — by file, named by its own name, its binding's, its key's (an object or class method, a property), what it is assigned to, or, made a function by `useCallback`, `memo` or `forwardRef`, the name that is bound to. Each named wrapper is unique, and in `NAMES` fed by its first parameter alone, or in `READS_STORED` with the parameters that reach the text and why its callers hand it none (`dispatchAutomations`: its org and event pick the org's own rules); an unnamed one not handed to a call, or an export default, is refused, and a default import of a wrapper is by its own name. `TOKEN_FILLS`: every `{{` token counted where it is written, by file — any string or template (String.raw's raw text too) holding two opening braces once its backslashes are dropped; any regex literal, or `RegExp(…)` of text (a const read by its text, a piece not written there read as a field, its flags as written), whose pattern holds them or that matches doubled braces round a field of any shape (lower, upper, snake, dotted, kebab, a number, spaced) where it matches none of the same words in `(( ))`, `[[ ]]` or `<< >>`; a pattern that does not compile (fails closed). Every file under src/ and netlify/functions is parsed — none skipped by a look at its text. An expander read any other way (an alias, a renamed import or destructure, handed along, by a string or a template string, an optional call, a method read uncalled, a component by a member tag) is refused. Each branch of the scan decides one self-test case (79 of 79 removed and caught, 4 Dec, after five reviews). The scan reads the shapes this codebase writes, not every shape JavaScript allows (OPEN_ITEMS "Left by §0.331"). The email templates' `renderTemplate` and `renderForContact` are run too: a contact whose name holds `{{repPhone}}` keeps it as typed.
4. **The map of 4 Dec** (58 entries, two skeptics each): the four defaults were the class's only splice-then-merge sites; the client email templates fill a rep's template from a contact in one pass, URL-encoded into the `mailto:`; the quote header's preview fills sample words into the Admin's own header; the server's mail, SMS and Slack builders are functions of their fields, never token-filled.
5. **An email's To is never merged** (§0.343; Jeff, 8 Dec: "Say To isn't merged", "Refuse at Save too"). It is sent as typed, said beside it in the editor; a To holding `{{` named anew is refused at the rule's save (§18b173 rule 3). The ENGINE test's web-form lead (`lead_web_…`, dispatched `{ outside: true }`) is no longer mailed (reversed by design, §0.343); its §0.331 asserts on the mail moved to a member's lead.

THE GUARD: tests/merge-once.test.mjs (RULE, TASK, ENGINE — the dispatcher run with the database, Resend and Slack faked, on a lead named `{{score}} {{email}}` — and WIRING, its scan with a self-test on made-up sources).

## 18b162. Slack Reads A Post As Written, But A Rule's Message On The Org's Own Event (hard rule)

**Origin (§0.330, 4 Dec 2026 — OPEN_ITEMS "Left by §0.329" (c); Jeff, 4 Dec: "3", then "All but rule messages", "Yes, verbatim the whole post", "Keep their name in it", "No, docs and unit tests", "Verbatim it").** §0.329 escaped every value into Slack's mrkdwn, but no text object said `verbatim: true`, so Slack still made a bare URL a link and, by its docs, some plain mentions (`@here`) a mention — a web-form visitor typing `https://evil.test` put a link in the org's channel. The map of every post's 57 text objects against every outside write found no post carrying a deal note; the one member text that can want a link is an Admin's automation rule message.

1. **Every mrkdwn text object the server sends to Slack is read as written.** The one sender marks each one `verbatim: true` — `slackVerbatim(fitSlackBlocks(blocks))` in `sendSlack` (src/utils/escapeMarkup.js) — unless the object itself says `false`. A plain_text object, a header, a button and an image are left as built; the caller's blocks are not changed. The top-level `text` is a string verbatim cannot reach: escaped (§18b161 rule 3), and a web-form lead's preview keeps the visitor's escaped name (Jeff: "Keep their name in it").
2. **One object says false: an automation rule's message section on an event of the org's own** (`automationSlackMessage`, `verbatim: outside !== false`) — an Admin's own link stays a link. The builder fails closed: a call that says nothing of its event is read as written. Its context line (the rule, the trigger, the record) is read as written always.
3. **An event from outside is dispatched with `{ outside: true }`**, and its rule post is read as written whole, the Admin's words too: the public web form (lead-intake.mjs) and a rep's Convert of a web-form lead (leads.mjs, `{ outside: fromWebForm(lead) }`). "From outside" means made by lead-intake.mjs, known by the lead's id alone — `WEB_LEAD_ID` (`lead_web_`, src/utils/webToLead.js), the one mark every save keeps; a lead a member types or imports is the org's own. `dispatchAutomations(orgId, event, data, opts)` reads `!!(opts && opts.outside)` and hands it through its one `executeAction` to its one rule post and to its send_email's one recipient rule (`mailRecipient`, §0.343: a blank To with the lead's address is skipped, never mailed). Its default — no `opts` — is the org's own, the opposite of the builder's: so every importer of the dispatcher and each of its calls' kinds is named in the guard (`DISPATCHERS`), and a new dispatcher, or a trigger a stranger's text can feed, passes `{ outside }` and is named with it.
4. **No other file names `verbatim`** (the guard's `VERBATIM_NAMED`: the rule and the rule post) — a template saying `verbatim: false` would hand a stranger's words back to Slack's parsing. The engine never dispatches again and reads the rule post only by its one call.
5. **What this does not decide** (OPEN_ITEMS "Left by §0.330"): a visitor's words past the lead — a Convert-made deal's and a rule-made task's later events post a rule message as the org's own, no origin stored (a); a rule's default text merging a visitor's `{{field}}` (b); the Admin's test post's own blocks (c) — refused since §0.336 (§18b167); a stranger's formatting marks, which verbatim leaves (d); outside text that did not come through the form (e); Slack's own rendering, not tried in a workspace (f); outbound webhooks, which carry the lead's fields as JSON data to a URL an Admin names (g).

THE GUARD: tests/slack-verbatim.test.mjs (RULE, SENDER — every `slackTemplates.*`, the report and both rule posts through `sendSlack` — RULE POST, WEB FORM, THREAD — the dispatcher to Slack with the database faked — and WIRING, each scan with its self-test on made-up sources); tests/rule-mail.test.mjs (WEBFORM).

## 18b161. Text Into Markup Is Escaped For That Markup, By One Module (hard rule)

**Origin (§0.329, 3 Dec 2026 — OPEN_ITEMS "Left by §0.328" (i); Jeff, 3 Dec: "Escape names in emails").** The Monday digests greeted `Hi ${user.name}` into their HTML raw — and so did nearly every server mail: every member template in send-email.mjs but the quote approvals and the report delivery put names, deal and account names, stages, task titles and a team note's text into its HTML as typed, `layout()` wrote every subject into `<title>` raw, and the win-chance mail likewise. A member named `<img src=x>` was an image in another member's inbox; a note's `<a href=…>` a link its writer drew. Every Slack post but the automation rule's put the same fields into mrkdwn raw: `<!channel>` in a deal name pinged the channel, and a web-form visitor — a stranger — could type `<https://…|Verify your account>` into the org's Slack. Six files each held their own copy of the escape. And the internal sender took any template by a body's name — 'constructor' handed the body back, its html sent raw — and the report delivery's, which takes its table as rendered HTML.

1. **One module** (src/utils/escapeMarkup.js): `escapeHtml` (the five characters, `&<>"'`; null and undefined are none), `escapeHtmlLines` (escaped first, then each line break a `<br>` — never the other way, §12b4), `escapeMrkdwn` (Slack's three, `&<>`; its formatting marks left as typed), `cutMrkdwn` (escaped text cut to a length, never inside an entity or between an emoji's two halves), `fitSlackBlocks` and `fitSlackText` (a post fitted to Slack's limits, rule 4). No other file under src/ or netlify/ writes an entity as a string — customerNotifications.js's `esc` and historyFeed.js's `escapeHtml` are this one, re-exported (THE GUARD, tests/markup-escapes.test.mjs ONE; `_inboundText.mjs` is named: it decodes).
2. **Every value into an email's HTML is escaped where it is written**, its `<title>` too: `layout()` and `customerLayout()` take the subject as text and escape it themselves, so a template hands in `subject` — never `escHtml(subject)` (escaped twice reads "&amp;lt;"). An `href` is a value too (`escHtml(appLink(…))`). A subject line is a header, read as text — never escaped; nor an SMS. A template that takes a field as rendered markup is named in send-email.mjs `MARKUP_FIELDS` (the report delivery's `tableHtml`): the server builds it from its one renderer (`deliveryHtmlTable`), and the internal sender refuses it from a request — as it refuses a type that is no template of its own ('constructor', `__proto__`) or no string, each a 400 in words. EMAIL renders every `emailTemplates.*` with every field a tag and its quotes: none raw, none escaped in part, none twice.
3. **Every value into Slack's mrkdwn is escaped** — a section's text, a context element, and the top-level `text` (the notification preview, parsed as mrkdwn too). Slack's `plain_text` (a header, a button) is not parsed: left as typed, or an entity shows as written. SLACK renders every `slackTemplates.*`, the report post and the rule post likewise.
4. **An escape grows a field — cut after it, never before; and every post fits as sent.** A section's or a context's text is 3,000 at most, each of a section's fields 2,000, a header's 150, a button's 75; over any, Slack refuses the whole post (the lead, the alert or the rule's message then goes unsaid). The one sender, `sendSlack`, fits every post (`fitSlackBlocks`: each text object cut to the limit where it stands — mrkdwn by `cutMrkdwn`, plain_text by whole characters — and every string made whole, a half character an earlier cut by units left taken out; `fitSlackText`: the preview made whole; a url never cut, the caller's blocks not changed, a post with no blocks sending none). A builder may cut more carefully first, after its escape: a web-form lead's heading cuts its name and company at 1,000 each, its quoted message at 3,000; a rule's section and its context line at 3,000; a report's table by whole lines (`slackTableText`) — the lines that fit, then "… the rest is in the app", never its totals or "more rows" line dropped unsaid — each of its cells one line (a line break, a tab or any other space but a space's own is a space) and cut to its column by whole characters, so nothing is taken out at the sender and every column stands under its header. SLACK runs every template with every field 500 characters an escape grows (a deal name's column) through `fitSlackBlocks`, and `sendSlack` itself with Slack stubbed.
5. **An HTML piece is held by what it interpolates** (SCAN): every template literal (`String.raw` included; drizzle's `sql` is a query), `+` chain, `+=` (onto a name or a member holding markup), `replace` / `replaceAll`, `concat` or `join` (its separator too, a mapped list's callback too) under netlify/functions and src/utils that writes HTML — a tag in its own text or across its `+` chain, a tag whose name is a value (`</${x}`, `<${x}` where a tag opens, `'<' + x`; never an address's `Name <${email}>` or a Slack link's `<${url}|…>`), or a piece of markup it splices (a variable, a parameter or its default, a destructured name, a local function's return, an awaited one, an object's member as made or written since, an element, one pushed, a reduce's seed) — interpolates only what is held. Each name read is resolved to its own binding in scope (an import by its resolved path, a const, a parameter — a method's too — a local function) and held by what builds it: an escape imported from the module or a re-export, or a const set to one; a literal; a variable and every assignment to it, never rebound otherwise (destructured into, a for-of's target, declared twice in one scope) or mutated; a local function's every return; a parameter's every call, its default whatever the calls hand in, and every assignment in its body — its function used nowhere but as a direct callee (never exported, passed, aliased, bound or called through `.call`), no spread before it; a const object's member — the last of its key, no spread or computed key after it, the object only read for its members or spread, no method of it called. A tag's name is the code's own words (a literal, a branch of two, a const or a parameter every call hands one) — never escaped text, which still names a tag and its attributes. A `replace` on escaped text matches no part of an entity (a string by every alignment; a regex spelled with no `&`, `;`, `#`, `.`, look around, negated class or code escape, and matching none in the probes) and writes no `<` but a whole tag's (no group handed back, no quote). A parameter or local named `esc` is not the escape (reportPrompt.js's escapes a regex). What the scan cannot read is NAMED with why and how many times it is read there. Each file that writes HTML has a floor on its pieces, at its count, raised by the batch that adds to them; each answer is read once a binding, so a chain of helpers costs a helper each.
6. **Every post and every mail the server sends is built where the tests hold it** (WIRING), each send found by what its callee is bound to (an import from its module under any name, a namespace's member, the sender's own declaration) — and a sender read any other way (an alias, `.call`, handed along) or a module loaded by `import()` is refused: each `sendSlack` / `sendSlackToOrg` payload is a `slackTemplates.*`, `slackBlocksForReport` or `automationSlackMessage` call bound to its module — or a conditional of them, or a variable set to one and only ever handed to a sender, spread into a payload or handed to a function that does the same; each `sendEmail` payload an `emailTemplates.*` call, by a name of its own (never one every object answers) or a parameter every call names one, its markup field its renderer's call (rule 2) — or an object whose spreads are mails and whose `html` is held by its shape: a literal, a piece SCAN asks every value of, each side of a branch or a fallback, a const or a const object's member, a local function's every return, or the html a template call handed back under its own key; or a parameter every call hands one, never written. Else named with why, how often, and a hash of the code around it — a change there is asked again (sendSlackToOrg handing on its caller's; the Admin's test post — `slackTemplates.test` alone since §0.336, §18b167; the quote approvals' `sends`; the internal sender's own template).
7. **What this does not decide** (OPEN_ITEMS "Left by §0.329"): the screens' own print windows and `mailto:` links (client side); Slack's own parsing of a bare URL or `@here` in escaped text (`verbatim`); a code block a typed ``` can close; a CSV cell a spreadsheet reads as a formula; the place an escape lands (a `<script>` body, an `href` a `javascript:` URL could fill — SCAN asks only that an escape is there); and the JavaScript shapes no server file uses (m) — the guard is a reading of the code as written, extended by the shape when one arrives.

## 18b160. A Figure Set Against A Quota Counts Every Pipeline; The Board Alone Follows The One Picked (hard rule)

**Origin (§0.328, 3 Dec 2026 — OPEN_ITEMS "Left by §0.297" (a), (d); Jeff, 3 Dec: "Pipeline vs quota", "Every pipeline", "Include the digest").** Home and Reports counted only the deals of the pipeline last picked under Pipeline → Filter (`visibleOpportunities`, cut to `activePipeline`), named it nowhere, and set them against a rep's quota — a plan per fiscal year with no pipeline in it (`profile.quotaPlans`). Sales Manager, the quota board, the digest and an emailed report counted every pipeline: one rep's quarter read two ways, and an org that picked a second pipeline saw its Home quota card fall to that pipeline's wins. Quick log offered the deals of that pipeline alone. And the Monday team digest's Attainment read quota keys no users row has (top-level `quotaType`, `annualQuota`, `q1Quota`…): every rep "—", each 10 health points off, the team's attainment insight never sent.

1. **Every pipeline the caller may see** (`visibleAllPipelines`, App.jsx): the deals the role lets the caller see, every pipeline — never narrowed by the Viewing slice, which narrows the Pipeline board and the Tasks tab alone (§18b179 rule 9, §0.354) — Reports and Quick log read it, and Home its pinned reports and deal links; Home's own figures read the member's deals by owner id from every loaded deal, never through the slice (§18b179 rule 7, §0.350). `visibleOpportunities` is that list cut to the pipeline picked, and the Pipeline board alone reads it. A new screen that counts deals reads `visibleAllPipelines`; one that should follow the picked pipeline names it on screen, as the board does (THE GUARD, tests/every-pipeline.test.mjs EP3, EP4 — App's one pipeline cut is the board's; only App.jsx and PipelineTab.jsx read `visibleOpportunities`).
2. **A quarter's attainment is one rule** (`quarterAttainment(member, deals, period)`, src/utils/pipelineReport.js): the quarter's Closed Won by close day (`closeDayInRange`), every deal handed in, against that quarter of that fiscal year's plan (`userQuotaFor`); no plan, no attainment — `null`, never a made-up quota; no period, none. Sales Manager's rep stats, the Monday team digest and Home's quota card read it, each over the member's deals by owner id (EP1, EP2; Home since §0.350 — its words the percent as it is, its bars stopping at full; Sales Manager's input by id since §0.351).
3. **The digest reads its org's fiscal year**: the org's `fiscalYearStart` (`fiscalStartOf`, January when none), read in the org for each team digest, the quarter the member's day falls in (`currentQuarter(…, parseLocalDate(day))`); a failed read throws — the manager counted, never sent on January (§18b138; tests/failed-reads.test.mjs). The column names the quarter it measures, "Attainment · Q1 FY2027" — quarter to date, against the whole quarter's plan (tests/integration/digest-attainment.itest.mjs).
4. **Two deals of one name in two pipelines are told apart**: Quick log offers every pipeline's open deals, each with its pipeline's name where the org has more than one — the list as the app reads it (`pipelinesOf`), a deal with no name "Unnamed", one labeller a render (`quickLogDealLabeller`; a deal on a pipeline the org lacks counts in its default, `pipelineReader`). Two of one name in one pipeline still read alike.
5. **What this does not decide** (OPEN_ITEMS "Left by §0.328"): which deals are a rep's — their owner id, one rule since §0.349 (§18b179; Home, Sales Manager, the digest and, since §0.361, Reports' gate and slice, §0.362 its Performance and templates, §0.363 Activity History); Reports cut to one pipeline (no Pipeline dimension); pacing an attainment against the time gone.

## 18b159. A Select That Writes What It Holds Draws It, And Its Save Asks It (hard rule)

**Origin (§0.327, 3 Dec 2026 — OPEN_ITEMS "Left by §0.320" (a) and (f); Jeff, 3 Dec: "The written three", "Show it, refuse save", "Ask before saving", "X (not in your …)").** Three Settings panels drew a stored value their options lacked as another, and a save WROTE the misreading. Automations: switching a rule's trigger kept its conditions, and the field select drew only the new trigger's fields — a condition on Stage under a lead trigger showed as the first lead field while the save kept Stage, and the engine (dispatch-automations.mjs `evalCondition`), reading a field the event does not carry, never matched: the rule never ran. An operator the engine does not know matched every event (`default: true`) while the select showed "equals"; the editor offered six of the engine's eight operators. Approval tiers: a tier holding a role off the approving roles (a restored 'VP'), or a person by anything but a member's app id, was drawn as "No approval needed" — and `cleanApprovalTiers` stored none for it on every save of the panel, so a tier with no approver needed no approval and the band's discounts went through. Job categories & types: removing a category left the new-type composer on its id, and Add stored it — a type no category lists, shown under none in New Job's pickers.

1. **Drawn as itself, greyed** (§18b153): a condition's field its trigger's events lack — "Stage (not a field of this trigger)", by its label where every trigger labels the key alike, else by the key (`fieldLabelOf`: 'score' is "Win chance (%)" on a deal and "Lead score" on a lead); an operator off the list — "like (not an operator)"; each condition's select always holding a string (`c.field ?? ''`), so one stored with no field or operator is drawn held, never left uncontrolled on the first option; an update's entity and field the engine does not set; a task's priority off `TASK_PRIORITIES` ("— tasks are made Medium", as `taskFromAction` makes it); an approval tier's role off `APPROVER_ROLES` — "VP (not a role that approves)", the approver's and the backup's select alike, never for "No approval needed"; a job type's category the list lacks — by its id, "(not in your job categories)". The words are the family "X (not in your …)" / "X (not a … )" (Jeff: "X (not in your …)"); the older words move over in a later batch (OPEN_ITEMS "Left by §0.327").
2. **The operators are the engine's** (`CONDITION_OPERATORS`, src/utils/automationEvents.js): every one `evalCondition` reads — equals, does not equal, contains, greater than, less than, at least, at most, is not empty — and only those; the editor imports the list, never a copy.
3. **A condition the engine cannot run as shown is refused in words** (`conditionRefusal`, `conditionsRefused`): a field its trigger's events do not carry (`conditionCarries` — the fields its trigger offers, `conditionFields`, read only off the list's own keys so a trigger named `constructor` is one of no fields, never a throw; and the keys every event carries, `EVENT_KEYS` — its record's `id` and `owner_id`, which the builders emit and the engine reads but the editor does not offer: a condition on one runs, so it is no refusal, drawn held as "owner_id (not offered here — the rule still reads it)", `heldFieldLabel`; an unknown trigger carries none), an operator off the list, an entry that is no condition, conditions that are no list — `Condition N: Stage is not a field of this trigger — pick another field or remove the condition.` The rule window's Save refuses the first, on the Conditions step (Jeff: "Show it, refuse save"), until it is changed or removed; its Review step says it beside the condition. The server refuses it too (automations.mjs; 400 `field: 'conditions'`, nothing written): a create's conditions (none sent is none — never a list it could not read coerced to none), and an edit naming conditions or a trigger, judged under the trigger the rule will have. **A rule stored that way stands**: a field or operator one of the stored rule's conditions holds is never asked again while its trigger stays the stored one — a trigger changed asks each anew. The edit reads the rule in its org when it names actions, a trigger or conditions (one it does not hold is a 404); the toggle (`{ id, active }`) reads nothing.
4. **An approver the save would clear is refused, never cleared** (`approverRefusal`, src/utils/quoteRules.js; Jeff: "Ask before saving"): in the mode the save stores, a tier whose approver `cleanApprovalTiers` would drop — a role off `APPROVER_ROLES` (exactly), a person by anything but an app id — or whose backup it would drop while the approver stands: `Tier "VP band": "VP" is not a role that approves quotes — choose Manager, Admin or No approval needed.` (and the backup's, "… or No backup."; by person, "its approver is not a member of this workspace — choose an approver, or No approval needed."). A backup equal to the approver, a backup with no approver and the other mode's names are dropped by design, as before. The panel's Save throws it as the choice refusal does (the leave guard's "Save and continue" stays); the settings PUT refuses it (400 `field: 'approvalTiers'`, nothing written) — the tiers sent, else the stored ones under the mode sent, so a mode saved alone asks the stored tiers too.
5. **A job type's category named anew is one of the categories** (`jobTypeCategoriesRefused`, src/utils/jobTypeCategories.js): none ('' or null — "All categories") a pick; the category a stored type of the same id holds never asked again (held by the pair, every stored entry's — a list stored with one id twice keeps each); else an id of the categories as the save leaves them (the list it sends, else the stored one) — `Job type "New": its category is not one of your job categories — pick one from the list, or All categories.` (400 `field: 'dispatchJobTypes'`, nothing written). A types save sending no categories compares the categories' token in its write (`readAlso`, as §18b157 rule 6), so a drop between its read and its write is met: tried again fresh and refused. The panel's Add takes only a listed category; removing one clears the composer as it clears the types.
6. **Not covered here**: an unknown trigger is accepted; a categories save sending no types can drop a category a type holds; ~30 other selects still draw a held value as another, display only; `CSelect` has no held rule (OPEN_ITEMS "Left by §0.327").

THE GUARD: tests/written-selects.test.mjs — the conditions' rule RUN (WS1: the eight operators, each one `evalCondition` reads; a field its trigger lacks, an operator off the list, no condition, no list; held under the same trigger, a trigger changed asking anew; the labels, a key labelled apart by its key; a prototype-named trigger of no fields; the keys every event carries, read off the builders themselves, taken and drawn in their own words); the approvers' rule RUN (WS2: role and person, approver and backup, what the cleaner drops by design, no mode, an unlabelled tier); the job types' rule RUN (WS3: none, listed, held, another's, a held one changed); the server's lines in order (WS4); the Approval tiers' held role RENDERED and its save's order (WS5); the Automations editor's five held options, its Save and Review (WS6); the job types panel's Add, removal and held category, and SUITES (WS7). tests/refusal-sweep.test.mjs — the rule window's Save RUN: a condition its trigger lacks refused in words on the Conditions step, nothing sent. tests/held-options.test.mjs's HELD — the seven new held options. tests/integration/written-selects.itest.mjs — on the test database (its own orgs `itest_wselects_A/B`, the guard first): a create refused and nothing written, an owner condition taken, a prototype-named trigger refused in words; a trigger switch refused, a stored rule edited as it is, the toggle; an approval tier's role refused in a full save and a mode saved alone, nothing written, a chosen one landing; a job type's category refused, a held one standing, a drop between the read and the write met; org B as seeded.

## 18b158. A Restore Says The Licence Levels It Lands That The List Lacks; A Territory's Owner Cleared Whole (hard rule)

**Origin (§0.326, 3 Dec 2026 — OPEN_ITEMS "Left by §0.325" (b) and "Left by §0.321" (b); Jeff, 3 Dec: "Keep it, say it", "Dispatch + territory now").** An Admin's backup restore (backup.mjs PATCH) wrote technicians' `license_level`, jobs' `min_license` and a settings row's job template minimums as the file held them and said nothing of a level the org's licence list lacks — the crew builder then blocked each, naming the level (§18b155), with nothing at the restore to say why. And the restore's clean-up of a settings row's links (§18b111 rule 5) cleared a territory's stray `ownerId` to '' alone, keeping `owner`, `ownerInit` and `status` — the page read the old name, Active, while Assign owner read "— Unassigned —"; a member's removal (§18b112) already cleared all four.

1. **A restored level the list lacks lands as filed** (Jeff: "Keep it, say it"): nothing lowered and nothing cleared — a job's minimum is never dropped to none (which would let any technician take it), a technician never set to another level. The Admin decides: add the level to the list, or pick another on each.
2. **It is counted and said** (`restoredLevelsOff`, `restoredLevelsWords`, `restoredLevelsDetail`, src/utils/licenseRank.js): the technicians the restore wrote, its open jobs (a completed or cancelled job's level is history, `CLOSED_JOB_STATUSES`, as §18b156 and §18b157 rule 2), and the job templates of a settings row the restore landed — read by the ids `restored` holds, in the org (`and(eq(orgId), inArray(id, ids))`), after the inserts and the link clean-up; a row already here is none of the restore's. The list is the org's row as the restore leaves it — its own, else the file's where the restore landed it, else the product's defaults (`licenseLevelsOf`) — matched exactly, as `licenseFit` ranks. The answer's notes say who holds one and which levels, each named once, the first five then "and N more": `1 technician restored holds a licence level not in your licence list ("X") — kept as filed. Add the level in Settings → Dispatch → Skills & certifications, or pick another on each.`; the audit row adds ` · N with a licence level not in the list`. Nothing off the list: nothing said. The restore window draws the notes (BackupDetail.jsx).
3. **A read that fails is said, never a count of none** (§18b138): `licence levels: not checked — the restore stands, each level as the file had it.` in the answer's errors (the snapshot then 'partial'), the restore standing.
4. **A territory whose owner the clean-up clears reads unassigned whole** (`clearedWith`, src/utils/linkIds.js — one rule for `settingsLinksCleared`, the restore's, and `membersOffLists`, a member's removal): `ownerId` '', `owner` 'Unassigned', `ownerInit` null, `status` 'Unassigned' — as the Assign owner window writes one with none (`ownerPatchOf('')`, territoryOwner.js). A team's manager is its id alone (no name is stored beside it); a rep cleared off a list leaves the owner as it was.
5. **Not covered here**: the restore's clean-up reads a list's Clerk id — a territory's owner or rep, a team's, stored before members had app ids — as naming nothing (§18b111 rule 1: a member is `users.id`) and clears it, where §18b112's J1 reads such an id as the member (OPEN_ITEMS, Left by §0.326 (a)).

THE GUARD: tests/restore-levels.test.mjs — the count RUN (RL1: technicians, open jobs and templates, closed jobs not counted, a level named once, exactly, an own list, an empty one, none handed in, what is no list); the words and the audit detail RUN (RL2: one holder, two kinds, three and "and N more", none); the territory cleared whole RUN (RL3: the restore's and a removal's alike, equal to `ownerPatchOf('')`; a team's manager alone; a rep cleared leaving the owner); backup.mjs's lines pinned in order — after the clean-up, in the org, said, a failed read said, the audit detail (RL4). tests/integration/restore-levels.itest.mjs — on the test database (its own orgs `itest_rlevels_A/B/C/D`, the guard first): org A's own list, a technician and an open job off it counted and named, closed jobs not, a row already here and another org's id not, the audit row; a settings row the restore lands, its list and templates; the defaults where none; nothing off the list, nothing said; org B as seeded. tests/integration/settings-links.itest.mjs RESTORE — a territory whose owner names nothing here lands Unassigned, its name, initials and status with it.

## 18b157. A Licence Level A Write Names Is One Of Its Org's; The Technician Form Sends Its Changes (hard rule)

**Origin (§0.325, 3 Dec 2026 — OPEN_ITEMS "Left by §0.324" (a) and "Left by §0.323" (b); Jeff, 3 Dec: "Send changes + refuse", "All three").** A technician's `license_level`, a job's `min_license` and a job template's `minLicense` each hold a level by NAME, and no write asked whether the name was one of the org's levels: Dispatch → Technicians copied the technician into its form once, when picked, and its Save sent the whole form — so a form opened before a rename (§18b156) and saved after, for any edit, wrote the old name back, unsaid, and the technician then blocked in the crew builder naming it (§18b155). The technicians' and jobs' creates and edits took any level from any body, and a settings save any template minimum. A new job template began on the list's first level, else 'Apprentice' by hand, and the three licence selects drew a held level the list lacks as "— Not set —" / "— None —" / the first level.

1. **A level a write names anew is one of the org's levels, exactly** — as `licenseFit` ranks it: `levelRefused(value, held, levels, field)` (src/utils/licenseRank.js), the levels `licenseLevelsOf` of the org's settings as the Dispatch gate read them (`gate.extra` — no read of its own). Else a 400 naming the field, nothing written: `"X" is not one of your licence levels — pick one from the list.`; a value that is no text `Pick a licence level from the list.`; a listed name over 50 characters (a list saved before §18b156) `LICENSE_TOO_LONG`, never the database's 500. None — '' or null, or the key left out — is a pick.
2. **The level the row holds is never asked again**: the technician PUT reads the level with the row it reads in the org (`current`), the jobs office PUT has the whole row; a value equal to the held one stands — a job done under a level since dropped keeps it (§18b156 drops only what no open job holds), and a row stored before these rules stands until a level is named anew. A create holds none.
3. **Where it is asked**: the technicians' create after the held look (§0.291) and the edit after its row read — both before any link is asked (`checkLinks`) or anything written; the jobs' create after the held look and the office edit after its status check, before its links; a technician's own job update names no minimum (TECH_WRITABLE). A settings save naming `dispatchJobTemplates` asks each template's minimum by the same rule (`templateLevelsRefused`): held by the stored template of its id (another template's level is no hold), judged by the levels as THIS save leaves them (`data.dispatchLicenses` once stored, else the stored list), refused 400 `field: 'dispatchJobTemplates'` naming the template (`Job template "Name": …`), before the drop's holders are read. The keys those checks read without writing are compared in the write as its own are (`readAlso`; the review): a templates save not naming the levels holds the levels' token, a drop not naming the templates the templates' token — a save of the other since is met there, and this one is tried again on a fresh read (refused there in words: a template on a level dropped meanwhile a 400, a drop of a level a template took meanwhile a 409 `inUse`).
4. **The technician form sends its changes** (`techChanges`, src/utils/techChanges.js — the Jobs editor's way since §0.286): an edit sends the id and each field whose value differs from the technician as the form took them (`opened`, a ref set when a technician is picked, after an earlier create's row is taken, and after each save's answer); an edit whose answer proved nothing — a 2xx it cannot read, a throw, an unheard refusal — keeps the fields it sent as unsure (`unsure`, by the technician's id), sent again on that draft's next save whatever the form took (a change put back is never read as none), until an answer proves the row; a form that takes the technician again from the list forgets them (the reviews). None is one value ('' and null and a key the row lacks), a rate by its number ('45' is '45.00'), a list or a week by its content; the server's own fields (org, member, dates) never sent. A create sends the form whole. So a form opened before a rename and saved after for another edit leaves the level as stored; one that sends the old level (a picked one) is refused in words, the rename standing.
5. **A held level the list lacks is drawn as itself, disabled** (§18b153) — the technician's License level, the Jobs editor's Min license and the job template's Minimum license: "X (not in your licence list)", seen and kept by an untouched save, never picked anew. A job template's minimum may be none: its select draws "— None —" first, a new template starts on none (never the list's first level or 'Apprentice'), its readiness row reads none as ready ("No minimum — any technician") and a held one off the list as not, and its table and preview say "None". Its Duplicate copies the minimum only where the list holds it, else none — a copy is a new template, and the save would refuse the level named anew (the review).
6. **Not covered here**: a technician's or job's write that lands between a licence save's read and its write — a drop's count of holders, a rename's batch — keeps the level it named, which the list may no longer have (the row writes do not hold the list's token; the settings side is held since this batch — OPEN_ITEMS, Left by §0.325 (a), with Left by §0.324 (b)); an Admin's backup restore lands technicians', jobs' and job templates' levels as the file holds them, unasked (Left by §0.325 (b); since §0.326 kept as filed and said — counted and named in its answer and audit row, §18b158).

THE GUARD: tests/license-writes.test.mjs — the rule RUN (LW1: none, every listed level, exactly, a held one, another held, an own list, an empty one, none handed in, no text, fifty and fifty-one); the templates' rule RUN (LW2: held by id, every template asked, no template, the levels as the save leaves them); the form's changes RUN (LW3: an untouched body is the id alone, a level picked or cleared, none as one value, rates by number, lists by content, the login, the server's own fields, a create whole); the three endpoints' lines pinned in order — each refusal after the held look or the row read and before any link (LW4); the screens' lines in order — the form's `opened` taken three ways, its edit never sending the body whole — and the three held options and the template's none (LW5). tests/integration/license-writes.itest.mjs — on the test database (its own orgs `itest_license_writes_A/B`, the guard first): a technician create and edit against org A's own list (another org's list nothing), a held level standing named or not, a refused edit writing none of its fields; a form opened before a rename sent whole refused and its changes alone landing; a job's create and office edit, a closed job's dropped level held; a template's minimum against the list the save leaves; a templates save and a licence drop at once, each landing between the other's read and write through the PUT's seam — the second refused, never a template on a lost level; org B's rows as seeded. tests/refusal-sweep.test.mjs '§0.325' — the technician save lifted and RUN: an edit landed unread, thrown, or an unheard 500 keeps its fields; the next save sends them put back; a proved answer clears them; two in a row add up; a heard refusal and a create keep none. tests/settings-revs.test.mjs R4 pins the compare; tests/held-options.test.mjs's HELD names the three held options.

## 18b156. A Licence Level Renamed Carries What Holds It; One Held Is Not Dropped (hard rule)

**Origin (§0.324, 2 Dec 2026 — OPEN_ITEMS "Left by §0.323" (a); Jeff, 2 Dec: "Refuse, name holders").** Settings → Dispatch → Skills renamed a level in place, and dropped one at will, while a technician's `license_level`, a job's `min_license` and a job template's `minLicense` each hold a level by NAME — after §0.323 each then blocked in the crew builder, naming the old name. And the settings PUT took any `dispatchLicenses` value: text, an empty list, blanks, one name twice, a name longer than the columns that hold it (varchar(50)).

1. **A renamed row is sent as what it was**: the panel holds each row as `{ name, was }` (`was` the level as it opened; none for a row added) and sends a renamed one as `{ name, was }`, every other as its name. The list is stored as names (`licensesToStore`): a held name as it is, a new one with no space round it. While its save is out the panel's rows, Add and Delete are locked and Cancel does nothing (the second review: a row typed then was sent as stored and the save's answer took its place); Cancel puts the rows back as stored, as `{ name, was }`, and clears a refusal's words (the first review: it put back bare names, and each renamed row after it read as new).
2. **The list is one of names of its own that fit** (`licensesRefused`, src/utils/licenseRank.js — the panel says it before sending; the PUT refuses it 400 `field: 'dispatchLicenses'`, nothing written): a list, not empty; each a name (text, not blank); 50 characters at most; none twice, in any case or spacing; a `was` names a level as stored, each renamed once; a level the stored list holds twice is not renamed — `"X" is saved more than once — delete the other first, then rename it.` (`LICENSE_SAVED_TWICE`; its holders hold the name, not one of the two — the second review). Judged against the list as stored (`licenseLevelsOf` — the defaults where the org saved none). An entry the stored list holds, sent as it is, is never asked again — as many times as the list holds it, a name by its text and any other value by itself (`keyOf`; the house rule for a held value): a list saved before these rules (two names in two cases, a long one, a blank one, an entry that is no name — a null, a number — an empty list) never blocks a save that leaves it be, and is stored as it was, while a name new or renamed is still asked against it.
3. **A rename carries its holders in the save's own batch** (`licenseRenameStatements`, netlify/functions/_licenseRename.mjs), after the guarded upsert, as a stage's does (§18b145): the org's technicians and jobs — every status; a job done or called off is the same level, by its new name — and its job templates; every rename at once, so two levels may exchange names; each statement only while the stored list's token is the one this save minted, so a save refused as stale, or that lost its race, renames nothing. Nothing else of a row moves (no `updatedAt` — the office's job save sends only what it changed; a technician's form opened before and saved after is rule 5's). The templates' token is minted anew and not answered (a key the server derives, §18b114): a Job templates panel opened before is refused once and reads the latest. A save that renames a level carries the templates itself, so one naming `dispatchJobTemplates` too is refused 400, naming that field — "Rename a licence level in a save of its own — the job templates follow it." (`LICENSE_RENAME_ALONE`; it carried them a second time, and answered a token it had not stored). The audit row and the answer (`levelsRenamed: { technicians, jobs, templates }`) say what was carried; the panel keeps the app's copy of the templates as the server carried them (`templatesWithRenames`) and its rows as stored.
4. **A level dropped while a technician (any status), an open job (not `completed` or `cancelled`) or a job template of the org holds it is refused** — 409 `code: 'inUse'`, nothing written, naming them (`removedLicenses`, `holdersByLevel`, `templateLevelsOf`, `licensesInUseWords`): `"Master" is held by 1 technician, 2 open jobs and 1 job template. Move them to another level first.` The templates as the save leaves them — the body's where it names them, else the stored ones (a template is a holder: each job made from it would need a level the list no longer has — the review). A job done or called off keeps the level it was done under and holds no drop. A level given a renamed one's old name in the same save is a new level: the holders go with the rename.
5. **Not covered here**: a technician's form opened before a rename and saved after sends its whole draft — the old name with it — and the technician PUT asks no level, so the old name is written back, unsaid (OPEN_ITEMS, Left by §0.324 (a); since §0.325 the form sends its changes and a level named anew is asked, §18b157); a holder made between the drop's read of its holders and its write is not seen, as a stage's drop (b; a job template's since §0.325, §18b157 rule 3 — a technician's or job's still, Left by §0.325 (a)); a closed job holding a level that a save drops while renaming another to its name reads as that other level since (c); the panel's Techs and "Jobs requiring" columns are a dash, never counted (d).

THE GUARD: tests/license-levels.test.mjs — the rules RUN (LL1-LL3); the rename's SQL pinned as it stands, and the PUT's lines in order, every refusal before the links and the write (LL4); the panel's lines in order and its send RUN (LL5). tests/integration/license-rename.itest.mjs — on the test database: a rename carries org A's technicians, jobs and templates (org B untouched, one audit row, the templates' token anew, a Job templates save opened before refused stale); two levels exchange names; every refusal writes nothing — a rename naming the job templates too among them — a Manager's save a 403, and a list saved before these rules (two names in two cases, a blank, a null) saved again as it stands; a drop held by technicians, open jobs or job templates a 409 naming them (a template alone holds it; the templates the same body moves off it free it), a done job's level and another org's holders no hold; a stale or lost save renames nothing; an org with no saved list renames the defaults.

## 18b155. A Licence Level Is Ranked By Its Org's Own List (hard rule)

**Origin (§0.323, 2 Dec 2026 — OPEN_ITEMS "Left by §0.321" (e)).** Crew scoring (`scoreTech`, DispatchTab.jsx) ranked a technician's licence against a job's minimum by a table of the app's four names (`LICENSE_ORDER`: Apprentice, Journeyman, Master, Lead), a level off it read as below everything (`?? -1`) and a minimum off it as the lowest (`?? 0`). In an org whose list (Settings → Dispatch → Skills, "Ordered hierarchy") names its own levels, every technician with a level read "License too low" for every job with a minimum, and an unknown minimum was met by anyone. Three screens also wrote the default list out by hand. None reached today (read on the shared database, 2 Dec, read only: all six orgs' settings rows hold the default four levels; 4 technicians hold a level (Journeyman 2, Master 2) and 13 jobs a minimum, none off its org's list).

1. **The org's levels are one rule**: `licenseLevelsOf(settings)` (src/utils/licenseRank.js) — the list the org saved (`settings.extra.dispatchLicenses`, lowest first; an empty list is no levels), else the app's defaults (`DEFAULT_SETTINGS.dispatchLicenses`; a value that is no list too). DispatchTab's `licLevels`, Settings → Skills and Settings → Job templates read it; the settings GET answers the defaults where none was saved.
2. **A level meets a minimum at or above it on that list** (`licenseFit`). Every scorer hands the org's levels to `scoreTech` as `avail.licenses` — the crew builder's shortlist and its preferred-technician note (the builder takes `licenses`, both memos depend on it), the week planner's picks and its skipped reason (`planWeek` takes `licenses`), the week move's soft blockers. No list handed in is no levels: every minimum blocks, never the app's names.
3. **A level the list does not hold blocks, naming it** (Jeff, 2 Dec: "Block, name it"): the job's minimum is asked first — "Job needs 'X' — not in your licence list", the same for every technician, the fix on the job — then the technician's — "License 'X' not in your licence list". An unset licence still blocks as "License not set · job needs X"; a level below reads "License too low · need X"; a fit adds its 15 points and "X license".
4. **Not covered here**: a level renamed in Settings does not rename the technicians, jobs and templates that hold it (each holds the name) — they then block, naming the old name (OPEN_ITEMS, Left by §0.323 (a); since §0.324 a rename carries them, §18b156); a new job template's minimum is the list's first level, else 'Apprentice' by hand (Left by §0.323 (b)).

THE GUARD: tests/license-rank.test.mjs — the rule RUN (at, above, below, both unlisted, the job asked first, no list, the org's order not the app's); the levels reader RUN (an own list, an empty one, none, no settings, a value that is no list); `scoreTech` lifted from the source and RUN over a renamed list and the defaults (the 15 points, the words, an unset licence, no minimum); every `scoreTech` call scanned for the levels, the builder's and the planner's take and hand-off, both memos' dependencies, no `LICENSE_ORDER`; both Settings panels read through the rule.

## 18b154. A Time-Off Block's Type Is One Of Its Org's, And A Type's Id Fits Its Column (hard rule)

**Origin (§0.322, 2 Dec 2026 — OPEN_ITEMS "Left by §0.321" (a) and (c)).** The time-off endpoint took any type: a create naming none stored 'pto' — the column's default, a type no org's list has (the defaults are `bt_pto`, `bt_sick`…) — and an edit stored any type it named, '' too. A type an Admin added was given `'bt_' + crypto.randomUUID()`, 39 characters, while `dispatch_schedule_blocks.block_type` is `varchar(30)` (read on the shared database, 2 Dec, read only: `block_type` `varchar(30)`, default 'pto'; 2 blocks stored, `bt_pto` and `bt_sick`; 6 orgs hold the list, each the seven default ids, the longest 14): time off on such a type was refused by the database, a 500.

1. **The org's types are one rule**: `blockTypesOf` (src/utils/blockTypes.js) — the list the org saved (`settings.extra.dispatchBlockTypes`; an empty list is no types), else the app's defaults (a key never saved, one held as null, no settings row) — as the settings GET answers it and as the server checks it (`blockTypesInOrg`, _links.mjs: the org's own row, one read).
2. **A block's type is a link** (§18b92), kind `blockType`, an entry id of that list (`idsReadApart` over `listEntryIds`). A create names one — none, '' or null, is a 400 `blockType required`, asked after the held look (§0.291: a create that landed is its row first); one the org lacks is a 404 "That time-off type is not in your organization — pick one from the list.", nothing written. An edit naming the type reads the block in the org first (none: a 404) and asks only a type it does not hold — one removed from the list since stands (drawn "Unlisted type", §0.321); none is a 400; an edit not naming the type reads nothing for it.
3. **A type's id fits its column**: Settings gives a new type `'bt_'` and 12 hex digits, none the list holds (`newBlockTypeId`); a settings save naming an id anew longer than 30 is a 400 naming `dispatchBlockTypes` (`blockTypeIdsRefused`), one the list holds never asked; a block naming one — a backup restore lands a file's list as it was — is a 400 in words before anything is read (`blockTypeTooLong`: "That time-off type cannot be stored: its id is too long. An Admin removes it and adds it again in Settings → Dispatch → Time off & availability."), never the database's 500.
4. **Not covered here**: the list's shape — two entries of one id, an entry with no id, a value that is no list — waits with the other lists rows name by built-in ids (tests/settings-links.test.mjs S12, '4b-4'; OPEN_ITEMS, Left by §0.322 (a)).

THE GUARD: tests/block-types.test.mjs — the list rule and the settings GET's line; the id maker RUN, and a scan of src for the old maker; the settings PUT's refusal RUN and pinned before the links; the endpoint RUN through the gate engine (none, the bare 'pto', the defaults, a list held as null, an own list, `[]`, no text, the technician asked first, a held id; an edit's held type, a type anew, none, no block, an edit not naming it; the long type on both, before any read); both reads' SQL held to the org. tests/integration/dispatch-links.itest.mjs on the test database: none, the bare 'pto', the defaults, an own list, another org's type, a held type kept on an edit.

## 18b153. A Value A Select Holds That Its Options Leave Out Is Drawn As Itself, Disabled — Every Select (hard rule)

**Origin (§0.320, 2 Dec 2026 — OPEN_ITEMS §4.4; Jeff, 2 Dec: "Grey them out").** §18b24.3 said "Render an unmatched value as itself, disabled", and §16's example drew it enabled. The role selects and §0.209's Linked CRM account followed the rule; Dispatch's customer type, service plan, preferred technician and technician login, a crew's default vehicle, a job template's Required vehicle, a service plan's visit template, the Price Book's product type, the Approval tiers' former approver and the Automations' Assign-to by name drew theirs as live choices — the Approval tiers' in every tier's select, a pick the server refuses. The customer type's was never drawn at all: its test asked `propertyTypesFor`'s list, which holds a type still on a customer (`unlisted`, for the rail), while its options leave those out — React showed the first type.

1. **Drawn as itself, disabled** — seen, never picked anew. React 18 selects a disabled option whose value matches (react-dom `updateOptions` matches the value before it looks at `disabled`), so an untouched Save keeps the stored value; once another is picked, the held one leaves the list.
2. **The held test asks the options the select draws** — never a wider list (the customer type: `!t.unlisted`), and in the select's own form (the job template's vehicle class: its value read lower-cased, as its held test and the fleet's options are, so a stored "Van" is the fleet's "van").
3. **A held value built as data** — an entry pushed into a list the select maps — is drawn only in the select that holds it, `disabled` (`ApproverSelect`: `p.eligible || p.id === value`, `disabled={!p.eligible}`; `assigneeOptions`: the held entry `disabled: true`, drawn `disabled={!!o.disabled}`). A live entry the select holds stays live.
4. **A chip a click takes off stays a chip** (a plan's covered job type, §18b101 rule 4); a multi-select picker's "Already linked" stays ticked.
5. **Not covered here**: an inactive plan or technician a customer holds, drawn "(inactive)" and live — filed (OPEN_ITEMS, Left by §0.320 (c)); and the selects that draw no escape option at all (§16's first bug) whose misread is display only — filed, (a). Since §0.321 every such select that WROTE its misread draws it (rules 6-7).
6. **A form's own default is a value its options hold, or none** (§0.321, 2 Dec 2026; Jeff, 2 Dec: "None"). New Job's Min License began every job at 'Journeyman' with no None — shown as the org's first level where its list has no Journeyman, sent as 'Journeyman' — it begins at none, and "— None —" is a value to pick, as the job editor's; a level the form holds that the list has lost is drawn as itself, disabled. Time off began at 'pto' under "No types defined" — a type the org never had (the defaults are `bt_pto`…) — it begins at the org's first type or none, and a Save with none is refused in words (`timeOffTypeRefusal`, Settings' own "cannot be marked unavailable until you add at least one"); a type it holds that the list lost is "Unlisted type (x)", disabled; none held while types exist, "— Pick a reason —", disabled, so the first type is a pick that changes the value. A value an opener hands a form on purpose — a task's own type at its completion, QuickLogFab's + Add Task 'Follow-up', a lead card's Schedule — is the record's: drawn as itself, disabled, where the org's list lacks it (each showed the first type, or "— Select type —", while Save wrote it).
7. **A list's id is read by one rule wherever it shows** (§0.321). A territory's owner — by app id or Clerk id (§0.222's reading, as TeamsDetail's Manager) — is read through `ownerOf` (src/utils/territoryOwner.js) on the page's row, in the select's value (a member held by Clerk id shows as their own option, never a second greyed one), in the held option (an owner no member with a name has — a member with no name, an id no member has — drawn as itself, disabled, its stored name said only for the owner stored) and in the press (`ownerPatchOf`: the member's name now, the id as held; a held owner is kept with its stored name and status — an untouched Save wrote 'Unassigned' over both while the territory kept the id).

THE GUARD: tests/held-options.test.mjs — a scan of every `<option>` in src drawn under a condition, kept in a name or returned, or straight after one that is or inside such an `<optgroup>`, and not a `.map`'s own keyed option: a bare `disabled`, else named in CHOICES with its count and why; the held options the app draws listed exactly; the scan's own shapes tested; the customer type's test RUN over `propertyTypesFor`; `ApproverSelect` RENDERED; `assigneeOptions` RUN. Since §0.321 the held options listed are 20, and each new held condition RUN over its file's own code — New Job's Min License (with `EMPTY_JOB` read whole), time off's Reason (over ScheduleView's own `typeOf`, `timeOffTypeRefusal` RUN), the task completion's, the task form's and the activity rail's Type; the territory owner's rule RUN (territoryOwner.js) and its Save run as written (tests/settings-saves.test.mjs S6).

## 18b152. A Job For A Won Deal Two Customers Stand For Names One Of Them — The Server's Hold, New Job's Ask Of It (hard rule)

**Origin (§0.319, 1 Dec 2026 — OPEN_ITEMS §4.4; Jeff, 1 Dec: "Check job saves on the server", "Pick one of them").** §18b104 rule 10 held such a deal on New Job only from its placeholder, on the screen's own lists; picked by hand, or a job saved straight to the server, a new customer was made for it while quote -> job refused the same deal. A first fix checked it on the screen's lists — a Sales Rep's narrowed accounts — and the screen and the server disagreed both ways.

1. **The rule** (`jobDealCustomer`, src/utils/dispatchCustomer.js): a deal `customerForDeal` finds two or more customers for, by its account or its name, holds a job's customer to one of them; anything else is a 409 `code: 'dealCustomers'` with its words (`jobDealWords`, five named) and the customers. One customer, none, twin accounts or a merged-away name hold none (an account pick answers those).
2. **The server decides, over the org's every customer and account** (`jobDealRefusal`, netlify/functions/_jobDeal.mjs — never a screen's lists): the job create asks after its links, before its insert; the edit only when the deal or the customer is named anew, so a job stored before is never asked again.
3. **New Job asks before any customer is made** (`GET dispatch-jobs?dealCustomers=<deal>` → `{ hold }`; read-only, a Technician refused): as soon as a deal is on the open form, cleared when it closes; the field says the words, leads with the customers (one its list lacks from the hold's own row) and offers no account; while not read it says so and offers no Create and no account — never a pass. Save asks again at every press, inside it, refuses in the words and stops on a read that failed, said, never taking it for none; a job POST's 409 `dealCustomers` becomes the field's hold. A typed name's own refusal is said after the deal's.

THE GUARD: tests/job-deal.test.mjs (the rule; the create, the edit and the ask RUN on the gate engine; the source), tests/dispatch-customer.test.mjs (New Job's Save and field run as written over the hold), tests/integration/dispatch-customer.itest.mjs J1-J3 (the test database; org B asking org A's deal answered none).

## 18b151. One Dispatch Customer For One CRM Account — The Database's Index Under Every Write, Each Saying Its Refusal (hard rule)

**Origin (§0.318, 1 Dec 2026 — OPEN_ITEMS §4.4; Jeff, 1 Dec: "Block duplicate customers").** §18b104 rule 6 refused a second customer for one account by a read before the write — with no index, two writes at one instant both passed, and a merge and a backup restore made one anyway.

1. **The index stands under it:** `dispatch_customers_org_account_uq`, unique on (org, account) where an account is set and not blank (db/schema.ts; built only by db/apply-dispatch-customer-account.mjs, which counts duplicates read-only first and stops on any). A blank account is no link: stored as none (`accountLinkOf`).
2. **Every write says the index's refusal in words, never a 500** (`violatesIndex(err, CUSTOMER_ACCOUNT_INDEX)`, by constraint or message, on the error or its cause): `withNumberRetry` never retries it; the customer create and edit answer 409 naming the holder (`accountTakenAfter`); quote -> job 409 `code: 'stale'` (`JOB_CUSTOMER_RACE`); the merge batch `MERGE_CUSTOMER_CHANGED`; its Undo `undoCustomerRefusal`.
3. **A merge that would leave the survivor more than one customer is refused before its batch**, naming them (`mergeCustomerRefusal`, the two accounts' customers read in this org).
4. **A restore lands a customer on a held account with none, and says so once written** (`restoredCustomerLinks` over this org's customers and account ids): a row the insert will skip claims no account; a stray link (no account of this org) is cleared before the insert and counted with the cleared links.
5. **THE ORDER on the shared database:** code that answers the index ships to production before the index goes on the APP database — production's older code turns the index's refusal into 500s and silent skips. The TEST database may take it at any time.

THE GUARD: tests/customer-account.test.mjs (the pieces; every write RUN on the gate engine meeting the index; the source and the apply script), tests/integration/customer-account.itest.mjs (the index on the test database; two creates at one instant; the merge refused; the restore; org B untouched).

## 18b150. A Contact's, Task's Or Activity's Undo Puts Back Its Own Created Date Too — Any Role That May Delete (hard rule)

**Origin (§0.317, 1 Dec 2026 — OPEN_ITEMS §4.2, "Left by §0.316" (a); Jeff, 1 Dec: "Yes, all three").** §0.316 put an account's created date back; a contact's, a task's and an activity's Undo still dated the row the Undo — their deletes answered no date, and a task's and an activity's Undo was a create.

1. **Each single DELETE answers `createdAtText`** — `created_at::text` in its own `.returning` (`createdAtTextOf`, netlify/functions/_restoredAt.mjs), beside `success`.
2. **Each Undo re-posts `restoreBody(row, answer)`** (src/utils/restoredCreated.js): the screen's row, marked a restore, naming the text its OWN delete answered — a contacts press keeps each answer by id, the merged retry's too; an answer naming none sends none (the row dated the Undo); a text the row held is never re-sent.
3. **Each POST reads the date on a restore mark alone, for any role that passes the write gate** — as §18b149 rule 2 reads it (`restoredCreated`, a 400 `field: 'createdAtText'` before anything is read or written) — and writes `createdAtWrite(created)`: the text as text, never later than now. The mark changes nothing else on a task or an activity (the owner is stamped as a create's — until §0.365 for a task and §0.369 for an activity; since, each Undo keeps the owner it was stored with, by id in this org: `decideOwner`'s restore step, `activityOwnerOf`); a create not marked a restore reads no date. Accounts keep the Admin-only restore (§18b149).

THE GUARD: tests/restore-created.test.mjs (`restoreBody`; each DELETE and POST RUN on the gate engine for each role; the source), tests/stale-deletes.test.mjs (each Undo RUN from its hook: the date its own delete answered, the merged retry's second answer), tests/integration/restore-created.itest.mjs (each of the three on the test database — an Admin's, a Manager's and a rep's round trip to the microsecond, the refusals, the hold to now, the unmarked creates, org B untouched).

## 18b149. A Delete's Undo Puts An Account Back With Its Own Created Date — As Text, Never A Date (hard rule)

**Origin (§0.316, 1 Dec 2026 — OPEN_ITEMS §4.2; Jeff, 1 Dec: "Yes, restore it").** The accounts Undo re-posted the row its delete answered, and the POST's `sanitize` dropped `createdAt`, so every account an Undo brought back was dated the Undo. §0.198 had once carried the date back through a Date and taken it out again: the app's driver reads a `timestamp without time zone` in the function process's own time zone (state §0.91), so a date read as a Date and written again moved by the zone's offset.

1. **The delete answers the created date as text:** `createdAtText` in the delete's own `.returning`, beside the row as stored — never the driver's Date of it; since §0.383 `createdAtTextOf`'s to_char, alike under every DateStyle, none outside years 1-9999 (§18b197 rule 6; it was `created_at::text`).
2. **An Admin's marked restore alone takes it, written back as text:** `restoredCreated` (src/utils/restoredCreated.js) takes a date as Postgres prints the column — `YYYY-MM-DD HH:MM:SS`, 1-6 fraction digits or none, a real day and time; none named (undefined, null) is none, the column's default dating the row; any other shape is a 400 `field: 'createdAtText'`, refused before anything is read or written. The row writes `least(<text>::timestamp, localtimestamp)` — exact, and never later than now.
3. **No other create takes a date from its body:** a Manager's or a rep's marked POST is an ordinary create, and an Admin's unmarked one; a body's `createdAt` key is read by none. A timestamp read for a write is read as text (`::text`), never round-tripped through a Date.
4. **The last-edited time is the Undo's.** Contacts, tasks and activities put their created date back too since §0.317 — for any role that may delete (§18b150).

THE GUARD: tests/restore-created.test.mjs (the rule on every shape; the DELETE and the POST RUN on the gate engine, their SQL as drizzle writes it; the source's one read, one write, one `::text`); tests/integration/accounts.itest.mjs ("§0.198 — H2, J6 and K3" — the Undo puts the date back to the microsecond; "§0.316 —" — the refusals, none, the hold to now, the creates that take none, org B untouched).

## 18b148. A Rep's Forecast Call Is Saved One Figure At A Time — One Writer Merges It, Every Other Save Keeps The Calls (hard rule)

**Origin (§0.315, 1 Dec 2026 — OPEN_ITEMS §4.6; the profile batch's Q3, Jeff, 26 Oct: "Steps A and B" — the one-figure save "its own small batch": "a server branch that merges one figure, as `?quotas=true` merges one year"; Jeff, 1 Dec: "move to a new conversation and keep working").** The Sales Manager tab's Commit and Best case cells sent the rep's whole calls map (`profile.forecastCalls`) from the tab's copy through the users PUT, so one Manager's call put back another's — another quarter's, or this quarter's other figure — and any save of a member's whole profile that read the row before a call put the calls back as read. Kin: §18b96 (a quota plan: one writer, every other save keeps it, `keepQuotaPlans`), §18b98 (a save sends its field), §18b125 (a save writes only what it names).

1. **One writer, one figure:** `PUT /users?forecast=true`, `{ id, quarter, commit? , bestCase? }` — Admins and Managers (the users gate), for a Sales Rep of this org, or since §0.359 a member who owns a deal of it (§18b183; 400 naming the member otherwise; 404 for an id no member here holds). The request is read by `forecastCallRequest` (src/utils/forecastCall.js): a quarter key `QUARTER_KEY_RE` takes, and each figure named a number of 0 or more — a decimal text as the cell's number box gives it — or blank / null to clear; anything else is 400 naming the field, nothing written, never read as a clear.
2. **Merged in the write, from the row as it stands:** the figures named set or removed on that quarter's call, every other quarter, figure and profile key kept; a quarter left empty goes; the last leaves none (`null`, as `sanitize` stores no calls). The update is held to the org, to a member still a Sales Rep or still owning a deal of the org, to a profile that is an object; a write that lands on no row is said as the row now stands (404, 400, 409). A repeat (`sameForecastCall`) writes nothing and adds no audit row; a change adds one, `user.forecast_set`, by the caller's name (`forecastCallWords`). "Your change wins": the later of two calls of one figure stands.
3. **Every other save keeps the calls:** `keepQuotaPlans` keeps the calls the row holds when a whole-profile write lands (since §0.406 the create's conflict alone; every other write names only what it changes, §18b220), as it keeps the quota plans; a create stores none from its body; the general PUT refuses the old tab's body — `{ id, forecastCalls }` alone — 409 `code: 'reload'` in words, nothing written, never a 200 that stored nothing.
4. **The screen sends the figure and takes it onto the rep as state holds them when it lands** (`saveForecastCall`, SalesManagerTab.jsx; `withForecastCall` in the `setSettings` updater) — never the calls map, never the copy it first read; a refusal or an org switch keeps the copy.

THE GUARD: tests/forecast-save.test.mjs (the branch RUN on the gate engine — each refusal, the repeat, the update's SQL as drizzle writes it, the audit, a missed write, the old tab's 409, the create, `keepQuotaPlans`' SQL), tests/forecast-call.test.mjs (the request rule, the repeat, the words, the tab's save RUN); tests/integration/forecast-calls.itest.mjs (F1-F6 on the test database, `itest_fcall_A/B`: two Managers' calls both stand; the refusals; clears; the audit; the other saves keep the calls; org B as seeded).

## 18b147. A Deal's Email From The Deals Endpoint Goes To Its Owner, By App Id (hard rule)

**Origin (§0.304, 26 Nov 2026 — OPEN_ITEMS §4.5; Jeff: "Keep working").** The deal emails went to whoever bore the name the deal carried: a renamed member's to nobody, or to the member who took the old name.

1. **The recipient is the deal's owner, by app id** (`ownerId`), read in the deal's org — never a name the deal carries, which is a label (§18b20). The deals endpoint's five emails (created, note, stage move, close, edit, §0.304). An automation's email with no To follows rules 1 and 3 only — a lead's own address (never a web-form lead's: skipped, said on the run, §0.343), else the record's owner (lead, task or deal) by app id, reachable — each one address alone or skipped in words (§18b173); not rules 2, 4 or 5: the Admin's rule is the switch (§0.305, §18b37). The hourly alert job (§0.306): an open deal whose owner is an active member on its org's roster is alerted whatever name it carries, its owner greeted, logged and deduped by their name now (an inactive owner's deal, or one naming no one there, is skipped whole); the address half of rule 3 is asked of each email alone — the owner's own and the manager's copy (`mailRep`, `mailManager`) — so a deal whose active owner has no real address is still logged, posted, handed to the rules and copied to the manager, its texts by the owner's preferences; the renewal notices and the digests mail only a member who can be reached; the overdue-task rules and the task text ask no address — a rule that emails asks its own (§0.307). The deals endpoint's Slack post names the deal's owner by their name now on its Rep line — a label (`ownerLabel`): a member of this org whatever their status or address; "Unassigned" with no owner here; never the name the deal carries (§0.307). A customer's quote PDF names the deal's owner by their name now (§0.305).
2. **Never of their own act** (`mailsOwner` over `ownAct`, netlify/functions/_dealMail.mjs): the actor by app id — the caller, or a note's author.
3. **Only to an owner who can be reached**: active, an address that is no placeholder (`reachable`); no owner, no email.
4. **Greeted by their name now**, not the name the record carried.
5. **After the save has landed** a failed read or send is logged and sends nothing (§18b138 rule 3).

THE GUARD: tests/five-findings.test.mjs, tests/automation-events.test.mjs, tests/slack-alerts.test.mjs, tests/digest-prefs.test.mjs; tests/integration/five-findings.itest.mjs, tests/integration/dispatch-automations.itest.mjs, tests/integration/scheduled-job-orgs.itest.mjs. Left by it: OPEN_ITEMS §4.5.

## 18b146. A Job Reads Each Org's Own Rules; A Member Is Not Told Of Their Own Act — Nor Of Another's As Theirs (hard rule)

**Origin (§0.303, 26 Nov 2026 — OPEN_ITEMS §4.5; Jeff: "Keep working").** The momentum alert named two of the app's own stages; the mention text told an owner of their own act, and of another's move as the caller's.

1. **The hourly alert job reads each org's stage list** — through the deals endpoint's reader (`funnelInOrg`), once per org, when it first needs it (since §0.348 in that org's own turn, only with room for the read — §18b178 rule 4). A read that fails is never the app's default in its place: that org's momentum is not said, the rest goes on, and the run answers 500 counting the orgs (§18b138 rule 4). The quote reminders settle each org likewise since §0.309; the other jobs read an org's settings their own way (OPEN_ITEMS §4.5, left by §0.303 (f)).
2. **A member is not told of their own act** — the record's owner is the caller, by app id, both known (`ownAct`, netlify/functions/_mentions.mjs) — in a text as in an email (§18b123 rule 5), every event, a win too. The caller is read once and decided on: a failed read is a 500, nothing sent.
3. **A move is told as the caller's only where it is theirs**: the deal's last move into its stage names its author (`movedByAnother`); a save that moved nothing reports none where that move names its author — one stored with no author id (before §0.239, or by a caller with no member row) is not asked (OPEN_ITEMS §4.5, left by §0.303 (g)).

THE GUARD: tests/audit-close.test.mjs, tests/slack-alerts.test.mjs; tests/integration/scheduled-job-orgs.itest.mjs, tests/integration/audit-close.itest.mjs. Left by it: OPEN_ITEMS §4.5.

## 18b145. A Stage's Rename Carries What Names It (hard rule)

**Origin (§0.302, 25 Nov 2026 — OPEN_ITEMS §4.2; Jeff: "yes").** Everything that names a stage names it by text; a rename left all of it behind, so a stage with deals kept its name.

1. **A rename is named**: the entry sends `was`, the stored name exactly (`stageRenames`, src/utils/stages.js) — never guessed from two lists. Of a stored open stage, once, never of or onto a close, its name judged as new.
2. **It is carried in the save's own batch**, after the list, each statement this org's and only while the list as stored is this save's (its minted token) — netlify/functions/_stageRename.mjs. Every rename at once, through one map: two stages may exchange names. **A new store of stage names gets its statement here.**
3. **It is no move**: no event, no email, no probability, no clock.
4. **A deal's single save that moves no stage writes none, nor what follows one it does not name** (a bulk save still fills a row's stage from its read — OPEN_ITEMS §4.2); what it says of a stage goes by its own move — never by comparing its read with the row it got back.
5. The SQL file is held whole (RENAME_SQL, tests/stages.test.mjs): change it, run tests/integration/stage-rename.itest.mjs, then the list.

Left by it: OPEN_ITEMS §4.2.

## 18b144. One Forecast: A Deal's Own Category, Else Its Stage (hard rule)

**Origin (§0.301, 25 Nov 2026 — OPEN_ITEMS §4.2; Jeff: "yes").** Home and Reports read a deal's own forecast category, the Pipeline tab and its List its stage alone: one deal, two commits.

1. **One rule, src/utils/stages.js**: `laneReader(settings)(deal)` — its category first, then its stage; closed is none. No screen reads `forecastCategory` or the fallback stages to decide.
2. **The four are `FORECAST_CATEGORIES`**; any case, and spaces, hyphens or underscores between the words, is read as one (`categoryOf`), a screen says it by `categoryLabel`, a rule stores it by `categoryToStore`. A word off the list is pipeline, and said.
3. **None is none**: the window shows none chosen, says where it counts, and takes one off.
4. **An edit leaves the category out until one was pressed in that window** (§18b143 rule 4's reason).

THE GUARD: tests/stages.test.mjs (CATEGORY_READS: a new read is a decision to look at). Left by it: OPEN_ITEMS §4.2.

## 18b143. A Deal's Probability Is None Or A Whole Number From 0 To 100; An Edit Sends A Stage Or A Probability Only Once Pressed There (hard rule)

**Origin (§0.300, 25 Nov 2026 — OPEN_ITEMS §4.2; Jeff: "Keep working", "yes to your deal with no probability questions").** Any whole number was stored, a fraction was a 500 (but on a bulk create), a file's "0" erased one, a deal with none was NaN on the screen and nothing in the weighted; the window sent its own copy of the stage and the probability back over newer ones on every edit.

1. **One rule, src/utils/dealProbability.js**: `probabilityOf` (a value), `probabilityOfCell` (a file's cell, an automation's text), `decideProbabilities` (a write's rows), `probabilityAfterMove` (a move that names none), `countedProbability` (what a deal counts at and reads). What a deal counts at and reads is `countedProbability`'s, on the deal window, the Pipeline header, List and export, Quotes and Reports' deal report (a sum takes 0 where it answers none); Reports' stage strip and Settings' pages draw the stage's weight itself.
2. **A move that names no probability takes the stage's** — on the server, from the deal as stored, for a single save; the window shows what that gives from the deal as opened (`pressedProbability`), the board's copy too. A rep's own stands; a close is its own, and whatever it holds does not stay on a deal reopened. Since §0.376 an import's Overwrite follows the same rule, from the deal as read.
3. **A deal with none counts, and reads, at its stage's default** on those screens; a stage with none reads a dash and weighs 0; a file's own column leaves it blank; the public API and the automations read it as stored. A 0 is a 0.
4. **An edit leaves out the stage and the probability until each was pressed or typed in that window** (or a save naming the stage went out from it: its answer may have been lost), **and with the stage what follows one**: the won date, the loss's reason, category and day, the Lost dialog, the texts. What a landed save offers next reads the deal as answered.

THE GUARD: tests/deal-probability.test.mjs, tests/integration/deal-probability.itest.mjs. Left by it: OPEN_ITEMS §4.2.

## 18b142. A Deal's Stage Is One Of Its Org's List, And The List Is One (hard rule)

**Origin (§0.299, 25 Nov 2026 — OPEN_ITEMS §4.3; Jeff: "Leave it, keep working").** Three lists of stages were drawn at once: the org's (Settings, the deal window, Reports), one written into the app (the board, the funnel, the filter) and each screen's own names for commit, best case and "need a quote". A stage an Admin added had no column; the server stored any name at all.

1. **The org's stages are read through src/utils/stages.js** — `orgStages`, `firstStageOf`, `laneReader`, `commitStagesOf`, `quoteReader`, `reopenStage` — by the Pipeline tab, the deal window, Quotes, the deal import, Funnel stages and the two writes; Home reads `laneReader` too; Reports, the report engine and its prompt read stageOrder.js's order, which it stands on (Reports its lanes by `laneReader` — §18b144); the score reads `funnelStagesOf`; Settings' card and a new pipeline's copy, the stored list. Closed Won and Closed Lost are always of it, last, by those names. No open stage's name is written into code that decides on deals (the class scan, tests/stages.test.mjs — lists, comparisons and defaults; two files named: the app's own list twice; the momentum alert reads its org's since §0.303, §18b146); colours and the email badge still go by name.
2. **The Pipeline tab's board, funnel and stage filter draw every stage a deal there is in** (`stagesDrawn`; the board and funnel without Closed Lost): one off the list has a column, a row, an option — it is no drop target and no step between two others. Since §0.312 a mouse drop on the board is the page's while a deal of it is dragged: anywhere at or under the board's top, the column under the pointer by x across the whole window, each column as much as the board shows (src/utils/boardDrop.js `dropStageAtPoint`); above it a cancel; never a drag carrying files, never a release over a layer drawn over the page; no column holds a mouse drop of its own (Jeff, 30 Nov: "A user needs to be able to drag a deal anywhere on the screen and drop it in a new column and have it commit"). The deal window's ribbon and Reports' funnels draw the org's alone. Since §0.374 (§18b188) the Closed Lost column stands while the Stage filter asks for it, and takes no card; a finger drags by a long press, dropped by the same rule.
3. **A write names a stage of the org's, in the org's spelling** (`checkStages`, the deals endpoint's four writes; a backup's restore is not asked): refused otherwise, nothing written; a create naming none is made in the first; a blank on a save is not named; the one the deal has is never asked — but the org's own spelling named exactly is a move onto it. A bulk row the caller may not save, or that the org does not hold, refuses nothing: a refusal never tells of a deal they cannot read.
4. **A stages save is the whole list, judged as the deals hold it**: exact names. A stage with any deal in it — a closed one too, there is no other to count in — is not dropped; a changed name sent without `was` is a drop, and a rename (an entry's `was`) carries its deals (§18b145). A name the stored list holds, exactly and as often as it holds it, is never asked again for its length, a twin or reading as closed — but on an entry that says it was another stage it is; a blank name, every weight (a whole 0–100), the two closes and an open stage are asked of every save.
5. **The page sends what it draws**: one row a name, keyed apart, its rules the server's own (`stagesRefused`) said before anything is sent, its controls held while a save is out.

THE GUARD: tests/stages.test.mjs, tests/board-drop.test.mjs, tests/integration/deal-stage.itest.mjs. Left by it: OPEN_ITEMS §4.2.

## 18b141. What An Answer Holds Is Run (hard rule)

**Origin (§0.298, 24 Nov 2026; OPEN_ITEMS §4.6, §0.288 (j)).** The gate matrix runs who is refused; nothing ran, function by function and role by role, what a 200 holds (some integration suites assert some rows). Within one org: every SPIFF claim to every role, a deal's score to whoever named the deal, a private note's words in the audit log, members' addresses in a shared report, a whole job on a quote, an AI key in a backup's file.

1. **What hangs on a record is answered where the record is** — a score, a job on a quote (a SPIFF claim too until §0.367; since, a claim is its member's pay, read by `claimReadOf` alone — an Admin and a Manager every claim, a Sales Rep her own by id, every other role none; batch-plan ANSWERS-2.md Q4 A, §18b179 rule 18): ask `readableDealIds` / `scoresSeen` (_dealAccess.mjs), or hand back the fields the screen draws, never the row.
2. **A write's answer is an answer**: what it hands back beside its own row is read by the caller's rule. Read after the write landed, a failed read answers none (§18b138).
3. **What is kept beside a record is read by someone else** — an audit row, a last error, a destination's line: no private words, no key, and no member's address in a report's delivery (its recipients by name, `noAddresses` on an error). An audit row still names a customer's, lead's or contact's address where it says what happened.
4. **No GET answers a stored AI key, signing secret, API key hash or calendar token** (a masked hint aside; a secret is answered once, where it is made or rotated) — nor a backup's file an AI key. Not held by this: a job's status token, the web form's token (OPEN_ITEMS §4.6, left by §0.298 (a)) and the Slack webhook URL (an Admin's); a backup's file holds the last two.
5. **Each statement holds its tables to the caller's org in its own where or join** (an update's and a delete's too, after a read in the org), by an equality every row must meet — never inside an `or`, a `not`, a case or a function.
6. **A new GET, or a new list, record field or select's condition on one, is read against tests/gates/rows.mjs**: `ROWS_OUT=<file> node --test tests/row-matrix.test.mjs` writes the table as JSON (never onto rows.mjs itself), and each changed line is read for who is shown what. It does not change for a GET the fakes answer no 200 (give it an EXTRA request), a field inside an object with no id, a filter that leaves out none of the seeded rows, or a raw statement's condition. A new statement no request reaches fails THE GUARD until one does (a request in tests/gates/requests-*.mjs; EXTRA in tests/row-matrix.test.mjs where a GET's parameters go together) — those unreached already are counted by file in rows.mjs's UNREACHED, which only falls — and one that finds its org otherwise is named with what holds it.

THE GUARD: tests/row-matrix.test.mjs (tests/gates/sqlOrg.mjs, rows.mjs). It does not read what a condition answers on a real database, most answers of a write, a sign-in's masks (auth.mjs), what a scheduled job does past its off switch, calendar-oauth-callback's own client, or the SQL of a statement no request reaches.

---

## 18b140. A Deal's Pipeline Is One Of Its Org's (hard rule)

**Origin (§0.297, 24 Nov 2026; Jeff, 1 Oct: "Leave the data; fix the product").** A new deal ignored the pipeline picked in its window; the server stored any id, and 'default' for none; a deal naming a pipeline its org lacks was on no screen (31 in one org); "the default" was a different pipeline to each reader; and the page that deletes a pipeline asked a number typed in.

1. **The org's pipelines are read through one rule** (src/utils/pipelines.js, pure, the screens' and the server's): `pipelinesOf`, `defaultPipelineOf`, `pipelineReader`. Never `settings.pipelines`, the first of the list, the id 'default' or the mark (THE GUARD walks src/; it names who reads the stored list — App, Settings → Pipelines, and the Settings cards, which hand it to the rule since §0.375 — and leaves the deal window's last resort, 'default', over props that are never empty). The `pipelines` TABLE is not it.
2. **A deal counts in its own pipeline while the org has it, else in the default one** — never in none. What is stored is never rewritten by a reader; an edit's form holds the stored id and sends one only when a pipeline is picked in it; a new deal's opens on the pipeline on screen and always sends the one it holds.
3. **A write names a pipeline of the org or none** (_links.mjs kind 'pipeline', the effective list: an org that stored none has one): anew, 404 / a batch 400; held, never asked; none on a create, the org's default; blank on a save, not named.
4. **A settings save drops no pipeline an open deal of the org names** (409 `inUse`), nor the last one; The page makes an id of the record's own, never from its name, and marks one default on each save (the server asks only that each entry has its own id and name; none marked, the first is the default).
5. **What a page counts it counts from records read** (PANEL_LISTS), and what it deletes by.
6. **A deal that leaves the screen is said** — since §0.387 a press notice with Show, kept until its ✕ or until its pipeline is shown, one at a time; every pipeline a chip on the Pipeline tab while the org has two or more (§18b201).

THE GUARD: tests/pipelines.test.mjs, tests/integration/deal-pipeline.itest.mjs.

---

## 18b139. A List That Was Not Read Is Not A List Of None (hard rule)

**Origin (§0.294, 24 Nov 2026 — OPEN_ITEMS §4.2's two Mediums; Jeff: "Keep working").** A record list whose load failed stayed `[]`: the screens drew "No accounts yet", an import met no duplicate and made them, the account picker offered Create for a name that exists, and the banner about it was taken down by the next list that landed.

1. **The app's lists load through one loader** (`readList`, src/utils/listLoads.js), each with its own count of loads held across renders: an answer for another org or one overtaken sets and reports nothing; the rows are set, then said read; a refusal in the house words, a failure in plain ones, an answer with no list a failure. A new list gets a name in `LIST_NAMES`, a loader asked with the org (App's loadData; the team in loadSettings, the SPIFF claims in their own effect — §0.295) and a line in `retryLoads`. Eleven since §0.295.
2. **A list is READ once a load of it landed in the org on screen** (useListLoads), and stays read there; its latest failure stands beside that. Ask by name (`areRead`, `unreadWords`), never by the list's length — a failed list can hold the one row made on it — and never over another org's state (`loadsOf`); an emptied list is unread (`resetLoads`).
3. **A tab is drawn once every list it draws from was read** (`TAB_LISTS`, ListsGate); a Settings panel that counts a list, or writes to the team, likewise (`PANEL_LISTS`, PanelGate). The team is read of the settings copy (`settings.users`): a file that does is held until it was read, or named (THE GUARD, §0.295). A tab that is not gated says its own.
4. **A record's window is drawn once the lists it reads were read** (`RECORD_LISTS`, `LEAD_LISTS`, `TEAM_LISTS`; ModalLayer, `waitsFor`; the SPIFF claim window waits inside itself): one asked for before waits (ListsWait), never drawn with its words patched one by one — that was tried and leaked. Its Close lets each window go, its seed with it (the rails' stack emptied whole). Being read is never undone, so nothing open is taken down.
5. **The banner stands while any list's latest load failed**, naming the lists; each leaves it by its own next load. Try again reads those alone, never App's whole loadData.
6. **An export, a figure, a duplicate check or a blocked delete never runs over a list that was not read** — it sits behind a gate or a wait, or says the list was not read.
7. **What was asked as nobody is asked again** (§0.295): users?me says `joined` — their row here was linked, made or saved in this request or the last two minutes (a save of it reads the lists once more than needed) — and App reads every list, the settings, the team and the notes again (`readAllAgain`), whichever load it was. A caller with no row is never cached (resolveCaller, as verifyAuth's).
8. **A list is emptied only where it is unread**: in App's switch, beside `resetLoads` (the team by loadSettings' own reset, while it is unread) — emptied elsewhere it still reads as read, and none is none.
9. **A rule the screen's copy of a list decides is the server's too when it costs money** (§0.295, Jeff, 24 Nov: "Keep working"): one claim for a deal and a SPIFF — the deal's row locked, then the batch aborted while another claim of the org's holds the pair (`rowLock`, `pairFree`); a save that names a half holds the pair as read (until §0.367; since, no save moves a pair — §18b179 rule 18).
10. **Nothing is drawn, opened or saved from settings or a profile that were not read** (§0.296; `ORG_LOADS`): they are tracked as the lists are, App draws one gate over every tab until both were, and the waits of `RECORD_LISTS`, `LEAD_LISTS` and `TEAM_LISTS` begin with them (the SPIFF claim window opens from a gated tab; the navs wait since §0.402, the profile panel since §0.401). What a screen of defaults would store — a pipeline, a stage's weight, a quarter, an owner by a name — was stored. A role or a switch is tested inside that gate, never outside it (a blank page). An answer with no settings in it is a failure; `settings: null` and `user: null` are answers. A re-read for a first sign-in never asks the profile (`joined` would loop). Their failure has one voice, the banner and the gate.

THE GUARD: tests/settings-org-load.test.mjs and tests/list-loads.test.mjs (rule 10), tests/first-sign-in.test.mjs (rule 7: `joined`, the miss never cached), tests/integration/spiff-double.itest.mjs (rule 9) and tests/list-loads.test.mjs (every file that reads `settings.users` held or named; each tab's file against TAB_LISTS; every file under src/ that takes a list through useApp() held by its tab, window or panel, or named with its reason; no name taken from the tracker declared again in App or ModalLayer — one was, and App crashed on its first render with every suite green).
