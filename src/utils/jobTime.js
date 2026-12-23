// jobTime.js — the time bounds the scheduled jobs share (state §0.348; guide §18b178). Pure, no import.
//
// DB_STEP_MS is one statement's ALLOWANCE, not a bound: no statement has a timeout of its own (backup-runs.mjs, §0.340).
// The sends are bounded by an AbortSignal of their own length: a mail (sendEmail's `signal`), a text (sendSms's `signal`,
// since §0.348) and a Slack post (send-slack.mjs, its own). Moved here from backup-runs.mjs in §0.348 so the rules engine
// can price its actions without importing the backup job; backup-runs.mjs re-exports the two it held, by the same names.
export const DB_STEP_MS = 1_000;
export const MAIL_TIMEOUT_MS = 5_000;
export const SMS_TIMEOUT_MS = 5_000;
export const SLACK_TIMEOUT_MS = 4_000;
export const IDENTITY_MS = 2_000;   // the org's name and reply address for a rule's mail (_orgIdentity.mjs orgIdentityWithin): none after this (state §0.428)
