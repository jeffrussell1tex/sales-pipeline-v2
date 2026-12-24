// The requests that reach the scheduled jobs' statements no other request does (state §0.440) — asked by
// tests/row-matrix.test.mjs alone. A job past its off switch, on the one site whose JOBS_ENABLED is "true": its one read
// across orgs is named in OTHERWISE below; every org's turn reads and writes by that org's own id. The nightly
// deal scoring's (score-deals-batch) is asked, and its one read named, in sales.mjs beside what it judges.
import { signTrigger, JOB_TRIGGERS } from '../../../netlify/functions/_jobTrigger.mjs';
import { backupStoreSeam } from '../../../netlify/functions/_backupStore.mjs';
const G = globalThis.__gates;
const o = { orgId: 'org_a' };
const rowsOf = (map) => (op) => { const r = map[op.table]; return typeof r === 'function' ? r(op) : r || []; };

// A job runs at an instant: a Monday's noon, UTC.
const NOW = '2026-12-21T12:00:00.000Z';
const atNoon = (r) => ({ method: 'POST', qs: {}, at: NOW, ...r, env: { JOBS_ENABLED: 'true', SETTINGS_ENCRYPTION_KEY: 'gate-test-key', VITE_SENTRY_DSN: `https://${'ab'.repeat(16)}@o1.ingest.us.sentry.io/42`, ...r.env } });
// A background run, reached by a tick this site signed; the lease taken and given back.
const ticked = (job, what, rows, execute) => {
    const { body, signature } = signTrigger({ at: NOW, site: 'local' }, { SETTINGS_ENCRYPTION_KEY: 'gate-test-key' }, job);
    return atNoon({ what, body, headers: { [JOB_TRIGGERS[job].header]: signature }, execute, rows: rowsOf({ ...rows, site_job_heartbeats: ({ kind }) => (kind === 'select' ? [] : [{ job: `${job}.lease` }]) }) });
};

const ANA = { id: 'usr_ana', ...o, clerkUserId: 'user_ana', name: 'Ana Rep', email: 'ana@a.example', role: 'User', active: true, team: 'East',
    profile: { teamId: 't1', digestTime: '12:00', timezone: 'UTC', mobile: '+12145550100', smsNotifications: { enabled: true, taskReminders: true, digest: true }, notificationPrefs: { opportunityUpdated: { enabled: true, mode: 'digest' } } } };
const MAX = { id: 'usr_max', ...o, clerkUserId: 'user_max', name: 'Max Manager', email: 'max@a.example', role: 'Manager', active: true, team: 'East', profile: { teamId: 't1', digestTime: '12:00', timezone: 'UTC' } };
const DEAL = { id: 'opp1', ...o, opportunityName: 'Chiller', account: 'Acme', stage: 'Proposal', arr: '1000', ownerId: 'usr_ana', salesRep: 'Ana Rep', createdDate: '2026-11-01', updatedAt: new Date('2026-12-21T09:00:00Z') };
const TASK = { id: 't1', ...o, title: 'Send the quote', type: 'Email', status: 'Open', completed: false, ownerId: 'usr_ana', opportunityId: 'opp1', dueDate: '2026-12-21', dueTime: '12:00' };

// ── The backup job ───────────────────────────────────────────────────────────
// The org due since 03:00; a restore's row a run left running; a failure whose mail is queued; a row past retention.
const bk = (n) => `bk_${String(n).padStart(24, '0')}`;
const DUE_ORG = (op) => (/^select org_id, bool_or\(data\)/.test(op.sql().text) ? [{ org_id: 'org_a', data: true, last_at: '2026-12-20 03:00:00', oldest_at: '2026-11-01 03:00:00', stale: true, queued: true, hung: false,
    frequency: 'Daily', weekday: null, time_utc: '03:00', retention_days: 30, notify: 'ops@a.example' }] : []);
const backupsOf = ({ old, settled }) => ({ kind, fields, given }) => {
    if (kind === 'insert') return [{ id: bk(1), attempts: 1, createdAt: '2026-12-21 12:00:00' }];
    if (kind === 'update') return given.status === 'ready' ? settled() : [{ id: bk(2) }];
    if (kind === 'delete') return [];
    if (fields.attempts) return [{ id: bk(2), ...o, type: 'import', status: 'running', attempts: null, createdAt: '2026-12-20 10:00:00' }];
    return fields.objectKey ? [old] : [{ id: bk(3), ...o, type: 'scheduled', status: 'ready', objectKey: `backups/org_a/${bk(3)}.json`, createdAt: '2026-12-20 03:00:00' }];
};
const backupRun = (what, backups) => ticked('backup-runs', what, {
    backup_schedule: [{ id: 'sched_org_a', ...o, frequency: 'Daily', weekday: null, timeUtc: '03:00', retentionDays: 30, notifyOnFailure: 'ops@a.example' }],
    audit_log: ({ kind, given, fields }) => (kind === 'insert' ? [].concat(given) : fields.entityId ? [{ id: 'audit_1', ...o, action: 'backup.failed', entityId: bk(4), detail: 'Failed: 2026-12-20T03:00Z slot · started 2026-12-20 03:00 UTC · attempt 1 of 3 · failure mail queued' }] : []),
    backups: backupsOf(backups),
}, DUE_ORG);

// ── The export files past 7 days ─────────────────────────────────────────────
// One file the store no longer holds, asked by its key alone; every other call to the store is answered as the engine's own is.
const OLD_RUN = 'xr_00000000000000000000000a', OLD_FILE = `exports/org_a/${OLD_RUN}.csv`;
backupStoreSeam.client = { send: async ({ constructor: { name }, input }) => {
    G.ops.push({ kind: 'store', table: '' });
    if (name === 'HeadObjectCommand' && input.Key === OLD_FILE) throw Object.assign(new Error('not there'), { name: 'NotFound' });
    return {};
} };

// Enough decided leads to train on, under rules an Admin saved while they trained.
const DECIDED = Array.from({ length: 24 }, (_, i) => ({ id: `l${i}`, ...o, firstName: 'A', lastName: 'B', email: i % 2 ? 'a@a.example' : '', status: i % 2 ? 'Converted' : 'Dead', source: i % 2 ? 'Web' : 'Event' }));

export const REACH = {
    'backup-runs-background': [
        backupRun('an org due: a queued mail, a row left running, its snapshot, a restore past retention deleted', {
            old: { id: bk(5), ...o, type: 'import', status: 'ready', objectKey: null, createdAt: '2026-11-01 03:00:00' }, settled: () => [{ id: bk(1), type: 'scheduled', status: 'ready' }] }),
        backupRun("an org due: its snapshot's answer lost, and a file past retention that would not go", {
            old: { id: bk(6), ...o, type: 'scheduled', status: 'ready', objectKey: `backups/org_a/${bk(6)}.json`, createdAt: '2026-11-01 03:00:00' }, settled: () => { throw new Error('TEST the answer lost'); } }),
    ],
    'export-schedule-runs-background': [
        ticked('export-schedule-runs', 'an export file past 7 days, gone from the store: its key cleared, recorded', { export_runs: ({ fields }) => (fields?.objectKey ? [{ id: OLD_RUN, ...o, name: 'Weekly accounts', format: 'CSV', objectKey: OLD_FILE }] : []) },
            (op) => (/^select org_id, schedule_id, frequency/.test(op.sql().text) ? [{ org_id: 'org_a', schedule_id: null, pending: false, oldest_file: '2026-12-01 06:00:00' }] : [])),
    ],
    digest: [
        atNoon({ what: "a Monday: a member's tasks and deals, their manager's team, each given back where no mail service is set up",
            rows: rowsOf({ users: [ANA, MAX], tasks: [TASK, { ...TASK, id: 't2', dueDate: '2026-12-18' }], opportunities: [DEAL], digest_sends: ({ kind }) => (kind === 'insert' ? [{ day: '2026-12-21' }] : []),
                settings: [{ ...o, fiscalYearStart: 1, teams: [{ id: 't1', name: 'East', repIds: ['usr_ana'] }], quotaPeriods: null }] }) }),
    ],
    'quote-reminders': [
        atNoon({ what: 'a quote waiting past its SLA: recorded, then its approvers mailed', rows: { users: [MAX], opportunities: [DEAL],
            quotes: [{ id: 'q1', ...o, quoteNumber: 'Q-0001', version: 1, name: 'Chiller', status: 'Pending Approval', dealDiscount: '15', lineItems: [{ id: 'l1', name: 'Chiller', quantity: 1, listPrice: 1000, discountPct: 0 }], opportunityId: 'opp1' }],
            audit_log: [{ id: 'audit_1', ...o, entityType: 'quote', entityId: 'q1', action: 'quote.submitted', timestamp: new Date('2026-12-18T12:00:00Z') }] } }),
    ],
    'report-deliveries': [
        atNoon({ what: "a report due now: run as its owner's Reports tab, its slot taken", rows: { users: [ANA], opportunities: [DEAL], saved_reports: [{ id: 'rep1', ...o, name: 'My deals', ownerId: 'user_ana', source: 'deals', dims: ['stage'], metrics: ['count'], filters: {},
            config: { delivery: { enabled: true, cadence: 'daily', hour: 12, minute: 0, timezone: 'UTC', emailTo: ['usr_ana'], slack: false } } }] } }),
    ],
    'score-leads-batch': [
        atNoon({ what: 'a night: a model trained on rules an Admin changed meanwhile, the leads scored on those as they stand', rows: rowsOf({ leads: ({ fields }) => (fields ? [o] : DECIDED),
            settings: ({ kind }) => (kind === 'update' ? [] : [{ id: 's1', ...o, extra: { leadScoring: { predictive: { enabled: true, minClosedRecords: 20 } } }, asRead: '{}' }]) }) }),
    ],
    'task-reminders': [
        atNoon({ what: 'a task due this minute: its owner texted, and that it went recorded', rows: { users: [ANA], tasks: [TASK] }, env: { TWILIO_ACCOUNT_SID: 'test', TWILIO_AUTH_TOKEN: 'test', TWILIO_FROM_NUMBER: '+12145550199' },
            fetch: async () => ({ ok: true, json: async () => ({ sid: 'SM_test' }) }) }),
    ],
};

const JOB = "a scheduled job's one read across orgs (NO_ORG_IN_TEXT):";
export const OTHERWISE = [
    ['digest', 'users', / from "users"$/, `${JOB} every org's members, each member's turn reading by their own org and app id, a manager's keeping the members of their own org`],
    ['quote-reminders', 'quotes', 'from "quotes" where "quotes"."status" = $1', `${JOB} the quotes waiting for approval, each handled by its own org`],
    ['report-deliveries', 'saved_reports', / from "saved_reports"$/, `${JOB} every org's saved reports, each due one run and stamped by its own org`],
    ['score-leads-batch', 'leads', 'select "org_id" from "leads"', `${JOB} which orgs there are, nothing of theirs`],
    ['task-reminders', 'users', / from "users"$/, `${JOB} every org's members, each texted of their own tasks in their own org`],
    ['task-reminders', 'tasks', / from "tasks"$/, `${JOB} every org's tasks, each kept to its owner in its own org (_jobRoster.mjs ownedBy)`],
];
