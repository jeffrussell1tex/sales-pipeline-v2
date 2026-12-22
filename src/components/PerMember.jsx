// src/components/PerMember.jsx
// One App per signed-in member (state §0.400): another member signing in in the same page starts from nothing — no list, profile,
// role, open window or note of the last one's. An org switch is App's own (guide §18b67).
import React, { useState } from 'react';
import { useAuth } from '@clerk/clerk-react';

// The turn moves only when a member follows ANOTHER member: a first sign-in, a sign-out and the same member's return keep the App
// on screen (it reads a message's link as it mounts).
export const memberSeen = (held, userId) =>
    (!userId || held.id === userId ? held : { id: userId, turn: held.id ? held.turn + 1 : held.turn });

export function OnePerMember({ userId, children }) {
    const [held, setHeld] = useState({ id: null, turn: 0 });
    const now = memberSeen(held, userId);
    if (now !== held) setHeld(now);   // set while drawing: React draws again before any child
    return React.cloneElement(children, { key: now.turn });
}

export default function PerMember({ children }) {
    const { userId } = useAuth();   // none while signed out or pending, as App's own isSignedIn
    return <OnePerMember userId={userId || null}>{children}</OnePerMember>;
}
