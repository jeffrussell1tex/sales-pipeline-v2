import React from 'react';
import { T } from '../../tokens.js';
import { viewingWords } from '../../utils/viewingSlice.js';

// The Viewing slice's banner (state §0.354; src/utils/viewingSlice.js): every screen the slice narrows — the Pipeline
// board and the Tasks tab — says whose records it shows, by the rep's current name, with a Clear. Drawn only while a
// slice is set. `note`: what is not known yet (the team not read — the Tasks tab does not wait for it).
export default function ViewingBanner({ what, name, note, onClear }) {
    return (
        <div style={{
            display: 'flex', alignItems: 'center', gap: 10,
            padding: '6px 14px', marginBottom: 8,
            background: 'rgba(58,90,122,0.08)',
            border: `1px solid ${T.info}30`,
            borderRadius: T.rMd,
            fontSize: 12, fontFamily: T.sans,
        }}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={T.info} strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                <circle cx="12" cy="12" r="3"/>
            </svg>
            <span style={{ color: T.info, fontWeight: 600 }}>{viewingWords(what, name)}</span>
            {note && <span role="status" style={{ color: T.inkMuted }}>{note}</span>}
            <button
                onClick={onClear}
                style={{ marginLeft: 'auto', fontSize: 11, color: T.info, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans, opacity: 0.7 }}
            >
                Clear ✕
            </button>
        </div>
    );
}
