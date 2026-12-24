/**
 * report-prompt.mjs — a report prompt read by Claude (state §0.141; Jeff: "if
 * Claude is enabled by the admin can we have it use Claude as a default and
 * if Claude isnt available use deterministic").
 *
 * POST /.netlify/functions/report-prompt   body: { prompt, today? }
 *
 * Answers 200 with ONE of:
 *   { readBy: 'claude', model, definition, name, notes }
 *   { unavailable: true, reason: 'off' | 'role' | 'no_key' | 'key_unreadable' | 'refused' | 'unreadable' | 'error' }
 * so the client always knows whether to run its own reader
 * (src/utils/reportPrompt.js) — the same shape either way (guide §18b41 item 5).
 *
 * What leaves the app: the prompt SENTENCE, the builder's vocabulary (field
 * ids and labels), today's date and the fiscal year start, the org's stage
 * names and the roster's display names (so "Karen's deals in Proposal" can
 * become filters). Never a row of CRM data — this function reads no CRM table.
 *
 * Gates, in order: Clerk auth; the org's switch settings.extra
 * .aiReportPromptsEnabled (an Admin's, Settings → Features & AI); the org's
 * "Available to" (src/utils/aiModels.js — a role it leaves out gets the
 * built-in reader, nothing sent; state §0.238, Jeff's Q1); a key
 * (_aiKey.mjs: the org's own, or none — state §0.293). Every read is by the
 * caller's org. What Claude returns is NOT trusted as a definition: it is
 * passed through the same allowlists a saved report passes through
 * (validateReading — resolveDefinition, resolveWhere) and every dropped id
 * is named in `notes`. The pure half lives in _reportPromptShape.mjs so the
 * tests can run it.
 *
 * The model is Claude Opus 5 at low effort — a sentence into a small JSON
 * object; roughly a cent and a half a reading at list price, on the org's key. Raw fetch, like ai-score.mjs (no SDK dependency in the
 * function bundle).
 */
import { db } from '../../db/index.js';
import { settings as settingsTable, users } from '../../db/schema.js';
import { eq } from 'drizzle-orm';
import { verifyAuth } from './auth.mjs';
import { serverErrorBody, auditAs } from './_lib.mjs';
import { resolveAnthropicKey } from './_aiKey.mjs';
import { REPORT_PROMPT_MODEL, MAX_PROMPT_CHARS, SET_REPORT_TOOL, systemPromptFor, validateReading } from './_reportPromptShape.mjs';
import { promptVocabulary } from '../../src/utils/reportPrompt.js';
import { openStagesOf } from '../../src/utils/stageOrder.js';
import { fiscalStartOf } from '../../src/utils/quarters.js';
import { mayUseAi } from '../../src/utils/aiModels.js';
import { ATTEMPT_MS, anthropicHeaders, attemptOutcome } from '../../src/utils/aiCall.js';

const headers = {
    'Content-Type':                 'application/json',
    'Access-Control-Allow-Origin':  '*',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};
const answer = (statusCode, body) => ({ statusCode, headers, body: JSON.stringify(body) });
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };
    if (event.httpMethod !== 'POST') return answer(405, { error: 'Method not allowed' });

    const auth = await verifyAuth(event);
    if (auth.error) return answer(auth.status || 401, { error: auth.error });
    const { orgId } = auth;

    try {
        let body = {};
        try { body = JSON.parse(event.body || '{}'); } catch { return answer(400, { error: 'Invalid JSON' }); }
        const prompt = typeof body.prompt === 'string' ? body.prompt.trim().slice(0, MAX_PROMPT_CHARS) : '';
        if (!prompt) return answer(400, { error: 'prompt required' });
        const today = DAY_RE.test(body.today || '') ? body.today : new Date().toISOString().slice(0, 10);

        // The org's switch and the org's key — by THIS org's settings row only.
        const [row] = await db.select({ extra: settingsTable.extra, fiscalYearStart: settingsTable.fiscalYearStart, stages: settingsTable.stages })
            .from(settingsTable).where(eq(settingsTable.orgId, orgId)).limit(1);
        if (!(row?.extra?.aiReportPromptsEnabled === true)) return answer(200, { unavailable: true, reason: 'off' });
        // "Available to" covers Ask AI too (state §0.238 — Jeff, 9 Nov, Q1 "Roles both, model scoring"): a role it
        // leaves out sends nothing to Claude, and its builder reads the prompt itself. The model stays this file's own.
        if (!mayUseAi(auth.userRole, row?.extra?.aiSettings)) return answer(200, { unavailable: true, reason: 'role' });
        const { apiKey, keyProblem } = resolveAnthropicKey(row?.extra);
        if (!apiKey) return answer(200, { unavailable: true, reason: keyProblem });

        const fiscalStart = fiscalStartOf(row?.fiscalYearStart);
        const stages = openStagesOf({ funnelStages: row?.extra?.funnelStages || row?.stages || [] });
        const roster = await db.select({ name: users.name, active: users.active }).from(users).where(eq(users.orgId, orgId));
        const people = [...new Set(roster.filter(u => u.active !== false && u.name).map(u => String(u.name).trim()).filter(Boolean))].slice(0, 200);

        const system = systemPromptFor({ vocabulary: promptVocabulary(), today, fiscalStart, stages, people });
        // A request that got no answer, or none in its time, is an outcome as a refusal is (state §0.422): it was a 500 with
        // no row in the log, though the sentence had left the app.
        let response = null, result = null, failed = null;
        try {
            response = await fetch('https://api.anthropic.com/v1/messages', {
                method: 'POST',
                headers: anthropicHeaders(apiKey),
                body: JSON.stringify({
                    model: REPORT_PROMPT_MODEL,
                    max_tokens: 1024,
                    output_config: { effort: 'low' },
                    system,
                    tools: [SET_REPORT_TOOL],
                    tool_choice: { type: 'auto', disable_parallel_tool_use: true },
                    messages: [{ role: 'user', content: `Sentence: ${prompt}` }],
                }),
                signal: AbortSignal.timeout(ATTEMPT_MS),
            });
            if (!response.ok) failed = attemptOutcome({ status: response.status, text: await response.text().catch(() => '') });
            // Whole and not JSON is unreadable; cut off — by the time, or the connection — is no answer.
            else result = await response.json().catch((e) => { if (e instanceof SyntaxError) return null; throw e; });
        } catch (thrown) { failed = attemptOutcome({ thrown }); }
        // Every outcome past this point is ONE answer and ONE audit row — the
        // sentence left the app, and the log says as whom, on which key, how it went and why (§0.143, §0.422) — never the key.
        let outcome = 'read', reply;
        if (failed) {
            console.error('report-prompt: no reading —', failed.cause);   // the service's own words: the audit row's
            outcome = `error · ${failed.detail}`;
            reply = { unavailable: true, reason: 'error', ...(response && !response.ok && { status: response.status }) };
        } else {
            const call = Array.isArray(result?.content) ? result.content.find(b => b?.type === 'tool_use' && b?.name === SET_REPORT_TOOL.name) : null;
            if (result?.stop_reason === 'refusal') { outcome = attemptOutcome({ status: 200, json: result }).detail; reply = { unavailable: true, reason: 'refused' }; }
            // Cut short, a report is not the one asked for — even where what came of it reads (as aiCall.js).
            else if (result?.stop_reason === 'max_tokens') { outcome = 'unreadable · stopped at max_tokens'; reply = { unavailable: true, reason: 'unreadable' }; }
            else if (!call || !call.input || typeof call.input !== 'object') { outcome = 'unreadable'; reply = { unavailable: true, reason: 'unreadable' }; }
            else {
                // One line per reading in the function log: how many filters the model gave BEFORE
                // the allowlists — tells a model that omitted one from a validator that dropped one
                // (observed on dev, 15 Sep). Never what they hold: a filter's value is a person or a company.
                console.log(`report-prompt: the model gave ${Array.isArray(call.input.where) ? call.input.where.length : 0} filter(s)`);
                const { definition, name, notes } = validateReading(call.input, prompt);
                reply = { readBy: 'claude', model: REPORT_PROMPT_MODEL, definition, name, notes };
            }
        }
        await auditAs(orgId, auth.userId, {
            action: 'ai.report_prompt', entityType: 'ai_reading', entityId: 'report-prompt', entityName: prompt.slice(0, 120),
            detail: `${REPORT_PROMPT_MODEL} · the workspace’s key · ${outcome}`,
        });
        return answer(200, reply);
    } catch (err) {
        return { statusCode: 500, headers, body: await serverErrorBody(err, 'report-prompt') };
    }
};
