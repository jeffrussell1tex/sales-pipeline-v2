import { neon, neonConfig } from '@neondatabase/serverless';
import { drizzle } from 'drizzle-orm/neon-http';

import * as schema from './schema';
import { statementMs } from './withinTime.js';

// Every statement ends (state §0.434): one the database does not answer is dropped after DB_STATEMENT_MS (sooner inside a restore's own time, withinTime.js), thrown as any
// failure is — a job goes on to its next org, a request answers in words. A write dropped so may have landed. The driver
// itself, not @netlify/neon over it: that is a second copy of it, which this setting would not reach.
neonConfig.fetchFunction = (url: string, init: RequestInit) => fetch(url, { ...init, signal: AbortSignal.timeout(statementMs()) });

export const db = drizzle({
    schema,
    client: neon(process.env.NETLIFY_DATABASE_URL!)
});