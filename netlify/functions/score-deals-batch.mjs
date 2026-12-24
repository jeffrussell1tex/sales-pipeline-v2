// netlify/functions/score-deals-batch.mjs
// Nightly batch (toml schedule "0 6 * * *"; AI scoring batch 2A — docs/design/deal-score): org by org, the org's deal
// model trained on its own closed deals, then every deal scored again. It must run even when nothing changed: a deal's
// days in stage and days since its last activity grow every day, and the funnel's weights may have been edited.
// A save of a deal, or of an activity on it, keeps that deal's score live meanwhile (opportunities.mjs,
// activities.mjs). Behind the heartbeat: only the site whose JOBS_ENABLED is "true" runs it (dev and prod share one
// database).
//
// Each org alone (scoreOrgDeals, _dealScore.mjs): its model from its deals, its deals from its model — never pooled
// across tenants. One org's failure is logged and the run goes on to the next.
import { db } from '../../db/index.js';
import { opportunities } from '../../db/schema.js';
import { withHeartbeat } from './_heartbeat.mjs';
import { scoreOrgDeals } from './_dealScore.mjs';
// The recommendation log's outcomes — the alerts' and Claude's next steps' — judged each night, org by org, after the
// scores (AI scoring batch 3 — Jeff, 17 Nov, Q5: the check was never run; nothing called its PUT).
import { judgePending } from './recommendation-log.mjs';
import { faultOf } from './_faults.mjs';

// The run itself; `handler` (at the bottom) is this wrapped in a heartbeat stamp (state §0.98).
const run = async () => {
    const started = Date.now();
    let orgsProcessed = 0, dealsUpdated = 0, modelsTrained = 0, orgsFailed = 0, judged = 0, judgeFailed = 0;
    try {
        const orgRows = await db.selectDistinct({ orgId: opportunities.orgId }).from(opportunities);
        for (const { orgId } of orgRows) {
            try {
                const r = await scoreOrgDeals(orgId, { train: true, ahead: true });   // read tomorrow (state §0.424)
                orgsProcessed++;
                dealsUpdated += r.dealsUpdated;
                if (r.model?.trained && r.modelWritten) modelsTrained++;
            } catch (e) {
                orgsFailed++;
                console.error('score-deals-batch: org', orgId, 'failed —', faultOf(e));
            }
            // After the scores, so a score-drop row reads the band as it now stands.
            try { judged += (await judgePending(orgId)).length; }
            catch (e) { judgeFailed++; console.error('score-deals-batch: org', orgId, 'outcomes not judged —', faultOf(e)); }
        }
        console.log(`score-deals-batch: ${orgsProcessed} orgs, ${dealsUpdated} deals, ${modelsTrained} models trained, ${judged} outcomes judged, ${orgsFailed + judgeFailed} failed in ${Date.now() - started}ms`);
        return { statusCode: orgsFailed || judgeFailed ? 500 : 200, body: JSON.stringify({ ok: !orgsFailed && !judgeFailed, orgsProcessed, dealsUpdated, modelsTrained, judged, orgsFailed, judgeFailed }) };
    } catch (err) {
        console.error('score-deals-batch error:', faultOf(err));
        return { statusCode: 500, body: JSON.stringify({ error: 'batch failed' }) };
    }
};

export const handler = withHeartbeat('score-deals-batch', run);
