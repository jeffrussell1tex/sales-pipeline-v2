// netlify/functions/score-leads-batch.mjs
// Nightly batch (toml schedule "0 6 * * *"): recompute every lead's score per org.
// Two reasons this must run even when nothing changed:
//   1. engagement recency decays over time (a lead drifts colder with no activity)
//   2. picks up any scoring-rule edits an admin made that day
// Write-triggered scoring (leads.mjs) keeps individual edits live; this keeps the
// rest fresh. Paged per org; per-row update keeps it simple — chunk if a tenant
// grows very large.
//
// The per-org work is `scoreOrg` (exported, state §0.132) so an Admin's
// "Train now" (train-lead-model.mjs) runs exactly the nightly pass for ONE org,
// with the org's threshold set aside (`force`) — the engine's own floor of 20
// decided leads still applies, and the result says which gate stopped it.
import { db } from '../../db/index.js';
import { leads, settings as settingsTable, activities as activitiesTable } from '../../db/schema.js';
import { eq, and, sql } from 'drizzle-orm';
import { scoreLead, DEFAULT_LEAD_SCORING, leadFeatures, computeSourceWinRate, trainLeadModel } from './score-lead.mjs';
import { isDecidedLead } from '../../src/utils/leadScoringDefaults.js';
import { withHeartbeat } from './_heartbeat.mjs';
// The model is written as the lead scoring rules alone, with a new revision token (state §0.224 — batch 4b-3, step B).
import { revsMinted } from '../../src/utils/settingsRevs.js';
import { mintRev, extraPatched } from './_settingsRevs.mjs';
import { faultOf } from './_faults.mjs';

/** The engine refuses to train on fewer rows than this (trainLeadModel returns null). */
export const MODEL_MIN_ROWS = 20;
/** Leads written at once (state §0.422): one after another, a large org's Train now ran past its function's time. */
export const WRITES_AT_ONCE = 20;

// The model's write, or — when it fails — whether it landed all the same (state §0.421): the new token on the row says it
// did. A row that cannot be read either throws: what is stored is not known, and the org's run failed.
class ModelUnread extends Error {}
async function storedOrRead(orgId, newRevs, write) {
    try { return await write(); }
    catch (e) {
        const [row] = await db.select({ extra: settingsTable.extra }).from(settingsTable).where(eq(settingsTable.orgId, orgId))
            .catch(() => { throw new ModelUnread('the model may have been stored', { cause: e }); });
        if (row?.extra?.revs?.leadScoring === newRevs.leadScoring) return [{ id: orgId }];
        throw e;
    }
}

/**
 * Score every lead of ONE org and, when the predictive gate allows, train its
 * model. Returns what happened — never throws for a scoring problem (the
 * nightly run must reach every org); a database failure propagates.
 *
 *   force: train even below the org's minClosedRecords (an Admin's Train now).
 *          Never below MODEL_MIN_ROWS — the engine cannot.
 *
 *   beforeWrite: a test seam (tests/integration/settings-revs.itest.mjs saves the rules while the model trains);
 *          no caller passes it.
 *
 * → { skipped: 'disabled' } when scoring is off for the org, else
 *   { leadsUpdated, leadsFailed, leadsLeft, decided, modelTrained, reason, leadScoring, revs }
 *   reason: null when a model was trained; otherwise why not —
 *     'predictive-off' | 'below-threshold' | 'below-engine-floor' | 'training-failed' | 'config-changed'
 *   revs: the rules' new revision token when the model was written (the Train now screen takes it), else {}.
 *   leadsFailed: leads whose new score could not be written (state §0.421) — the model, once stored, is said all the same;
 *     a whole group of them failing, the database is not answering and the rest wait for the next run.
 *   leadsLeft: leads not written because `until` (Train now's or the night's) had come, or the database went.
 *
 *   revs also holds the rules' token as they stand on 'config-changed' (state §0.422): the screen shows those rules.
 */
export async function scoreOrg(orgId, { force = false, beforeWrite = null, until = null } = {}) {
    let revs = {};
    // The default rules are an org that stored none: a read that failed throws (state §0.292) — by the defaults every lead
    // of the org was scored by rules not its own, its trained model set aside, an org that turned scoring off scored.
    const [srow] = await db.select({ id: settingsTable.id, extra: settingsTable.extra, asRead: sql`${settingsTable.extra}::text` })
        .from(settingsTable).where(eq(settingsTable.orgId, orgId));
    let cfg = srow?.extra?.leadScoring || DEFAULT_LEAD_SCORING;
    if (cfg.enabled === false) return { skipped: 'disabled' };

    const rows = await db.select().from(leads).where(eq(leads.orgId, orgId));
    const acts = await db.select().from(activitiesTable).where(eq(activitiesTable.orgId, orgId));
    const eventsByLead = {};
    for (const a of acts) { if (!a.leadId) continue; (eventsByLead[a.leadId] = eventsByLead[a.leadId] || []).push({ type: a.type, at: a.date || a.createdAt }); }
    const now = Date.now();

    // Phase 2: train the per-org predictive model on decided leads (Converted/Dead)
    const decided = rows.filter(isDecidedLead)
        .map(l => ({ lead: l, label: l.status === 'Converted' ? 1 : 0, source: l.source }));
    const predCfg = cfg.predictive;
    const threshold = predCfg?.minClosedRecords || 150;
    let modelTrained = false;
    let reason = null;
    if (!predCfg || !predCfg.enabled)                       reason = 'predictive-off';
    else if (decided.length < MODEL_MIN_ROWS)                reason = 'below-engine-floor';
    else if (!force && decided.length < threshold)           reason = 'below-threshold';
    else {
        try {
            const swr = computeSourceWinRate(decided.map(d => ({ source: d.source, label: d.label })));
            const trainRows = decided.map(d => ({ features: leadFeatures(d.lead, eventsByLead[d.lead.id] || [], swr, now), label: d.label }));
            const model = trainLeadModel(trainRows);
            if (model) {
                model.sourceWinRate = swr;
                const trained = { ...cfg, predictive: { ...predCfg, model } };
                // The rules alone, and only as this run read them (state §0.224 — J-B9): a change an Admin saved while it
                // trained is never put back. Then nothing is trained, and the leads are scored on the rules as they stand.
                const newRevs = revsMinted(['leadScoring'], mintRev);
                if (beforeWrite) await beforeWrite();
                const landed = srow ? await storedOrRead(orgId, newRevs, () => db.update(settingsTable).set({ extra: extraPatched({ leadScoring: trained }, newRevs), updatedAt: new Date() })
                    .where(and(eq(settingsTable.orgId, orgId), sql`jsonb_typeof(${settingsTable.extra}) = 'object'`,
                        sql`(${settingsTable.extra}->'leadScoring') is not distinct from ((${srow.asRead}::jsonb)->'leadScoring')`))
                    .returning({ id: settingsTable.id })) : [];
                if (landed.length) { cfg = trained; modelTrained = true; revs = newRevs; }
                else reason = 'config-changed';
            } else reason = 'below-engine-floor';
        } catch (e) { if (e instanceof ModelUnread) throw e; console.warn('lead model training failed for org', orgId, faultOf(e)); reason = 'training-failed'; }
    }
    // Outside the training's own catch (state §0.292): rules that moved and cannot be read again are never the replaced ones.
    if (reason === 'config-changed') {
        const [moved] = await db.select({ extra: settingsTable.extra }).from(settingsTable).where(eq(settingsTable.orgId, orgId));
        cfg = moved?.extra?.leadScoring || DEFAULT_LEAD_SCORING;
        revs = moved?.extra?.revs?.leadScoring ? { leadScoring: moved.extra.revs.leadScoring } : {};
    }

    const changed = [];
    for (const lead of rows) {
        const sc = scoreLead(lead, cfg, now, eventsByLead[lead.id] || []);
        if (!sc) continue;
        // skip the write if nothing actually changed (avoids churn)
        const oldProb = lead.scoreBreakdown && lead.scoreBreakdown.probability;
        const newProb = sc.scoreBreakdown && sc.scoreBreakdown.probability;
        if (lead.leadScoreFit === sc.leadScoreFit &&
            lead.leadScoreEngagement === sc.leadScoreEngagement &&
            lead.leadScoreBucket === sc.leadScoreBucket && oldProb === newProb) continue;
        changed.push([lead.id, sc]);
    }
    const write = async ([id, sc]) => db.update(leads).set({
        leadScoreFit:        sc.leadScoreFit,
        leadScoreEngagement: sc.leadScoreEngagement,
        leadScoreBucket:     sc.leadScoreBucket,
        scoreBreakdown:      sc.scoreBreakdown,
        score:               sc.score,
        scoreUpdatedAt:      new Date(),
    }).where(and(eq(leads.id, id), eq(leads.orgId, orgId)));
    let leadsUpdated = 0, leadsFailed = 0;
    while (leadsUpdated + leadsFailed < changed.length && !(until && Date.now() >= until)) {
        const at = leadsUpdated + leadsFailed;
        const failed = (await Promise.allSettled(changed.slice(at, at + WRITES_AT_ONCE).map(write))).filter((r) => r.status === 'rejected');
        const tried = Math.min(WRITES_AT_ONCE, changed.length - at);
        leadsFailed += failed.length;
        leadsUpdated += tried - failed.length;
        if (failed.length) console.error('leads of org', orgId, 'not rescored:', failed.length, 'of', tried, '—', faultOf(failed[0].reason));
        if (failed.length === tried) break;
    }
    return { leadsUpdated, leadsFailed, leadsLeft: changed.length - leadsUpdated - leadsFailed, decided: decided.length, threshold, modelTrained, reason, leadScoring: cfg, revs };
}

// Netlify ends a scheduled function at 30 seconds: the run stops itself first, so what it did not reach is counted and the
// heartbeat says so (state §0.422). The scores it wrote stand, and the next night goes on from them.
const NIGHT_MS = 24_000;

// The run itself; `handler` (at the bottom) is this wrapped in a heartbeat stamp (state §0.98).
const run = async () => {
    const started = Date.now();
    let orgsProcessed = 0, leadsUpdated = 0, modelsTrained = 0, orgsFailed = 0;
    try {
        const orgRows = await db.selectDistinct({ orgId: leads.orgId }).from(leads);
        const until = started + NIGHT_MS;
        for (const [i, { orgId }] of orgRows.entries()) {
            if (Date.now() >= until) { orgsFailed += orgRows.length - i; console.error('score-leads-batch: out of time —', orgRows.length - i, 'orgs not reached'); break; }
            // One org that cannot be read never stops the next (as score-deals-batch; state §0.292).
            try {
                const r = await scoreOrg(orgId, { until });
                if (r.skipped) continue;
                orgsProcessed++;
                leadsUpdated += r.leadsUpdated;
                if (r.modelTrained) modelsTrained++;
                // What it did is counted, and the org as failed (state §0.421): the run is a 500, the heartbeat not ok.
                if (r.leadsFailed || r.leadsLeft || r.reason === 'training-failed') orgsFailed++;
            } catch (e) {
                orgsFailed++;
                console.error('score-leads-batch: org', orgId, 'failed —', faultOf(e));
            }
        }
        console.log(`score-leads-batch: ${orgsProcessed} orgs, ${leadsUpdated} leads, ${modelsTrained} models trained, ${orgsFailed} failed in ${Date.now() - started}ms`);
        return { statusCode: orgsFailed ? 500 : 200, body: JSON.stringify({ ok: !orgsFailed, orgsProcessed, leadsUpdated, modelsTrained, orgsFailed }) };
    } catch (err) {
        console.error('score-leads-batch error:', faultOf(err));
        return { statusCode: 500, body: JSON.stringify({ error: 'batch failed' }) };
    }
};

export const handler = withHeartbeat('score-leads-batch', run);
