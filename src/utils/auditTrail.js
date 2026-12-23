// src/utils/auditTrail.js — what the audit trail's readers share (state §0.417, guide §18b231). Pure.

/** Who did it, as every screen and file says it: their name, "A member" for one with no name on record, "System" for no person. Never an id. */
export const actorOf = (e) => e?.userName || (e?.userId ? 'A member' : 'System');

/** The actions drawn as a warning: records leaving the app (Jeff, 15 Dec, Q60 A), a new way in or out, a role, a feed that stopped. */
export const WARN_ACTIONS = Object.freeze([
    'export.download', 'export.run', 'export.run_now', 'export.scheduled', 'export.downloaded',
    'apikey.created', 'webhook.created', 'audit_stream.created', 'user.invited', 'user.role.changed',
    'audit_stream.paused', 'webhook.paused',
]);
const WARN_ENDINGS = ['failed', 'deleted', 'revoked', 'disabled', 'blocked', 'unauthorized', 'denied', 'error', 'cleared'];
/** 'warn' | 'info' for an audit action, one rule for every screen and file. */
export const severityOf = (action) => {
    const a = String(action || '').toLowerCase();
    return WARN_ACTIONS.includes(a) || WARN_ENDINGS.some((s) => a.endsWith(`.${s}`) || a.endsWith(`_${s}`)) ? 'warn' : 'info';
};

/** Which entries Security health lists: who may sign in and as what, keys, where the org's records are sent, its settings. */
export const SECURITY_PREFIXES = Object.freeze(['user.', 'users.', 'settings.', 'apikey.', 'webhook.', 'audit_stream.', 'export_schedule.']);
/** And a member taking the org's records out, or putting a copy back. A schedule's own daily run is not one. */
export const SECURITY_ACTIONS = Object.freeze(['export.download', 'export.run', 'export.run_now', 'export.downloaded', 'backup.downloaded', 'backup.restored']);
/** A member's figures, filed under `user.`: a quota or a forecast call is no security event. */
export const NOT_SECURITY = Object.freeze(['user.quota_set', 'user.forecast_set']);

/** Whether the loaded events stop short of the time asked for: older ones exist and the oldest held is inside it. `windowMs` none = all time. */
export const stopsShort = ({ more, oldest, windowMs, now = Date.now() }) =>
    !!more && (!windowMs || !oldest || now - new Date(oldest).getTime() < windowMs);
