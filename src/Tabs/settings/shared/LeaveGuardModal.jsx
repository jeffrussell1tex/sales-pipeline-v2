// settings/shared/LeaveGuardModal.jsx — "Unsaved changes", asked before leaving a
// Settings panel (AdminView) or a page with unsaved edits (App: Settings, and the
// Sales Manager's incentives). One dialog for both (state §0.170): App kept its
// own, which nothing ever opened — leaving Settings by the top nav dropped an
// unsaved edit without a word.
//
// Escape is Stay, as its backdrop is (state §0.186) — never while a save is out — and
// it is the guard's alone while it is open: it takes the Escape before anything under
// it, and passes it on only to the app's dialogs above it (escapeBlocked).
//
// A save refused because another landed first has taken the latest (state §0.226 —
// J-B11, JB3-2): `failed` is 'stale', or 'stale-partial' when an earlier part of the
// same save landed (JB3-5). The dialog says so; with nothing left to save it drops
// "Save them, or discard" — there is nothing to discard — and its last button only
// continues. Save stays offered while something is still unsaved (canSave).
// Since §0.407 any failed save that leaves nothing to save reads so (a pick put back; one found landed), and 'partial' is
// a save of which a part landed.
// Since §0.411 (guide §18b225) `unsaved` is whether the page still holds work — a change, or text typed and not added — and
// "Your changes were saved" is said only when it does not. 'typed-left' is a save that landed beside such text; 'deleted' and
// 'delete-unknown' are a record's Delete; `unproven` is text whose last save may have landed.
//
// Module scope — a component defined inside its parent would be a new type on
// every render and remount mid-save.
import React from 'react';
import { createPortal } from 'react-dom';
import { T } from './tokens.js';
import { LEAVE_STALE, LEAVE_STALE_PART } from '../../../utils/settingsRevs.js';
import { LEAVE_SAVING, LEAVE_SENDING, LEAVE_TYPED, LEAVE_TYPED_LEFT, LEAVE_UNKNOWN } from './leaveGuard.js';
import { useApp } from '../../../AppContext';
import { useEscapeLayer } from '../../../hooks/useEscapeLayer';
import { useLocalLayer } from '../../../hooks/useLocalLayer';

export function LeaveGuardModal({ saving, canSave, unsaved = canSave, sending = false, unproven = false, failed: ended, onStay, onSave, onDiscard, inTab = false,
    message = 'This panel has changes that have not been saved. Save them, or discard and continue.' }) {
    const app = useApp();
    useEscapeLayer(!inTab, () => { if (!saving) onStay(); }, app && app.escapeBlocked ? app.escapeBlocked('leaveGuard') : false);
    // Settings' own guard (AdminView, `inTab`) is portaled to the page and stands at the leave guard's place, 99999, over
    // every rail and window (state §0.232; Jeff, 4 Nov: "Move it above") — drawn in the tab it sat under them, and a rail
    // opened over it drew above it while the guard still took the next Escape. Escape is Stay, never while a save is out.
    useLocalLayer(inTab, { onClose: onStay, busy: saving, place: 'leaveGuard' });
    const failed = ['typed-left', 'landed', 'deleted'].includes(ended) ? null : ended;   // these three landed
    const stale = failed === 'stale' || failed === 'stale-partial';
    const typed = unsaved && !canSave && !saving;   // held by no Save: what was typed is added or saved on the page, or dropped
    const nothing = !unsaved && !canSave && !saving;   // nothing left to save, so nothing to discard: put back, found landed, or saved while this stood open
    const drops = !nothing && !(typed && sending);   // what is on its way is not stopped by leaving
    const node = (
    <div style={{ position:'fixed', inset:0, zIndex:99999, display:'flex', alignItems:'center', justifyContent:'center',
        background:'rgba(42,38,34,0.55)' }} onClick={saving ? undefined : onStay}>
        <div onClick={e => e.stopPropagation()}
            style={{ background:T.surface, borderRadius:8, boxShadow:'0 24px 64px rgba(42,38,34,0.22)',
                width:420, maxWidth:'92vw', padding:'26px 30px', fontFamily:T.sans }}>
            <div style={{ fontSize:17, fontWeight:700, color:T.ink, marginBottom:8 }}>{nothing && !failed ? (ended === 'deleted' ? 'The delete went through, and nothing is left unsaved' : 'Your changes were saved') : 'Unsaved changes'}</div>
            {failed && (
                <div style={{ fontSize:12.5, fontWeight:600, color:T.danger, marginBottom:10, fontFamily:T.sans }}>
                    {failed === 'stale-partial' ? LEAVE_STALE_PART
                        : stale ? LEAVE_STALE
                        // A save whose answer proves nothing may have landed (state §0.264, the unknown-save rule).
                        : failed === 'partial' ? 'Part of the save went through — the page behind this dialog shows what may not have.'
                        : failed === 'unknown' ? 'The save may have gone through — the page behind this dialog says what to do.'
                        : failed === 'delete-unknown' ? 'The delete may have gone through — the page behind this dialog says what to do.'
                        : failed === 'delete-refused' ? 'The delete did not go through — the page behind this dialog shows why.'
                        : 'The save did not go through — the page behind this dialog shows why.'}
                    {canSave && !stale && (failed === 'partial' ? ' What is not saved is still here.' : ' Your changes are still here.')}
                </div>
            )}
            {!nothing && (
                <div style={{ fontSize:13.5, color:T.inkMid, lineHeight:1.55, marginBottom:22 }}>
                    {!typed ? (failed === 'unknown' ? LEAVE_UNKNOWN : message) : sending ? (sending === 'saving' ? LEAVE_SAVING : LEAVE_SENDING) : ended === 'typed-left' ? LEAVE_TYPED_LEFT : failed === 'unknown' || unproven ? LEAVE_UNKNOWN : LEAVE_TYPED}
                </div>
            )}
            <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                {canSave && (
                    <button onClick={onSave} disabled={saving}
                        style={{ padding:'10px 16px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:4,
                            fontSize:13.5, fontWeight:600, cursor:saving?'default':'pointer', textAlign:'left',
                            opacity:saving?0.6:1, fontFamily:T.sans }}>
                        {saving ? 'Saving…' : 'Save changes and continue'}
                    </button>
                )}
                <button onClick={onStay} disabled={saving}
                    style={{ padding:'10px 16px', background:canSave?'transparent':T.ink,
                        color:canSave?T.inkMid:'#fbf8f3', border:canSave?`1px solid ${T.borderStrong}`:'none',
                        borderRadius:4, fontSize:13.5, fontWeight:600, cursor:saving?'default':'pointer',
                        textAlign:'left', fontFamily:T.sans }}>
                    Stay here
                </button>
                <button onClick={onDiscard} disabled={saving}
                    style={{ padding:'10px 16px', background:'transparent', color:drops ? T.danger : T.inkMid,
                        border:`1px solid ${drops ? T.border : T.borderStrong}`, borderRadius:4, fontSize:13.5, fontWeight:500,
                        cursor:saving?'default':'pointer', textAlign:'left', fontFamily:T.sans }}>
                    {!drops ? 'Continue' : typed ? 'Discard and continue' : 'Discard changes and continue'}
                </button>
            </div>
        </div>
    </div>
    );
    return inTab ? createPortal(node, document.body) : node;
}
