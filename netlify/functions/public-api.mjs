/**
 * Public REST API — authenticated by API key (not Clerk JWT)
 *
 * Base path: /.netlify/functions/public-api
 *
 * Routes (read-only):
 *   GET /public-api?resource=opportunities|accounts|contacts|activities|leads|tasks[&page=1&limit=50][&owner_id=X][&a filter]
 * Each resource's fields and filters are listed on public/api-docs.html, held to this file by tests/public-api.test.mjs.
 *
 * accounts and contacts leave out a record merged into another (Find & merge); total counts what is listed.
 *
 * Auth header: Authorization: Bearer spt_live_<key>
 *
 * Rate limit: 300 requests / 15 minutes per API key (tracked in-memory per function instance).
 * For production, move to Redis/Upstash.
 */

import { db } from '../../db/index.js';
import { apiKeys, opportunities, accounts, contacts, activities, leads, tasks } from '../../db/schema.js';
import { eq, and, or, notInArray, sql, desc } from 'drizzle-orm';
import { createHash } from 'crypto';
// A deal's win chance as the API hands it (AI scoring batch 2C).
import { winChanceOf } from '../../src/utils/dealScore.js';
// A deal as the app counts it (state §0.437): in one of the org's pipelines, at a probability, in the forecast.
import { funnelInOrg, pipelinesInOrg } from './_links.mjs';
import { defaultPipelineOf, pipelineReader } from '../../src/utils/pipelines.js';
import { categoryGiven, countedCategoryReader } from '../../src/utils/stages.js';
import { countedProbability } from '../../src/utils/dealProbability.js';
import { logContactIds } from '../../src/utils/accountRecords.js';
import { faultOf, reportFault } from './_faults.mjs';

// ── In-memory rate limiter (resets on cold start — good enough for now) ───────
const rateLimitMap = new Map(); // keyId → { count, windowStart }
const RATE_LIMIT    = 300;
const WINDOW_MS     = 15 * 60 * 1000; // 15 minutes

function checkRateLimit(keyId) {
    const now    = Date.now();
    const entry  = rateLimitMap.get(keyId) || { count: 0, windowStart: now };
    if (now - entry.windowStart > WINDOW_MS) {
        // Window expired — reset
        rateLimitMap.set(keyId, { count: 1, windowStart: now });
        return { allowed: true, remaining: RATE_LIMIT - 1 };
    }
    if (entry.count >= RATE_LIMIT) {
        return { allowed: false, remaining: 0, resetAt: entry.windowStart + WINDOW_MS };
    }
    entry.count++;
    rateLimitMap.set(keyId, entry);
    return { allowed: true, remaining: RATE_LIMIT - entry.count };
}

// ── Helpers ───────────────────────────────────────────────────────────────────
const sha256 = (str) => createHash('sha256').update(str).digest('hex');

const MAX_LIMIT = 200;
// `page` and `limit`, each a whole number from 1 or left out (state §0.437): "abc" was no number, the statement had no LIMIT,
// and every row of the resource came back. A limit past the most is the most, however long. → { page, limit, offset } or { refused }.
const parsePagination = (params) => {
    const read = (key, none, whole) => { const v = String(params[key] ?? '').trim(); return !v ? none : whole.test(v) ? Number(v) : null; };
    const page = read('page', 1, /^[1-9]\d{0,8}$/), asked = read('limit', 50, /^[1-9]\d*$/);
    if (page === null || asked === null) return { refused: `"${page === null ? 'page' : 'limit'}" is a whole number, 1 or more.` };
    const limit = Math.min(MAX_LIMIT, asked);
    return { page, limit, offset: (page - 1) * limit };
};
const idsOf = (list) => (Array.isArray(list) ? list.filter((id) => typeof id === 'string' && id) : []);

const paginatedResponse = (data, page, limit, total) => ({
    data,
    meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
    },
});

// ── Handler ───────────────────────────────────────────────────────────────────
export const handler = async (event) => {
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    if (event.httpMethod !== 'GET') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed. Public API is read-only.' }) };
    }

    // ── 1. Extract & validate API key ─────────────────────────────────────────
    const authHeader = event.headers?.authorization || event.headers?.Authorization || '';
    const match      = authHeader.match(/^Bearer\s+(spt_live_[a-f0-9]{64})$/);
    if (!match) {
        return {
            statusCode: 401,
            headers,
            body: JSON.stringify({ error: 'Missing or malformed API key. Use: Authorization: Bearer spt_live_<key>' }),
        };
    }

    const plaintextKey = match[1];
    const keyHash      = sha256(plaintextKey);

    // Look up the key in DB. A lookup that fails is the site's failure, said as every other of this endpoint's (state
    // §0.421): it threw out of the handler — a crash page, for a customer's program to read — and is never "invalid key".
    let keyRow;
    try {
        [keyRow] = await db
            .select()
            .from(apiKeys)
            .where(eq(apiKeys.keyHash, keyHash));
    } catch (err) {
        console.error('public-api: the key could not be looked up:', faultOf(err));
        await reportFault('public-api', err);
        return { statusCode: 500, headers, body: JSON.stringify({ error: 'Internal server error.' }) };
    }

    if (!keyRow) {
        return { statusCode: 401, headers, body: JSON.stringify({ error: 'Invalid API key.' }) };
    }
    if (keyRow.revokedAt) {
        return { statusCode: 401, headers, body: JSON.stringify({ error: 'API key has been revoked.' }) };
    }

    const orgId = keyRow.orgId;

    // ── 2. Rate limit ─────────────────────────────────────────────────────────
    const rl = checkRateLimit(keyRow.id);
    const rlHeaders = {
        ...headers,
        'X-RateLimit-Limit':     String(RATE_LIMIT),
        'X-RateLimit-Remaining': String(rl.remaining),
    };
    if (!rl.allowed) {
        return {
            statusCode: 429,
            headers: { ...rlHeaders, 'Retry-After': String(Math.ceil((rl.resetAt - Date.now()) / 1000)) },
            body: JSON.stringify({ error: 'Rate limit exceeded. Try again in 15 minutes.' }),
        };
    }

    // ── 3. Update lastUsedAt — waited for (state §0.358; guide §18b182): left behind, it was frozen with the function and the
    // key's last use went unrecorded. A failed write is logged, never the caller's.
    await db.update(apiKeys)
      .set({ lastUsedAt: new Date(), updatedAt: new Date() })
      .where(and(eq(apiKeys.id, keyRow.id), eq(apiKeys.orgId, keyRow.orgId)))
      .catch(err => console.error('lastUsedAt update failed:', faultOf(err)));

    // ── 4. Route by resource ──────────────────────────────────────────────────
    const params   = event.queryStringParameters || {};
    const resource = params.resource;
    const { page, limit, offset, refused } = parsePagination(params);
    // A NUL is no text the database holds: a filter with one failed the request as ours.
    const nul = Object.keys(params).find((k) => String(params[k]).includes('\0'));
    if (refused || nul) return { statusCode: 400, headers: rlHeaders, body: JSON.stringify({ error: refused || `"${nul}" holds a character that cannot be stored.` }) };

    try {
        // ── opportunities ────────────────────────────────────────────────────
        if (resource === 'opportunities') {
            // Org-scoped filters pushed to the DB (filter + count + page in SQL)
            const conds = [eq(opportunities.orgId, orgId)];
            if (params.stage) conds.push(eq(opportunities.stage, params.stage));
            if (params.rep) conds.push(eq(opportunities.salesRep, params.rep));
            if (params.owner_id) conds.push(eq(opportunities.ownerId, params.owner_id));
            // The deals the app draws in that pipeline: one naming a pipeline the org no longer has is in the default one.
            const [pipes, funnelStages] = await Promise.all([pipelinesInOrg(orgId), funnelInOrg(orgId)]);
            const pipelineIn = pipelineReader(pipes), countedIn = countedCategoryReader({ funnelStages });
            if (params.pipeline_id) {
                const named = eq(opportunities.pipelineId, params.pipeline_id), own = pipes.map((p) => p.id);
                conds.push(params.pipeline_id === defaultPipelineOf(pipes).id ? or(named, notInArray(opportunities.pipelineId, own)) : own.includes(params.pipeline_id) ? named : sql`false`);
            }
            const whereExpr = and(...conds);

            const [{ total }] = await db
                .select({ total: sql`count(*)::int` })
                .from(opportunities)
                .where(whereExpr);

            const paged = await db
                .select()
                .from(opportunities)
                .where(whereExpr)
                .orderBy(desc(opportunities.createdAt), desc(opportunities.id))
                .limit(limit)
                .offset(offset);

            // Shape output — omit internal fields like aiScore internals
            const shaped = paged.map(r => ({
                id:                  r.id,
                opportunity_name:    r.opportunityName,
                account:             r.account,
                account_id:          r.accountId ?? null,
                site:                r.site,
                contact_ids:         idsOf(r.contactIds),
                sales_rep:           r.salesRep,
                owner_id:            r.ownerId ?? null,
                stage:               r.stage,
                arr:                 r.arr ? Number(r.arr) : null,
                implementation_cost: r.implementationCost ? Number(r.implementationCost) : null,
                forecasted_close_date: r.forecastedCloseDate,
                close_quarter:       r.closeQuarter,
                products:            r.products,
                probability:         r.probability,
                counted_probability: countedProbability(r, funnelStages),
                forecast_category:   categoryGiven(r),
                counted_forecast_category: countedIn(r),
                vertical:            r.vertical,
                territory:           r.territory,
                team:                r.team,
                pipeline_id:         pipelineIn(r),
                stage_changed_date:  r.stageChangedDate,
                created_date:        r.createdDate,
                won_date:            r.wonDate,
                lost_date:           r.lostDate,
                lost_reason:         r.lostReason,
                lost_category:       r.lostCategory,
                notes:               r.notes,
                next_steps:          r.nextSteps,
                // Claude's own score, where one is stored; an explanation (AI scoring batch 2B) carries none, so null — never
                // an empty object. The win chance comes to the API in batch 2C (Jeff, 17 Nov, Q2).
                ai_score:            r.aiScore && Number.isFinite(Number(r.aiScore.score)) ? { score: r.aiScore.score, verdict: r.aiScore.verdict } : null,
                // The deal's win chance, the server's (AI scoring batch 2C — Jeff, 17 Nov, Q2: added; ai_score as it was).
                // None for a closed deal or one not yet scored.
                win_chance:          winChanceOf(r.dealScore),
                created_at:          r.createdAt,
                updated_at:          r.updatedAt,
            }));

            return {
                statusCode: 200,
                headers: rlHeaders,
                body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),
            };
        }

        // ── accounts ─────────────────────────────────────────────────────────
        if (resource === 'accounts') {
            // Org-scoped filters pushed to the DB (filter + count + page in SQL)
            const conds = [eq(accounts.orgId, orgId)];
            // A merged-away account is answered nowhere, as no screen lists it (state §0.210; Jeff, 18 Oct: "Leave them
            // out"); NULL reads as not merged. In `conds`, so the total and the page count only what is listed.
            conds.push(sql`${accounts.mergeArchived} is not true`);
            if (params.tier) conds.push(eq(accounts.accountTier, params.tier));
            if (params.owner_id) conds.push(eq(accounts.ownerId, params.owner_id));
            const whereExpr = and(...conds);

            const [{ total }] = await db
                .select({ total: sql`count(*)::int` })
                .from(accounts)
                .where(whereExpr);

            const paged = await db
                .select()
                .from(accounts)
                .where(whereExpr)
                .orderBy(desc(accounts.createdAt), desc(accounts.id))
                .limit(limit)
                .offset(offset);

            const shaped = paged.map(r => ({
                id:                  r.id,
                name:                r.name,
                vertical_market:     r.verticalMarket,
                industry:            r.industry,
                address:             r.address,
                city:                r.city,
                state:               r.state,
                zip:                 r.zip,
                country:             r.country,
                website:             r.website,
                phone:               r.phone,
                account_owner:       r.accountOwner,
                owner_id:            r.ownerId ?? null,
                assigned_rep:        r.assignedRep,
                assigned_territory:  r.assignedTerritory,
                parent_account_id:   r.parentAccountId,
                account_tier:        r.accountTier,
                notes:               r.notes,
                created_at:          r.createdAt,
                updated_at:          r.updatedAt,
            }));

            return {
                statusCode: 200,
                headers: rlHeaders,
                body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),
            };
        }

        // ── contacts ─────────────────────────────────────────────────────────
        if (resource === 'contacts') {
            // Org-scoped filters pushed to the DB (filter + count + page in SQL)
            const conds = [eq(contacts.orgId, orgId)];
            // A merged-away contact is answered nowhere, as the accounts are not (state §0.210).
            conds.push(sql`${contacts.mergeArchived} is not true`);
            if (params.company) conds.push(eq(contacts.company, params.company));
            if (params.owner_id) conds.push(eq(contacts.ownerId, params.owner_id));
            const whereExpr = and(...conds);

            const [{ total }] = await db
                .select({ total: sql`count(*)::int` })
                .from(contacts)
                .where(whereExpr);

            const paged = await db
                .select()
                .from(contacts)
                .where(whereExpr)
                .orderBy(desc(contacts.createdAt), desc(contacts.id))
                .limit(limit)
                .offset(offset);

            const shaped = paged.map(r => ({
                id:                r.id,
                first_name:        r.firstName,
                last_name:         r.lastName,
                full_name:         [r.firstName, r.lastName].filter(Boolean).join(' '),
                title:             r.title,
                company:           r.company,
                account_id:        r.accountId ?? null,
                department:        r.department,
                email:             r.email,
                phone:             r.phone,
                mobile:            r.mobile,
                city:              r.city,
                state:             r.state,
                country:           r.country,
                assigned_rep:      r.assignedRep,
                owner_id:          r.ownerId ?? null,
                assigned_territory: r.assignedTerritory,
                notes:             r.notes,
                created_at:        r.createdAt,
                updated_at:        r.updatedAt,
            }));

            return {
                statusCode: 200,
                headers: rlHeaders,
                body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),
            };
        }

        // ── activities ───────────────────────────────────────────────────────
        if (resource === 'activities') {
            // Org-scoped filters pushed to the DB (filter + count + page in SQL)
            const conds = [eq(activities.orgId, orgId)];
            if (params.type) conds.push(eq(activities.type, params.type));
            // An activity names its rep as `author` — there is no `rep` column, and
            // filtering on one failed the request (state §0.172).
            if (params.rep) conds.push(eq(activities.author, params.rep));
            if (params.owner_id) conds.push(eq(activities.ownerId, params.owner_id));
            const whereExpr = and(...conds);

            const [{ total }] = await db
                .select({ total: sql`count(*)::int` })
                .from(activities)
                .where(whereExpr);

            const paged = await db
                .select()
                .from(activities)
                .where(whereExpr)
                .orderBy(desc(activities.createdAt), desc(activities.id))
                .limit(limit)
                .offset(offset);

            // The activities table's own columns (state §0.172). description, rep,
            // account and durationMinutes are no column of it: those keys were
            // always undefined, so JSON dropped them and no caller ever got them.
            const shaped = paged.map(r => ({
                id:               r.id,
                type:             r.type,
                subject:          r.subject,
                notes:            r.notes,
                rep:              r.author,
                owner_id:         r.ownerId ?? null,
                account_id:       r.accountId,
                opportunity_id:   r.opportunityId,
                contact_id:       r.contactId,
                contact_ids:      logContactIds(r),
                lead_id:          r.leadId,
                date:             r.date,
                duration_minutes: r.duration,
                outcome:          r.outcome,
                created_at:       r.createdAt,
                updated_at:       r.updatedAt,
            }));

            return {
                statusCode: 200,
                headers: rlHeaders,
                body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),
            };
        }

        // ── leads ────────────────────────────────────────────────────────────
        if (resource === 'leads') {
            // Org-scoped filters pushed to the DB (filter + count + page in SQL)
            const conds = [eq(leads.orgId, orgId)];
            if (params.status) conds.push(eq(leads.status, params.status));
            if (params.assigned_to) conds.push(eq(leads.assignedTo, params.assigned_to));
            if (params.owner_id) conds.push(eq(leads.ownerId, params.owner_id));
            const whereExpr = and(...conds);

            const [{ total }] = await db
                .select({ total: sql`count(*)::int` })
                .from(leads)
                .where(whereExpr);

            const paged = await db
                .select()
                .from(leads)
                .where(whereExpr)
                .orderBy(desc(leads.createdAt), desc(leads.id))
                .limit(limit)
                .offset(offset);

            const shaped = paged.map(r => ({
                id:            r.id,
                first_name:    r.firstName,
                last_name:     r.lastName,
                full_name:     [r.firstName, r.lastName].filter(Boolean).join(' '),
                company:       r.company,
                title:         r.title,
                email:         r.email,
                phone:         r.phone,
                source:        r.source,
                status:        r.status,
                score:         r.score,
                estimated_arr: r.estimatedARR ? Number(r.estimatedARR) : null,
                assigned_to:   r.assignedTo,
                owner_id:      r.ownerId ?? null,
                converted_at:  r.convertedAt,
                created_at:    r.createdAt,
                updated_at:    r.updatedAt,
            }));

            return {
                statusCode: 200,
                headers: rlHeaders,
                body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),
            };
        }

        // ── tasks ────────────────────────────────────────────────────────────
        if (resource === 'tasks') {
            // Org-scoped filters pushed to the DB (filter + count + page in SQL)
            const conds = [eq(tasks.orgId, orgId)];
            if (params.status) conds.push(eq(tasks.status, params.status));
            if (params.rep) conds.push(eq(tasks.assignedTo, params.rep));
            if (params.owner_id) conds.push(eq(tasks.ownerId, params.owner_id));
            const whereExpr = and(...conds);

            const [{ total }] = await db
                .select({ total: sql`count(*)::int` })
                .from(tasks)
                .where(whereExpr);

            const paged = await db
                .select()
                .from(tasks)
                .where(whereExpr)
                .orderBy(desc(tasks.createdAt), desc(tasks.id))
                .limit(limit)
                .offset(offset);

            // The tasks table's own columns (state §0.172). account, notes and
            // completedAt are no column of it — always undefined, never sent.
            const shaped = paged.map(r => ({
                id:              r.id,
                title:           r.title,
                type:            r.type,
                status:          r.status,
                priority:        r.priority,
                due_date:        r.dueDate,
                due_time:        r.dueTime,
                assigned_to:     r.assignedTo,
                owner_id:        r.ownerId ?? null,
                opportunity_id:  r.opportunityId,
                account_id:      r.accountId,
                contact_id:      r.contactId,
                contact_ids:     logContactIds(r),
                description:     r.description,
                completed_date:  r.completedDate,
                created_at:      r.createdAt,
                updated_at:      r.updatedAt,
            }));

            return {
                statusCode: 200,
                headers: rlHeaders,
                body: JSON.stringify(paginatedResponse(shaped, page, limit, total)),
            };
        }

        // ── unknown resource ─────────────────────────────────────────────────
        return {
            statusCode: 400,
            headers: rlHeaders,
            body: JSON.stringify({
                error: `Unknown resource: "${resource}". Valid values: opportunities, accounts, contacts, activities, leads, tasks`,
            }),
        };

    } catch (err) {
        console.error('public-api error:', faultOf(err));
        await reportFault('public-api', err);
        return { statusCode: 500, headers: rlHeaders, body: JSON.stringify({ error: 'Internal server error.' }) };
    }
};
