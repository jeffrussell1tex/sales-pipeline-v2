// useTabScope.js — a tab's Mine / All choice, kept per org (state §0.374). A preference, never data. It was one key for
// every org: All picked in one company opened the next one on All. An org with no choice of its own opens on the one made
// before the choice was kept per org; an unrecognised or unreadable value reads as Mine (§16's unmatched-select rule).
import { useCallback, useState } from 'react';

export const scopeKeyOf = (tab, orgId) => `tab:${tab}:scope:${orgId || 'none'}`;

export function readTabScope(tab, orgId) {
    try { return (localStorage.getItem(scopeKeyOf(tab, orgId)) ?? localStorage.getItem(`tab:${tab}:scope`)) === 'all' ? 'all' : 'mine'; }
    catch { return 'mine'; }
}

// A tab remounts on an org switch, so this reads the new org's choice.
export function useTabScope(tab, orgId) {
    const [scope, setScope] = useState(() => readTabScope(tab, orgId));
    const pick = useCallback((v) => {
        setScope(v);
        try { localStorage.setItem(scopeKeyOf(tab, orgId), v); } catch { /* storage refused: the choice lasts this visit */ }
    }, [tab, orgId]);
    return [scope, pick];
}
