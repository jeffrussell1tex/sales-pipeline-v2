// settings/shared/leaveGuard.js — what the two leave guards ask and say (state §0.411, guide §18b225): App's, on the way out of a
// tab, and AdminView's, on the way out of a panel. Plain, so node --test reads it.

/** How a save that threw is said by the dialog. Refused as stale it took the latest (`tookLatest`, state §0.226), 'stale-partial'
 *  when an earlier part of it landed (JB3-5). */
export const guardFailureOf = (e) => (e?.tookLatest ? (e.partial ? 'stale-partial' : 'stale') : e?.partial ? 'partial' : e?.unknown === true ? 'unknown' : true);

/** Whether the page holds work: an unsaved change (`settingsDirtyRef`), or text typed and not added (`settingsTypedRef`, useTyped.js). */
export const leavesWork = (dirtyRef, typedRef) => !!(dirtyRef?.current || typedRef?.current);

/** What a dialog left open says once one more save has ended behind it — the Sales Manager has three. 'landed' has no
 *  words of its own. */
export const guardNoteAfter = (was, said) => {
    if (!was) return said;
    const either = (...kinds) => kinds.includes(was) || kinds.includes(said);
    if (was === said) return was;
    const landed = either('landed', 'partial', 'stale-partial', 'deleted'), unknown = either('unknown', 'delete-unknown');
    if (either('stale', 'stale-partial')) return landed || unknown ? 'stale-partial' : 'stale';
    return landed ? 'partial' : unknown ? 'unknown' : true;
};

/** What is on its way now, which no leaving stops: 'sending', Invite users' list, or 'saving', a record's form (useRecordGuard.js); else false. */
export const stillSending = (typedRef) => ['sending', 'saving'].includes(typedRef?.current) && typedRef.current;
/** Whether the last save of what is typed may have landed (useRecordGuard.js). */
export const stillUnproven = (typedRef) => typedRef?.current === 'unknown';

export const LEAVE_TYPED = 'Something typed here has not been added or saved. Stay to finish it, or discard it and continue.';
export const LEAVE_TYPED_LEFT = 'Your changes were saved. What was typed but not added is still here.';
export const LEAVE_SENDING = 'The invitations are still being sent. Stay to see that they went out, or continue without waiting.';
export const LEAVE_SAVING = 'What you pressed here is still on its way. Stay to see how it ends, or continue without waiting.';
/** After a save that may have landed: nothing says it was not saved. */
export const LEAVE_UNKNOWN = 'Stay to check, save again, or discard what is still here and continue.';
