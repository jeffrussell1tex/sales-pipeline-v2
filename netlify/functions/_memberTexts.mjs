// _memberTexts.mjs — the text a member gets when a deal or a task is handed to them, or a deal of theirs changes stage or is
// won (state §0.423; guide §18b237). Sent by the save that did it, after it landed, from the row as stored.
//
// Until §0.423 the browser asked for it in a second request (mention-sms.mjs, §0.172), so only the deal window and the task
// rail ever sent one: a deal dragged on the board or closed Lost told nobody, and a Sales Rep who handed a task on was
// refused, the task being no longer theirs. Nothing a request says reaches a text now: there is none to make.
import { db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { sendSms, smsTemplates, normalizePhone } from './send-sms.mjs';
import { resolveCaller } from './_lib.mjs';
import { mailsOwner } from './_dealMail.mjs';
import { outcomeOfSend } from '../../src/utils/sendOutcome.js';
import { SMS_TIMEOUT_MS } from '../../src/utils/jobTime.js';

// One text to the record's owner, by app id in the org — active, their texts on, a number that reads — and never about their
// own act. After the save has landed: a failed read or send is logged and sends nothing (guide §18b138 rule 3); it never
// throws, and its send is bounded. words({ repName, by }): the text, from stored fields and roster names.
async function textOwner(record, { orgId, userId }, words) {
    try {
        const me = await resolveCaller(userId, orgId);
        if (!mailsOwner(record, me.id)) return;
        const [owner] = await db.select({ id: users.id, name: users.name, active: users.active, profile: users.profile })
            .from(users).where(and(eq(users.id, record.ownerId), eq(users.orgId, orgId)));
        const texts = owner?.profile?.smsNotifications || {};
        if (!owner || owner.active === false || !texts.enabled || !texts.mentions) return;
        const phone = normalizePhone(owner.profile.mobile || owner.profile.phone || null);
        if (!phone) return console.warn(`member text: no number that reads for ${owner.id}`);
        await sendSms({ to: phone, body: words({ repName: owner.name || 'there', by: me.name || 'Someone' }), signal: AbortSignal.timeout(SMS_TIMEOUT_MS) });
    } catch (err) {
        console.error(`member text about ${record.id}: ${outcomeOfSend(err)} —`, err.message);
    }
}

/** Whether a save handed the record to another member: it holds an owner now, and not the one it held. */
export const handedOn = (before, after) => !!after?.ownerId && after.ownerId !== (before?.ownerId ?? null);

/** A task handed to a member. One already done is nothing to tell. */
export const textTaskAssigned = async (task, ctx) => {
    if (task.completed) return;
    await textOwner(task, ctx, ({ by }) => smsTemplates.taskAssigned({ taskTitle: task.title, assignedBy: by, taskId: task.id, orgId: ctx.orgId }));
};

const dealNameOf = (deal) => deal.opportunityName || deal.account || 'a deal';

/** A deal handed to a member. */
export const textDealAssigned = (deal, ctx) => textOwner(deal, ctx, ({ repName, by }) =>
    smsTemplates.dealAssigned({ repName, dealName: dealNameOf(deal), account: deal.account || '', assignedBy: by, opportunityId: deal.id, orgId: ctx.orgId }));

/** A deal the save moved from `fromStage` to the stage it is in: won, or moved. */
export const textDealMoved = (deal, fromStage, ctx) => textOwner(deal, ctx, ({ repName, by }) => (deal.stage === 'Closed Won'
    ? smsTemplates.dealClosedWon({ repName, dealName: dealNameOf(deal), account: deal.account || '', arr: Number(deal.arr) || 0 })
    : smsTemplates.stageChanged({ dealName: dealNameOf(deal), fromStage: fromStage || '—', toStage: deal.stage, changedBy: by, opportunityId: deal.id, orgId: ctx.orgId })));
