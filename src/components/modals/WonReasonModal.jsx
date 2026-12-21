import React, { useState, useRef, useEffect } from 'react';
import { useApp } from '../../AppContext';
import { useDraggable, useResizable } from '../../hooks/useDraggable';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import ResizeHandles from '../../hooks/ResizeHandles';
import { T } from '../../tokens.js';

// Why a deal was won, asked as it is closed (state §0.386; guide §18b200; Jeff, 21 Dec: "Yes, ask for a reason",
// "Cancel puts it back", "These eight", "Reason only", "Ask and offer SPIFF"). It saves nothing of its own: it answers the
// one who asked — the deal window's save, or the board's drop — with the reason picked, '' for Skip, or null for Cancel, and
// that one sends the move with it, in its own request, as before.
//
// `reasons`: the org's won reasons, the app's own eight while it has none (utils/closeReasons.js wonReasonsOf).
// `onAnswer`: called once — Save with the pick, Skip with '', Cancel, × and Escape with null. A dialog gone unanswered (an org
// switch resets it) is answered null by App (askWonReason): the deal stays as it was.
export default function WonReasonModal({ oppName, reasons, onAnswer }) {
    const [picked, setPicked] = useState('');
    const { dragHandleProps, dragOffsetStyle, overlayStyle, clickCatcherProps, containerRef, onTop } = useDraggable();
    const { size, getResizeHandleProps } = useResizable(480, 420, 380, 320);

    // The keys are the dialog's while it asks: the window under it keeps no focus to type into or press Enter on. Taken once
    // the dialog is placed — drawn hidden until then (useDraggable), it can take no focus (seen in the browser, 21 Dec).
    const placed = dragOffsetStyle.visibility !== 'hidden';
    useEffect(() => { if (placed) containerRef.current?.focus?.(); }, [placed, containerRef]);

    const answered = useRef(false);
    const answer = (reason) => {
        if (answered.current) return;   // two clicks, or an Escape, in one tick answer once
        answered.current = true;
        onAnswer(reason);
    };

    const cancel = () => answer(null);

    // Escape is Cancel, while no layer above the draggable windows is open and no other window is drawn over this one — read
    // at key time (guide §18b127 rule 4), as the lost dialog's.
    const { escapeBlocked } = useApp();
    useEscapeLayer(true, cancel, () => escapeBlocked('draggable') || !onTop());

    return (
        <>
        <div style={{ ...overlayStyle }} />
        <div {...clickCatcherProps} />
        <div ref={containerRef} tabIndex={-1} role="dialog" aria-label="Why was this deal won?"
            style={{ ...dragOffsetStyle, outline: 'none', background: T.surface, borderRadius: T.r, width: size.w, height: size.h,
                display: 'flex', flexDirection: 'column', overflow: 'hidden',
                border: `1px solid ${T.borderStrong}`, boxShadow: '0 24px 64px rgba(42,38,34,0.28)', fontFamily: T.sans }}
            onClick={e => e.stopPropagation()}>

            {/* Header (drag handle) */}
            <div {...dragHandleProps}
                style={{ ...dragHandleProps.style, background: T.ink, padding: '14px 16px',
                    display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(255,255,255,0.12)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.125rem', flexShrink: 0 }}>🏆</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#f5f1eb' }}>Opportunity Closed Won</div>
                    <div style={{ fontSize: 11.5, color: '#a8a196', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{oppName || 'This opportunity'}</div>
                </div>
                <button type="button" onClick={cancel} aria-label="Close"
                    style={{ background: 'none', border: 'none', color: '#a8a196', fontSize: 20, lineHeight: 1, cursor: 'pointer', padding: '2px 4px', flexShrink: 0, fontFamily: T.sans }}>×</button>
            </div>

            {/* Scrollable body — the action row is always reachable */}
            <div style={{ padding: '16px 18px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
                <p style={{ fontSize: 12.5, color: T.inkMid, lineHeight: 1.5, margin: '0 0 16px', fontFamily: T.serif }}>
                    Recording why deals are won shows your team what to repeat. Cancel leaves the deal where it was.
                </p>
                <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Reason Won*</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                    {reasons.map(reason => {
                        const on = picked === reason;
                        return (
                            <button key={reason} type="button" onClick={() => setPicked(reason)} aria-pressed={on} style={{
                                padding: '8px 11px', borderRadius: T.r, fontFamily: T.sans, cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere', transition: 'all 0.12s',
                                border: `1px solid ${on ? T.ink : T.border}`,
                                background: on ? 'rgba(42,38,34,0.08)' : T.surface2,
                                color: on ? T.ink : T.inkMid,
                                fontSize: 12, fontWeight: on ? 700 : 500 }}>{reason}</button>
                        );
                    })}
                </div>
            </div>

            {/* Footer actions — pinned, never clipped */}
            <div style={{ display: 'flex', gap: 10, padding: '12px 18px', borderTop: `1px solid ${T.border}`, background: T.surface, flexShrink: 0 }}>
                <button type="button" onClick={() => answer(picked)} disabled={!picked}
                    style={{ flex: 1, padding: '10px 16px', border: 'none', borderRadius: T.r, fontWeight: 700, fontSize: 13, fontFamily: T.sans,
                        transition: 'all 0.12s', cursor: picked ? 'pointer' : 'not-allowed',
                        background: picked ? T.ink : T.bg,
                        color: picked ? '#f5f1eb' : T.inkMuted }}>
                    Save Win Reason
                </button>
                <button type="button" onClick={() => answer('')}
                    style={{ padding: '10px 16px', background: T.surface, color: T.inkMid, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: T.sans }}>
                    Skip
                </button>
                <button type="button" onClick={cancel}
                    style={{ padding: '10px 16px', background: T.surface, color: T.inkMid, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: T.sans }}>
                    Cancel
                </button>
            </div>

            <ResizeHandles getResizeHandleProps={getResizeHandleProps} />
        </div>
        </>
    );
}
