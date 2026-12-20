import React, { useState, useRef } from 'react';
import { useApp } from '../../AppContext';
import { useDraggable, useResizable } from '../../hooks/useDraggable';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import ResizeHandles from '../../hooks/ResizeHandles';
import { T } from '../../tokens.js';
import { DEFAULT_LOST_REASONS } from '../../utils/closeReasons.js';

// Warm stone / ink design tokens

// `reasons`: the org's lost reasons, the app's own eight while it has none (state §0.372; utils/closeReasons.js).
export default function LostReasonModal({ oppName, onSave, onSkip, onCancel, reasons = DEFAULT_LOST_REASONS }) {
    const [category, setCategory] = useState('');
    const [notes, setNotes] = useState('');
    const { dragHandleProps, dragOffsetStyle, overlayStyle, clickCatcherProps, containerRef, onTop } = useDraggable();
    const { size, getResizeHandleProps } = useResizable(480, 460, 380, 340);

    // A refused save is shown HERE, and the choice kept (state §0.193). onSave and onSkip
    // answer { ok: true } once stored — completeLostSave has closed the dialog — or
    // { ok: false, error }. The refusal went to the deal window, which had closed when
    // this opened: the dialog sat there with no word (prod, 9 Oct).
    const [refusal, setRefusal] = useState('');
    const [busy, setBusy] = useState(false);
    const inFlight = useRef(false);   // synchronous: two clicks, or an Escape, in one tick send one save
    const send = async (save) => {
        if (inFlight.current) return;
        inFlight.current = true; setBusy(true); setRefusal('');
        let r;
        try { r = await save(); } catch { r = { ok: false, error: 'The change was not saved. Try again.' }; }
        if (r && !r.ok) { inFlight.current = false; setRefusal(r.error); setBusy(false); }
    };
    const skip = () => send(() => onSkip());
    // × and Escape: the safe exit was Skip — the deal becomes Closed Lost with no reason.
    // After a refusal Skip would be refused the same way, so they close without saving
    // and the deal keeps its stage (Jeff, 9 Oct: "Close without saving").
    const leave = () => { if (inFlight.current) return; if (refusal) onCancel(); else skip(); };

    // Escape while no layer above the draggable windows is open, as the import windows'
    // Escape (state §0.189). On window it ran after App's own handler whenever App's was
    // added first, and took the Escape whatever was open above it.
    const { escapeBlocked } = useApp();
    // Held, too, while another window is drawn over this one (state §0.252; guide §18b80 rule 5) — read at key time.
    useEscapeLayer(true, leave, () => escapeBlocked('draggable') || !onTop());

    return (
        <>
        <div style={{ ...overlayStyle }} />
        <div {...clickCatcherProps} />
        <div ref={containerRef}
            style={{ ...dragOffsetStyle, background: T.surface, borderRadius: T.r, width: size.w, height: size.h,
                display: 'flex', flexDirection: 'column', overflow: 'hidden',
                border: `1px solid ${T.borderStrong}`, boxShadow: '0 24px 64px rgba(42,38,34,0.28)', fontFamily: T.sans }}
            onClick={e => e.stopPropagation()}>

            {/* Header (drag handle) */}
            <div {...dragHandleProps}
                style={{ ...dragHandleProps.style, background: T.ink, padding: '14px 16px',
                    display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                <div style={{ width: 34, height: 34, borderRadius: '50%', background: 'rgba(255,255,255,0.12)',
                    display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.125rem', flexShrink: 0 }}>😞</div>
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: 15, color: '#f5f1eb' }}>Opportunity Closed Lost</div>
                    <div style={{ fontSize: 11.5, color: '#a8a196', marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{oppName || 'This opportunity'}</div>
                </div>
                <button type="button" onClick={leave} aria-label="Close"
                    style={{ background: 'none', border: 'none', color: '#a8a196', fontSize: 20, lineHeight: 1, cursor: 'pointer', padding: '2px 4px', flexShrink: 0, fontFamily: T.sans }}>×</button>
            </div>

            {/* Scrollable body — guarantees the action row is always reachable */}
            <div style={{ padding: '16px 18px', overflowY: 'auto', flex: 1, minHeight: 0 }}>
                <p style={{ fontSize: 12.5, color: T.inkMid, lineHeight: 1.5, margin: '0 0 16px', fontFamily: T.serif }}>
                    Recording why deals are lost helps your team coach and improve. It only takes 30 seconds.
                </p>
                <div style={{ marginBottom: 16 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 8 }}>Loss Category*</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                        {reasons.map(cat => {
                            const on = category === cat;
                            return (
                                <button key={cat} type="button" onClick={() => setCategory(cat)} style={{
                                    padding: '8px 11px', borderRadius: T.r, fontFamily: T.sans, cursor: 'pointer', textAlign: 'left', overflowWrap: 'anywhere', transition: 'all 0.12s',
                                    border: `1px solid ${on ? T.danger : T.border}`,
                                    background: on ? 'rgba(156,58,46,0.08)' : T.surface2,
                                    color: on ? T.danger : T.inkMid,
                                    fontSize: 12, fontWeight: on ? 700 : 500 }}>{cat}</button>
                            );
                        })}
                    </div>
                </div>
                <div>
                    <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 7 }}>
                        Additional Notes <span style={{ fontWeight: 400, textTransform: 'none', letterSpacing: 0 }}>(optional)</span>
                    </div>
                    <textarea
                        value={notes} onChange={e => setNotes(e.target.value)}
                        placeholder="What specifically happened? What could we have done differently?"
                        rows={3}
                        style={{ width: '100%', padding: '9px 11px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontFamily: T.sans, resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5, background: T.surface, color: T.ink }}
                        onFocus={e => e.target.style.borderColor = T.danger}
                        onBlur={e => e.target.style.borderColor = T.border}
                    />
                </div>
            </div>

            {/* A refused save, and the way out — the deal keeps its stage */}
            {refusal && (
                <div role="alert" style={{ flexShrink: 0, margin: '0 18px 12px', padding: '10px 12px', background: 'rgba(156,58,46,0.10)', border: '1px solid rgba(156,58,46,0.25)', borderRadius: T.r, fontSize: 12.5, lineHeight: 1.5, color: T.danger, fontFamily: T.sans }}>
                    <div>{refusal}</div>
                    <button type="button" onClick={onCancel}
                        style={{ marginTop: 8, padding: '6px 12px', background: T.surface, color: T.inkMid, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: T.sans }}>
                        Close without saving
                    </button>
                </div>
            )}

            {/* Footer actions — pinned, never clipped */}
            <div style={{ display: 'flex', gap: 10, padding: '12px 18px', borderTop: `1px solid ${T.border}`, background: T.surface, flexShrink: 0 }}>
                <button type="button" onClick={() => send(() => onSave(category, notes.trim()))} disabled={!category || busy}
                    style={{ flex: 1, padding: '10px 16px', border: 'none', borderRadius: T.r, fontWeight: 700, fontSize: 13, fontFamily: T.sans,
                        transition: 'all 0.12s', cursor: category && !busy ? 'pointer' : 'not-allowed',
                        background: category && !busy ? T.danger : T.bg,
                        color: category && !busy ? '#fef4e6' : T.inkMuted }}>
                    {busy ? 'Saving…' : 'Save Loss Reason'}
                </button>
                <button type="button" onClick={skip} disabled={busy}
                    style={{ padding: '10px 16px', background: T.surface, color: T.inkMid, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontWeight: 600, fontSize: 13, cursor: 'pointer', fontFamily: T.sans }}>
                    Skip
                </button>
            </div>

            <ResizeHandles getResizeHandleProps={getResizeHandleProps} />
        </div>
        </>
    );
}
