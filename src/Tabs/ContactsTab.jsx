import React, { useState, useMemo, useRef, useLayoutEffect } from 'react';
import { useLocalLayer } from '../hooks/useLocalLayer';
import ReactDOM from 'react-dom';
import { useApp } from '../AppContext';
import { useTabScope } from '../hooks/useTabScope.js';
import { tickedIds, hiddenTicksWords, allTicked, toggleAllShown } from '../utils/tickedRows.js';
import { canEditCrm } from '../utils/roles.js';
import { activeDealsOf } from '../utils/contactDeals.js';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../utils/storage';
import { unarchived } from '../utils/pickLink.js';
import { isMineOrOpen } from '../utils/recordOwner.js';
import { mineNoteOf } from '../utils/accountOwner.js';
import { daysSince, todayLocal } from '../utils/dateLocal';
import { accountLinks, accountStandings, contactsLastTouch } from '../utils/accountRecords.js';
import { T } from '../tokens.js';
import { mailtoHref } from '../utils/linkHrefs.js';

// ── Design tokens ─────────────────────────────────────────────

const fmtArr = v => {
    const n = parseFloat(v) || 0;
    if (n >= 1e6) return '$' + (n / 1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n / 1e3) + 'K';
    return '$' + n.toLocaleString();
};

const avatarBg = name => {
    const p = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
    let h = 0; for (let i = 0; i < (name||'').length; i++) h = (h*31 + (name||'').charCodeAt(i))|0;
    return p[Math.abs(h) % p.length];
};

const relDate = d => {
    if (!d) return '—';
    const days = daysSince(d);   // calendar days (state §0.240): it read -1 before noon
    if (days == null) return '—';
    if (days === 0)  return 'Today';
    if (days === 1)  return '1d ago';
    if (days < 7)   return days + 'd ago';
    if (days < 30)  return Math.floor(days/7) + 'wk ago';
    if (days < 365) return Math.floor(days/30) + 'mo ago';
    return Math.floor(days/365) + 'yr ago';
};

const Icon = ({ name, size=13, color='currentColor' }) => {
    const p = { width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:color, strokeWidth:1.75, strokeLinecap:'round', strokeLinejoin:'round' };
    switch(name) {
        case 'search':  return <svg {...p}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>;
        case 'plus':    return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
        case 'dots':    return <svg {...p}><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>;
        case 'export':  return <svg {...p}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>;
        case 'import':  return <svg {...p}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10" transform="rotate(180 12 12)"/><line x1="12" y1="3" x2="12" y2="15"/></svg>;
        case 'chevron': return <svg {...p}><path d="M9 6l6 6-6 6"/></svg>;
        case 'building':return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></svg>;
        default: return null;
    }
};

// ─────────────────────────────────────────────────────────────────────────────
// Sub-components defined OUTSIDE ContactsTab so React sees stable references
// across re-renders. Defining components inline inside a parent function causes
// React to treat them as new component types on every render, which forces a
// full unmount+remount of the entire row list — triggering the browser's focus
// restoration and scroll-to-top behaviour after any modal closes.
// ─────────────────────────────────────────────────────────────────────────────

// ── Sort tabs ─────────────────────────────────────────────────
function SortTabs({ contactsSortBy, setContactsSortBy, sorted, companyList }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', borderBottom: `1px solid ${T.border}`, marginBottom: contactsSortBy === 'company' ? 0 : 2 }}>
            {[
                { key: 'lastName',  label: 'Last Name'  },
                { key: 'firstName', label: 'First Name' },
                { key: 'company',   label: 'Company'    },
            ].map(opt => {
                const active = contactsSortBy === opt.key;
                return (
                    <button key={opt.key} onClick={() => setContactsSortBy(opt.key)} style={{
                        padding: '8px 16px', border: 'none',
                        borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent',
                        background: 'transparent',
                        color: active ? T.ink : T.inkMuted,
                        fontSize: 12, fontWeight: active ? 600 : 400,
                        cursor: 'pointer', fontFamily: T.sans,
                        transition: 'color 120ms, border-color 120ms',
                        whiteSpace: 'nowrap', marginBottom: -1,
                    }}
                    onMouseEnter={e => { if (!active) e.currentTarget.style.color = T.inkMid; }}
                    onMouseLeave={e => { if (!active) e.currentTarget.style.color = T.inkMuted; }}>
                        {opt.label}
                    </button>
                );
            })}
            <div style={{ flex: 1 }} />
            <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans, paddingBottom: 4, paddingRight: 4 }}>
                {sorted.length} contact{sorted.length !== 1 ? 's' : ''}
                {contactsSortBy === 'company' && companyList.length > 0 && ` · ${companyList.length} companies`}
            </div>
        </div>
    );
}

// ── Letter jump bar (flat modes only) ─────────────────────────
function LetterBar({ sorted, sortField }) {
    return (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 1, padding: '6px 12px', borderBottom: `1px solid ${T.border}`, background: T.surface2 }}>
            {'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(letter => {
                const hasMatch = sorted.some(c => ((c[sortField]||'')[0]||'').toUpperCase() === letter);
                return (
                    <div key={letter}
                        onClick={() => {
                            if (!hasMatch) return;
                            const el = document.getElementById('contact-letter-' + letter);
                            if (el) el.scrollIntoView({ block: 'start', behavior: 'smooth' });
                        }}
                        style={{
                            fontSize: 10, fontWeight: 700, width: 20, height: 18,
                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                            color: hasMatch ? T.info : T.border,
                            cursor: hasMatch ? 'pointer' : 'default',
                            borderRadius: T.r, userSelect: 'none', transition: 'all 80ms',
                            fontFamily: T.sans,
                        }}
                        onMouseEnter={e => { if (hasMatch) { e.currentTarget.style.background = T.surface2; e.currentTarget.style.color = T.ink; } }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.color = hasMatch ? T.info : T.border; }}>
                        {letter}
                    </div>
                );
            })}
        </div>
    );
}

// ── Table column header (flat modes) ──────────────────────────
function TableHeader({ selectMode, selectedIds, sorted, toggleSelectAll }) {
    return (
        <div style={{
            display: 'grid',
            gridTemplateColumns: selectMode ? '36px 1.8fr 1.4fr 1fr 1fr 1.6fr 28px' : '1.8fr 1.4fr 1fr 1fr 1.6fr 28px',
            alignItems: 'center', height: 34, padding: '0 14px',
            background: T.surface2, borderBottom: `1px solid ${T.border}`,
            fontSize: 10, fontWeight: 700, color: T.inkMuted,
            letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: T.sans,
            position: 'sticky', top: 0, zIndex: 1,
        }}>
            {selectMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={toggleSelectAll}>
                    <div style={{ width: 14, height: 14, borderRadius: T.r, border: `1.5px solid ${allTicked(sorted, selectedIds) ? T.ink : T.borderStrong}`, background: allTicked(sorted, selectedIds) ? T.ink : 'transparent', cursor: 'pointer' }} />
                </div>
            )}
            <div style={{ paddingLeft: 2 }}>Name</div>
            <div>Company</div>
            <div>Title</div>
            <div>Phone</div>
            <div>Email</div>
            <div />
        </div>
    );
}

// ── Row action (kebab) menu ────────────────────────────
// Portaled to document.body with position:fixed so it can never be clipped by a
// row/card/table overflow container. Positioned from the trigger's bounding rect
// (passed in as `rect`), flips up when low on viewport space, and closes on
// scroll/resize. Outside-click close stays with each view's existing id-based
// effect (the portaled menu keeps its idBase, so getElementById still finds it).
function RowActionMenu({ rect, onClose, items, idBase }) {
    React.useEffect(() => {
        if (!rect) return;
        const onMove = () => onClose();
        window.addEventListener('scroll', onMove, true);
        window.addEventListener('resize', onMove);
        return () => { window.removeEventListener('scroll', onMove, true); window.removeEventListener('resize', onMove); };
    }, [rect, onClose]);
    // A popover in the one Escape order (state §0.230): portaled at 12000, it takes the Escape
    // first and marks it.
    useLocalLayer(!!rect, { onClose, place: 'tabPopover' });
    if (!rect) return null;
    const MENU_W = 180;
    const up = (window.innerHeight - rect.bottom) < 180;
    const left = Math.max(8, Math.min(rect.right - MENU_W, window.innerWidth - MENU_W - 8));
    const vstyle = up ? { bottom: window.innerHeight - rect.top + 4 } : { top: rect.bottom + 4 };
    return ReactDOM.createPortal(
        <div id={idBase} onClick={e => e.stopPropagation()}
            style={{ position: 'fixed', left, ...vstyle, width: MENU_W, background: T.surface,
                border: `1px solid ${T.borderStrong}`, borderRadius: 4, padding: 4,
                boxShadow: '0 8px 24px rgba(42,38,34,0.18)', fontFamily: T.sans, zIndex: 12000 }}>
            {items.map((item, idx) => item === null ? (
                <div key={idx} style={{ height: 1, background: T.border, margin: '2px 6px' }}/>
            ) : (
                <div key={idx} onClick={item.fn}
                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 12px',
                        borderRadius: 3, cursor: 'pointer', color: item.danger ? T.danger : T.ink }}
                    onMouseEnter={e => e.currentTarget.style.background = 'rgba(200,185,154,0.10)'}
                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                    <span style={{ fontSize: 12, width: 14, textAlign: 'center' }}>{item.icon}</span>
                    <span style={{ fontSize: 12.5, fontWeight: 500 }}>{item.label}</span>
                </div>
            ))}
        </div>,
        document.body
    );
}

// ── Contact row (flat modes) ───────────────────────────────────
function ContactRow({ contact, isEven, anchorId, selectMode, selectedIds, oppCount, openRowMenu, setOpenRowMenu, toggleSelect, setViewingContact, handleEditContact, handleDeleteOne }) {
    const [menuRect, setMenuRect] = React.useState(null);
    const menuBtnRef = React.useRef(null);
    const [hov, setHov] = useState(false);
    const isSelected = selectedIds.includes(contact.id);
    const initials   = ((contact.firstName||'')[0]||'') + ((contact.lastName||'')[0]||'');
    const opps       = oppCount[contact.id] || 0;

    return (
        <div
            id={anchorId || undefined}
            onMouseEnter={() => setHov(true)}
            onMouseLeave={() => setHov(false)}
            onClick={() => selectMode ? toggleSelect(contact.id) : setViewingContact(contact)}
            style={{
                display: 'grid',
                gridTemplateColumns: selectMode ? '36px 1.8fr 1.4fr 1fr 1fr 1.6fr 28px' : '1.8fr 1.4fr 1fr 1fr 1.6fr 28px',
                alignItems: 'center', height: 48, padding: '0 14px',
                borderBottom: `1px solid ${T.border}`,
                background: isSelected ? 'rgba(42,38,34,0.04)' : hov ? T.surface2 : isEven ? T.surface : T.bg,
                cursor: 'pointer', fontFamily: T.sans, transition: 'background 80ms',
            }}>

            {/* Checkbox */}
            {selectMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={e => { e.stopPropagation(); toggleSelect(contact.id); }}>
                    <div style={{ width: 16, height: 16, borderRadius: T.r, border: `1.5px solid ${isSelected ? T.ink : T.borderStrong}`, background: isSelected ? T.ink : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 120ms' }}>
                        {isSelected && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fbf8f3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5L20 6"/></svg>}
                    </div>
                </div>
            )}

            {/* Name + avatar + badges */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                <div style={{ width: 24, height: 24, borderRadius: '50%', background: avatarBg(contact.firstName + contact.lastName), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, fontWeight: 700, flexShrink: 0, textTransform: 'uppercase' }}>
                    {initials || '?'}
                </div>
                <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexWrap: 'nowrap' }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {contact.firstName} {contact.lastName}
                        </span>
                        {contact.isVip && <span style={{ fontSize: 8, fontWeight: 700, color: T.goldInk, background: 'rgba(200,185,154,0.2)', padding: '1px 5px', borderRadius: 2, border: `1px solid ${T.gold}`, letterSpacing: 0.5, flexShrink: 0 }}>VIP</span>}
                        {contact.isDnc && <span style={{ fontSize: 8, fontWeight: 700, color: T.danger, background: 'rgba(156,58,46,0.1)', padding: '1px 5px', borderRadius: 2, border: `1px solid rgba(156,58,46,0.3)`, letterSpacing: 0.5, flexShrink: 0 }}>DNC</span>}
                        {opps > 0 && <span style={{ fontSize: 9, fontWeight: 700, color: T.info, background: `${T.info}18`, padding: '1px 5px', borderRadius: 999, flexShrink: 0, border: `1px solid ${T.info}30` }}>{opps} opp{opps > 1 ? 's' : ''}</span>}
                    </div>
                    {contact.role && (
                        <div style={{ fontSize: 10, color: T.inkMuted, marginTop: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{contact.role}</div>
                    )}
                </div>
            </div>

            {/* Company */}
            <div style={{ fontSize: 12, color: T.inkMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 8 }}>
                {contact.company || '—'}
            </div>

            {/* Title */}
            <div style={{ fontSize: 12, color: T.inkMuted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 8 }}>
                {contact.title || '—'}
            </div>

            {/* Phone */}
            <div style={{ fontSize: 12, color: T.inkMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 8 }}>
                {contact.phone || '—'}
            </div>

            {/* Email */}
            <div style={{ fontSize: 12, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 8 }}>
                {contact.email
                    ? <a href={mailtoHref(contact.email)} onClick={e => e.stopPropagation()}
                        style={{ color: T.info, textDecoration: 'none', fontFamily: T.sans }}
                        onMouseEnter={e => e.currentTarget.style.textDecoration = 'underline'}
                        onMouseLeave={e => e.currentTarget.style.textDecoration = 'none'}>
                        {contact.email}
                      </a>
                    : <span style={{ color: T.inkMuted }}>—</span>
                }
            </div>

            {/* Actions ⋯ */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative' }}
                onClick={e => e.stopPropagation()}>
                <button
                    id={'contact-row-btn-' + contact.id}
                    ref={menuBtnRef} onClick={e => { e.stopPropagation(); if (openRowMenu !== contact.id) { setMenuRect(menuBtnRef.current?.getBoundingClientRect() || null); setOpenRowMenu(contact.id); } else { setOpenRowMenu(null); } }}
                    style={{ background: openRowMenu === contact.id ? 'rgba(200,185,154,0.25)' : 'none', border: 'none', cursor: 'pointer', padding: 2, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 3 }}>
                    <Icon name="dots" size={14} color={openRowMenu === contact.id ? T.goldInk : hov ? T.inkMid : T.border} />
                </button>
                <RowActionMenu
                    rect={openRowMenu === contact.id ? menuRect : null}
                    idBase={'contact-row-menu-' + contact.id}
                    onClose={() => setOpenRowMenu(null)}
                    items={[
                        { icon: '✎', label: 'Edit contact', fn: () => { handleEditContact(contact); setOpenRowMenu(null); } },
                        { icon: '👁', label: 'View profile',  fn: () => { setViewingContact(contact); setOpenRowMenu(null); } },
                        null,
                        { icon: '🗑', label: 'Delete',        fn: () => { handleDeleteOne(contact); setOpenRowMenu(null); }, danger: true },
                    ]}
                />
            </div>
        </div>
    );
}

// ── Empty state ────────────────────────────────────────────────
function EmptyState({ search, canEdit, handleAddContact }) {
    return (
        <div style={{ padding: '3rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
            {search ? `No contacts matching "${search}".` : 'No contacts yet.'}
            {canEdit && !search && (
                <div style={{ marginTop: 12 }}>
                    <button onClick={handleAddContact} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 14px', background: T.ink, border: 'none', color: T.surface, fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                        <Icon name="plus" size={12} color={T.surface} /> New contact
                    </button>
                </div>
            )}
        </div>
    );
}

// ── Company two-pane (Company sort mode) ──────────────────────
function CompanyTwoPane({
    companyList, selectedCompany, setSelectedCompany,
    accounts, links, opportunities, activities, tasks, oppCount,
    canEdit,
    setViewingContact, setViewingAccount,
    onAddContact,
    handleEditContact, handleDeleteOne,
}) {
    const [coSearch, setCoSearch] = useState('');
    const [stickyTop, setStickyTop] = useState(0);
    const rightPanelRef = useRef(null);
    const [openRowMenu, setOpenRowMenu] = useState(null);
    const [menuRect,    setMenuRect]    = useState(null);

    // Measure the actual pixel distance from the right panel's natural top edge
    // to the top of the viewport on mount. This accounts for the fixed AppHeader
    // + nav-tabs above the tab content without needing to know their CSS height.
    useLayoutEffect(() => {
        if (!rightPanelRef.current) return;
        const rect = rightPanelRef.current.getBoundingClientRect();
        setStickyTop(rect.top);
    }, []);

    // Close company-view kebab on outside click
    React.useEffect(() => {
        if (!openRowMenu) return;
        const close = (e) => {
            const menu = document.getElementById('co-contact-menu-' + openRowMenu);
            const btn  = document.getElementById('co-contact-btn-'  + openRowMenu);
            if (menu && menu.contains(e.target)) return;
            if (btn  && btn.contains(e.target))  return;
            setOpenRowMenu(null);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [openRowMenu]);

    const filteredCompanies = useMemo(() => {
        if (!coSearch.trim()) return companyList;
        const q = coSearch.toLowerCase();
        return companyList.filter(c => c.name.toLowerCase().includes(q));
    }, [companyList, coSearch]);

    // A company is picked by its key (an account's id, else its contacts' text — state §0.339): two accounts of one
    // name are two companies here, each its own card.
    const activeCompany = selectedCompany
        ? companyList.find(c => c.key === selectedCompany) || companyList[0]
        : companyList[0];

    // The account the company is: its contacts' account by their link (railLinks.js linkedAccount, through
    // accountLinks) — it was the first account of the company's name, so twins showed one card for both.
    const matchedAccount = useMemo(() => {
        if (!activeCompany?.accountId) return null;
        return (accounts || []).find(a => a.id === activeCompany.accountId) || null;
    }, [activeCompany, accounts]);

    // Open pipe and Last touch: the account's standing, as its Accounts row reads it — its deals by link, its logs by
    // account, deal or contact, its sub-accounts included (accountRecords.js). Without an account, no deal stands on
    // the company; its last touch is the latest log naming one of its contacts. The card matched activities by
    // `a.company` and tasks by `t.account` — no row has either — and deals by name. An account the list does not
    // hold (another rep's) stands for itself: the caller's own deals and logs on it are read (the batch's review).
    const standing = useMemo(() => {
        if (!activeCompany?.accountId) return null;
        const s = accountStandings([activeCompany.accountId], links, { deals: opportunities, activities, tasks });
        return s.get(String(activeCompany.accountId)) || null;
    }, [activeCompany, links, opportunities, activities, tasks]);
    const pipeline = standing?.pipeline || 0;
    const lastTouch = useMemo(() => {
        if (standing) return standing.lastTouch?.day || null;
        if (!activeCompany) return null;
        return contactsLastTouch(activeCompany.contacts.map(c => c.id), { activities, tasks }) || null;
    }, [standing, activeCompany, activities, tasks]);

    const initials = (activeCompany?.name || '').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();

    if (!activeCompany) return (
        <div style={{ padding: '3rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
            No companies match.
        </div>
    );

    return (
        <div ref={rightPanelRef} style={{ display: 'flex', gap: 14, overflow: 'hidden', height: `calc(100vh - ${stickyTop}px)` }}>

            {/* LEFT — Company list */}
            <div style={{ width: 280, flexShrink: 0, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {/* Search */}
                <div style={{ padding: '10px 12px', borderBottom: `1px solid ${T.border}`, background: T.surface2 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '5px 10px' }}>
                        <Icon name="search" size={12} color={T.inkMuted} />
                        <input
                            value={coSearch}
                            onChange={e => setCoSearch(e.target.value)}
                            placeholder="Search companies…"
                            style={{ border: 'none', outline: 'none', background: 'transparent', fontSize: 12, color: T.ink, width: '100%', fontFamily: T.sans }}
                        />
                        {coSearch && (
                            <button onClick={() => setCoSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                        )}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 8, fontSize: 10, color: T.inkMuted, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans }}>
                        <span>Companies</span>
                        <span>{filteredCompanies.length}</span>
                    </div>
                </div>

                {/* Company list */}
                <div style={{ flex: 1, overflowY: 'auto' }}>
                    {filteredCompanies.map(co => {
                        const active = co.key === (activeCompany?.key);
                        return (
                            <div key={co.key}
                                onClick={() => setSelectedCompany(co.key)}
                                style={{
                                    display: 'flex', alignItems: 'center', gap: 10,
                                    padding: '10px 14px',
                                    borderBottom: `1px solid ${T.border}`,
                                    background: active ? T.surface2 : 'transparent',
                                    borderLeft: `3px solid ${active ? T.ink : 'transparent'}`,
                                    cursor: 'pointer', transition: 'background 80ms',
                                }}
                                onMouseEnter={e => { if (!active) e.currentTarget.style.background = T.bg; }}
                                onMouseLeave={e => { e.currentTarget.style.background = active ? T.surface2 : 'transparent'; }}>
                                <div style={{ width: 32, height: 32, borderRadius: T.r, background: avatarBg(co.name), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0 }}>
                                    {co.name.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}
                                </div>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontSize: 12, fontWeight: active ? 700 : 600, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{co.name}</div>
                                    <div style={{ fontSize: 10, color: T.inkMuted, marginTop: 1 }}>{co.contacts.length} contact{co.contacts.length !== 1 ? 's' : ''}</div>
                                </div>
                                {active && <Icon name="chevron" size={12} color={T.inkMuted} />}
                            </div>
                        );
                    })}
                    {filteredCompanies.length === 0 && (
                        <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 12, fontFamily: T.sans }}>No companies match.</div>
                    )}
                </div>
            </div>

            {/* RIGHT — Company detail + contacts */}
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                {/* Company header card */}
                <div style={{
                    background: T.surface, border: `1px solid ${T.border}`,
                    borderLeft: `3px solid ${T.gold}`,
                    borderRadius: `0 ${T.r+1}px ${T.r+1}px 0`,
                    padding: '14px 20px',
                    display: 'flex', alignItems: 'center', gap: 16,
                    marginBottom: 12, flexShrink: 0,
                }}>
                    {/* Company monogram */}
                    <div style={{
                        width: 48, height: 48, borderRadius: T.r,
                        background: T.ink, color: T.gold,
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        fontFamily: T.serif, fontStyle: 'italic', fontSize: 20, letterSpacing: -0.5,
                        flexShrink: 0,
                    }}>{initials}</div>

                    {/* Name + meta */}
                    <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontSize: 22, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, color: T.ink, letterSpacing: -0.5, lineHeight: 1, marginBottom: 4 }}>
                            {activeCompany.name}
                        </div>
                        {matchedAccount && (
                            <div style={{ fontSize: 12, color: T.inkMuted }}>
                                {matchedAccount.verticalMarket || matchedAccount.industry || ''}
                                {matchedAccount.employeeCount ? ` · ${matchedAccount.employeeCount} employees` : ''}
                            </div>
                        )}
                    </div>

                    {/* Stats */}
                    <div style={{ display: 'flex', gap: 20, alignItems: 'center', flexShrink: 0 }}>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 9, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.8, fontFamily: T.sans }}>Contacts</div>
                            <div style={{ fontSize: 18, fontWeight: 700, color: T.ink, fontFamily: T.sans, lineHeight: 1.2 }}>{activeCompany.contacts.length}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 9, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.8, fontFamily: T.sans }}>Open pipe</div>
                            <div style={{ fontSize: 18, fontWeight: 700, color: pipeline > 0 ? T.ink : T.inkMuted, fontFamily: T.sans, lineHeight: 1.2 }} title={standing?.subAccounts > 0 ? `Includes ${standing.subAccounts} sub-account${standing.subAccounts !== 1 ? 's' : ''} beneath it` : undefined}>{pipeline > 0 ? fmtArr(pipeline) : '—'}</div>
                        </div>
                        <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: 9, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.8, fontFamily: T.sans }}>Last touch</div>
                            <div style={{ fontSize: 14, color: T.inkMid, fontWeight: 500, fontFamily: T.sans, lineHeight: 1.4 }}>{relDate(lastTouch)}</div>
                        </div>
                        {/* Divider */}
                        <div style={{ width: 1, height: 36, background: T.border }} />
                        {/* Open account button */}
                        {matchedAccount && (
                            <button
                                onClick={() => setViewingAccount(matchedAccount)}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: T.r, color: T.inkMid, fontSize: 12, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' }}
                                onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                <Icon name="building" size={12} color={T.inkMid} />
                                Open account
                            </button>
                        )}
                        {/* A new contact, in the contact rail, as the list's "New contact" opens one (state §0.190): this set showContactModal, which nothing drew since the rail replaced ContactModal — it opened nothing, and held the body's scroll lock. */}
                        {canEdit && (
                            <button
                                onClick={onAddContact}
                                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: T.ink, border: 'none', borderRadius: T.r, color: T.surface, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                                <Icon name="plus" size={12} color={T.surface} />
                                Add contact
                            </button>
                        )}
                    </div>
                </div>

                {/* Section label */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10, flexShrink: 0 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.8, fontFamily: T.sans }}>
                        People at {activeCompany.name}
                    </div>
                    <div style={{ flex: 1, height: 1, background: T.border }} />
                </div>

                {/* Contact cards for selected company */}
                <div style={{ flex: 1, overflowY: 'auto', minHeight: 0 }}>
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+1, overflow: 'hidden' }}>
                        {activeCompany.contacts.length === 0 ? (
                            <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>No contacts at this company.</div>
                        ) : (
                            activeCompany.contacts.map((c, i) => {
                                const cInitials = ((c.firstName||'')[0]||'') + ((c.lastName||'')[0]||'');
                                const opps = oppCount[c.id] || 0;
                                return (
                                    <div key={c.id}
                                        onClick={() => setViewingContact(c)}
                                        style={{
                                            display: 'flex', alignItems: 'center', gap: 12,
                                            padding: '12px 16px',
                                            borderBottom: i < activeCompany.contacts.length - 1 ? `1px solid ${T.border}` : 'none',
                                            cursor: 'pointer', transition: 'background 80ms',
                                            background: 'transparent',
                                        }}
                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                        {/* Avatar */}
                                        <div style={{ width: 32, height: 32, borderRadius: '50%', background: avatarBg(c.firstName + c.lastName), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0, textTransform: 'uppercase' }}>
                                            {cInitials || '?'}
                                        </div>
                                        {/* Name + title */}
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                                                <span style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>{c.firstName} {c.lastName}</span>
                                                {c.isVip && <span style={{ fontSize: 8, fontWeight: 700, color: T.goldInk, background: 'rgba(200,185,154,0.2)', padding: '1px 5px', borderRadius: 2, border: `1px solid ${T.gold}`, letterSpacing: 0.5 }}>VIP</span>}
                                                {c.isDnc && <span style={{ fontSize: 8, fontWeight: 700, color: T.danger, background: 'rgba(156,58,46,0.1)', padding: '1px 5px', borderRadius: 2, letterSpacing: 0.5 }}>DNC</span>}
                                                {opps > 0 && <span style={{ fontSize: 9, fontWeight: 700, color: T.info, background: `${T.info}18`, padding: '1px 5px', borderRadius: 999, border: `1px solid ${T.info}30` }}>{opps} opp{opps > 1 ? 's' : ''}</span>}
                                            </div>
                                            <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2 }}>{c.title || c.role || '—'}</div>
                                        </div>
                                        {/* Email + phone */}
                                        <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                            {c.email && <div style={{ fontSize: 11, color: T.info, marginBottom: 2 }}>{c.email}</div>}
                                            {c.phone && <div style={{ fontSize: 11, color: T.inkMuted }}>{c.phone}</div>}
                                        </div>
                                        {/* Actions ⋯ — full dropdown matching list view */}
                                        {canEdit && (
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', position: 'relative', flexShrink: 0 }}
                                                onClick={e => e.stopPropagation()}>
                                                <button
                                                    id={'co-contact-btn-' + c.id}
                                                    onClick={e => {
                                                        e.stopPropagation();
                                                        if (openRowMenu !== c.id) {
                                                            setMenuRect(e.currentTarget.getBoundingClientRect() || null);
                                                            setOpenRowMenu(c.id);
                                                        } else {
                                                            setOpenRowMenu(null);
                                                        }
                                                    }}
                                                    style={{ background: openRowMenu === c.id ? 'rgba(200,185,154,0.25)' : 'none', border: 'none', cursor: 'pointer', padding: 4, display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 3 }}>
                                                    <Icon name="dots" size={14} color={openRowMenu === c.id ? T.goldInk : T.inkMuted} />
                                                </button>
                                                <RowActionMenu
                                                    rect={openRowMenu === c.id ? menuRect : null}
                                                    idBase={'co-contact-menu-' + c.id}
                                                    onClose={() => setOpenRowMenu(null)}
                                                    items={[
                                                        { icon: '✎', label: 'Edit contact',  fn: () => { handleEditContact(c); setOpenRowMenu(null); } },
                                                        { icon: '👁', label: 'View profile',   fn: () => { setViewingContact(c); setOpenRowMenu(null); } },
                                                        null,
                                                        { icon: '🗑', label: 'Delete',         fn: () => { handleDeleteOne && handleDeleteOne(c); setOpenRowMenu(null); }, danger: true },
                                                    ]}
                                                />
                                            </div>
                                        )}
                                    </div>
                                );
                            })
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────────────────────
// Main tab component
// ─────────────────────────────────────────────────────────────────────────────
export default function ContactsTab() {
    const {
        contacts, setContacts,
        opportunities, accounts, activities, tasks, settings,
        myIdHere, activeOrgId, userRole, canSeeAll,
        showConfirm, softDelete,
        visibleContacts: allVisibleContacts,
        handleDeleteContacts,
        contactRailId, setContactRailId, contactRailMode, setContactRailMode,
        setViewingContact,
        setViewingAccount,
        contactsSortBy, setContactsSortBy,
        selectedContacts, setSelectedContacts,
        exportToCSV, exportingCSV,
        setCsvImportType, setShowCsvImportModal, setUndoToast,
        isMobile,
    } = useApp();

    // Who may change CRM records (src/utils/roles.js): Admin, Manager, a rep. A
    // Dispatcher and ReadOnly view; the server's requireWrite is the boundary.
    const canEdit    = canEditCrm(userRole);

    // ── Mine/All scope (§0.52) ─────────────────────────────
    // Persisted PREFERENCE only — never data. An unrecognised stored value
    // renders as Mine (§16's unmatched-select rule). Mine is the rule's
    // isMineOrOpen (state §0.356, B6 — Q3 A): the member's own by app id and
    // the unassigned, in the org — nothing for a viewer with no member record
    // here, said beside the list (Jeff, 14 Dec: "None, say why"). Unassigned
    // rows stay visible under Mine, matching the server's read policy.
    const [scope, setScopePersist] = useTabScope('contacts', activeOrgId);   // kept per org (state §0.374)
    // A merged-away contact leaves the tab (state §0.206 — Jeff, 16 Oct: "Hide contacts too"): its rows, counts,
    // letters, Company view, Select all and Export read this one list. The app's list keeps it — a deal's committee
    // and a chip name its survivor through it, a name only it holds, typed as a task's contact, is refused naming its
    // survivor (taskLinks.js), and the Admin's one-request clear compares the whole list, so a Select all here never
    // clears a merged-away contact (useContacts.js; guide §18b99).
    const visibleContacts = useMemo(() => {
        const live = unarchived(allVisibleContacts);
        return scope === 'mine' ? live.filter(r => isMineOrOpen(r, myIdHere, { orgId: activeOrgId })) : live;
    }, [scope, allVisibleContacts, myIdHere, activeOrgId]);
    const mineNote = mineNoteOf({ me: myIdHere, mine: scope === 'mine', noun: 'contacts', one: 'contact' });   // none here, said (§0.356)

    // ── State ─────────────────────────────────────────────────
    const [search,          setSearch]          = useState('');
    const [selectMode,      setSelectMode]      = useState(false);
    const [selectedIds,     setSelectedIds]     = useState([]);
    const [selectedCompany, setSelectedCompany] = useState(null);
    const [openRowMenu,     setOpenRowMenu]     = useState(null);

    // The Company layout's rows tick nothing (state §0.179; Jeff: "Hide Select there"): Select
    // and Delete (N) are offered in the name-sorted list alone, and choosing Company leaves
    // Select mode.
    const selectableLayout = contactsSortBy !== 'company';
    const chooseSort = (key) => {
        setContactsSortBy(key);
        if (key === 'company') { setSelectMode(false); setSelectedIds([]); }
    };

    // ── Sort field mapping ────────────────────────────────────
    const sortField = contactsSortBy === 'firstName' ? 'firstName'
                    : contactsSortBy === 'company'   ? 'company'
                    : 'lastName';

    // ── Filtered + sorted contacts ────────────────────────────
    const sorted = useMemo(() => {
        let list = visibleContacts;
        if (search.trim()) {
            // Tokenise so "paul c" and "paul crivello" both work.
            // Build a combined haystack per contact, then require EVERY
            // token to appear somewhere in that haystack.
            const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
            list = list.filter(c => {
                const haystack = [
                    (c.firstName||''),
                    (c.lastName||''),
                    // full name in both orders so "paul crivello" and "crivello paul" both hit
                    ((c.firstName||'') + ' ' + (c.lastName||'')),
                    ((c.lastName||'') + ' ' + (c.firstName||'')),
                    (c.company||''),
                    (c.email||''),
                    (c.title||''),
                ].join(' ').toLowerCase();
                return tokens.every(token => haystack.includes(token));
            });
        }
        return [...list].sort((a, b) => {
            if (contactsSortBy === 'lastName')  return (a.lastName||'').localeCompare(b.lastName||'');
            if (contactsSortBy === 'firstName') return (a.firstName||'').localeCompare(b.firstName||'');
            const cmp = (a.company||'').localeCompare(b.company||'');
            return cmp !== 0 ? cmp : (a.lastName||'').localeCompare(b.lastName||'');
        });
    }, [visibleContacts, search, contactsSortBy]);

    // ── Open deals per contact (state §0.176) — the rail's list, counted ──
    const oppCount = useMemo(() => {
        const map = {};
        (visibleContacts || []).forEach(c => { map[c.id] = activeDealsOf(c, opportunities).length; });
        return map;
    }, [visibleContacts, opportunities]);

    // ── Company list for two-pane (Company sort mode) ─────────
    // Each contact under the account it belongs to (state §0.339): by its link, else the one live account its company
    // names (accountLinks — the rail's rule), keyed by the account's id and named as it is now; a contact on no account
    // the list holds under its own company text. It grouped by the text alone: a contact linked to an account with
    // other text stood apart from its account, and twins of one name were one company.
    const links = useMemo(() => accountLinks({ accounts, deals: opportunities, contacts }), [accounts, opportunities, contacts]);
    const companyList = useMemo(() => {
        if (contactsSortBy !== 'company') return [];
        const coMap = {};
        sorted.forEach(c => {
            const accountId = links.contactAccountOf(c.id);
            // an account the list does not hold (another rep's) keeps its id and is named by the company typed
            const name = (accountId && links.nameOf(accountId)) || (c.company || '').trim() || '(No Company)';
            const key = accountId ? `acc:${accountId}` : `co:${name}`;
            if (!coMap[key]) coMap[key] = { key, name, accountId: accountId || null, contacts: [] };
            coMap[key].contacts.push(c);
        });
        return Object.values(coMap).sort((a, b) => a.name.localeCompare(b.name));
    }, [sorted, contactsSortBy, links]);

    // Auto-select first company when list changes
    React.useEffect(() => {
        if (contactsSortBy === 'company' && companyList.length > 0 && !selectedCompany) {
            setSelectedCompany(companyList[0].key);
        }
        if (contactsSortBy === 'company' && companyList.length > 0 && selectedCompany) {
            if (!companyList.find(c => c.key === selectedCompany)) {
                setSelectedCompany(companyList[0].key);
            }
        }
    }, [companyList, contactsSortBy]);

    // ── Kebab close-on-outside-click ─────────────────────────
    React.useEffect(() => {
        if (!openRowMenu) return;
        const close = (e) => {
            const menu = document.getElementById('contact-row-menu-' + openRowMenu);
            const btn  = document.getElementById('contact-row-btn-'  + openRowMenu);
            if (menu && menu.contains(e.target)) return;
            if (btn  && btn.contains(e.target))  return;
            setOpenRowMenu(null);
        };
        document.addEventListener('mousedown', close);
        return () => document.removeEventListener('mousedown', close);
    }, [openRowMenu]);

    // ── Handlers ─────────────────────────────────────────────
    const handleAddContact  = () => { setContactRailId('new'); setContactRailMode('new'); };
    const handleEditContact = (c) => { setContactRailId(c.id); setContactRailMode('edit'); };

    // The row menus' Delete and the bulk Delete go through the contacts hook's one delete
    // path (state §0.178): a confirm, a contact on an open deal kept, Undo. The row menu
    // deleted at once, with no confirm and no open-deal check, and the bulk Delete
    // skipped the check.
    const handleDeleteOne = (contact) => handleDeleteContacts([contact.id]);   // by id, an Admin's too (state §0.274)
    // It acts on the ticked rows on screen alone (state §0.374, guide §18b187 rule 2); one the search or the scope hides
    // keeps its tick, and the bar says how many.
    const { rows: ticked, hidden: hiddenTicks } = tickedIds(sorted, selectedIds, unarchived(allVisibleContacts));
    const handleDeleteSelected = () => {
        if (!ticked.length) return;
        const ids = ticked.map(c => c.id);
        handleDeleteContacts(ids, { onConfirm: () => {
            setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
            if (!hiddenTicks) setSelectMode(false);
        } });
    };

    const toggleSelect    = id  => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    const toggleSelectAll = ()  => setSelectedIds(prev => toggleAllShown(sorted, prev));

    const handleExport = () => {
        // Buyer Persona, not Role (state §0.337; Jeff, 7 Dec: "Buyer Persona"): a contact has no role — the column was
        // empty for every contact. A persona is held by its name or, set from Reports, its id: an id is written as the
        // persona's name, as Reports reads it; any other value as it stands.
        const personaNamed = (v) => {
            const p = (settings?.buyerPersonas || []).find(x => x && typeof x === 'object' && x.id && x.id === v);
            return p ? (p.name || '') : (v || '');
        };
        const headers = ['First Name', 'Last Name', 'Company', 'Title', 'Email', 'Phone', 'Buyer Persona'];
        const csvRows = sorted.map(c => [c.firstName||'', c.lastName||'', c.company||'', c.title||'', c.email||'', c.phone||'', personaNamed(c.buyerPersona)]);
        exportToCSV(`contacts-${todayLocal()}.csv`, headers, csvRows, 'contacts');
    };

    // ── Rows with letter anchors (flat modes) ─────────────────
    const rows = useMemo(() => {
        if (contactsSortBy === 'company') return [];
        const result = [];
        let lastLetter = '';
        sorted.forEach((contact, i) => {
            const firstChar = ((contact[sortField]||'')[0]||'').toUpperCase();
            let anchorId = null;
            if (firstChar !== lastLetter) { lastLetter = firstChar; anchorId = 'contact-letter-' + firstChar; }
            result.push({ type: 'row', key: contact.id, contact, isEven: i % 2 === 0, anchorId });
        });
        return result;
    }, [sorted, contactsSortBy, sortField]);

    return (
        <div className="tab-page" style={{ fontFamily: T.sans, display: 'flex', flexDirection: 'column' }}>

            {/* ── Page header ── */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 20, paddingBottom: 12, flexShrink: 0 }}>
                <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 28, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 5 }}>
                        Contacts
                    </div>
                    <div style={{ fontSize: 12, color: T.inkMuted }}>
                        <span style={{ fontWeight: 600, color: T.ink }}>{sorted.length}</span> contacts
                        {search && <span> matching <em>"{search}"</em></span>}
                    </div>
                </div>

                {/* Right buttons */}
                <div style={{ display: 'flex', gap: 8 }}>
                    {/* Scope segmented control — §0.52 */}
                    <div style={{ display: 'inline-flex', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, overflow: 'hidden', flexShrink: 0, alignSelf: 'center' }}>
                        {[{ k: 'mine', l: 'Mine' }, { k: 'all', l: 'All' }].map(s => {
                            const active = scope === s.k;
                            return (
                                <button key={s.k} onClick={() => setScopePersist(s.k)} style={{ padding: '5px 12px', fontSize: 12, fontWeight: active ? 600 : 400, background: active ? T.ink : 'transparent', color: active ? T.surface : T.inkMid, border: 'none', cursor: 'pointer', fontFamily: T.sans, transition: 'all 100ms' }}>
                                    {s.l}
                                </button>
                            );
                        })}
                    </div>
                    {/* Live search */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, background: T.surface, minWidth: 180 }}>
                        <Icon name="search" size={13} color={T.inkMuted} />
                        <input
                            value={search}
                            onChange={e => setSearch(e.target.value)}
                            onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) setSearch(''); }}
                            placeholder="Search contacts…"
                            style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: 12, color: T.ink, fontFamily: T.sans, width: '100%' }}
                        />
                        {search && (
                            <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                        )}
                    </div>

                    {/* Delete (select mode) */}
                    {canEdit && selectableLayout && selectMode && hiddenTicks > 0 && <span role="status" style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans, alignSelf: 'center' }}>{hiddenTicksWords(hiddenTicks)}</span>}
                    {canEdit && selectableLayout && selectMode && ticked.length > 0 && (
                        <button onClick={handleDeleteSelected} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 12px', background: T.danger, border: 'none', color: '#fff', fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                            Delete ({ticked.length})
                        </button>
                    )}

                    {/* Import */}
                    {canEdit && (
                        <button
                            onClick={() => { setCsvImportType('contacts'); setShowCsvImportModal(true); }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 11px', background: 'transparent', border: `1px solid ${T.border}`, color: T.inkMid, fontSize: 12, fontWeight: 400, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}
                            onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                            <Icon name="import" size={12} color={T.inkMid} /> Import
                        </button>
                    )}

                    {/* Export */}
                    <button
                        onClick={handleExport}
                        disabled={!!exportingCSV}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 11px', background: 'transparent', border: `1px solid ${T.border}`, color: T.inkMid, fontSize: 12, fontWeight: 400, borderRadius: T.r, cursor: exportingCSV ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: exportingCSV ? 0.5 : 1 }}
                        onMouseEnter={e => { if (!exportingCSV) e.currentTarget.style.background = T.surface2; }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                        <Icon name="export" size={12} color={T.inkMid} />
                        {exportingCSV === 'contacts' ? 'Exporting…' : 'Export'}
                    </button>

                    {/* Select toggle — the name-sorted list's alone (selectableLayout) */}
                    {canEdit && selectableLayout && (
                        <button onClick={() => { setSelectMode(m => !m); setSelectedIds([]); }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 11px', background: selectMode ? T.surface2 : 'transparent', border: `1px solid ${selectMode ? T.borderStrong : T.border}`, color: T.inkMid, fontSize: 12, fontWeight: selectMode ? 600 : 400, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                            {selectMode ? 'Cancel' : 'Select'}
                        </button>
                    )}

                    {/* New contact */}
                    {canEdit && (
                        <button onClick={handleAddContact} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 12px', background: T.ink, border: 'none', color: T.surface, fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                            <Icon name="plus" size={12} color={T.surface} /> New contact
                        </button>
                    )}
                </div>
            </div>

            {mineNote && <div role="status" style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, padding: '0 0 8px', flexShrink: 0 }}>{mineNote}</div>}

            {/* ── Sort tabs ── */}
            <div style={{ flexShrink: 0 }}>
                <SortTabs
                    contactsSortBy={contactsSortBy}
                    setContactsSortBy={chooseSort}
                    sorted={sorted}
                    companyList={companyList}
                />
            </div>

            {/* ── Company two-pane (Company mode) ── */}
            {contactsSortBy === 'company' && (
                <div style={{ paddingTop: 12 }}>
                    {sorted.length === 0
                        ? <EmptyState search={search} canEdit={canEdit} handleAddContact={handleAddContact} />
                        : <CompanyTwoPane
                            companyList={companyList}
                            selectedCompany={selectedCompany}
                            setSelectedCompany={setSelectedCompany}
                            accounts={accounts}
                            links={links}
                            opportunities={opportunities}
                            activities={activities}
                            tasks={tasks}
                            oppCount={oppCount}
                            canEdit={canEdit}
                            setViewingContact={setViewingContact}
                            setViewingAccount={setViewingAccount}
                            onAddContact={handleAddContact}
                            handleEditContact={handleEditContact}
                            handleDeleteOne={handleDeleteOne}
                          />
                    }
                </div>
            )}

            {/* ── Flat table (Last Name / First Name modes) ── */}
            {contactsSortBy !== 'company' && (
                <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+1, overflow: 'hidden' }}>
                        {sorted.length === 0 ? (
                            <EmptyState search={search} canEdit={canEdit} handleAddContact={handleAddContact} />
                        ) : (
                            <>
                                <LetterBar sorted={sorted} sortField={sortField} />
                                <TableHeader
                                    selectMode={selectMode}
                                    selectedIds={selectedIds}
                                    sorted={sorted}
                                    toggleSelectAll={toggleSelectAll}
                                />
                                {rows.map(r => (
                                    <ContactRow
                                        key={r.key}
                                        contact={r.contact}
                                        isEven={r.isEven}
                                        anchorId={r.anchorId}
                                        selectMode={selectMode}
                                        selectedIds={selectedIds}
                                        oppCount={oppCount}
                                        openRowMenu={openRowMenu}
                                        setOpenRowMenu={setOpenRowMenu}
                                        toggleSelect={toggleSelect}
                                        setViewingContact={setViewingContact}
                                        handleEditContact={handleEditContact}
                                        handleDeleteOne={handleDeleteOne}
                                    />
                                ))}
                            </>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}
