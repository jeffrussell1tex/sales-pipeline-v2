// src/hooks/useTicked.js
import { useRef } from 'react';

// The rows a tick list keeps drawn past its cut (state §0.398, guide §18b212): each ticked since the list opened, one unticked
// since too — a row that left the list as it was unticked put the next one under the pointer, and a second press unticked that.
// `ids`: what is ticked now. `restart`: the list opened again.
export function useTicked(ids) {
    const seen = useRef(null);
    if (seen.current === null) seen.current = new Set();
    for (const id of ids) seen.current.add(id);
    return { kept: seen.current, restart: () => { seen.current = new Set(); } };
}
