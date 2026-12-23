import { db } from '../../db/index.js';
import { apiKeys } from '../../db/schema.js';
import { eq, and } from 'drizzle-orm';
import { verifyAuth, requireRole } from './auth.mjs';
import { fitRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419)
import { createHash, randomBytes } from 'crypto';
import { serverErrorBody, auditAs } from './_lib.mjs';

// ── Helpers ───────────────────────────────────────────────────────────────────

const sha256 = (str) => createHash('sha256').update(str).digest('hex');

const generateKey = () => {
    const raw = randomBytes(32).toString('hex');         // 64 hex chars
    return `spt_live_${raw}`;                            // e.g. spt_live_a1b2c3...
};

// ── Handler ───────────────────────────────────────────────────────────────────
export const handler = async (event) => {
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId } = auth;

    // API keys are an Admin's.
    const forbidden = requireRole(auth, ['Admin'], headers);
    if (forbidden) return forbidden;

    try {
        // ── GET — list all active keys for this org ────────────────────────────
        if (event.httpMethod === 'GET') {
            const rows = await db
                .select()
                .from(apiKeys)
                .where(and(eq(apiKeys.orgId, orgId)));

            // Never expose keyHash — return display-safe fields only
            const keys = rows.map(k => ({
                id:          k.id,
                name:        k.name,
                keyPrefix:   k.keyPrefix,
                scopes:      k.scopes,
                lastUsedAt:  k.lastUsedAt,
                createdBy:   k.createdBy,
                createdAt:   k.createdAt,
                revokedAt:   k.revokedAt,
            }));

            return { statusCode: 200, headers, body: JSON.stringify({ keys }) };
        }

        // ── POST — generate a new API key ─────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (typeof data?.name !== 'string' || !data.name.trim()) {
                return { statusCode: 400, headers, body: JSON.stringify({ error: 'Key name is required.' }) };
            }

            const misfit = fitRefusal(apiKeys, { name: data.name.trim() }, headers);
            if (misfit) return misfit;
            const plaintext = generateKey();
            const hash      = sha256(plaintext);
            const prefix    = plaintext.slice(0, 16);   // "spt_live_a1b2c3d" — safe to show
            const id        = 'apikey_' + Date.now() + '_' + randomBytes(3).toString('hex');

            await db.insert(apiKeys).values({
                id,
                orgId,
                name:      data.name.trim(),
                keyHash:   hash,
                keyPrefix: prefix,
                scopes:    ['read'],
                createdBy: userId,
                createdAt: new Date(),
                updatedAt: new Date(),
            });

            // The log carries the name and the PREFIX only — never the key (§0.143).
            await auditAs(orgId, userId, { action: 'apikey.created', entityType: 'apikey', entityId: id, entityName: data.name.trim(), detail: `${prefix}… · read` });
            // Return the plaintext key ONCE — it is never retrievable again
            return {
                statusCode: 201,
                headers,
                body: JSON.stringify({
                    key: {
                        id,
                        name:      data.name.trim(),
                        keyPrefix: prefix,
                        scopes:    ['read'],
                        createdAt: new Date().toISOString(),
                    },
                    // IMPORTANT: this is the only time the full key is returned
                    plaintextKey: plaintext,
                }),
            };
        }

        // ── DELETE — revoke a key (soft delete — sets revokedAt) ──────────────
        if (event.httpMethod === 'DELETE') {
            const id = event.queryStringParameters?.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'Key id is required.' }) };

            // Scope check — only revoke keys belonging to this org
            const [existing] = await db
                .select()
                .from(apiKeys)
                .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)));

            if (!existing) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Key not found.' }) };
            // Already revoked (state §0.271): an earlier press landed — code 'already', which the screen reads as done.
            if (existing.revokedAt) return { statusCode: 409, headers, body: JSON.stringify({ error: 'Key already revoked.', code: 'already' }) };

            await db
                .update(apiKeys)
                .set({ revokedAt: new Date(), updatedAt: new Date() })
                .where(and(eq(apiKeys.id, id), eq(apiKeys.orgId, orgId)));
            await auditAs(orgId, userId, { action: 'apikey.revoked', entityType: 'apikey', entityId: existing.id, entityName: existing.name, detail: `${existing.keyPrefix}…` });

            return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed.' }) };
    } catch (err) {
        console.error('api-keys error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'api-keys') };
    }
};
