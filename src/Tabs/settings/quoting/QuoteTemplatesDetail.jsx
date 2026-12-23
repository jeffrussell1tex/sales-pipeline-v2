// settings/quoting/QuoteTemplatesDetail.jsx — Settings → Quote templates & branding.
//
// Since §0.442 (guide §18b255) a template holds the lines a quote starts with (QuoteTemplateWindow.jsx; the rules in
// src/utils/quoteTemplates.js): "Visible to" and Default decide what the Quotes tab's picker offers. Nothing here is invented:
// an org that saved none sees none, and a Save sends only the settings changed. What no quote reads yet says so (KEPT).
import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../../AppContext';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { T } from '../shared/tokens.js';
import { heldWords } from '../../../utils/heldWords.js';
import { putSettings, settingsSaid, keptAfterCancel } from '../shared/saveSettings.js';
import { CSectionCard } from '../shared/form.jsx';
import { CategoryDetailChrome } from '../shared/CategoryDetailChrome.jsx';
import { plural } from '../../../utils/plural.js';
import { ATToggle } from './shared.jsx';
import { EditBrandModal, BRAND_PRESET } from './EditBrandModal.jsx';
import { QuoteTemplateWindow, VisibleToSelect, GONE_PRODUCT } from './QuoteTemplateWindow.jsx';
import { useOrganization } from '@clerk/clerk-react';
import { orgIdentityOf, profileOfSettings, brandLook } from '../../../utils/orgIdentity.js';
import { ownTemplates, copyOf, defaultTemplateId, templateLineView, templateLineItems, templatesRefused, VISIBLE_TO } from '../../../utils/quoteTemplates.js';
import { PAYMENT_TERMS, termsOf, QUOTE_TERMS_FALLBACK, INVOICE_TERMS_FALLBACK } from '../../../utils/paymentTerms.js';
import { unreadWords } from '../../../utils/listLoads.js';
import { rosterById } from '../../../utils/recordOwner.js';
import { fmtMoney } from '../../../utils/invoices.js';
// The org's default tax rate (state §0.241, R3): kept in quoteDefaults, read through the one clamped reader, typed by
// the rule the quote builder uses.
import { defaultTaxRateOf, quoteTotals } from '../../../utils/quoteTotals.js';
import { taxRateFromInput, taxRateInputOf } from '../../../utils/quoteMoneyRows.js';

// What is stored and read by no quote says so where it is set (guide §18b227 rule 2).
const KEPT = 'Kept for reference — not used on quotes yet.';
const KeptNote = ({ style }) => <div style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans, lineHeight:1.5, ...style }}>{KEPT}</div>;

const QT_BRANDING = {
    primary: '#6b2a22', ink: '#1a1612', paper: '#fbf8f3', accent: '#b87333',
    serifFamily: 'Georgia, serif', sansFamily: 'system-ui, sans-serif',
    logoMark: '◐',
};

// What a thumbnail draws of a template: its first three lines as a quote would open with them, how many more, and the total —
// none while a line is priced on the quote. Null where it has no line in the price book: the drawing is then an example.
const SHOWN_LINES = 3;
const thumbLines = (t, products) => {
    const items = templateLineItems(t, products);
    if (!items.length) return null;
    const totals = quoteTotals({ lineItems: items }), open = items.some(li => !Number(li.listPrice));
    return { rows: totals.lines.slice(0, SHOWN_LINES).map((l, i) => [l.productName, String(l.pricedQty), Number(items[i].listPrice) ? fmtMoney(l.lineTotal) : '—']),
        more: Math.max(0, items.length - SHOWN_LINES), total: open ? '—' : fmtMoney(totals.totalValue) };
};
const EXAMPLE_LINES = { rows: [['Core subscription','50','$36,000'],['Pipeline','50','$12,000'],['Support','1','$4,800']], more: 0, total: '$52,800' };

// Mini quote doc preview — scaled-down representation. `orgName` is the org's own (src/utils/orgIdentity.js) — the
// thumbnail printed the app's name for every org until §0.234.
const MiniQuoteDoc = ({ scale = 1, orgName = '', lines = null }) => {
    const { rows, more, total } = lines || EXAMPLE_LINES;
    const w = Math.round(360 * scale);
    const h = Math.round(480 * scale);
    const s = scale;
    return (
        <div style={{ width:w, height:h, background:QT_BRANDING.paper, border:`1px solid ${T.border}`, borderRadius:4, boxShadow:'0 4px 12px rgba(0,0,0,0.06)', padding:Math.round(18*s), fontSize:Math.round(9*s), color:QT_BRANDING.ink, fontFamily:T.sans, overflow:'hidden', display:'flex', flexDirection:'column', gap:Math.round(8*s) }}>
            {/* Cover */}
            <div style={{ display:'flex', alignItems:'center', gap:Math.round(6*s) }}>
                <span style={{ fontSize:Math.round(18*s), color:QT_BRANDING.primary }}>{QT_BRANDING.logoMark}</span>
                <b style={{ fontFamily:T.serif, fontStyle:'italic', fontSize:Math.round(11*s) }}>{orgName || 'Your company'}</b>
            </div>
            <div style={{ height:1, background:QT_BRANDING.primary, opacity:0.6 }}/>
            <div style={{ fontSize:Math.round(7*s), fontWeight:700, color:QT_BRANDING.accent, letterSpacing:0.5, textTransform:'uppercase' }}>QUOTE · Q-2026</div>
            <div style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:700, fontSize:Math.round(16*s), lineHeight:1.1 }}>Your customer</div>
            <div style={{ fontSize:Math.round(7*s), color:T.inkMuted }}>Prepared for your customer</div>
            {/* Lines */}
            <div>
                <div style={{ display:'flex', justifyContent:'space-between', padding:`${Math.round(3*s)}px 0`, borderBottom:`1px solid ${QT_BRANDING.primary}`, fontWeight:700, fontSize:Math.round(7*s), letterSpacing:0.4 }}>
                    <span>ITEM</span><span>QTY</span><span>TOTAL</span>
                </div>
                {rows.map((r,i) => (
                    <div key={i} style={{ display:'flex', justifyContent:'space-between', padding:`${Math.round(3*s)}px 0`, fontSize:Math.round(7*s), borderBottom:`1px solid rgba(0,0,0,0.06)` }}>
                        <span>{r[0]}</span><span style={{ color:T.inkMuted }}>{r[1]}</span><span style={{ fontFamily:'ui-monospace,Menlo,monospace' }}>{r[2]}</span>
                    </div>
                ))}
                {more > 0 && <div style={{ padding:`${Math.round(3*s)}px 0`, fontSize:Math.round(7*s), color:T.inkMuted }}>+{more} more</div>}
                <div style={{ display:'flex', justifyContent:'space-between', paddingTop:Math.round(4*s), fontSize:Math.round(8*s), fontWeight:700 }}>
                    <span>Total</span>
                    <span style={{ color:QT_BRANDING.primary, fontFamily:T.serif, fontStyle:'italic' }}>{total}</span>
                </div>
            </div>
            {/* Terms */}
            <div style={{ marginTop:'auto', fontSize:Math.round(6*s), color:T.inkMuted, lineHeight:1.45 }}>
                <div style={{ fontWeight:700, color:QT_BRANDING.accent, letterSpacing:0.5, textTransform:'uppercase', fontSize:Math.round(6*s), marginBottom:2 }}>Terms</div>
                Your payment terms
            </div>
        </div>
    );
};

// The thumbnail at `zoom`, its own size drawn whole and scaled once; the Example mark where the lines are not the template's.
const TplThumb = ({ zoom, orgName, lines }) => (
    <div style={{ position:'relative', width:360 * zoom, height:480 * zoom, overflow:'hidden', flexShrink:0 }}>
        <div style={{ width:360, height:480, transform:`scale(${zoom})`, transformOrigin:'top left' }}><MiniQuoteDoc orgName={orgName} lines={lines}/></div>
        {!lines && <span style={{ position:'absolute', bottom:4, right:4, padding:'1px 5px', background:'rgba(255,255,255,0.92)', border:`1px solid ${T.border}`, color:T.inkMid, fontSize:9, fontWeight:600, borderRadius:2, fontFamily:T.sans }}>Example</span>}
    </div>
);

// The products of a template by name, as its card says them; `gone` counts those a new quote leaves out.
const productsOf = (t, products) => {
    const byId = new Map((products || []).map(p => [p.id, p]));
    const lines = templateLineView(t).map(l => ({ ...l, p: byId.get(l.productId) }));
    return { count: lines.length, gone: lines.filter(l => !l.p || l.p.active === false).length,
        names: lines.map(l => `${l.p ? l.p.name : GONE_PRODUCT}${Number(l.quantity) === 1 ? '' : ` × ${l.quantity}`}`).join(' · ') };
};

// Template card — hover edit affordance, overflow menu, what it holds and who made it. `unread`: why the price book is not
// known yet; `maker`: the member's name now, '' for none (the page never says one it does not know).
const TplLibCard = ({ t, products, unread = '', maker = '', isDefault, isEditing, editingName, onEditingNameChange, onEditingCommit, onRename, onEdit, onDuplicate, onSetDefault, onDelete, isLastRow = false, orgName = '' }) => {
    const [hover,    setHover]    = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    const menuRef = React.useRef(null);
    // Prevents card onClick from firing when Edit button was mousedown'd

    // Close menu on outside click
    React.useEffect(() => {
        if (!menuOpen) return;
        const handler = (e) => {
            if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, [menuOpen]);

    const menuItems = [
        { label:'✎  Edit template',   action: onEdit,       danger:false },
        { label:'Rename',              action: onRename,     danger:false },
        { label:'⊕  Duplicate',        action: onDuplicate,  danger:false },
        { label: isDefault ? 'Clear default' : '◈  Set as default', action: onSetDefault, danger:false },
        { label:'Delete',              action: onDelete,     danger:true, divider:true },
    ];
    const holds = unread ? null : productsOf(t, products);

    // Escape closes the card's ⋯ menu, the one on top only (state §0.232).
    useLocalLayer(menuOpen, { onClose: () => setMenuOpen(false) });

    return (
        <div
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => { setHover(false); setMenuOpen(false); }}
            onClick={() => { if (!menuOpen && !isEditing) onEdit(); }}
            style={{
                background:T.surface,
                border:`1.5px solid ${hover ? T.borderStrong : T.border}`,
                borderRadius:T.r+2, overflow:'hidden', cursor:'pointer',
                display:'flex', flexDirection:'column',
                transition:'border-color 120ms, box-shadow 120ms',
                boxShadow: hover ? '0 6px 18px rgba(0,0,0,0.06)' : 'none',
                position:'relative',
            }}>

            {/* Preview tile */}
            <div style={{ height:138, background:'linear-gradient(180deg, #f4ede0 0%, #ede4d2 100%)', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'center', position:'relative', flexShrink:0 }}>
                <TplThumb zoom={0.26} orgName={orgName} lines={unread ? null : thumbLines(t, products)}/>

                {/* DEFAULT pill — top-left */}
                {isDefault && (
                    <span style={{ position:'absolute', top:8, left:8, padding:'2px 7px', background:'rgba(0,0,0,0.72)', color:'#fff', fontSize:9, fontWeight:700, letterSpacing:0.6, borderRadius:2, textTransform:'uppercase', zIndex:1 }}>Default</span>
                )}

                {/* Edit button — top-right, on hover */}
                {hover && (
                    <button
                        onClick={e => { e.stopPropagation(); onEdit(); }}
                        style={{
                            position:'absolute', top:8, right:8,
                            display:'inline-flex', alignItems:'center', gap:4,
                            padding:'4px 10px', fontSize:11, fontWeight:600,
                            background:'rgba(255,255,255,0.92)',
                            border:`1px solid ${T.border}`,
                            borderRadius:4, cursor:'pointer', fontFamily:T.sans,
                            boxShadow:'0 2px 6px rgba(0,0,0,0.10)',
                            zIndex:2,
                        }}
                        onMouseEnter={e => { e.currentTarget.style.borderColor=T.goldInk; e.currentTarget.style.background='#fff'; }}
                        onMouseLeave={e => { e.currentTarget.style.borderColor=T.border; e.currentTarget.style.background='rgba(255,255,255,0.92)'; }}>
                        <span style={{ fontSize:10 }}>✎</span> Edit
                    </button>
                )}

            </div>

            {/* Card body */}
            <div style={{ padding:12, flex:1, display:'flex', flexDirection:'column', position:'relative' }}>

                {/* Title row + overflow menu activator */}
                <div style={{ display:'flex', alignItems:'flex-start', gap:6, marginBottom:4 }}>
                    {isEditing ? (
                        <input
                            autoFocus
                            value={editingName}
                            onChange={e => onEditingNameChange(e.target.value)}
                            onBlur={onEditingCommit}
                            onKeyDown={e => { if (e.key==='Enter') onEditingCommit(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) onEditingCommit(); }}
                            onClick={e => e.stopPropagation()}
                            style={{
                                flex:1, fontSize:13, fontWeight:700, color:T.ink,
                                border:`1.5px solid ${T.goldInk}`, borderRadius:4,
                                padding:'2px 6px', fontFamily:T.sans,
                                background:T.surface, outline:'none',
                                lineHeight:1.3, width:'100%', boxSizing:'border-box',
                            }}
                        />
                    ) : (
                        <div style={{ fontSize:13, fontWeight:700, color:T.ink, flex:1, lineHeight:1.3 }}>{t.name}</div>
                    )}
                    {/* ⋯ activator — shows on hover */}
                    {hover && (
                        <div ref={menuRef} style={{ position:'relative', flexShrink:0 }}>
                            <button
                                onClick={e => { e.stopPropagation(); setMenuOpen(v => !v); }}
                                style={{
                                    padding:'2px 6px', fontSize:14, lineHeight:1, fontWeight:700,
                                    background: menuOpen ? T.surface2 : 'transparent',
                                    border:`1px solid ${menuOpen ? T.border : 'transparent'}`,
                                    borderRadius:4, cursor:'pointer', color:T.inkMid, fontFamily:T.sans,
                                }}
                                onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                                onMouseLeave={e => { if (!menuOpen) e.currentTarget.style.background='transparent'; }}>
                                ⋯
                            </button>

                            {/* Dropdown menu */}
                            {menuOpen && (
                                <div style={{
                                    position:'absolute', right:0, marginTop:4, ...(isLastRow ? { bottom:'100%', marginBottom:4, top:'auto' } : { top:'100%' }),
                                    background:T.surface, border:`1px solid ${T.border}`,
                                    borderRadius:6, minWidth:186,
                                    boxShadow:'0 8px 24px rgba(0,0,0,0.12)',
                                    zIndex:20, overflow:'hidden',
                                }}>
                                    {menuItems.map((item, i) => (
                                        <React.Fragment key={i}>
                                            {item.divider && <div style={{ height:1, background:T.border, margin:'2px 0' }}/>}
                                            <div
                                                onClick={e => { e.stopPropagation(); setMenuOpen(false); item.action(); }}
                                                style={{
                                                    padding:'8px 14px', fontSize:12.5, fontWeight: i===0 ? 600 : 500,
                                                    color: item.danger ? T.danger : T.ink,
                                                    cursor:'pointer',
                                                    background: i===0 ? 'rgba(200,185,154,0.10)' : 'transparent',
                                                    fontFamily:T.sans,
                                                }}
                                                onMouseEnter={e => { e.currentTarget.style.background=item.danger ? 'rgba(156,58,46,0.06)' : T.surface2; }}
                                                onMouseLeave={e => { e.currentTarget.style.background = i===0 ? 'rgba(200,185,154,0.10)' : 'transparent'; }}>
                                                {item.label}
                                            </div>
                                        </React.Fragment>
                                    ))}
                                </div>
                            )}
                        </div>
                    )}
                </div>

                <div style={{ fontSize:11, color:T.inkMuted, marginBottom:8, lineHeight:1.5, height:32, overflow:'hidden' }}>{t.desc}</div>

                {/* What a quote started from it opens with */}
                <div style={{ marginTop:'auto', fontSize:11, color:T.inkMid, lineHeight:1.5 }}>
                    {unread ? <span role="status" style={{ color:T.inkMuted }}>{unread}</span>
                        : !holds.count ? <span style={{ color:T.inkMuted }}>No products yet — not offered when a quote is started</span> : (
                            <>
                                <b style={{ color:T.ink, fontWeight:600 }}>{plural(holds.count, 'product')}</b>
                                <div title={holds.names} style={{ color:T.inkMuted, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{holds.names}</div>
                                {holds.gone > 0 && <div style={{ color:T.warn }}>{holds.gone} no longer in the price book</div>}
                            </>
                        )}
                </div>

                {/* Who is offered it, where that is not everyone; who made it, where that is a member now */}
                {(maker || (t.visibleTo && t.visibleTo !== VISIBLE_TO[0])) && (
                    <div style={{ marginTop:8, paddingTop:8, borderTop:`1px dashed ${T.border}`, display:'flex', alignItems:'center', gap:8, fontSize:10.5, color:T.inkMuted }}>
                        {maker && <span>Created by <b style={{ color:T.inkMid, fontWeight:600 }}>{maker}</b></span>}
                        <div style={{ flex:1 }}/>
                        {t.visibleTo && t.visibleTo !== VISIBLE_TO[0] && <span>{t.visibleTo}</span>}
                    </div>
                )}
            </div>
        </div>
    );
};

// ─────────────────────────────────────────────────────────────────────────────
// BLANK MODE — right-pane sub-views
// ─────────────────────────────────────────────────────────────────────────────

// Shared: coloured kind-tag badge used in Required blocks list and Use-case pills
const KindTag = ({ kind, color = T.ink, size = 26 }) => (
    <span style={{
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        width:size, height:size, borderRadius:4,
        background: color === T.ink ? 'rgba(42,38,34,0.08)' : `rgba(77,107,61,0.10)`,
        border:`1px solid ${color === T.ink ? T.borderStrong : '#4d6b3d'}`,
        color, fontWeight:700, fontSize:9, letterSpacing:0.5,
        fontFamily:T.sans, flexShrink:0, userSelect:'none',
    }}>{kind}</span>
);

// Small pill used inside use-case cards to show block sets
const BlockPill = ({ kind }) => (
    <span style={{
        display:'inline-block', padding:'1px 5px', fontSize:9.5, fontWeight:700,
        background:'rgba(42,38,34,0.06)', color:T.inkMid,
        borderRadius:3, border:`1px solid ${T.border}`,
        letterSpacing:0.4, fontFamily:T.sans,
    }}>{kind}</span>
);

// ── V2: Required blocks ───────────────────────────────────────────────────────
const REQUIRED_BLOCKS = [
    { kind:'LOGO', label:'Logo + brand',      sub:'Pulled from Brand settings',           color: T.ink },
    { kind:'META', label:'Quote metadata',    sub:'ID, date, customer, prepared-by',      color: T.ink },
    { kind:'LINE', label:'Line items',        sub:'Standard layout · qty · unit · total', color: T.ink },
    { kind:'TERM', label:'Terms',             sub:'Pulls boilerplate from Defaults',       color:'#4d6b3d' },
    { kind:'SIGN', label:'Signature block',   sub:'DocuSign tags',                         color:'#4d6b3d' },
];
const OPTIONAL_BLOCKS_DEFAULT = [
    { kind:'HERO', label:'Cover page',          sub:'Customer name + valid-until banner',   on:true  },
    { kind:'SUMM', label:'Executive summary',   sub:'2-paragraph framing',                  on:false },
    { kind:'ADDN', label:'Optional add-ons',    sub:'Greyed-out items rep can suggest',     on:false },
];

const BlankRequiredBlocks = ({ optionalBlocks, setOptionalBlocks }) => (
    <div>
        <div style={{ fontSize:11.5, color:T.inkMuted, marginBottom:12, lineHeight:1.5 }}>
            Every template has these 5 blocks. Switch the optional ones on or off.
        </div>
        {/* The whole list, never cut (state §0.442; Jeff, Q92 A): the pane it stands in scrolls */}
        <div style={{ display:'flex', flexDirection:'column', gap:0, border:`1px solid ${T.border}`, borderRadius:6, overflow:'hidden' }}>
            {/* Required rows */}
            {REQUIRED_BLOCKS.map((b, i) => (
                <div key={b.kind} style={{
                    display:'flex', alignItems:'center', gap:12, padding:'9px 12px',
                    background:T.surface, borderBottom:`1px solid ${T.border}`,
                }}>
                    <KindTag kind={b.kind} color={b.color}/>
                    <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink, lineHeight:1.2 }}>{b.label}</div>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:1 }}>{b.sub}</div>
                    </div>
                    <span style={{
                        padding:'2px 8px', fontSize:10.5, fontWeight:700,
                        background:'rgba(42,38,34,0.07)', color:T.inkMid,
                        borderRadius:10, border:`1px solid ${T.borderStrong}`,
                        letterSpacing:0.2, fontFamily:T.sans, flexShrink:0,
                    }}>Required</span>
                </div>
            ))}
            {/* Divider + Optional eyebrow */}
            <div style={{ padding:'6px 12px 4px', background:T.bg, borderBottom:`1px solid ${T.border}` }}>
                <span style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', fontFamily:T.sans }}>Optional</span>
            </div>
            {/* Optional rows */}
            {optionalBlocks.map((b, i) => (
                <div key={b.kind} style={{
                    display:'flex', alignItems:'center', gap:12, padding:'9px 12px',
                    background:T.surface,
                    borderBottom: i < optionalBlocks.length - 1 ? `1px solid ${T.border}` : 'none',
                }}>
                    <KindTag kind={b.kind} color={T.ink}/>
                    <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink, lineHeight:1.2 }}>{b.label}</div>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:1 }}>{b.sub}</div>
                    </div>
                    <ATToggle on={b.on} onChange={() => setOptionalBlocks(prev =>
                        prev.map(x => x.kind === b.kind ? { ...x, on:!x.on } : x)
                    )}/>
                </div>
            ))}
        </div>
        <KeptNote style={{ marginTop:10 }}/>
    </div>
);

// ── V3: Page setup ────────────────────────────────────────────────────────────
const PAGE_SIZES = [
    { key:'letter',  label:'US Letter', sub:'8.5 × 11 in',   h:80 },
    { key:'a4',      label:'A4',        sub:'210 × 297 mm',   h:80 },
    { key:'legal',   label:'US Legal',  sub:'8.5 × 14 in',   h:96 },
    { key:'custom',  label:'Custom',    sub:'Set size',       h:70 },
];

const PageTile = ({ size, selected, onClick }) => (
    <div onClick={onClick} style={{
        border:`1.5px solid ${selected ? T.goldInk : T.border}`,
        borderRadius:6, padding:'10px 8px 8px', cursor:'pointer', textAlign:'center',
        background: selected ? 'rgba(200,185,154,0.10)' : T.surface,
        display:'flex', flexDirection:'column', alignItems:'center', gap:6,
        transition:'border-color 100ms, background 100ms',
    }}>
        {/* Paper rectangle preview */}
        <div style={{
            width: size.key === 'legal' ? 36 : 40,
            height: size.h * 0.55,
            background: selected ? 'rgba(122,106,72,0.08)' : T.bg,
            border:`1px solid ${selected ? T.goldInk : T.borderStrong}`,
            borderRadius:2, flexShrink:0,
            display:'flex', alignItems:'center', justifyContent:'center',
        }}>
            {/* Simulated content lines */}
            <div style={{ width:'70%', display:'flex', flexDirection:'column', gap:2 }}>
                {[1,0.6,0.6,0.4].map((w, i) => (
                    <div key={i} style={{ height:2, width:`${w*100}%`, background: selected ? T.goldInk : T.borderStrong, borderRadius:1, opacity:0.6 }}/>
                ))}
            </div>
        </div>
        <div style={{ fontSize:11.5, fontWeight:700, color: selected ? T.ink : T.inkMid, lineHeight:1.2 }}>{size.label}</div>
        <div style={{ fontSize:10, color:T.inkMuted }}>{size.sub}</div>
    </div>
);

// Segmented control shared by Orientation + Density
const SegCtrl = ({ options, value, onChange }) => (
    <div style={{ display:'inline-flex', background:T.bg, border:`1px solid ${T.border}`, borderRadius:5, padding:2, gap:2 }}>
        {options.map(opt => (
            <button key={opt} onClick={() => onChange(opt)}
                style={{
                    padding:'5px 14px', fontSize:12, fontWeight:600, borderRadius:4, border:'none',
                    cursor:'pointer', fontFamily:T.sans,
                    background: value === opt ? T.ink : 'transparent',
                    color: value === opt ? '#fbf8f3' : T.inkMid,
                    transition:'background 100ms, color 100ms',
                }}>{opt}</button>
        ))}
    </div>
);

const BlankPageSetup = ({ pageSetup, setPageSetup }) => (
    <div>
        {/* Page size tiles */}
        <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMid, letterSpacing:0.7, textTransform:'uppercase', marginBottom:10, fontFamily:T.sans }}>
            Page size
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:10, marginBottom:16 }}>
            {PAGE_SIZES.map(size => (
                <PageTile key={size.key} size={size}
                    selected={pageSetup.size === size.key}
                    onClick={() => setPageSetup(p => ({ ...p, size:size.key }))}/>
            ))}
        </div>
        {/* Orientation + Density */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:20, marginBottom:4 }}>
            <div>
                <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMid, letterSpacing:0.7, textTransform:'uppercase', marginBottom:8, fontFamily:T.sans }}>Orientation</div>
                <SegCtrl options={['Portrait','Landscape']} value={pageSetup.orientation} onChange={v => setPageSetup(p => ({ ...p, orientation:v }))}/>
            </div>
            <div>
                <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMid, letterSpacing:0.7, textTransform:'uppercase', marginBottom:8, fontFamily:T.sans }}>Density</div>
                <SegCtrl options={['Compact','Standard','Roomy']} value={pageSetup.density} onChange={v => setPageSetup(p => ({ ...p, density:v }))}/>
            </div>
        </div>
        <KeptNote style={{ marginTop:14 }}/>
    </div>
);

// ── V4: Use-case picker ───────────────────────────────────────────────────────
const USE_CASES = [
    {
        key:'plain',
        icon:'◷', iconColor:T.inkMid,
        label:'Plain quote',
        sub:'Minimum required blocks. Good for short transactional deals.',
        blocks:['LOGO','META','LINE','TERM','SIGN'],
    },
    {
        key:'pitch',
        icon:'◐', iconColor:T.goldInk,
        label:'Pitch-style proposal',
        sub:'Cover + exec summary + line items + ROI. Good for new logos.',
        blocks:['LOGO','HERO','SUMM','LINE','ROI','TERM','SIGN'],
    },
    {
        key:'renewal',
        icon:'↻', iconColor:T.inkMid,
        label:'Renewal',
        sub:"Skip cover. Adds 'what's changed' + auto-renew clause.",
        blocks:['LOGO','META','CHNG','LINE','TERM','SIGN'],
    },
    {
        key:'multi',
        icon:'≡', iconColor:T.inkMid,
        label:'Multi-option',
        sub:'Side-by-side good/better/best comparison.',
        blocks:['LOGO','HERO','CMPR','LINE','TERM','SIGN'],
    },
];

const BlankUseCasePicker = ({ useCase, setUseCase }) => (
    <div>
        <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMid, letterSpacing:0.7, textTransform:'uppercase', marginBottom:6, fontFamily:T.sans }}>
            What's this template for?
        </div>
        <div style={{ fontSize:11.5, color:T.inkMuted, marginBottom:12, lineHeight:1.5 }}>
            Pick the scenario closest to your use case. Each has its own starting blocks.
        </div>
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
            {USE_CASES.map(uc => {
                const sel = useCase === uc.key;
                return (
                    <div key={uc.key} onClick={() => setUseCase(uc.key)}
                        style={{
                            border:`1.5px solid ${sel ? T.goldInk : T.border}`,
                            borderRadius:8, padding:'12px 14px', cursor:'pointer',
                            background: sel ? 'rgba(200,185,154,0.10)' : T.surface,
                            display:'flex', flexDirection:'column', gap:8,
                            transition:'border-color 100ms, background 100ms',
                        }}>
                        {/* Icon + title row */}
                        <div style={{ display:'flex', alignItems:'flex-start', gap:10 }}>
                            <div style={{
                                width:32, height:32, borderRadius:6, flexShrink:0,
                                background: sel ? 'rgba(122,106,72,0.14)' : 'rgba(42,38,34,0.06)',
                                border:`1px solid ${sel ? T.goldInk : T.border}`,
                                display:'flex', alignItems:'center', justifyContent:'center',
                                fontSize:16, color: sel ? T.goldInk : uc.iconColor,
                            }}>{uc.icon}</div>
                            <div>
                                <div style={{ fontSize:13, fontWeight:700, color:T.ink, lineHeight:1.2, marginBottom:3 }}>{uc.label}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, lineHeight:1.4 }}>{uc.sub}</div>
                            </div>
                        </div>
                        {/* Block pills */}
                        <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
                            {uc.blocks.map(b => <BlockPill key={b} kind={b}/>)}
                        </div>
                    </div>
                );
            })}
        </div>
        <KeptNote style={{ marginTop:12 }}/>
    </div>
);

// ─────────────────────────────────────────────────────────────────────────────
// NTMFooter — module-level component (NOT inside NewTemplateModal) so React never
// unmounts/remounts the input between keystrokes, preventing the focus-loss bug.
const NTMFooter = ({ newName, setNewName, visibleTo, setVisibleTo, setAsDefault, setSetAsDefault }) => (
    <div style={{ display:'grid', gridTemplateColumns:'1fr 160px 160px', gap:10, marginBottom:12, padding:'12px 14px', background:T.surface2, borderRadius:6, border:`1px solid ${T.border}` }}>
        {/* Template name */}
        <div>
            <label style={{ display:'block', fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:5, letterSpacing:0.1, fontFamily:T.sans }}>Template name</label>
            <input
                value={newName}
                onChange={e => setNewName(e.target.value)}
                placeholder="e.g. Q4 partner deals"
                style={{ width:'100%', padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r+1, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', boxSizing:'border-box', background:T.surface }}
                onFocus={e => e.currentTarget.style.borderColor=T.goldInk}
                onBlur={e => e.currentTarget.style.borderColor=T.border}
            />
        </div>
        {/* Visible to */}
        <div>
            <label style={{ display:'block', fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:5, letterSpacing:0.1, fontFamily:T.sans }}>Visible to</label>
            <VisibleToSelect value={visibleTo} onChange={setVisibleTo} ariaLabel="Visible to"/>
        </div>
        {/* Set as default */}
        <div>
            <label style={{ display:'block', fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:5, letterSpacing:0.1, fontFamily:T.sans }}>Set as default?</label>
            <div style={{ display:'flex', alignItems:'center', gap:8, paddingTop:6 }}>
                <ATToggle on={setAsDefault} onChange={() => setSetAsDefault(v => !v)}/>
                <span style={{ fontSize:12.5, color:T.inkMuted }}>{setAsDefault ? 'Yes' : 'No'}</span>
            </div>
        </div>
    </div>
);

// NEW TEMPLATE MODAL — main component
// ─────────────────────────────────────────────────────────────────────────────
const NewTemplateModal = ({ templates, products, unread = '', onClose, onCreate, onTyped, orgName = '' }) => {
    // Top-level mode (left rail)
    const [mode, setMode]               = useState('blank'); // blank | duplicate

    // Blank sub-variant (segmented control inside right pane when mode===blank)
    const [blankVariant, setBlankVariant] = useState('blocks'); // blocks | pageSetup | useCase

    // Blank/V2 — optional block toggles
    const [optionalBlocks, setOptionalBlocks] = useState(
        OPTIONAL_BLOCKS_DEFAULT.map(b => ({ ...b }))
    );

    // Blank/V3 — page setup state
    const [pageSetup, setPageSetup] = useState({ size:'letter', orientation:'Portrait', density:'Standard' });

    // Blank/V4 — use case selection (default: pitch)
    const [useCase, setUseCase] = useState('pitch');

    // V5 — live preview drawer (only active in blank+blocks mode)
    const [showPreview, setShowPreview] = useState(false);

    // Collapse preview when leaving blank/blocks
    React.useEffect(() => {
        if (mode !== 'blank' || blankVariant !== 'blocks') setShowPreview(false);
    }, [mode, blankVariant]);

    // Duplicate mode state
    const [selectedTpl, setSelectedTpl] = useState(null);

    // Shared footer state
    const [newName,      setNewName]      = useState('Untitled template');
    const [visibleTo,    setVisibleTo]    = useState(VISIBLE_TO[0]);
    const [setAsDefault, setSetAsDefault] = useState(false);

    // One close for Escape, the backdrop, × and Cancel (state §0.232): a choice made since it opened asks "Discard
    // changes?" — nothing is saved until Create.
    const [opened] = useState(() => JSON.stringify(['blank', 'blocks', OPTIONAL_BLOCKS_DEFAULT, { size:'letter', orientation:'Portrait', density:'Standard' }, 'pitch', null, 'Untitled template', VISIBLE_TO[0], false]));
    const dirty = JSON.stringify([mode, blankVariant, optionalBlocks, pageSetup, useCase, selectedTpl ? selectedTpl.id || selectedTpl : null, newName, visibleTo, setAsDefault]) !== opened;
    const requestClose = useLocalLayer(true, { onClose, dirty });
    useEffect(() => { onTyped?.(dirty); return () => onTyped?.(false); }, [dirty]);   // the leave guards ask too
    // Footer always shown for blank; shown conditionally for others
    const showFooter = mode === 'blank' || (mode === 'duplicate' && selectedTpl);

    const footerHelper = showPreview ? 'Updates live as you toggle blocks.' : 'Next: its products, quantities and discounts.';

    // Build the onCreate payload
    const handleCreate = () => {
        if (!newName.trim()) return;
        const payload = {
            name: newName.trim(),
            mode,
            sourceTpl: selectedTpl,
            isDefault: setAsDefault,
            visibleTo,
        };
        if (mode === 'blank') {
            payload.blankVariant = blankVariant;
            if (blankVariant === 'blocks') {
                payload.blocks = [
                    ...REQUIRED_BLOCKS.map(b => b.kind),
                    ...optionalBlocks.filter(b => b.on).map(b => b.kind),
                ];
            } else if (blankVariant === 'pageSetup') {
                payload.pageSetup = { ...pageSetup };
                payload.blocks = REQUIRED_BLOCKS.map(b => b.kind);
            } else {
                const uc = USE_CASES.find(u => u.key === useCase);
                payload.blocks = uc ? [...uc.blocks] : REQUIRED_BLOCKS.map(b => b.kind);
                payload.useCase = useCase;
            }
        }
        onCreate(payload);
    };

    // ── Mode rail definition
    const modeOptions = [
        {
            key: 'blank',
            label: 'Blank',
            sub: 'Start from scratch',
            icon: (active) => (
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={active ? T.goldInk : T.inkMuted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>
                </svg>
            ),
        },
        {
            key: 'duplicate',
            label: 'Duplicate',
            sub: 'From existing',
            icon: (active) => (
                <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={active ? T.goldInk : T.inkMuted} strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
                    <rect x="8" y="8" width="12" height="12" rx="2"/>
                    <path d="M16 8V6a2 2 0 00-2-2H6a2 2 0 00-2 2v8a2 2 0 002 2h2"/>
                </svg>
            ),
        },
    ];

    // Shared footer name row (spec: 3-col grid 1fr 160px 160px)
    // FooterNameRow lifted to module-level component (NTMFooter) to prevent focus-loss on re-render

    return (
        <div style={{ position:'fixed', inset:0, background:'rgba(20,16,12,0.45)', zIndex:600, display:'flex', alignItems:'center', justifyContent:'center' }}
            onClick={requestClose}>
            <div onClick={e => e.stopPropagation()}
                style={{ background:T.surface, borderRadius:12, width: showPreview ? 1140 : 820, maxHeight:'92vh', display:'flex', flexDirection:'column', overflow:'hidden', boxShadow:'0 24px 64px rgba(20,16,12,0.28)', fontFamily:T.sans, transition:'width 220ms ease' }}>

                {/* ── Header ── */}
                <div style={{ padding:'20px 24px 16px', borderBottom:`1px solid ${T.border}`, flexShrink:0 }}>
                    <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between' }}>
                        <div>
                            <div style={{ fontSize:18, fontWeight:700, color:T.ink, marginBottom:3, letterSpacing:-0.2, fontFamily:T.serif, fontStyle:'italic' }}>New quote template</div>
                            <div style={{ fontSize:12.5, color:T.inkMuted, fontFamily:T.sans }}>Choose how to start, then name the template.</div>
                        </div>
                        <button onClick={requestClose}
                            style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:20, lineHeight:1, padding:'2px 6px', borderRadius:4, fontFamily:T.sans }}
                            onMouseEnter={e => e.currentTarget.style.color=T.ink}
                            onMouseLeave={e => e.currentTarget.style.color=T.inkMuted}>×</button>
                    </div>
                </div>

                {/* ── Body: mode rail + content + optional preview drawer ── */}
                <div style={{ display:'grid', gridTemplateColumns: showPreview ? '180px 1fr 320px' : '180px 1fr', flex:1, minHeight:0, transition:'grid-template-columns 220ms ease' }}>

                    {/* Left: mode rail */}
                    <div style={{ borderRight:`1px solid ${T.border}`, padding:'14px 10px', display:'flex', flexDirection:'column', gap:3, overflowY:'auto', flexShrink:0 }}>
                        {modeOptions.map(opt => {
                            const active = mode === opt.key;
                            return (
                                <div key={opt.key}
                                    onClick={() => { setMode(opt.key); setSelectedTpl(null); }}
                                    style={{
                                        padding:'10px 12px', borderRadius:6, cursor:'pointer',
                                        background: active ? 'rgba(200,185,154,0.18)' : 'transparent',
                                        border: active ? `1.5px solid ${T.goldInk}` : '1.5px solid transparent',
                                        display:'flex', alignItems:'center', gap:10,
                                        transition:'background 100ms, border-color 100ms',
                                    }}
                                    onMouseEnter={e => { if (!active) e.currentTarget.style.background='rgba(200,185,154,0.07)'; }}
                                    onMouseLeave={e => { if (!active) e.currentTarget.style.background='transparent'; }}>
                                    <div style={{ flexShrink:0, width:16, display:'flex', alignItems:'center', justifyContent:'center' }}>
                                        {opt.icon(active)}
                                    </div>
                                    <div>
                                        <div style={{ fontSize:13, fontWeight:600, color: active ? T.ink : T.inkMid, lineHeight:1.2 }}>{opt.label}</div>
                                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>{opt.sub}</div>
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    {/* Right: mode content */}
                    <div style={{ overflowY:'auto', display:'flex', flexDirection:'column' }}>
                        <div style={{ padding:'16px 20px', flex:1 }}>

                            {/* ── BLANK MODE ── */}
                            {mode === 'blank' && (
                                <div>
                                    {/* Starting blocks eyebrow + Preview toggle button */}
                                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
                                        <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMid, letterSpacing:0.7, textTransform:'uppercase', fontFamily:T.sans }}>
                                            Starting blocks
                                        </div>
                                        {blankVariant === 'blocks' && (
                                            <button
                                                onClick={() => setShowPreview(v => !v)}
                                                style={{
                                                    display:'inline-flex', alignItems:'center', gap:5,
                                                    padding:'4px 10px', fontSize:11.5, fontWeight:600,
                                                    background: showPreview ? T.ink : T.surface,
                                                    color: showPreview ? '#fbf8f3' : T.inkMid,
                                                    border:`1px solid ${showPreview ? T.ink : T.border}`,
                                                    borderRadius:5, cursor:'pointer', fontFamily:T.sans,
                                                    transition:'background 120ms, color 120ms',
                                                }}>
                                                {showPreview ? (
                                                    <>
                                                        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                                            <path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><line x1="1" y1="1" x2="23" y2="23"/>
                                                        </svg>
                                                        Hide preview
                                                    </>
                                                ) : (
                                                    <>
                                                        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
                                                            <path d="M1 12S5 4 12 4s11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/>
                                                        </svg>
                                                        Preview
                                                    </>
                                                )}
                                            </button>
                                        )}
                                    </div>

                                    {/* Sub-variant segmented control */}
                                    <div style={{ display:'flex', gap:0, marginBottom:12, background:T.bg, border:`1px solid ${T.border}`, borderRadius:6, padding:3, width:'fit-content' }}>
                                        {[
                                            { key:'blocks',    label:'Required blocks' },
                                            { key:'pageSetup', label:'Page setup' },
                                            { key:'useCase',   label:'Use-case picker' },
                                        ].map(v => (
                                            <button key={v.key} onClick={() => setBlankVariant(v.key)}
                                                style={{
                                                    padding:'6px 14px', fontSize:12, fontWeight:600, borderRadius:4, border:'none',
                                                    cursor:'pointer', fontFamily:T.sans,
                                                    background: blankVariant === v.key ? T.ink : 'transparent',
                                                    color: blankVariant === v.key ? '#fbf8f3' : T.inkMid,
                                                    transition:'background 100ms, color 100ms',
                                                }}>{v.label}</button>
                                        ))}
                                    </div>

                                    {/* Sub-variant content */}
                                    {blankVariant === 'blocks'    && <BlankRequiredBlocks optionalBlocks={optionalBlocks} setOptionalBlocks={setOptionalBlocks}/>}
                                    {blankVariant === 'pageSetup' && <BlankPageSetup pageSetup={pageSetup} setPageSetup={setPageSetup}/>}
                                    {blankVariant === 'useCase'   && <BlankUseCasePicker useCase={useCase} setUseCase={setUseCase}/>}
                                </div>
                            )}

                            {/* ── DUPLICATE MODE ── */}
                            {mode === 'duplicate' && (
                                <div>
                                    <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', marginBottom:10, fontFamily:T.sans }}>
                                        Pick a template to duplicate
                                    </div>
                                    <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                                        {!templates.length && <div style={{ fontSize:12.5, color:T.inkMuted }}>No templates to duplicate yet.</div>}
                                        {templates.map(tpl => {
                                            const isSel = selectedTpl?.id === tpl.id;
                                            return (
                                                <div key={tpl.id}
                                                    onClick={() => { setSelectedTpl(tpl); setNewName(tpl.name + ' — copy'); setVisibleTo(tpl.visibleTo || VISIBLE_TO[0]); }}
                                                    style={{
                                                        border:`1.5px solid ${isSel ? T.goldInk : T.border}`,
                                                        borderRadius:8, cursor:'pointer',
                                                        display:'flex', alignItems:'stretch',
                                                        background: isSel ? 'rgba(200,185,154,0.08)' : T.surface,
                                                        overflow:'hidden', transition:'border-color 100ms, background 100ms',
                                                    }}>
                                                    {/* Thumbnail */}
                                                    <div style={{ width:72, flexShrink:0, background:'linear-gradient(180deg,#f4ede0 0%,#ede4d2 100%)', borderRight:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'center', padding:'8px 0', overflow:'hidden' }}>
                                                        <TplThumb zoom={0.16} orgName={orgName} lines={unread ? null : thumbLines(tpl, products)}/>
                                                    </div>
                                                    {/* Text */}
                                                    <div style={{ flex:1, padding:'12px 14px', minWidth:0 }}>
                                                        <div style={{ fontSize:13.5, fontWeight:700, color:T.ink, marginBottom:3 }}>{tpl.name}</div>
                                                        <div style={{ fontSize:11.5, color:T.inkMuted, lineHeight:1.5, marginBottom:8 }}>{tpl.desc}</div>
                                                        <div style={{ fontSize:11, color:T.inkMid }}>{templateLineView(tpl).length ? plural(templateLineView(tpl).length, 'product') : 'No products yet'}</div>
                                                    </div>
                                                    {/* Radio */}
                                                    <div style={{ padding:'12px 14px', display:'flex', alignItems:'center', flexShrink:0 }}>
                                                        <div style={{ width:18, height:18, borderRadius:'50%', border:`2px solid ${isSel ? T.goldInk : T.borderStrong}`, display:'flex', alignItems:'center', justifyContent:'center', background: isSel ? 'rgba(122,106,72,0.08)' : 'transparent', transition:'border-color 100ms', flexShrink:0 }}>
                                                            {isSel && <div style={{ width:9, height:9, borderRadius:'50%', background:T.goldInk }}/>}
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}

                        </div>
                    </div>

                    {/* ── V5 Live Preview Drawer ── */}
                    {showPreview && mode === 'blank' && blankVariant === 'blocks' && (
                        <div style={{
                            width:320, flexShrink:0,
                            borderLeft:`1px solid ${T.border}`,
                            display:'flex', flexDirection:'column',
                            background:T.bg,
                            overflow:'hidden',
                        }}>
                            {/* Drawer header */}
                            <div style={{
                                padding:'10px 14px', borderBottom:`1px solid ${T.border}`,
                                display:'flex', alignItems:'center', justifyContent:'space-between',
                                background:T.surface, flexShrink:0,
                            }}>
                                <div>
                                    <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', fontFamily:T.sans }}>Example · the blocks picked</div>
                                </div>
                                <button
                                    onClick={() => setShowPreview(false)}
                                    style={{ fontSize:11, fontWeight:600, color:T.inkMid, background:'none', border:`1px solid ${T.border}`, borderRadius:4, padding:'3px 8px', cursor:'pointer', fontFamily:T.sans }}
                                    onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                                    onMouseLeave={e => e.currentTarget.style.background='none'}>
                                    Hide
                                </button>
                            </div>

                            {/* Paper preview — scrollable */}
                            <div style={{ flex:1, overflowY:'auto', padding:16, display:'flex', flexDirection:'column', alignItems:'center' }}>
                                {/* Paper document */}
                                <div style={{
                                    width:260, background:'#fbf8f3',
                                    border:`1px solid ${T.border}`,
                                    borderRadius:4,
                                    boxShadow:'0 4px 16px rgba(0,0,0,0.08), 0 1px 3px rgba(0,0,0,0.04)',
                                    padding:'20px 18px',
                                    fontFamily:T.sans,
                                    minHeight:320,
                                }}>
                                    {/* Cover — always shown */}
                                    <div style={{ marginBottom:16 }}>
                                        <div style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:700, fontSize:15, color:QT_BRANDING.ink, lineHeight:1.2, marginBottom:3 }}>
                                            Proposal for Acme Co.
                                        </div>
                                        <div style={{ fontSize:10.5, color:T.inkMuted }}>
                                            Valid until Dec 31 · Prepared by your rep
                                        </div>
                                        <div style={{ height:1, background:QT_BRANDING.primary, opacity:0.4, margin:'10px 0' }}/>
                                    </div>

                                    {/* Block rows — always-required + toggled optionals */}
                                    {(() => {
                                        const activeBlocks = [
                                            ...REQUIRED_BLOCKS,
                                            ...optionalBlocks.filter(b => b.on),
                                        ];
                                        // Sort to natural document order
                                        const ORDER = ['LOGO','META','HERO','SUMM','LINE','ADDN','TERM','SIGN'];
                                        const sorted = [...activeBlocks].sort((a,b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
                                        return sorted.map((block, i) => (
                                            <div key={block.kind} style={{
                                                display:'flex', alignItems:'center', gap:8,
                                                padding:'7px 10px', marginBottom:5,
                                                background: 'rgba(42,38,34,0.03)',
                                                border:`1px solid ${T.border}`,
                                                borderRadius:3,
                                            }}>
                                                <span style={{
                                                    display:'inline-flex', alignItems:'center', justifyContent:'center',
                                                    width:36, flexShrink:0,
                                                    fontSize:8.5, fontWeight:700, letterSpacing:0.4,
                                                    color: block.color === '#4d6b3d' ? '#4d6b3d' : T.inkMuted,
                                                    fontFamily:T.sans,
                                                }}>{block.kind}</span>
                                                <span style={{ fontSize:11, color:T.inkMid, flex:1 }}>{block.label}</span>
                                            </div>
                                        ));
                                    })()}
                                </div>

                                {/* Live indicator */}
                                <div style={{ marginTop:12, display:'flex', alignItems:'center', gap:5, fontSize:10.5, color:T.inkMuted }}>
                                    <span style={{ width:6, height:6, borderRadius:'50%', background:'#4d6b3d', display:'inline-block' }}/>
                                    Updates live as you toggle blocks
                                </div>
                            </div>
                        </div>
                    )}
                </div>

                {/* ── Footer ── */}
                {showFooter && (
                    <div style={{ borderTop:`1px solid ${T.border}`, padding:'14px 20px', flexShrink:0, background:T.bg }}>
                        <NTMFooter
                            newName={newName} setNewName={setNewName}
                            visibleTo={visibleTo} setVisibleTo={setVisibleTo}
                            setAsDefault={setAsDefault} setSetAsDefault={setSetAsDefault}
                        />
                        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                            <span style={{ fontSize:11, color:T.inkMuted, fontStyle:'italic' }}>{footerHelper}</span>
                            <div style={{ display:'flex', gap:8 }}>
                                <button onClick={requestClose}
                                    style={{ padding:'8px 20px', background:T.surface, color:T.inkMid, border:`1px solid ${T.borderStrong}`, borderRadius:T.r+1, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                                    onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                                    onMouseLeave={e => e.currentTarget.style.background=T.surface}>
                                    Cancel
                                </button>
                                <button onClick={handleCreate} disabled={!newName.trim()}
                                    style={{ padding:'8px 20px', background: newName.trim() ? T.ink : T.borderStrong, color:'#fbf8f3', border:'none', borderRadius:T.r+1, fontSize:12.5, fontWeight:700, cursor: newName.trim() ? 'pointer' : 'default', fontFamily:T.sans, transition:'background 100ms' }}>
                                    Create draft
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            </div>
        </div>
    );
};

// The five defaults no quote reads yet: their choices, kept as the org picked them.
const KEPT_DEFAULTS = [
    { label:'Issue date',        key:'issueDate', held:'not an issue date', opts:['Date sent','Date created','Manual'] },
    { label:'Default validity',  key:'validity',  held:'not a validity period', opts:['14 days','30 days','45 days','60 days','90 days'] },
    { label:'Auto-renew clause', key:'autoRenew', held:'not an auto-renew clause', opts:['None','30-day notice','60-day notice','90-day notice'] },
    { label:'Currency',          key:'currency',  held:'not a currency offered here', opts:['USD','EUR','GBP','CAD','AUD'] },
    { label:'Sign-off method',   key:'signOff',   held:'not a sign-off method', opts:['DocuSign','PandaDoc','HelloSign','Manual signature','None'] },
];
// One default: "Not set" where the org chose none — never the list's first — and a stored value off the list as itself.
const DefaultSelect = ({ id, opts, held, value, unset = 'Not set', onChange }) => {
    const v = value == null ? '' : String(value);
    return (
        <select id={id} value={v} onChange={e => onChange(e.target.value)}
            style={{ width:'100%', padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, cursor:'pointer',
                backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8378' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
                backgroundRepeat:'no-repeat', backgroundPosition:'right 10px center', paddingRight:28, appearance:'none' }}>
            <option value="">{unset}</option>
            {v && !opts.includes(v) && <option value={v} disabled>{heldWords(v, held)}</option>}
            {opts.map(o => <option key={o} value={o}>{o}</option>)}
        </select>
    );
};

const copied = (v) => JSON.parse(JSON.stringify(v));
// What the page holds as the settings store it: the org's own templates, the defaults it chose, its boilerplate.
const heldOf = (settings) => ({
    quoteTemplates: ownTemplates(settings?.quoteTemplates),
    quoteDefaults: settings?.quoteDefaults && typeof settings.quoteDefaults === 'object' ? settings.quoteDefaults : {},
    quoteBoilerplate: typeof settings?.quoteBoilerplate === 'string' ? settings.quoteBoilerplate : '',
});
const sameValue = (a, b) => (a && typeof a === 'object' && !Array.isArray(a)
    ? Object.keys({ ...a, ...b }).every(k => JSON.stringify(a[k]) === JSON.stringify(b[k])) : JSON.stringify(a) === JSON.stringify(b));

// `onOpenPanel(id)` opens another Settings panel through AdminView's own leave guard — Edit brand's way to Company
// profile (state §0.234).
export const QuoteTemplatesDetail = ({ settings, setSettings, onBack, setSettingsDirty, settingsSaveRef, onOpenPanel = null }) => {
    const { products, loads } = useApp();
    // What the draft is measured against: the settings as this page opened, then as each save left them.
    const [base,         setBase]        = useState(() => heldOf(settings));
    const [templates,    setTemplates]   = useState(() => copied(base.quoteTemplates));
    const [defaults,     setDefaults]    = useState(() => ({ ...base.quoteDefaults }));
    // The default tax rate as typed (§0.241): `defaults.taxRate` holds it as a number (or none) whenever the words
    // read as a rate; words that do not are refused at Save, nothing sent.
    const [taxRateText,  setTaxRateText] = useState(() => taxRateInputOf(defaultTaxRateOf(base.quoteDefaults)));
    const [boilerplate,  setBoilerplate] = useState(base.quoteBoilerplate);
    const [showNewModal, setShowNewModal] = useState(false);
    const [openTplId,    setOpenTplId]   = useState(null);   // the template in the editor window
    const [windowTyped,  setWindowTyped] = useState(false);
    const [editingTplId, setEditingTplId] = useState(null);  // id of card in inline-name-edit mode
    const [editingName,  setEditingName]  = useState('');
    const [dirty,        setDirty]       = useState(false);
    const [saving,       setSaving]      = useState(false);
    const [saveError, setSaveError] = useState('');
    const [editBoilerplate, setEditBoilerplate] = useState(false);
    // The tokens this panel opened with (state §0.226): its save names them, a landed save re-bases them, and a second
    // save while one is out shares the first one's outcome.
    const { opened, landed, reopen, panelStale, once } = usePanelRevs(settings, setSettings);

    const changeTemplate = (id, patch) => { setTemplates(prev => prev.map(t => t.id === id ? { ...t, ...patch } : t)); setDirty(true); };
    // Commit inline name edit
    const commitNameEdit = () => {
        if (!editingTplId) return;
        const trimmed = editingName.trim();
        if (trimmed && trimmed !== templates.find(t => t.id === editingTplId)?.name) changeTemplate(editingTplId, { name:trimmed });
        setEditingTplId(null);
        setEditingName('');
    };

    // Text typed and not added: no save sends it, so the leave guards ask about it (state §0.411) — a window's too.
    useTyped(windowTyped || (!!editingTplId && !!editingName.trim() && editingName.trim() !== templates.find(t => t.id === editingTplId)?.name));
    // The saved values back, their tokens and an empty form with them (state §0.411).
    const handleCancel = () => {
        const saved = heldOf(settings);
        setBase(saved); setTemplates(copied(saved.quoteTemplates)); setDefaults({ ...saved.quoteDefaults }); setTaxRateText(taxRateInputOf(defaultTaxRateOf(saved.quoteDefaults))); setBoilerplate(saved.quoteBoilerplate); setDirty(false);
        setEditingTplId(null); setEditingName(''); setSaveError(keptAfterCancel); reopen();
    };
    const handleSave = once(async () => {
        // A default tax rate the rules refuse is said, nothing sent — and the throw keeps the leave guard's "Save and
        // continue" from moving on, as a refused save does.
        const typedRate = taxRateFromInput(taxRateText);
        if (typedRate.error) { setSaveError(typedRate.error); throw new Error(typedRate.error); }
        // So is a template's quantity or discount no quote would take, by the server's own rule.
        const badTemplate = templatesRefused(templates, base.quoteTemplates);
        if (badTemplate) { setSaveError(badTemplate); throw new Error(badTemplate); }
        // Only the settings changed (state §0.442): a save of the tax rate stored four invented templates and terms nobody chose.
        const draft = { quoteTemplates:templates, quoteDefaults:defaults, quoteBoilerplate:boilerplate };
        const changed = {};
        if (!sameValue(templates, base.quoteTemplates)) changed.quoteTemplates = templates;
        if (!sameValue(defaults, base.quoteDefaults)) changed.quoteDefaults = defaults;
        if (boilerplate !== base.quoteBoilerplate) changed.quoteBoilerplate = boilerplate;
        if (!Object.keys(changed).length) { setSaveError(''); setDirty(false); return; }
        setSaving(true);
        try {
            const answer = await putSettings(changed, opened);
            // The templates as the server stored them: who made each is its own to say (Jeff, Q88 A).
            const stored = Array.isArray(answer?.quoteTemplates) && changed.quoteTemplates ? { ...changed, quoteTemplates: answer.quoteTemplates } : changed;
            // The app's copy follows the save (state §0.170): set before it, a refused save showed anyway.
            setSettings(prev => ({ ...prev, ...stored }));
            landed(answer);
            setBase({ ...draft, ...stored });
            if (stored.quoteTemplates) setTemplates(copied(stored.quoteTemplates));
            setSaveError('');
            setDirty(false);
        } catch (e) {
            // Refused because another save landed first: AdminView puts the latest in a fresh panel and says so (state
            // §0.226 — J-B5). When the latest could not be read, the words below say why and the draft stays.
            if (e.stale && await panelStale(e)) throw e;
            // Keep the panel dirty: the change was not saved, or may not have been (an answer that proved nothing, said as
            // maybe — state §0.264); clearing the
            // flag here is what made a 403 look like success.
            setSaveError(settingsSaid(e));
            // Clear the spinner, then rethrow: the leave guard's "Save and
            // continue" runs this too, and only a throw keeps it from moving on.
            setSaving(false);
            throw e;
        }
        setSaving(false);
    });
    // Hand the leave guard this panel's unsaved state and its save (state §0.170).
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    // One template at most is the default; `id` null clears it.
    const withDefault = (list, id) => list.map(t => (t.isDefault || t.id === id ? { ...t, isDefault: t.id === id } : t));
    const newId = () => `tpl_${crypto.randomUUID()}`;
    // The new template is in the draft, and its window opens for its products.
    const handleCreateTemplate = ({ name, mode, sourceTpl, isDefault, visibleTo, blocks, pageSetup, useCase, blankVariant }) => {
        const id = newId();
        const made = mode === 'duplicate' && sourceTpl ? copyOf(sourceTpl, { id, name }) : {
            id, name, desc: '',
            blankVariant: blankVariant || 'blocks',
            blocks: blocks || ['LOGO','META','LINE','TERM','SIGN'],
            ...(pageSetup ? { pageSetup } : {}),
            ...(useCase   ? { useCase  } : {}),
        };
        const updated = [...templates, { ...made, visibleTo: visibleTo || VISIBLE_TO[0] }];
        setTemplates(isDefault ? withDefault(updated, id) : updated);
        setDirty(true);
        setShowNewModal(false);
        setOpenTplId(id);
    };

    // A default chosen; "Not set" takes the key away, as the org never chose one.
    const setfd = (k, v) => { setDefaults(p => { const { [k]: _was, ...rest } = p; return v == null || v === '' ? rest : { ...rest, [k]:v }; }); setDirty(true); };
    // The default tax rate's field: its words kept as typed; a rate they read as goes into the defaults to be saved.
    const onTaxRateText = (text) => {
        setTaxRateText(text);
        const typed = taxRateFromInput(text);
        if (typed.error) setDirty(true); else setfd('taxRate', typed.rate);
    };

    // Brand — read from saved quote brand (settings.quoteBrand)
    const [showEditBrand, setShowEditBrand] = useState(false);
    const brand        = brandLook(settings?.quoteBrand || BRAND_PRESET);
    const brandColor   = brand.primary;
    // Who the org is on its quotes — the Company profile, else its name in Clerk (§0.234), never the brand's old name.
    const { organization } = useOrganization();
    const orgIdentity  = orgIdentityOf(profileOfSettings(settings), organization?.name);
    const brandName    = orgIdentity.name;
    const bookUnread   = unreadWords(loads, ['products']);
    const team         = unreadWords(loads, ['users']) ? null : rosterById(settings?.users);   // a maker is named only over a team that was read
    const defaultId    = defaultTemplateId(templates);
    const openTpl      = openTplId == null ? null : templates.find(t => t.id === openTplId) || null;

    return (
        <>
        <CategoryDetailChrome error={saveError}
            crumb="Quote templates & branding" category="Quoting" title="Quote templates & branding"
            subtitle="What a new quote starts with: templates, payment terms and tax"
            statusDetail={plural(templates.length, 'template')}
            onBack={onBack} dirty={dirty} onCancel={handleCancel}
            primaryAction={handleSave} primaryLabel={saving ? 'Saving…' : 'Save changes'} saving={saving}
        >
            {/* New template modal */}
            {showNewModal && <NewTemplateModal templates={templates} products={products} unread={bookUnread} onClose={() => setShowNewModal(false)} onCreate={handleCreateTemplate} onTyped={setWindowTyped} orgName={brandName}/>}
            {openTpl && <QuoteTemplateWindow key={openTpl.id} template={openTpl} stored={base.quoteTemplates} products={products} unread={bookUnread} onTyped={setWindowTyped}
                onClose={() => setOpenTplId(null)} onDone={(next) => { if (next !== openTpl) changeTemplate(openTpl.id, next); setOpenTplId(null); }}/>}

            <div style={{ padding:'0 0 40px' }}>
                {/* Brand strip */}
                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, padding:'14px 18px', marginBottom:18, display:'grid', gridTemplateColumns:'60px 1fr 1fr 1fr 1fr 120px', gap:18, alignItems:'center' }}>
                    <div style={{ width:48, height:48, background:QT_BRANDING.paper, border:`1.5px solid ${brandColor}`, borderRadius:4, display:'flex', alignItems:'center', justifyContent:'center', fontSize:26, color:brandColor }}>
                        {QT_BRANDING.logoMark}
                    </div>
                    <div>
                        <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', marginBottom:2, fontFamily:T.sans }}>Company name</div>
                        <div style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:700, fontSize:16 }}>{brandName || <span style={{ fontFamily:T.sans, fontStyle:'normal', fontWeight:400, fontSize:12, color:T.inkMuted }}>Not set — Company profile</span>}</div>
                    </div>
                    <div>
                        <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', marginBottom:2, fontFamily:T.sans }}>Primary color</div>
                        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                            <span style={{ width:14, height:14, background:brandColor, borderRadius:2, border:'1px solid rgba(0,0,0,0.1)', flexShrink:0 }}/>
                            <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:12 }}>{brandColor}</span>
                        </div>
                    </div>
                    <div>
                        <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', marginBottom:2, fontFamily:T.sans }}>Display font</div>
                        <div style={{ fontFamily:T.serif, fontStyle:'italic', fontSize:14 }}>{brand.displayFont}</div>
                    </div>
                    <div>
                        <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase', marginBottom:2, fontFamily:T.sans }}>Body font</div>
                        <div style={{ fontSize:13, fontFamily:T.sans }}>{brand.bodyFont}</div>
                    </div>
                    <button onClick={() => setShowEditBrand(true)} style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                        onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                        onMouseLeave={e => e.currentTarget.style.background=T.surface}>
                        Edit brand
                    </button>
                </div>

                {/* Two-column body */}
                <div style={{ display:'grid', gridTemplateColumns:'1fr 320px', gap:20 }}>
                    {/* Left: templates grid */}
                    <CSectionCard
                        title="Templates"
                        description="Each one starts a quote with its products, quantities and discounts. The default is offered first."
                        headAction={
                            <div style={{ display:'flex', gap:8 }}>
                                <button onClick={() => { setShowNewModal(true); }}
                                    style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 11px', background:'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}
                                    onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                                    onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                                    + New template
                                </button>
                            </div>
                        }
                    >
                        {!templates.length && <div style={{ fontSize:12.5, color:T.inkMuted, marginBottom:14 }}>No quote templates yet. A template starts a quote with its products, quantities and discounts.</div>}
                        <div style={{ display:'grid', gridTemplateColumns:'repeat(3, minmax(0, 1fr))', gap:14 }}>
                            {templates.map((t,i) => (
                                <TplLibCard key={t.id} t={t} isLastRow={i >= templates.length - 3} orgName={brandName} products={products} unread={bookUnread}
                                    maker={team?.get(t.createdById)?.name || ''}
                                    isDefault={t.id === defaultId}
                                    isEditing={editingTplId===t.id}
                                    editingName={editingTplId===t.id ? editingName : t.name}
                                    onEditingNameChange={v => setEditingName(v)}
                                    onEditingCommit={commitNameEdit}
                                    onEdit={() => { commitNameEdit(); setOpenTplId(t.id); }}
                                    onRename={() => { setEditingTplId(t.id); setEditingName(t.name); }}
                                    onDuplicate={() => { setTemplates(prev => [...prev, copyOf(t, { id: newId(), name: `Copy of ${t.name}` })]); setDirty(true); }}
                                    onSetDefault={() => { setTemplates(prev => withDefault(prev, t.id === defaultId ? null : t.id)); setDirty(true); }}
                                    onDelete={() => { setTemplates(prev => prev.filter(x => x.id !== t.id)); setDirty(true); }}
                                />
                            ))}
                            {/* New template CTA tile */}
                            <div onClick={() => setShowNewModal(true)}
                                style={{ border:`1.5px dashed ${T.border}`, borderRadius:T.r+2, minHeight:230, display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column', gap:6, color:T.inkMuted, cursor:'pointer', background:'rgba(255,255,255,0.4)', transition:'border-color 120ms, background 120ms' }}
                                onMouseEnter={e => { e.currentTarget.style.borderColor=T.goldInk; e.currentTarget.style.background='rgba(200,185,154,0.06)'; }}
                                onMouseLeave={e => { e.currentTarget.style.borderColor=T.border; e.currentTarget.style.background='rgba(255,255,255,0.4)'; }}>
                                <span style={{ fontSize:22, color:T.goldInk }}>+</span>
                                <span style={{ fontSize:12, fontWeight:600, color:T.inkMid }}>New template</span>
                                <span style={{ fontSize:10.5, color:T.inkMuted }}>Start blank or duplicate</span>
                            </div>
                        </div>
                    </CSectionCard>

                    {/* Right: defaults + boilerplate */}
                    <div>
                        <CSectionCard title="Defaults" description="What each new quote starts with. A rep can change both on the quote.">
                            {/* The one list (paymentTerms.js): a stored 'Net-30' is its 'Net 30'. */}
                            <div style={{ marginBottom:12 }}>
                                <label htmlFor="qd-terms" style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>Default payment terms</label>
                                <DefaultSelect id="qd-terms" held="not in your payment terms" opts={PAYMENT_TERMS} value={termsOf(defaults.paymentTerms) || defaults.paymentTerms} onChange={v => setfd('paymentTerms', v)}/>
                                <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>An invoice takes its quote's terms, else these. Not set: {QUOTE_TERMS_FALLBACK} on quotes, {INVOICE_TERMS_FALLBACK} on invoices.</span>
                            </div>
                            {/* The org's default tax rate (§0.241, R3): filled on each new quote, changeable on the quote. */}
                            <div style={{ marginBottom:12 }}>
                                <label htmlFor="qd-tax-rate" style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>Default tax rate %</label>
                                {/* A text box, not type="number": a number box hands the code '' for words it cannot read ("8,25"), which would save as no tax without a word. */}
                                <input id="qd-tax-rate" type="text" inputMode="decimal" autoComplete="off" value={taxRateText} placeholder="None"
                                    onChange={e => onTaxRateText(e.target.value)}
                                    style={{ width:'100%', padding:'7px 10px', border:`1px solid ${taxRateFromInput(taxRateText).error ? T.warn : T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, boxSizing:'border-box' }}/>
                                <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>0 to 100, two decimal places. Filled on each new quote; a rep can change it on the quote. Blank: no tax.</span>
                            </div>
                            <div style={{ borderTop:`1px solid ${T.border}`, margin:'16px 0 12px' }}/>
                            <KeptNote style={{ marginBottom:12 }}/>
                            {KEPT_DEFAULTS.map(f => (
                                <div key={f.key} style={{ marginBottom:12 }}>
                                    <label htmlFor={`qd-${f.key}`} style={{ fontSize:11, fontWeight:600, color:T.inkMid, display:'block', marginBottom:3, fontFamily:T.sans }}>{f.label}</label>
                                    <DefaultSelect id={`qd-${f.key}`} held={f.held} opts={f.opts} value={defaults[f.key]} onChange={v => setfd(f.key, v)}/>
                                </div>
                            ))}
                        </CSectionCard>

                        <CSectionCard title="Boilerplate text" description={KEPT}>
                            {editBoilerplate ? (
                                <textarea value={boilerplate} onChange={e => { setBoilerplate(e.target.value); setDirty(true); }} rows={5}
                                    style={{ width:'100%', padding:12, background:T.surface2, borderRadius:T.r, fontSize:11, color:T.inkMid, lineHeight:1.6, fontFamily:T.serif, fontStyle:'italic', border:`1px solid ${T.border}`, outline:'none', resize:'vertical', boxSizing:'border-box' }}/>
                            ) : (
                                <div style={{ position:'relative', padding:12, background:T.surface2, borderRadius:T.r, fontSize:11, color:T.inkMid, lineHeight:1.6, fontFamily:T.serif, fontStyle:'italic', maxHeight:110, overflow:'hidden' }}>
                                    {boilerplate || 'None written yet.'}
                                    <div style={{ position:'absolute', bottom:0, left:0, right:0, height:30, background:`linear-gradient(180deg, transparent 0%, ${T.surface2} 100%)` }}/>
                                </div>
                            )}
                            <button onClick={() => setEditBoilerplate(v => !v)}
                                style={{ marginTop:10, fontSize:11, color:T.goldInk, fontWeight:600, cursor:'pointer', background:'none', border:'none', padding:0, fontFamily:T.sans }}>
                                {editBoilerplate ? 'Done editing' : 'Edit boilerplate →'}
                            </button>
                        </CSectionCard>
                    </div>
                </div>
            </div>
        </CategoryDetailChrome>
        {showEditBrand && <EditBrandModal initial={brand} initialRev={settings?.revs?.quoteBrand ?? null} onClose={() => setShowEditBrand(false)}
            org={orgIdentity} onOpenProfile={onOpenPanel ? () => { setShowEditBrand(false); onOpenPanel('company-profile'); } : null}/>}
        </>
    );
};
