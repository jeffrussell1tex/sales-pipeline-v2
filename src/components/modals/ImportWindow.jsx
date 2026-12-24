import React from 'react';
import ResizeHandles from '../../hooks/ResizeHandles';
import { T } from '../../tokens.js';

// The one import window (state §0.447): CsvImportModal and LeadImportModal each drew a shell, steps and buttons of their own.
// What it is moved, sized and closed by is its caller's: their hooks, handed in.
export const priBtn = { padding:'8px 16px', background:T.ink, color:T.surface, border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans };
export const secBtn = { padding:'8px 16px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans };

/** `drag`: what useDraggable answers. `steps`: the step row's names, `at` the one on screen. `footer`: the step's buttons. */
export default function ImportWindow({ drag, size, getResizeHandleProps, title, sub, steps, at, importing, onClose, footer, children }) {
    const { overlayStyle, clickCatcherProps, containerRef, dragOffsetStyle, dragHandleProps } = drag;
    return (
        <>
        <div style={{ ...overlayStyle }} />
        <div {...clickCatcherProps} />
        <div
            ref={containerRef}
            onClick={e => e.stopPropagation()}
            style={{
                ...dragOffsetStyle,
                width: size.w,
                height: size.h,
                overflow: 'hidden',   // the body below scrolls; the shell clips, so its corners stay round (state §0.213)
                background: T.surface,
                borderRadius: '12px',
                boxShadow: '0 12px 40px rgba(0,0,0,0.18)',
                border: `1px solid ${T.border}`,
                display: 'flex',
                flexDirection: 'column',
            }}
        >
            <div {...dragHandleProps} style={{
                ...dragHandleProps.style,   // its touchAction: a finger drags the window, never the page
                padding: '16px 20px',
                background: '#1c1917',
                color: T.surface,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderRadius: '12px 12px 0 0',
                flexShrink: 0,
            }}>
                <div>
                    <h2 style={{ margin: 0, fontSize: '15px', fontWeight: '600' }}>{title}</h2>
                    {sub && <p style={{ margin: '2px 0 0', fontSize: '12px', color: T.surfaceInkFg }}>{sub}</p>}
                </div>
                <button
                    onClick={() => { if (!importing) onClose(); }} disabled={importing}
                    style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: T.surface, borderRadius: '6px', width: '28px', height: '28px', fontSize: '18px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', lineHeight: 1 }}
                >×</button>
            </div>

            <div style={{ padding: '12px 24px', borderBottom: `1px solid ${T.border}`, flexShrink: 0, overflowX: 'auto' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 0 }}>
                    {steps.map((label, idx) => {
                        const isDone = idx < at;
                        const isActive = idx === at;
                        return (
                            <React.Fragment key={label}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <div style={{
                                        width: '22px', height: '22px', borderRadius: '50%',
                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                        fontSize: '11px', fontWeight: '600', flexShrink: 0,
                                        background: isDone ? T.ok : isActive ? '#1c1917' : T.surface2,
                                        color: isDone ? T.surface : isActive ? T.surface : T.inkMuted,
                                        border: isDone || isActive ? 'none' : `1px solid ${T.border}`,
                                    }}>
                                        {isDone ? '✓' : idx + 1}
                                    </div>
                                    <span style={{
                                        fontSize: '12px',
                                        fontWeight: isActive ? '600' : '400',
                                        color: isActive ? '#1c1917' : isDone ? T.inkMid : T.inkMuted,
                                        whiteSpace: 'nowrap',
                                    }}>{label}</span>
                                </div>
                                {idx < steps.length - 1 && (
                                    <div style={{ flex: 1, height: '1px', background: T.border, margin: '0 8px', minWidth: '12px' }} />
                                )}
                            </React.Fragment>
                        );
                    })}
                </div>
            </div>

            {/* The one box that scrolls — a new one each step, so each opens at its top. */}
            <div key={steps[at]} style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '20px 24px' }}>
                {children}
            </div>

            {/* The step's buttons, and under them the lower two resize corners — never over the body's scrollbar. One step's button
                stands where the last one's did: a double-click's second press never reaches it (Preview, then Import unseen). */}
            <div onClickCapture={e => { if (e.detail > 1) e.stopPropagation(); }} style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 8, flexShrink: 0, minHeight: 52, padding: '12px 24px', borderTop: `1px solid ${T.border}`, background: T.surface }}>
                {footer}
            </div>

            <ResizeHandles getResizeHandleProps={getResizeHandleProps} />
        </div>
        </>
    );
}

/** A file's columns, picked for each field: `mapping` field key → the column's index, `confidence` how sure the match is.
 *  The middle track and its select may shrink: a select is as wide as its longest option, and pushed the row past the body.
 *  `width` — the window's: under 560 the label stands above its select, which had no room left for a word beside it. */
export function MappingRows({ width, fields, headers, firstRow, mapping, confidence, onPick }) {
    const narrow = width < 560;
    return (
        <div style={{ display: 'grid', gap: '12px' }}>
            {fields.map(field => (
                <div key={field.key} style={{
                    display: 'grid', gridTemplateColumns: narrow ? 'minmax(0, 1fr) 104px' : '180px minmax(0, 1fr) 104px', gap: narrow ? '6px 16px' : '16px', alignItems: 'center',
                    padding: '8px 0', borderBottom: `1px solid ${T.border}`
                }}>
                    <label style={{ fontWeight: '600', fontSize: '14px', color: T.ink, ...(narrow ? { gridColumn: '1 / -1' } : null) }}>
                        {field.label}{field.required ? ' *' : ''}
                    </label>
                    <select
                        value={mapping[field.key] !== undefined ? mapping[field.key] : ''}
                        onChange={e => onPick(field.key, e.target.value === '' ? undefined : parseInt(e.target.value))}
                        style={{
                            width: '100%', minWidth: 0,
                            padding: '8px', border: `1px solid ${T.border}`, borderRadius: '6px',
                            background: mapping[field.key] !== undefined ? 'rgba(58,90,122,0.08)' : T.surface,
                            fontSize: '14px', color: T.ink
                        }}
                    >
                        <option value="">— Skip this field —</option>
                        {headers.map((h, idx) => (
                            <option key={idx} value={idx}>{h} {firstRow?.[idx] ? `(e.g. "${firstRow[idx].substring(0, 30)}")` : ''}</option>
                        ))}
                    </select>
                    <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        {mapping[field.key] !== undefined && (() => {
                            const conf = confidence[field.key] ?? 1;
                            const low = conf < 0.85;
                            return (<>
                                <div style={{ width:56, height:5, background:T.surface2, border:`1px solid ${T.border}`, borderRadius:3, overflow:'hidden' }}>
                                    <div style={{ width:`${Math.round(conf*100)}%`, height:'100%', background: low ? T.warn : T.ok }}/>
                                </div>
                                <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:10.5, color: low ? T.warn : T.inkMuted }}>{Math.round(conf*100)}%</span>
                            </>);
                        })()}
                    </div>
                </div>
            ))}
        </div>
    );
}
