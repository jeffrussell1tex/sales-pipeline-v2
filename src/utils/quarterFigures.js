// quarterFigures.js — what a member, or a team's members, sell this quarter, as Settings shows it (state §0.407, guide
// §18b184): their open deals, and the quarter's wins over their quota beside its Pace. The Teams page read three keys
// nothing writes, and the member's page drew a dash for everyone.
//
// Each member's own deals by owner id in the org (recordOwner.js), whoever sells (sellers.js); a team's percents are its
// sums divided, never a mean. Pure: no React, no db.
import { sellersOf } from './sellers.js';
import { recordsOf } from './recordOwner.js';
import { isOpenDeal } from './stageOrder.js';
import { quarterAttainment } from './pipelineReport.js';
import { quotaDue, pacePctOf, paceWords, daysGone, EARLY_DAYS } from './quotaPace.js';
import { cleanQuotaPeriods } from './quotaPlan.js';
import { currentQuarter, fiscalStartOf } from './quarters.js';
import { isoLocal } from './dateLocal.js';

/** { label, open, openArr, quota, attainPct, pacePct, early }, or null when none of them sells. */
export function quarterFigures(members, deals, { orgId, settings, now = new Date() }) {
    const sellers = sellersOf(members, deals, { orgId });
    if (!sellers.length) return null;
    const period = currentQuarter(fiscalStartOf(settings?.fiscalYearStart), now);
    const byMonth = cleanQuotaPeriods(settings?.quotaPeriods) === 'months';
    let open = 0, openArr = 0, quota = 0, closedArr = 0, due = 0;
    for (const m of sellers) {
        const own = recordsOf(m, deals, { orgId }), won = quarterAttainment(m, own, period);
        for (const d of own.filter(isOpenDeal)) { open++; openArr += parseFloat(d.arr) || 0; }
        quota += won.quota; closedArr += won.closedArr;
        due += quotaDue(m, period, isoLocal(now), { byMonth });
    }
    return { label: period.label, open, openArr, quota, attainPct: quota > 0 ? Math.round((closedArr / quota) * 100) : null, pacePct: pacePctOf(closedArr, due),
        early: daysGone(period, isoLocal(now)).gone <= EARLY_DAYS };
}

export const usd = (n) => `$${Math.round(n).toLocaleString('en-US')}`;

/** The attainment and its Pace, side by side (guide §18b184 rule 1). */
export const attainWords = (f) => (f.attainPct === null ? 'No quota this quarter'
    : `${f.attainPct}%${f.pacePct === null ? '' : ` · ${paceWords(f.pacePct)} of pace`}`);
