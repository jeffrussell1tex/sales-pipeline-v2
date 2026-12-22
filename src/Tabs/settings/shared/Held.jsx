// settings/shared/Held.jsx — a panel's page while its own save is out (state §0.411, guide §18b225).
//
// A landing clears the draft's flag, so a change made while the save was out was lost with no word. Held, nothing inside is
// pressed or typed until the answer. A React portal is outside it: a window of its own holds itself.
import React from 'react';

// React 18 writes inert only from a string: true is dropped with a warning, '' stands.
export const Held = ({ saving, style, children }) => (
    <div inert={saving ? '' : undefined} aria-busy={saving || undefined} style={style}>{children}</div>
);
