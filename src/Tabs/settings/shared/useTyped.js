// settings/shared/useTyped.js — text typed in an add or rename form and not added yet (state §0.411, guide §18b225).
//
// An Add in a settings panel is a draft until the panel's Save (Jeff, 15 Dec, Q57 A), so what stands in its box is in no
// draft and no save sends it: the leave guards ask about it beside the draft's own flag. One call a panel: `typed` is true
// while any of its forms is open and holds something — or 'sending', while it is on its way (Invite users), 'saving' and
// 'unknown' for a record's form (useRecordGuard.js). Taken back when the
// panel goes.
import { useEffect } from 'react';
import { useApp } from '../../../AppContext';

export function useTyped(typed) {
    const app = useApp();
    const settingsTypedRef = app?.settingsTypedRef;
    useEffect(() => {
        if (!settingsTypedRef) return undefined;
        settingsTypedRef.current = typed || false;
        return () => { settingsTypedRef.current = false; };
    }, [typed, settingsTypedRef]);
}
