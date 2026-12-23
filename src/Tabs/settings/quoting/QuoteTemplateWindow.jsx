// settings/quoting/QuoteTemplateWindow.jsx — a quote template's name, description, audience and lines (state §0.442, guide §18b255).
//
// It edits the panel's draft: Done hands the template back, and the panel's Save sends it. A line is a product of the price
// book, a quantity and a discount. The price is the book's, drawn as text and never stored: a quote started from the template
// takes the book's price on that day.
import React, { useEffect, useState } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useListKeys } from '../../../hooks/useListKeys';
import { matchSearch } from '../../../utils/searchMatch.js';
import { templateLineView, templateLinesStored, templatesRefused, VISIBLE_TO } from '../../../utils/quoteTemplates.js';
import { fmtMoney } from '../../../utils/invoices.js';
import { T } from '../shared/tokens.js';

export const GONE_PRODUCT = 'A product no longer in the price book';
const label = { display:'block', fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:5, fontFamily:T.sans };
const field = { width:'100%', padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', boxSizing:'border-box', background:T.surface };
const COLUMNS = 'minmax(0,1fr) 130px 84px 84px 28px';

/** Who a template is offered to. One saved for "My team only", which no template can hold, is drawn as itself and offered to Admins and Managers. */
export const VisibleToSelect = ({ value, onChange, ariaLabel }) => {
    const v = value || VISIBLE_TO[0];
    return (
        <select value={v} aria-label={ariaLabel} onChange={e => onChange(e.target.value)} style={{ ...field, cursor:'pointer' }}>
            {!VISIBLE_TO.includes(v) && <option value={v} disabled>{v} (Admins and Managers see it)</option>}
            {VISIBLE_TO.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
    );
};

const bookPriceWords = (p) => (!p ? '' : p.customPrice === true || !Number(p.listPrice || p.price) ? 'Priced on the quote' : fmtMoney(Number(p.listPrice || p.price)));

// The products of the price book not on the template yet: every one while nothing is typed, each cut counted.
const ProductSearch = ({ products, onPick }) => {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const { shown, more } = matchSearch(products, query, { text: p => p.name, also: p => [p.sku, p.category] });
    const drawn = open && shown.length > 0;
    const keys = useListKeys({ open: drawn, query, onOpen: () => setOpen(true), onClose: () => setOpen(false), host: 'tabLayer' });
    return (
        <div>
            <input value={query} placeholder="Add a product from the price book…" aria-label="Add a product"
                onChange={e => { setQuery(e.target.value); setOpen(true); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)}
                onKeyDown={keys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!keys.listId} aria-controls={keys.listId} aria-activedescendant={keys.activeId} style={field}/>
            {drawn && (
                <div style={{ marginTop:4, maxHeight:200, overflowY:'auto', background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r }} {...keys.list}>
                    {shown.map(p => (
                        // The press keeps the field's focus, so the list stays open for the next product.
                        <div key={p.id} onMouseDown={e => e.preventDefault()} onClick={() => { onPick(p); setQuery(''); }}
                            style={{ display:'flex', justifyContent:'space-between', gap:12, padding:'7px 10px', fontSize:13, cursor:'pointer', borderBottom:`1px solid ${T.border}`, fontFamily:T.sans }} {...keys.row(p.id)}>
                            <span>{p.name}</span><span style={{ color:T.inkMuted, flexShrink:0 }}>{bookPriceWords(p)}</span>
                        </div>
                    ))}
                    {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position:'sticky', bottom:0, background:T.surface, padding:'6px 10px', fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{more} more — keep typing</div>}
                </div>
            )}
            {open && !shown.length && <div role="status" style={{ marginTop:4, fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>{products.length ? 'No other product of the price book matches.' : 'Every product of the price book is on this template, or the price book is empty.'}</div>}
        </div>
    );
};

const formOf = (t) => ({
    name: t.name || '', desc: t.desc || '', visibleTo: t.visibleTo || VISIBLE_TO[0],
    lines: templateLineView(t).map(l => ({ productId: l.productId, quantity: String(l.quantity), discountPct: String(l.discountPct) })),
});

/**
 * `stored`: the org's templates as saved, whose own figures are never asked again. `unread`: why the price book is not known
 * yet, '' once it was read. `onTyped(true)` while it holds something not handed back, for the leave guards.
 */
export const QuoteTemplateWindow = ({ template, stored, products, unread = '', onClose, onDone, onTyped }) => {
    const [opened] = useState(() => formOf(template));
    const [form, setForm] = useState(opened);
    const [error, setError] = useState('');
    const dirty = JSON.stringify(form) !== JSON.stringify(opened);
    const requestClose = useLocalLayer(true, { onClose, dirty });
    useEffect(() => { onTyped?.(dirty); return () => onTyped?.(false); }, [dirty]);

    const byId = new Map((products || []).map(p => [p.id, p]));
    const held = new Set(form.lines.map(l => l.productId));
    const offered = (products || []).filter(p => p.active !== false && !held.has(p.id));
    const set = (patch) => { setForm(f => ({ ...f, ...patch })); setError(''); };
    const setLine = (id, patch) => { setForm(f => ({ ...f, lines: f.lines.map(l => (l.productId === id ? { ...l, ...patch } : l)) })); setError(''); };

    const done = () => {
        if (!form.name.trim()) { setError('Give the template a name.'); return; }
        // A line as it opened is handed back as it is stored, so an untouched template is no change.
        const linesTouched = JSON.stringify(form.lines) !== JSON.stringify(opened.lines);
        const next = { ...template, name: form.name.trim(), desc: form.desc.trim(), visibleTo: form.visibleTo, ...(linesTouched ? templateLinesStored(form.lines) : {}) };
        const refused = templatesRefused([next], stored);
        if (refused) { setError(refused); return; }
        onDone(dirty ? next : template);
    };

    return (
        <div style={{ position:'fixed', inset:0, background:'rgba(20,16,12,0.45)', zIndex:600, display:'flex', alignItems:'center', justifyContent:'center' }} onClick={requestClose}>
            <div role="dialog" aria-label="Edit quote template" onClick={e => e.stopPropagation()}
                style={{ background:T.surface, borderRadius:12, width:760, maxWidth:'calc(100vw - 32px)', maxHeight:'92vh', display:'flex', flexDirection:'column', overflow:'hidden', boxShadow:'0 24px 64px rgba(20,16,12,0.28)', fontFamily:T.sans }}>
                <div style={{ padding:'18px 24px 14px', borderBottom:`1px solid ${T.border}`, flexShrink:0, display:'flex', alignItems:'flex-start', justifyContent:'space-between' }}>
                    <div>
                        <div style={{ fontSize:18, fontWeight:700, color:T.ink, fontFamily:T.serif, fontStyle:'italic' }}>Edit quote template</div>
                        <div style={{ fontSize:12.5, color:T.inkMuted, marginTop:3 }}>A quote started from it opens with these products, at the price book's prices that day.</div>
                    </div>
                    <button onClick={requestClose} aria-label="Close" style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:20, lineHeight:1, padding:'2px 6px', fontFamily:T.sans }}>×</button>
                </div>
                <div style={{ flex:1, minHeight:0, overflowY:'auto', padding:'16px 24px' }}>
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 200px', gap:14, marginBottom:14 }}>
                        <div><label htmlFor="qt-name" style={label}>Name</label><input id="qt-name" value={form.name} onChange={e => set({ name: e.target.value })} style={field}/></div>
                        <div><span style={label}>Visible to</span><VisibleToSelect value={form.visibleTo} onChange={v => set({ visibleTo: v })} ariaLabel="Visible to"/></div>
                    </div>
                    <div style={{ marginBottom:18 }}>
                        <label htmlFor="qt-desc" style={label}>Description</label>
                        <textarea id="qt-desc" value={form.desc} rows={2} placeholder="What it is for — a rep reads this when picking one" onChange={e => set({ desc: e.target.value })} style={{ ...field, resize:'vertical' }}/>
                    </div>
                    <div style={{ ...label, marginBottom:8 }}>Products</div>
                    {unread ? <div role="status" style={{ fontSize:12.5, color:T.inkMuted }}>{unread}</div> : (
                        <>
                            {form.lines.length > 0 && (
                                <div style={{ display:'grid', gridTemplateColumns:COLUMNS, gap:10, padding:'0 0 6px', borderBottom:`1px solid ${T.border}`, fontSize:10.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.5, textTransform:'uppercase' }}>
                                    <span>Product</span><span>Price book</span><span>Qty</span><span>Disc %</span><span/>
                                </div>
                            )}
                            {form.lines.map((l) => {
                                const p = byId.get(l.productId), name = p ? p.name : GONE_PRODUCT, off = !p || p.active === false;
                                return (
                                    <div key={l.productId} style={{ display:'grid', gridTemplateColumns:COLUMNS, gap:10, alignItems:'center', padding:'8px 0', borderBottom:`1px solid ${T.border}` }}>
                                        <div style={{ fontSize:13, color: off ? T.inkMuted : T.ink, minWidth:0 }}>
                                            {name}
                                            {off && <div style={{ fontSize:11, color:T.warn }}>{p ? 'Inactive in the price book — left off new quotes' : 'Left off new quotes'}</div>}
                                        </div>
                                        <span style={{ fontSize:12.5, color:T.inkMid }}>{bookPriceWords(p)}</span>
                                        <input value={l.quantity} inputMode="decimal" aria-label={`Quantity of ${name}`} onChange={e => setLine(l.productId, { quantity: e.target.value })} style={field}/>
                                        <input value={l.discountPct} inputMode="decimal" aria-label={`Discount % on ${name}`} onChange={e => setLine(l.productId, { discountPct: e.target.value })} style={field}/>
                                        <button onClick={() => set({ lines: form.lines.filter(x => x.productId !== l.productId) })} aria-label={`Remove ${name}`} title="Remove"
                                            style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:16, lineHeight:1, padding:4 }}>×</button>
                                    </div>
                                );
                            })}
                            {!form.lines.length && <div style={{ fontSize:12.5, color:T.inkMuted, marginBottom:10 }}>No products yet. A template with none cannot start a quote, so reps are not offered it.</div>}
                            <div style={{ marginTop:12 }}><ProductSearch products={offered} onPick={p => set({ lines: [...form.lines, { productId: p.id, quantity: '1', discountPct: '0' }] })}/></div>
                        </>
                    )}
                </div>
                <div style={{ borderTop:`1px solid ${T.border}`, padding:'12px 24px', flexShrink:0, background:T.bg, display:'flex', alignItems:'center', justifyContent:'space-between', gap:12 }}>
                    {error ? <span role="alert" style={{ fontSize:12.5, color:T.danger }}>{error}</span>
                        : <span style={{ fontSize:11.5, color:T.inkMuted }}>Kept once you save the page.</span>}
                    <div style={{ display:'flex', gap:8, flexShrink:0 }}>
                        <button onClick={requestClose} style={{ padding:'8px 20px', background:T.surface, color:T.inkMid, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                        <button onClick={done} style={{ padding:'8px 20px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:T.sans }}>Done</button>
                    </div>
                </div>
            </div>
        </div>
    );
};
