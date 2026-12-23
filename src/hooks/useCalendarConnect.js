// useCalendarConnect.js — the one Connect of the four surfaces that offer it (state §0.415): the earlier outcome is
// cleared, the start asked (calendarConnect.js), and one that did not start said on the surface it was pressed on
// (calendarReturnSurface), kept until that surface is left or Connect is pressed again. Home has no line of its own: the
// profile panel opens on its Calendar tab, as it does on the way back from the provider.
import { useRef } from 'react';
import { useApp } from '../AppContext';
import { requestOrg, stillOrg } from '../utils/storage';
import { startCalendarConnect } from '../utils/calendarConnect.js';
import { calendarOutcomeAfter } from '../utils/calendarReturn.js';

export function useCalendarConnect() {
    const { setCalConnectResult, setShowProfilePanel } = useApp();
    const asking = useRef(null);   // the org whose Connect is out: a second press sends nothing
    return async (asked) => {
        const org = requestOrg();
        if (org && asking.current === org) return;
        asking.current = org;
        setCalConnectResult(null);
        try {
            const refused = await startCalendarConnect(asked);
            if (!refused || !stillOrg(org)) return;
            setCalConnectResult(refused);
            if (asked.from === 'home') setShowProfilePanel(true);
        } finally { if (asking.current === org) asking.current = null; }
    };
}

// After a Disconnect in Settings has landed (state §0.415): "connected" is no longer said of that calendar, and Home's
// meetings are read again — it drew the calendar gone until the page was loaded again; cleared first, or a read of the
// others that fails would leave them standing (state §0.421). The profile panel does its own.
export function useCalendarGone() {
    const { setCalConnectResult = () => {}, dropCalendarReads = () => {}, setCalendarEvents = () => {}, fetchCalendarEvents = () => {} } = useApp();
    return (gone) => {
        setCalConnectResult((r) => calendarOutcomeAfter(r, gone));
        dropCalendarReads();   // a read sent before it holds the calendar that is gone
        setCalendarEvents([]);
        fetchCalendarEvents();
    };
}
