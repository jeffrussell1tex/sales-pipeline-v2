// jobTime.js — the time bounds the scheduled jobs share (state §0.348; guide §18b178). Pure, no import.
//
// DB_STEP_MS is one statement's ALLOWANCE, what a run's arithmetic counts; DB_STATEMENT_MS its bound (state §0.434, db/index.ts):
// under a request's 60 s, so its answer is still the app's own, and a hung read costs a job that, not the rest of its run.
// The sends are bounded by an AbortSignal of their own length: a mail (sendEmail's `signal`), a text (sendSms's `signal`,
// since §0.348) and a Slack post (send-slack.mjs, its own). Moved here from backup-runs.mjs in §0.348 so the rules engine
// can price its actions without importing the backup job; backup-runs.mjs re-exports the two it held, by the same names.
export const DB_STEP_MS = 1_000;
export const DB_STATEMENT_MS = 45_000;
// A restore's time (state §0.436), from its request's start: rows land until RESTORE_LAND_MS, their links are checked until
// RESTORE_CLEAN_MS, it is recorded by RESTORE_END_MS — the audit stream's last post (4 s, backup.mjs's `started`) and the answer inside the 60 s. A statement
// of it ends at RESTORE_STEP_MS; none is started within RESTORE_SPARE_MS of a limit.
export const RESTORE_LAND_MS = 35_000;
export const RESTORE_CLEAN_MS = 48_000;
export const RESTORE_END_MS = 54_000;
export const RESTORE_STEP_MS = 8_000;
export const RESTORE_SPARE_MS = 2_000;
// A background run (§0.341 D4; here since §0.434, so the alert job no longer loads the backup job and its file store): its
// budget counted from the signed tick, settled before the next */15 tick; and the trigger's call to it, which Netlify answers at once.
export const BACKGROUND_BUDGET_MS = 720_000;
export const DISPATCH_TIMEOUT_MS = 8_000;
export const MAIL_TIMEOUT_MS = 5_000;
export const SMS_TIMEOUT_MS = 5_000;
export const SLACK_TIMEOUT_MS = 4_000;
export const IDENTITY_MS = 2_000;   // the org's name and reply address for a rule's mail (_orgIdentity.mjs orgIdentityWithin): none after this (state §0.428)
