// When a visit ended, in SQL (state §0.439). A public status link closes two weeks after it (customerNotifications.js
// statusLinkExpired), which reads the job's last change where no end is kept — a job finished before the end was. So every write
// that moves a job's `updated_at` sets this beside it: a finished job with no end keeps the change before as its end, read
// from the row as it stood; any other keeps what it holds. Without it a note on a visit of last spring opened its link again.
import { sql } from 'drizzle-orm';
import { dispatchJobs } from '../../db/schema.js';
import { FINISHED_STATUSES } from '../../src/utils/customerNotifications.js';

const ended = sql`coalesce(${dispatchJobs.actualEnd}, ${dispatchJobs.updatedAt})`;
export const endKept = sql`case when ${dispatchJobs.status} in (${sql.join([...FINISHED_STATUSES].map((s) => sql`${s}`), sql`, `)}) then ${ended} else ${dispatchJobs.actualEnd} end`;
// The end of a job a save gives a status: none while it is not finished; now as it finishes — a cancelled one completed ends
// anew — and kept where it holds that status already.
export const endAt = (status) => (FINISHED_STATUSES.has(status) ? sql`case when ${dispatchJobs.status} = ${status} then ${ended} else timezone('utc', now()) end` : null);
