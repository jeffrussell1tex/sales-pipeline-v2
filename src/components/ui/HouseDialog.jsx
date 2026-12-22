// src/components/ui/HouseDialog.jsx — the box the app's confirm and the coaching note are drawn in, over every rail and
// window (100100, src/utils/escapeOrder.js). `onClose`: the backdrop's press; its Escape is the caller's. The rounded box
// clips and the box inside it scrolls (guide §18b103). On a phone it is a sheet at the foot of the screen.
import React from 'react';
import { T } from '../../tokens.js';

export default function HouseDialog({ onClose, isMobile, maxWidth, children }) {
    return (
        <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 100100, background: 'rgba(28,25,23,0.45)', display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', fontFamily: T.sans }}>
            <div role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}
                style={{ width: '100%', maxWidth: isMobile ? '100%' : maxWidth, maxHeight: '90vh', boxSizing: 'border-box', overflow: 'hidden', display: 'flex', flexDirection: 'column',
                    background: T.surface, border: `1px solid ${T.border}`, borderRadius: isMobile ? '16px 16px 0 0' : 16, boxShadow: '0 24px 64px rgba(28,25,23,0.16)' }}>
                <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0, padding: isMobile ? '1.25rem' : '2rem' }}>{children}</div>
            </div>
        </div>
    );
}
