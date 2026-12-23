import React, { useState, useMemo, useRef } from 'react';
import { useLocalLayer } from '../hooks/useLocalLayer';
import { useApp } from '../AppContext';
import { useTabScope } from '../hooks/useTabScope.js';
import { tickedIds, hiddenTicksWords, allTicked, toggleAllShown } from '../utils/tickedRows.js';
import { canEditCrm, crmReadScope } from '../utils/roles.js';
import { T } from '../tokens.js';
import { rankMatches } from '../utils/searchMatch.js';
import { unarchived } from '../utils/pickLink.js';
import { inGroup, groupWords, segmentTextOf, segmentDrawn } from '../utils/accountGroups.js';
import HeldSelect from '../components/ui/HeldSelect.jsx';
import { nounFor } from '../utils/plural.js';
import { asHeld } from '../utils/columnFit.js';
// Imported under another name: a standing's own `daysSince` (its key) reads beside it.
import { daysSince as daysSinceDay, todayLocal } from '../utils/dateLocal';
import { accountLinks, accountStandings } from '../utils/accountRecords.js';
import { flaggedDoNotContact, employeesShown } from '../utils/accountFacts.js';   // its own columns (§0.377)
import { bookLanes, inBook, touchFilterHolds, listOrder, exportOrder } from '../utils/accountBook.js';
import { contactsByAccount } from '../utils/mergeWindow.js';
import { isMineOrOpen, rosterById, ownerShownOf, ownerExportName } from '../utils/recordOwner.js';
import { UNASSIGNED, ownerChoicesOf, heldOwnerWords, ownerFilterHolds, assignRepChoicesOf, assignRepHolds, heldAssignRepWords, ownerCellOf, ownerSortKey, mineNoteOf, formerOwnedOf } from '../utils/accountOwner.js';

// ── Design tokens ─────────────────────────────────────────────

const fmtArr = v => {
    const n = parseFloat(v) || 0;
    if (n >= 1e6) return '$' + (n/1e6).toFixed(1) + 'M';
    if (n >= 1e3) return '$' + Math.round(n/1e3) + 'K';
    return '$' + n.toLocaleString();
};

const avatarBg = name => {
    const p = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
    let h = 0; for (let i = 0; i < (name||'').length; i++) h = (h*31 + (name||'').charCodeAt(i))|0;
    return p[Math.abs(h) % p.length];
};

// ── Warmth ────────────────────────────────────────────────────
// A row's pipeline, deals, last touch and warmth are its standing (accountRecords.js accountStandings, state §0.339):
// its deals by their link, its activities and tasks by their account, deal or contacts, rolled up over its
// sub-accounts; a touch done and dated today or earlier. The rule this file held matched activities by `a.company` and
// tasks by `t.account` — no row has either — and deals by name.

// What a rolled-up row says it counts (Jeff, 7 Dec: "Roll them up").
const includesWords = (n) => `Pipeline, deals and last contact include ${n} sub-account${n !== 1 ? 's' : ''} beneath it`;

const warmthColor = w => w === 'hot' ? T.danger : w === 'warm' ? T.warn : w === 'cool' ? T.info : T.inkMuted;

// Correct relative date — takes date string directly
const relDate = d => {
    if (!d) return '—';
    const days = daysSinceDay(d);   // calendar days (state §0.240): it read -1 before noon
    if (days == null) return '—';
    if (days === 0)   return 'Today';
    if (days === 1)   return '1d ago';
    if (days < 7)    return days+'d ago';
    if (days < 30)   return Math.floor(days/7)+'wk ago';
    if (days < 365)  return Math.floor(days/30)+'mo ago';
    return Math.floor(days/365)+'yr ago';
};

// ── Icons ─────────────────────────────────────────────────────
const Icon = ({ name, size=13, color='currentColor' }) => {
    const p = { width:size, height:size, viewBox:'0 0 24 24', fill:'none', stroke:color, strokeWidth:1.75, strokeLinecap:'round', strokeLinejoin:'round' };
    switch(name) {
        case 'signal':        return <svg {...p}><path d="M2 20h.01M7 20v-4M12 20v-8M17 20V4M22 20v-8"/></svg>;
        case 'book':          return <svg {...p}><path d="M4 19V5a2 2 0 012-2h13v14H6a2 2 0 000 4h13"/><path d="M4 19a2 2 0 002 2h13"/></svg>;
        case 'list':          return <svg {...p}><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>;
        case 'filter':        return <svg {...p}><path d="M4 5h16l-6 8v6l-4-2v-4L4 5z"/></svg>;
        case 'import':        return <svg {...p}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10" transform="rotate(180 12 12)"/><line x1="12" y1="3" x2="12" y2="15"/></svg>;
        case 'export':        return <svg {...p}><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4M17 8l-5-5-5 5M12 3v12"/></svg>;
        case 'plus':          return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
        case 'search':        return <svg {...p}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>;
        case 'chevron-right': return <svg {...p}><path d="M9 6l6 6-6 6"/></svg>;
        case 'chevron-down':  return <svg {...p}><path d="M6 9l6 6 6-6"/></svg>;
        case 'dots':          return <svg {...p}><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>;
        case 'building':      return <svg {...p}><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/></svg>;
        default: return null;
    }
};

// ── Sortable column header ────────────────────────────────────
function SortHeader({ label, field, currentField, currentDir, onSort, style = {} }) {
    const active = currentField === field;
    return (
        <div onClick={() => onSort(field)} style={{ display: 'flex', alignItems: 'center', gap: 3, cursor: 'pointer', userSelect: 'none', color: active ? T.ink : T.inkMuted, ...style }}>
            {label}
            <span style={{ fontSize: 8, opacity: active ? 1 : 0.3, lineHeight: 1 }}>
                {active ? (currentDir === 'asc' ? '▲' : '▼') : '▲'}
            </span>
        </div>
    );
}

// ── Account card for Business Book lanes ─────────────────────
function AccountCard({ account, warmthData, onClick, selectMode, isSelected, onToggleSelect }) {
    const [hov, setHov] = useState(false);
    const { pipeline, activeOpps, lastTouch, subAccounts } = warmthData;
    const initials = (account.name||'').split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase();

    return (
        <div
            title={subAccounts > 0 ? includesWords(subAccounts) : undefined}
            onClick={() => selectMode ? onToggleSelect(account.id) : onClick()}
            onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
            style={{
                position: 'relative',
                background: isSelected ? 'rgba(42,38,34,0.05)' : T.surface,
                border: `1px solid ${isSelected ? T.ink : hov ? T.borderStrong : T.border}`,
                borderRadius: T.r+1, padding: '12px 14px', minWidth: 180, maxWidth: 200,
                flexShrink: 0, cursor: 'pointer',
                boxShadow: hov ? '0 4px 12px rgba(42,38,34,0.1)' : 'none',
                transition: 'all 120ms', fontFamily: T.sans,
            }}>
            {selectMode && (
                <div style={{ position: 'absolute', top: 8, right: 8 }}
                    onClick={e => { e.stopPropagation(); onToggleSelect(account.id); }}>
                    <div style={{ width: 16, height: 16, borderRadius: 3, border: `1.5px solid ${isSelected ? T.ink : T.borderStrong}`, background: isSelected ? T.ink : T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 120ms' }}>
                        {isSelected && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fbf8f3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5L20 6"/></svg>}
                    </div>
                </div>
            )}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: avatarBg(account.name), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, fontWeight: 700, flexShrink: 0 }}>{initials}</div>
                <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.name}</div>
                    {account.verticalMarket && <div style={{ fontSize: 10, color: T.inkMuted }}>{account.verticalMarket}</div>}
                    {employeesShown(account) != null && <div style={{ fontSize: 10, color: T.inkMuted }}>{employeesShown(account)} emp</div>}
                </div>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 4 }}>
                {[
                    { label: 'Pipeline', value: pipeline > 0 ? fmtArr(pipeline) : '—' },
                    { label: 'Deals',    value: activeOpps.length || '—' },
                    { label: 'Touch',    value: lastTouch?.day ? relDate(lastTouch.day) : '—' },
                ].map(({ label, value }) => (
                    <div key={label}>
                        <div style={{ fontSize: 9, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>{label}</div>
                        <div style={{ fontSize: 11, fontWeight: 600, color: T.ink, marginTop: 1 }}>{value}</div>
                    </div>
                ))}
            </div>
        </div>
    );
}

// ── Sub-account side drawer ───────────────────────────────────
// contactCounts: each account's live contacts as its rail reads them (mergeWindow.js contactsByAccount) — by the
// contact's link, else the one live account its company names. It counted contacts whose company text was the
// sub-account's name: a linked contact with other text was left out, and twins each counted the other's.
function SubAccountDrawer({ parentAccount, subAccounts, contactCounts, onClose, onView }) {
    const [q, setQ] = useState('');
    const inputRef = useRef(null);

    // Focus search on open
    React.useEffect(() => {
        const t = setTimeout(() => inputRef.current?.focus(), 80);
        return () => clearTimeout(t);
    }, []);

    // Escape closes it, the one on top only (state §0.230): its place in the one order. Its own
    // listener, on window, left the Escape unmarked, and App closed a layer of its own — or the
    // undo toast — on the same keypress.
    useLocalLayer(true, { onClose });

    const filtered = rankMatches(subAccounts, q, s => s.name);   // every one: the drawer is their list

    const totalContacts = subAccounts.reduce((sum, s) => sum + (contactCounts.get(s.id) || 0), 0);

    return (
        <>
            {/* Backdrop — clicking closes drawer */}
            <div
                onClick={onClose}
                style={{ position: 'fixed', inset: 0, zIndex: 290, background: 'transparent' }}
            />

            {/* Drawer panel */}
            <div style={{
                position: 'fixed', top: 0, right: 0, bottom: 0,
                width: 340, zIndex: 300,
                background: T.surface,
                borderLeft: `1px solid ${T.borderStrong}`,
                boxShadow: '-8px 0 32px rgba(42,38,34,0.14)',
                display: 'flex', flexDirection: 'column',
                fontFamily: T.sans,
                animation: 'slideInDrawer 160ms ease-out',
            }}>
                {/* Drawer header */}
                <div style={{ padding: '16px 18px 12px', borderBottom: `1px solid ${T.border}` }}>
                    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', marginBottom: 6 }}>
                        <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', color: T.inkMuted }}>
                            Sub-accounts
                        </div>
                        <button
                            onClick={onClose}
                            style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 18, lineHeight: 1, padding: '0 2px', display: 'flex', alignItems: 'center' }}>
                            ×
                        </button>
                    </div>
                    <div style={{ fontSize: 22, fontWeight: 700, color: T.ink, letterSpacing: -0.3, lineHeight: 1.1, marginBottom: 4 }}>
                        {parentAccount.name}
                    </div>
                    <div style={{ fontSize: 12, color: T.inkMuted }}>
                        {subAccounts.length} sub-account{subAccounts.length !== 1 ? 's' : ''} · {totalContacts} contact{totalContacts !== 1 ? 's' : ''} total
                    </div>

                    {/* Search within drawer */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, padding: '6px 10px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r }}>
                        <Icon name="search" size={13} color={T.inkMuted} />
                        <input
                            ref={inputRef}
                            value={q}
                            onChange={e => setQ(e.target.value)}
                            placeholder="Search sub-accounts"
                            style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: 12.5, color: T.ink, fontFamily: T.sans, flex: 1 }}
                        />
                        {q && <button onClick={() => setQ('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, padding: 0, lineHeight: 1 }}>×</button>}
                    </div>
                </div>

                {/* Sub-account list */}
                <div style={{ flex: 1, overflowY: 'auto', padding: '8px 0' }}>
                    {filtered.length === 0 ? (
                        <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontStyle: 'italic' }}>
                            {q ? `No sub-accounts match "${q}"` : 'No sub-accounts'}
                        </div>
                    ) : filtered.map((sub, i) => {
                        const subContactCount = contactCounts.get(sub.id) || 0;
                        const industry = sub.verticalMarket || sub.industry || null;
                        return (
                            <div
                                key={sub.id}
                                onClick={() => { onClose(); onView(sub); }}
                                style={{
                                    padding: '11px 18px',
                                    borderBottom: i < filtered.length - 1 ? `1px solid ${T.border}` : 'none',
                                    cursor: 'pointer',
                                    transition: 'background 80ms',
                                }}
                                onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                <div style={{ fontSize: 13.5, fontWeight: 600, color: T.ink, marginBottom: 3 }}>
                                    {sub.name}
                                </div>
                                <div style={{ fontSize: 11.5, color: T.inkMuted, display: 'flex', alignItems: 'center', gap: 5 }}>
                                    {industry && <span>{industry}</span>}
                                    {industry && <span style={{ opacity: 0.4 }}>·</span>}
                                    <span>{subContactCount} contact{subContactCount !== 1 ? 's' : ''}</span>
                                </div>
                            </div>
                        );
                    })}

                </div>
            </div>

            <style>{`
                @keyframes slideInDrawer {
                    from { transform: translateX(100%); opacity: 0; }
                    to   { transform: translateX(0);    opacity: 1; }
                }
            `}</style>
        </>
    );
}

// ── Account row — sub-accounts open in side drawer, not inline ───
function AccountRow({
    account, warmthData, contactCount, onView, onEdit,
    isEven, selectMode, isSelected, onToggleSelect,
    getSubAccounts,
    roster,
    onOpenDrawer,
    depth = 0,
}) {
    const [hov, setHov] = useState(false);
    const { warmth, pipeline, activeOpps, daysSince, lastTouch, subAccounts: countedIn } = warmthData;
    const dot = warmthColor(warmth);
    // The owner by id, in Q4's words; the Assign Rep only where the account has no owner (state §0.356, Q10 A).
    const owner = ownerCellOf(account, roster);
    const ownerInitials = owner.name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase();

    // Only top-level rows show sub-account badge
    const subAccounts = depth === 0 ? getSubAccounts(account.id) : [];
    const hasChildren = subAccounts.length > 0;

    return (
        <div
            onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
            style={{
                display: 'grid',
                gridTemplateColumns: selectMode
                    ? '36px 3px 1fr 160px 100px 60px 120px 140px 28px'
                    : '3px 1fr 160px 100px 60px 120px 140px 28px',
                alignItems: 'center', minHeight: 52,
                borderBottom: `1px solid ${T.border}`,
                background: isSelected
                    ? 'rgba(42,38,34,0.04)'
                    : depth > 0
                        ? T.bg
                        : hov ? T.surface2 : isEven ? T.surface : T.bg,
                cursor: 'pointer', fontFamily: T.sans, transition: 'background 80ms',
                paddingLeft: depth > 0 ? depth * 20 : 0,
            }}
            onClick={() => selectMode ? onToggleSelect(account.id) : onView(account)}>

            {/* Checkbox — select mode only */}
            {selectMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={e => { e.stopPropagation(); onToggleSelect(account.id); }}>
                    <div style={{ width: 16, height: 16, borderRadius: 3, border: `1.5px solid ${isSelected ? T.ink : T.borderStrong}`, background: isSelected ? T.ink : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 120ms' }}>
                        {isSelected && <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#fbf8f3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5L20 6"/></svg>}
                    </div>
                </div>
            )}

            {/* Warmth accent bar */}
            <div style={{ width: 3, height: '100%', background: dot, flexShrink: 0 }} />

            {/* Account name + inline subs badge */}
            <div style={{ paddingLeft: 12, paddingRight: 8, minWidth: 0, display: 'flex', alignItems: 'center', gap: 6 }}>
                {depth > 0 && <Icon name="building" size={11} color={T.inkMuted} />}
                <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'nowrap' }}>
                        <span style={{ fontSize: 13, fontWeight: depth > 0 ? 500 : 600, color: depth > 0 ? T.inkMid : T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{account.name}</span>
                        {hasChildren && (
                            <button
                                onClick={e => { e.stopPropagation(); onOpenDrawer(account, subAccounts); }}
                                title={`${subAccounts.length} sub-account${subAccounts.length !== 1 ? 's' : ''}`}
                                style={{
                                    display: 'inline-flex', alignItems: 'center', gap: 3,
                                    padding: '2px 6px',
                                    background: T.ink, color: T.surface,
                                    border: 'none', borderRadius: T.r,
                                    fontSize: 10, fontWeight: 700,
                                    cursor: 'pointer', fontFamily: T.sans,
                                    flexShrink: 0, letterSpacing: 0.2,
                                }}>
                                <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="18" rx="1"/><path d="M9 3v18M3 9h18"/></svg>
                                {subAccounts.length} subs
                            </button>
                        )}
                        {flaggedDoNotContact(account) && <span style={{ fontSize: 8, fontWeight: 700, color: T.danger, background: 'rgba(156,58,46,0.1)', padding: '1px 5px', borderRadius: T.r, border: `1px solid rgba(156,58,46,0.3)`, letterSpacing: 0.5, flexShrink: 0 }}>DNC</span>}
                    </div>
                    <div style={{ fontSize: 10, color: T.inkMuted, marginTop: 1 }} title={countedIn > 0 ? includesWords(countedIn) : undefined}>
                        {contactCount > 0 && `${contactCount} contact${contactCount!==1?'s':''}`}
                        {contactCount > 0 && countedIn > 0 && ' · '}
                        {countedIn > 0 && `${countedIn} sub-account${countedIn!==1?'s':''} included`}
                        {(contactCount > 0 || countedIn > 0) && employeesShown(account) != null && ' · '}
                        {employeesShown(account) != null && `${employeesShown(account)} employees`}
                    </div>
                </div>
            </div>

            {/* Industry */}
            <div style={{ fontSize: 12, color: T.inkMid, paddingLeft: 8, paddingRight: 8, lineHeight: 1.4 }}>
                {account.verticalMarket || account.industry || '—'}
            </div>

            {/* Pipeline */}
            <div style={{ fontSize: 12, fontWeight: 600, color: pipeline > 0 ? T.ink : T.inkMuted, fontVariantNumeric: 'tabular-nums', paddingRight: 8 }}>
                {pipeline > 0 ? fmtArr(pipeline) : '—'}
            </div>

            {/* Deals */}
            <div style={{ fontSize: 12, color: T.inkMid, textAlign: 'center' }}>
                {activeOpps.length || '—'}
            </div>

            {/* Last contact */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5, paddingRight: 8 }}>
                <div style={{ width: 6, height: 6, borderRadius: '50%', background: dot, flexShrink: 0 }} />
                <span style={{ fontSize: 11, color: daysSince !== null && daysSince < 7 ? T.danger : T.inkMuted }}>
                    {lastTouch?.day ? relDate(lastTouch.day) : '—'}
                </span>
            </div>

            {/* Owner */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                {owner.name && (
                    <div style={{ width: 22, height: 22, borderRadius: '50%', background: avatarBg(owner.name), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 8, fontWeight: 700, flexShrink: 0 }}>{ownerInitials}</div>
                )}
                <span title={owner.title || undefined} style={{ fontSize: 11, color: T.inkMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{owner.words}</span>
            </div>

            {/* Edit */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                onClick={e => { e.stopPropagation(); onEdit(account); }}>
                <Icon name="dots" size={14} color={hov ? T.inkMid : T.border} />
            </div>
        </div>
    );
}

// ── Filter Panel ──────────────────────────────────────────────
function FilterPanel({ open, onClose, industries, settings, onApply, currentFilters, ownerChoices, assignRepChoices }) {
    const [industry,    setIndustry]    = useState(currentFilters.industry    || '__all__');
    const [owner,       setOwner]       = useState(currentFilters.owner       || '__all__');
    const [assignRep,   setAssignRep]   = useState(currentFilters.assignRep   || '__all__');
    const [hasPipe,     setHasPipe]     = useState(currentFilters.hasPipe     || '__all__');
    const [accountType,    setAccountType]    = useState(currentFilters.accountType    || '__all__');
    const [accountSegment, setAccountSegment] = useState(currentFilters.accountSegment || '__all__');

    // Re-sync when panel opens
    React.useEffect(() => {
        if (open) {
            setIndustry(currentFilters.industry       || '__all__');
            setOwner(currentFilters.owner             || '__all__');
            setAssignRep(currentFilters.assignRep     || '__all__');
            setHasPipe(currentFilters.hasPipe         || '__all__');
            setAccountType(currentFilters.accountType       || '__all__');
            setAccountSegment(currentFilters.accountSegment || '__all__');
        }
    }, [open]);

    // Escape closes it as its backdrop does (state §0.230) — the draft dropped: a filter draft is
    // not typed work, and nothing is sent until Apply.
    useLocalLayer(open, { onClose });

    if (!open) return null;

    // The Owner box offers members by id, the Assign Rep box the names Assign Rep holds (state §0.356, B6 — Q10 A;
    // Jeff, 14 Dec: "Pipeline's rule + you", "Add Assign Rep filter"): never a name off an account as an owner. A value
    // the choices leave out — a member off them, an id no member holds, a name no account holds now — is drawn as itself,
    // disabled (§0.320).
    const heldOwner = heldOwnerWords(owner, ownerChoices, settings?.users);
    const heldAssignRep = heldAssignRepWords(assignRep, assignRepChoices);

    const selStyle = {
        width: '100%', padding: '7px 10px',
        border: `1px solid ${T.border}`, borderRadius: T.r,
        background: T.surface, color: T.ink,
        fontSize: 13, fontFamily: T.sans, appearance: 'none',
        backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8378' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
        backgroundRepeat: 'no-repeat', backgroundPosition: 'right 10px center',
        paddingRight: 30, cursor: 'pointer', outline: 'none',
    };
    const lbl = { fontSize: 11, fontWeight: 600, color: T.inkMid, marginBottom: 5, display: 'block', fontFamily: T.sans };

    // Build account type list from the new customerTypeTiers structure, fall back to old customerTypes flat array
    const accountTypes = (() => {
        const tiers = settings?.customerTypeTiers;
        if (Array.isArray(tiers) && tiers.length > 0 && typeof tiers[0] === 'object') {
            return tiers.map(t => t.tier).filter(Boolean);
        }
        return [...new Set((settings?.customerTypes || []).filter(Boolean))].sort();
    })();

    // The segments an account's own Segment box offers (state §0.414): it listed the customer types.
    const tiers = settings?.accountSegmentTiers;
    const segments = [...new Set((tiers?.length ? tiers.map(t => (typeof t === 'object' ? t?.tier : t)) : ['SMB','Mid-Market','Enterprise','Strategic','Partner']).filter(Boolean))];

    const handleApply = () => {
        onApply({ industry, owner, assignRep, hasPipe, accountType, accountSegment });
        onClose();
    };
    const handleReset = () => {
        setIndustry('__all__');
        setOwner('__all__');
        setAssignRep('__all__');
        setHasPipe('__all__');
        setAccountType('__all__');
        setAccountSegment('__all__');
    };

    return (
        <>
            <div onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 200 }} />
            <div style={{
                position: 'fixed', top: 60, right: 16, zIndex: 201,
                background: T.surface, border: `1px solid ${T.border}`,
                borderRadius: T.r+1, boxShadow: '0 8px 32px rgba(42,38,34,0.18)',
                width: 280, padding: '20px 20px 16px', fontFamily: T.sans, maxHeight: 'calc(100vh - 68px)', overflowY: 'auto',
            }}>
                <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 1, textTransform: 'uppercase', color: T.inkMuted, marginBottom: 16 }}>Filters</div>

                <div style={{ marginBottom: 14 }}>
                    <label style={lbl}>Industry</label>
                    <HeldSelect value={industry} held="no account holds it now" onChange={e => setIndustry(e.target.value)} style={selStyle}>
                        <option value="__all__">All industries</option>
                        {industries.map(i => <option key={i} value={i}>{i}</option>)}
                    </HeldSelect>
                </div>

                <div style={{ marginBottom: 14 }}>
                    <label style={lbl}>Owner</label>
                    <select value={owner} onChange={e => setOwner(e.target.value)} style={selStyle}>
                        <option value="__all__">All owners</option>
                        <option value={UNASSIGNED}>Unassigned</option>
                        {heldOwner && <option value={owner} disabled>{heldOwner}</option>}
                        {ownerChoices.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                </div>

                <div style={{ marginBottom: 14 }}>
                    <label style={lbl}>Assign Rep</label>
                    <select value={assignRep} onChange={e => setAssignRep(e.target.value)} style={selStyle}>
                        <option value="__all__">All Assign Reps</option>
                        {heldAssignRep && <option value={assignRep} disabled>{heldAssignRep}</option>}
                        {assignRepChoices.map(n => <option key={n} value={n}>{n}</option>)}
                    </select>
                </div>

                <div style={{ marginBottom: 16 }}>
                    <label style={lbl}>Open pipeline</label>
                    <select value={hasPipe} onChange={e => setHasPipe(e.target.value)} style={selStyle}>
                        <option value="__all__">Any</option>
                        <option value="yes">Has open pipeline</option>
                        <option value="no">No open pipeline</option>
                    </select>
                </div>

                <div style={{ marginBottom: 16 }}>
                    <label style={lbl}>Segment</label>
                    <HeldSelect value={segmentDrawn(accountSegment, segments)} held="not in your account segments" onChange={e => setAccountSegment(e.target.value)} style={selStyle}>
                        <option value="__all__">All segments</option>
                        {segments.map(t => <option key={t} value={t}>{t}</option>)}
                    </HeldSelect>
                </div>

                <div style={{ marginBottom: 16 }}>
                    <label style={lbl}>Account Type</label>
                    <HeldSelect value={accountType} held="not in your account types" onChange={e => setAccountType(e.target.value)} style={selStyle}>
                        <option value="__all__">All types</option>
                        {accountTypes.map(t => <option key={t} value={t}>{t}</option>)}
                    </HeldSelect>
                </div>

                <div style={{ display: 'flex', gap: 8, justifyContent: 'space-between', paddingTop: 4, borderTop: `1px solid ${T.border}` }}>
                    <button onClick={handleReset} style={{ padding: '7px 16px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: T.r, color: T.inkMid, fontSize: 13, fontWeight: 500, cursor: 'pointer', fontFamily: T.sans }}>Reset</button>
                    <button onClick={handleApply} style={{ padding: '7px 20px', background: T.ink, border: 'none', borderRadius: T.r, color: T.surface, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>Apply</button>
                </div>
            </div>
        </>
    );
}

// ── The views — at module scope, their data as props (state §0.339; Jeff, 7 Dec: "Move them out") ─────────────
// Each was a component declared inside AccountsTab: a new type every render, so each keystroke in the search box
// unmounted every row and card and drew them again, and a card's hover was lost.

// The table's column header row.
function TableColumnHeader({ selectMode, allSelected, onSelectAll, sortField, sortDir, onSort }) {
    return (
        <div style={{
            display: 'grid',
            gridTemplateColumns: selectMode
                ? '36px 3px 1fr 160px 100px 60px 120px 140px 28px'
                : '3px 1fr 160px 100px 60px 120px 140px 28px',
            alignItems: 'center', height: 34,
            background: T.surface2, borderBottom: `1px solid ${T.border}`,
            fontSize: 10, fontWeight: 700, color: T.inkMuted,
            letterSpacing: 0.6, textTransform: 'uppercase', fontFamily: T.sans,
            position: 'sticky', top: 0, zIndex: 1,
        }}>
            {selectMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }} onClick={onSelectAll}>
                    <div style={{ width: 14, height: 14, borderRadius: 3, border: `1.5px solid ${allSelected ? T.ink : T.borderStrong}`, background: allSelected ? T.ink : 'transparent', cursor: 'pointer' }} />
                </div>
            )}
            <div />
            <div style={{ paddingLeft: 12 }}>
                <SortHeader label="Account"      field="name"        currentField={sortField} currentDir={sortDir} onSort={onSort} />
            </div>
            <SortHeader label="Industry"     field="industry"    currentField={sortField} currentDir={sortDir} onSort={onSort} style={{ paddingLeft: 8 }} />
            <SortHeader label="Pipeline"     field="pipeline"    currentField={sortField} currentDir={sortDir} onSort={onSort} />
            <SortHeader label="Deals"        field="deals"       currentField={sortField} currentDir={sortDir} onSort={onSort} style={{ textAlign: 'center', justifyContent: 'center' }} />
            <SortHeader label="Last Contact" field="lastContact" currentField={sortField} currentDir={sortDir} onSort={onSort} />
            <SortHeader label="Owner"        field="owner"       currentField={sortField} currentDir={sortDir} onSort={onSort} />
            <div />
        </div>
    );
}

// No rows: words for a filter that matches none, else the first account's button.
function EmptyState({ filtering, canEdit, onAdd }) {
    return (
        <div style={{ padding: '3rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
            {filtering ? 'No accounts match the current filter.' : 'No accounts yet — add your first one.'}
            {canEdit && !filtering && (
                <div style={{ marginTop: 12 }}>
                    <button onClick={onAdd} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '7px 14px', background: T.ink, border: 'none', color: T.surface, fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                        <Icon name="plus" size={12} color={T.surface} /> New account
                    </button>
                </div>
            )}
        </div>
    );
}

// The Signal and List views: one table, the rows in the order handed in (sortedFiltered; listOrder's).
function AccountTable({ rows, warmthMap, contactCounts, selectedIds, empty, header, rowProps }) {
    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+1, overflow: 'hidden' }}>
            <TableColumnHeader {...header} />
            {rows.length === 0
                ? <EmptyState {...empty} />
                : rows.map((acc, i) => (
                    <AccountRow key={acc.id} account={acc} warmthData={warmthMap[acc.id]}
                        contactCount={contactCounts.get(acc.id) || 0}
                        isEven={i%2===0} isSelected={selectedIds.includes(acc.id)}
                        {...rowProps} />
                ))
            }
        </div>
    );
}

const LANE_ACCENTS = { attention: T.danger, pipeline: T.gold, recent: T.ok, dormant: T.inkMuted };

// One Business Book lane: its cards, and a See all that opens the filter holding the lane's own set.
function Lane({ lane, warmthMap, selectMode, selectedIds, onToggleSelect, onView, onSeeAll }) {
    const { title, subtitle, accts, seeAll, key } = lane;
    if (accts.length === 0) return null;
    return (
        <div style={{ marginBottom: 20 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ width: 3, height: 18, background: LANE_ACCENTS[key], borderRadius: 1, flexShrink: 0 }} />
                    <div>
                        <span style={{ fontSize: 14, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>{title}</span>
                        <span style={{ fontSize: 11, color: T.inkMuted, marginLeft: 8, fontFamily: T.sans }}>{`${accts.length} · ${subtitle}`}</span>
                    </div>
                </div>
                {seeAll && (
                    <button
                        onClick={() => onSeeAll(seeAll)}
                        style={{ fontSize: 11, color: T.goldInk, background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 3 }}>
                        See all <Icon name="chevron-right" size={11} color={T.goldInk} />
                    </button>
                )}
            </div>
            <div style={{ display: 'flex', gap: 8, overflowX: 'auto', paddingBottom: 4 }}>
                {accts.map(acc => (
                    <AccountCard key={acc.id} account={acc} warmthData={warmthMap[acc.id]}
                        onClick={() => onView(acc)}
                        selectMode={selectMode} isSelected={selectedIds.includes(acc.id)} onToggleSelect={onToggleSelect} />
                ))}
            </div>
        </div>
    );
}

// The Business Book: the four lanes over the filtered accounts (accountBook.js bookLanes).
function BusinessBookView({ filtered, warmthMap, empty, laneProps }) {
    const lanes = bookLanes(filtered, a => warmthMap[a.id]);
    return (
        <div>
            {lanes.map(lane => <Lane key={lane.key} lane={lane} warmthMap={warmthMap} {...laneProps} />)}
            {filtered.length === 0 && <EmptyState {...empty} />}
        </div>
    );
}

// What the list was opened on from Settings, over it, with a Clear (state §0.414); in the Viewing banner's style.
function GroupBanner({ words, onClear }) {
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '6px 14px', marginBottom: 8, background: 'rgba(58,90,122,0.08)', border: `1px solid ${T.info}30`, borderRadius: T.rMd, fontSize: 12, fontFamily: T.sans }}>
            <span role="status" style={{ color: T.info, fontWeight: 600 }}>{words}</span>
            <button onClick={onClear} style={{ marginLeft: 'auto', fontSize: 11, color: T.info, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans }}>Clear ✕</button>
        </div>
    );
}

// ── Main AccountsTab ──────────────────────────────────────────
export default function AccountsTab() {
    const {
        accounts,
        opportunities, contacts, activities, tasks, settings,
        myIdHere, activeOrgId, userRole,
        exportToCSV, exportingCSV,
        showConfirm, softDelete, setUndoToast,
        getSubAccounts,
        visibleAccounts: allVisibleAccounts,
        handleDeleteAccounts,
        setCsvImportType, setShowCsvImportModal,
        accountRailId, setAccountRailId, accountRailMode, setAccountRailMode,
        setViewingAccount,
        selectedAccounts, setSelectedAccounts,
        isMobile,
        accountsDeepFilter = null, setAccountsDeepFilter = () => {},
    } = useApp();

    // Opened from Settings (a segment's or an industry's View accounts, state §0.414): the accounts it names, taken once
    // as the tab opens, so the next visit opens on the whole list. Kept apart from the Filter panel's boxes, which list
    // no group; what is picked there narrows within it.
    const [group, setGroup] = useState(accountsDeepFilter);
    React.useEffect(() => { if (accountsDeepFilter) setAccountsDeepFilter(null); }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Who may change CRM records (src/utils/roles.js): Admin, Manager, a rep. A
    // Dispatcher and ReadOnly view; the server's requireWrite is the boundary.
    const canEdit    = canEditCrm(userRole);
    const isAdmin    = userRole === 'Admin';   // accounts.mjs deletes an account for an Admin only (state §0.178)
    const wholeOrg   = crmReadScope(userRole) === 'all';   // the role reads every account here: the Owner box offers its members (§0.356)

    // ── Mine/All scope (§0.52) ─────────────────────────────
    // Persisted PREFERENCE only — never data. An unrecognised stored value
    // renders as Mine (§16's unmatched-select rule). Mine is the rule's
    // isMineOrOpen (state §0.356, B6 — Q3 A): the member's own by app id and
    // the unassigned, in the org — nothing for a viewer with no member record
    // here, said beside the list (Jeff, 14 Dec: "None, say why"). Unassigned
    // rows stay visible under Mine, matching the server's read policy.
    const [scope, setScopePersist] = useTabScope('accounts', activeOrgId, group ? 'all' : null);   // kept per org (state §0.374); a group opens on All, for the visit
    // A merged-away account leaves the tab (state §0.206 — Jeff, 16 Oct: "Hide them"): every view, count, filter,
    // Select all and Export read this one list. The app's list keeps it — a link to it names its survivor, a name
    // only it holds, typed in the account picker, is refused naming its survivor (AccountPicker.jsx), and the
    // merge's Undo — the toast after a merge, and Past merges on the Find & merge page (state §0.207) —
    // un-archives it, and the list read again lists it (guide §18b99).
    const visibleAccounts = useMemo(() => {
        const live = unarchived(allVisibleAccounts);
        return scope === 'mine' ? live.filter(r => isMineOrOpen(r, myIdHere, { orgId: activeOrgId })) : live;
    }, [scope, allVisibleAccounts, myIdHere, activeOrgId]);
    // The team by id (the tab waits for it — TAB_LISTS.accounts): the Owner cell, filter and sort name members by it.
    const roster = useMemo(() => rosterById(settings?.users), [settings?.users]);
    // The Owner, Assign Rep and Industry boxes offer what every account the role sees here holds, Mine or All (state §0.356; the
    // Industry since §0.443: one picked under All read "All industries" under Mine while the list stayed filtered by it).
    const boxChoices = useMemo(() => {
        const seen = unarchived(allVisibleAccounts);
        // How many a removed member owns, over the whole list (§0.368, F-9): Mine's Unassigned says they are under All.
        return { owners: ownerChoicesOf(settings?.users, seen, { me: myIdHere, orgId: activeOrgId, wholeOrg }), assignReps: assignRepChoicesOf(seen), industries: [...new Set(seen.map(a => a.verticalMarket || a.industry).filter(Boolean))].sort(), formerOwned: formerOwnedOf(seen, rosterById(settings?.users)) };
    }, [settings?.users, allVisibleAccounts, myIdHere, activeOrgId, wholeOrg]);
    // The contacts a row's "N contacts" and the Sub-accounts drawer count: each live contact once, on the account its
    // rail reads it on (state §0.339; mergeWindow.js contactsByAccount) — one merged away is not counted (state §0.206,
    // "Hide contacts too"). They were counted by company text: a contact linked to the account with other text was
    // left out, and twins of one name each counted the other's.
    const contactCounts = useMemo(() => contactsByAccount(contacts, accounts), [contacts, accounts]);

    // ── View + sort state ─────────────────────────────────────
    // The Business Book draws its lanes' accounts alone: a group opens on Signal there, for the visit (state §0.414).
    const [view, setView]           = useState(() => { const kept = localStorage.getItem('accounts:view') || 'signal'; return group && kept === 'business' ? 'signal' : kept; });
    const [selectedIds, setSelectedIds] = useState([]);
    const [selectMode, setSelectMode]   = useState(false);
    const [warmthFilter, setWarmthFilter] = useState('all');
    const [search, setSearch]       = useState('');
    const [sortField, setSortField] = useState('warmth');
    const [sortDir,   setSortDir]   = useState('asc');
    const [filterOpen, setFilterOpen]   = useState(false);
    const [panelFilters, setPanelFilters] = useState(() => ({
        industry: '__all__', owner: '__all__', assignRep: '__all__', hasPipe: '__all__',
        accountType: '__all__',
        accountSegment: '__all__',
    }));

    const [drawerAccount, setDrawerAccount] = useState(null); // account whose subs are shown in side drawer
    const searchRef = useRef(null);

    const activePanelFilterCount = [
        panelFilters.industry    !== '__all__',
        panelFilters.owner       !== '__all__',
        panelFilters.assignRep   !== '__all__',
        panelFilters.hasPipe     !== '__all__',
        panelFilters.accountType   !== '__all__',
        panelFilters.accountSegment !== '__all__',
    ].filter(Boolean).length;

    const setViewPersist = v => { setView(v); localStorage.setItem('accounts:view', v); };

    const handleSort = (field) => {
        if (sortField === field) setSortDir(d => d === 'asc' ? 'desc' : 'asc');
        else { setSortField(field); setSortDir('asc'); }
    };

    // ── Warmth map: each row's standing (accountRecords.js, state §0.339) ──────────────────
    // The links are worked out once over the app's whole lists — a sub-account, a merged-away account or contact is
    // what a link resolves through — and each row reads its own and its sub-accounts' records by id.
    const links = useMemo(() => accountLinks({ accounts, deals: opportunities, contacts }), [accounts, opportunities, contacts]);
    const warmthMap = useMemo(() => {
        const s = accountStandings(visibleAccounts.map(a => a.id), links, { deals: opportunities, activities, tasks });
        return Object.fromEntries(s);
    }, [visibleAccounts, links, opportunities, activities, tasks]);

    // ── Filtered accounts ─────────────────────────────────────
    const filtered = useMemo(() => {
        let list = visibleAccounts;
        if (group) list = list.filter(a => inGroup(a, group));

        // Search — live as you type
        if (search.trim()) {
            const q = search.toLowerCase();
            list = list.filter(a =>
                (a.name||'').toLowerCase().includes(q) ||
                (a.verticalMarket||'').toLowerCase().includes(q) ||
                (a.accountOwner||'').toLowerCase().includes(q) ||
                (a.assignedRep||'').toLowerCase().includes(q) ||
                ownerCellOf(a, roster).name.toLowerCase().includes(q)   // the owner as the cell names them now (§0.356)
            );
        }

        // Warmth chip filter — a warmth, or Recent (a touch in the last 7 days: the Recent activity lane's own set)
        if (warmthFilter !== 'all') {
            list = list.filter(a => touchFilterHolds(warmthMap[a.id], warmthFilter));
        }

        // Panel filters
        if (panelFilters.industry !== '__all__') {
            list = list.filter(a => (a.verticalMarket || a.industry) === panelFilters.industry);
        }
        // Owner by owner id alone, Unassigned every account with no member owner (state §0.356 — Q10 A); the Assign
        // Rep by its own box (Jeff, 14 Dec: "Add Assign Rep filter").
        if (panelFilters.owner !== '__all__') {
            list = list.filter(a => ownerFilterHolds(a, panelFilters.owner, { byId: roster, orgId: activeOrgId }));
        }
        if (panelFilters.assignRep !== '__all__') {
            list = list.filter(a => assignRepHolds(a, panelFilters.assignRep));
        }
        if (panelFilters.hasPipe === 'yes') {
            list = list.filter(a => (warmthMap[a.id]?.pipeline || 0) > 0);
        } else if (panelFilters.hasPipe === 'no') {
            list = list.filter(a => (warmthMap[a.id]?.pipeline || 0) === 0);
        }
        if (panelFilters.accountType !== '__all__') {
            list = list.filter(a => {
                // An account's types are its customerTypes list (no account has a customerType: §0.377)
                const types = a.customerTypes || [];
                return types.includes(panelFilters.accountType);
            });
        }
        if (panelFilters.accountSegment !== '__all__') {
            list = list.filter(a => segmentTextOf(a) === asHeld(panelFilters.accountSegment, 'accounts.account_segment').toLowerCase());
        }

        return list;
    }, [visibleAccounts, search, warmthFilter, warmthMap, panelFilters, roster, activeOrgId, group]);

    // Warmth counts (from unfiltered visible list)
    const counts = useMemo(() => {
        const c = { all: visibleAccounts.length, hot: 0, warm: 0, cool: 0, cold: 0, recent: 0 };
        visibleAccounts.forEach(a => {
            const w = warmthMap[a.id]?.warmth; if (w) c[w]++;
            if (touchFilterHolds(warmthMap[a.id], 'recent')) c.recent++;
        });
        return c;
    }, [visibleAccounts, warmthMap]);

    // ── Sorted list for table views ───────────────────────────
    const sortedFiltered = useMemo(() => {
        const order = { hot: 0, warm: 1, cool: 2, cold: 3 };
        return [...filtered].sort((a, b) => {
            const dir = sortDir === 'asc' ? 1 : -1;
            switch (sortField) {
                case 'warmth': {
                    const wa = order[warmthMap[a.id]?.warmth] ?? 4;
                    const wb = order[warmthMap[b.id]?.warmth] ?? 4;
                    if (wa !== wb) return (wa - wb); // warmth always asc by severity
                    return (warmthMap[b.id]?.pipeline||0) - (warmthMap[a.id]?.pipeline||0);
                }
                case 'name':     return dir * (a.name||'').localeCompare(b.name||'');
                case 'industry': return dir * ((a.verticalMarket||a.industry||'').localeCompare(b.verticalMarket||b.industry||''));
                case 'pipeline': return dir * ((warmthMap[a.id]?.pipeline||0) - (warmthMap[b.id]?.pipeline||0));
                case 'deals':    return dir * ((warmthMap[a.id]?.activeOpps?.length||0) - (warmthMap[b.id]?.activeOpps?.length||0));
                case 'lastContact': {
                    const da = warmthMap[a.id]?.daysSince ?? 9999;
                    const db = warmthMap[b.id]?.daysSince ?? 9999;
                    return dir * (da - db);
                }
                case 'owner':    return dir * ownerSortKey(a, roster).localeCompare(ownerSortKey(b, roster));   // as the cell reads (§0.356)
                default:         return 0;
            }
        });
    }, [filtered, sortField, sortDir, warmthMap, roster]);

    // ── Handlers ──────────────────────────────────────────────
    const handleAddAccount  = () => { setAccountRailId('new'); setAccountRailMode('new'); };
    const handleEditAccount = (a) => { setAccountRailId(a.id); setAccountRailMode('edit'); };

    // The bulk Delete goes through the accounts hook's one delete path (state §0.178): a
    // confirm, an account with an open deal kept, its sub-accounts moved to the top level,
    // Undo. It skipped the open-deal check, and said "This cannot be undone." over an Undo.
    // It acts on the ticked rows on screen alone (state §0.374, guide §18b187 rule 2): one a filter, the search, the scope
    // or the Business Book's lanes leave out keeps its tick, and the bar says how many.
    const shown = view === 'business' ? inBook(filtered, a => warmthMap[a.id]) : filtered;
    const { rows: ticked, hidden: hiddenTicks } = tickedIds(shown, selectedIds, unarchived(allVisibleAccounts));
    const handleDeleteSelected = () => {
        if (!ticked.length) return;
        const ids = ticked.map(a => a.id);
        handleDeleteAccounts(ids, { onConfirm: () => {
            setSelectedIds(prev => prev.filter(id => !ids.includes(id)));
            if (!hiddenTicks) setSelectMode(false);
        } });
    };

    const toggleSelect    = (id) => setSelectedIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
    const toggleSelectAll = () => setSelectedIds(prev => toggleAllShown(shown, prev));

    // ── Export — enriched with warmth data ───────────────────
    // In the order the view draws (accountBook.js exportOrder, state §0.339): it wrote the filter's order whatever
    // the screen showed. Its figures are the row's, sub-accounts included — the file says how many.
    const handleExport = () => {
        // Owner is the owner alone, by id — a file sent back moves no account to its Assign Rep — and the Assign Rep its own
        // column (state §0.356; Jeff, 14 Dec: "Separate columns").
        const headers = ['Account Name', 'Industry', 'Owner', 'Assign Rep', 'Pipeline Revenue', 'Active Deals', 'Last Contact', 'Warmth', 'Sub-Accounts Included', 'Phone', 'Website'];
        const rows = exportOrder(view, filtered, sortedFiltered, sortField).map(a => {
            const w = warmthMap[a.id];
            return [
                a.name,
                a.verticalMarket || a.industry || '',
                ownerExportName(ownerShownOf(a, roster, 'account')),
                a.assignedRep || '',
                w?.pipeline || 0,
                w?.activeOpps?.length || 0,
                w?.lastTouch?.day || '',   // the stored day (state §0.337): "3d ago" was wrong the next day, and no spreadsheet reads it
                w?.warmth || '',
                w?.subAccounts || 0,
                a.phone || '',
                a.website || '',
            ];
        });
        exportToCSV(`accounts-${todayLocal()}.csv`, headers, rows, 'accounts');
    };

    // ── Views config — List → Business Book → Signal ─────────
    const views = [
        { id: 'list',     label: 'List',          icon: 'list'   },
        { id: 'business', label: 'Business Book',  icon: 'book'   },
        { id: 'signal',   label: 'Signal',        icon: 'signal' },
    ];

    // ── What the views are handed (they are drawn at module scope, state §0.339) ──────────
    const filtering = !!group || !!search || warmthFilter !== 'all' || activePanelFilterCount > 0;
    // When Mine can show none of what is asked: no member record here, or an Owner filter on another member (§0.356).
    const mineNote = mineNoteOf({ me: myIdHere, mine: scope === 'mine', noun: 'accounts', one: 'account', owner: panelFilters.owner, users: settings?.users, formerOwned: boxChoices.formerOwned });
    const empty = { filtering, canEdit, onAdd: handleAddAccount };
    const header = {
        selectMode, allSelected: allTicked(shown, selectedIds), onSelectAll: toggleSelectAll,
        sortField, sortDir, onSort: handleSort,
    };
    const sharedRowProps = {
        getSubAccounts, roster,
        selectMode, onToggleSelect: toggleSelect,
        onView: setViewingAccount, onEdit: handleEditAccount,
        onOpenDrawer: (account, subs) => setDrawerAccount({ account, subs }),
    };
    const tableProps = { warmthMap, contactCounts, selectedIds, empty, header, rowProps: sharedRowProps };
    const laneProps = {
        selectMode, selectedIds, onToggleSelect: toggleSelect, onView: setViewingAccount,
        // "See all" opens the filter whose set is the lane's own, in the Signal view
        onSeeAll: (key) => { setWarmthFilter(key); setViewPersist('signal'); },
    };

    // ── Header (inline JSX — NOT a const component, prevents input remount on re-render) ──
    const headerJSX = (
        <div style={{ padding: '0 0 14px', display: 'flex', alignItems: 'flex-end', gap: 20 }}>
            <div style={{ flex: 1 }}>
                <div style={{ fontSize: 28, fontFamily: 'Georgia, serif', fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 5 }}>
                    Accounts
                </div>
                <div style={{ fontSize: 12, color: T.inkMuted }}>
                    <span style={{ fontWeight: 600, color: T.ink }}>{filtered.length}</span> {nounFor(filtered.length, 'account')}
                </div>
            </div>

            {/* Action buttons */}
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', position: 'relative' }}>
                {/* Search — must live here (not inside a sub-component) to avoid remount on every keystroke */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, background: T.surface, width: 200 }}>
                    <Icon name="search" size={13} color={T.inkMuted} />
                    <input
                        ref={searchRef}
                        value={search}
                        onChange={e => setSearch(e.target.value)}
                        onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { setSearch(''); if (searchRef.current) searchRef.current.value = ''; } }}
                        placeholder="Search accounts…"
                        style={{ border: 'none', background: 'transparent', outline: 'none', fontSize: 12, color: T.ink, fontFamily: T.sans, width: '100%' }}
                    />
                    {search && (
                        <button onClick={() => setSearch('')} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                    )}
                </div>

                {/* Filter button */}
                <button
                    onClick={() => setFilterOpen(o => !o)}
                    style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px',
                        background: activePanelFilterCount > 0 ? T.ink : 'transparent',
                        border: `1px solid ${activePanelFilterCount > 0 ? T.ink : T.border}`,
                        color: activePanelFilterCount > 0 ? T.surface : T.ink,
                        fontSize: 12, fontWeight: 500, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans,
                        transition: 'all 120ms',
                    }}
                    onMouseEnter={e => { if (!activePanelFilterCount) e.currentTarget.style.background = T.surface2; }}
                    onMouseLeave={e => { if (!activePanelFilterCount) e.currentTarget.style.background = activePanelFilterCount > 0 ? T.ink : 'transparent'; }}>
                    <Icon name="filter" size={12} color={activePanelFilterCount > 0 ? T.surface : T.inkMid} />
                    Filter{activePanelFilterCount > 0 ? ` · ${activePanelFilterCount}` : ''}
                </button>

                {/* The Filter panel is drawn once, in the toolbar (state §0.230): it was drawn here too,
                    on the same flag at the same spot, two drafts of one panel. */}

                {canEdit && (
                    <button
                        onClick={() => { setCsvImportType('accounts'); setShowCsvImportModal(true); }}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', background: 'transparent', border: `1px solid ${T.border}`, color: T.ink, fontSize: 12, fontWeight: 500, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}
                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                        <Icon name="import" size={12} color={T.inkMid} />
                        Import
                    </button>
                )}
                <button
                    onClick={handleExport}
                    disabled={!!exportingCSV}
                    style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', background: 'transparent', border: `1px solid ${T.border}`, color: T.ink, fontSize: 12, fontWeight: 500, borderRadius: T.r, cursor: exportingCSV ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: exportingCSV ? 0.5 : 1 }}
                    onMouseEnter={e => { if (!exportingCSV) e.currentTarget.style.background = T.surface2; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                    <Icon name="export" size={12} color={T.inkMid} />
                    {exportingCSV === 'accounts' ? 'Exporting…' : 'Export'}
                </button>

                {isAdmin && selectMode && hiddenTicks > 0 && <span role="status" style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{hiddenTicksWords(hiddenTicks)}</span>}
                {isAdmin && selectMode && ticked.length > 0 && (
                    <button onClick={handleDeleteSelected} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: T.danger, border: 'none', color: '#fff', fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                        Delete ({ticked.length})
                    </button>
                )}
                {isAdmin && (   // Select serves Delete alone, an Admin's (state §0.178)
                    <button onClick={() => { setSelectMode(m => !m); setSelectedIds([]); }} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 11px', background: selectMode ? T.surface2 : 'transparent', border: `1px solid ${selectMode ? T.borderStrong : T.border}`, color: T.inkMid, fontSize: 12, fontWeight: selectMode ? 600 : 400, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                        {selectMode ? 'Cancel' : 'Select'}
                    </button>
                )}
                {canEdit && (
                    <button onClick={handleAddAccount} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '6px 12px', background: T.ink, border: 'none', color: T.surface, fontSize: 12, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                        <Icon name="plus" size={12} color={T.surface} /> New account
                    </button>
                )}
            </div>
        </div>
    );

    // ── Combined toolbar: tabs + warmth chips + sort + filter (one row) ─────
    // Inline JSX, as the header is — NOT a component defined here (state §0.230): one was a new
    // type every render, so the Filter panel in it remounted and lost its draft mid-edit.
    const toolbarJSX = (
        <div style={{ display: 'flex', alignItems: 'center', gap: 0, marginBottom: 12, borderBottom: `1px solid ${T.border}`, paddingBottom: 0 }}>
            {/* View sub-tabs */}
            {views.map(v => {
                const active = view === v.id;
                return (
                    <button key={v.id} onClick={() => setViewPersist(v.id)} style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5,
                        padding: '8px 14px',
                        border: 'none',
                        borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent',
                        background: 'transparent',
                        color: active ? T.ink : T.inkMuted,
                        fontSize: 12, fontWeight: active ? 600 : 400,
                        cursor: 'pointer', fontFamily: T.sans,
                        whiteSpace: 'nowrap', marginBottom: -1,
                    }}
                    onMouseEnter={e => { if (!active) e.currentTarget.style.color = T.inkMid; }}
                    onMouseLeave={e => { if (!active) e.currentTarget.style.color = T.inkMuted; }}>
                        <Icon name={v.icon} size={12} color={active ? T.ink : T.inkMuted} />
                        {v.label}
                    </button>
                );
            })}

            {/* Divider */}
            <div style={{ width: 1, height: 16, background: T.border, margin: '0 10px', flexShrink: 0 }}/>

            {/* Scope segmented control — §0.52 */}
            <div style={{ display: 'inline-flex', border: `1px solid ${T.borderStrong}`, borderRadius: T.r, overflow: 'hidden', flexShrink: 0, marginBottom: -1 }}>
                {[{ k: 'mine', l: 'Mine' }, { k: 'all', l: 'All' }].map(s => {
                    const active = scope === s.k;
                    return (
                        <button key={s.k} onClick={() => setScopePersist(s.k)} style={{ padding: '4px 10px', fontSize: 12, fontWeight: active ? 600 : 400, background: active ? T.ink : 'transparent', color: active ? T.surface : T.inkMid, border: 'none', cursor: 'pointer', fontFamily: T.sans, transition: 'all 100ms' }}>
                            {s.l}
                        </button>
                    );
                })}
            </div>
            <div style={{ width: 1, height: 16, background: T.border, margin: '0 10px', flexShrink: 0 }}/>

            {/* Warmth chips — compact, no border on All */}
            {[
                { key: 'all',  label: 'All',         dot: null,       count: counts.all  },
                { key: 'hot',  label: 'Hot',          dot: T.danger,   count: counts.hot  },
                { key: 'warm', label: 'Warm',         dot: T.warn,     count: counts.warm },
                { key: 'cool', label: 'Cool',         dot: T.info,     count: counts.cool },
                { key: 'cold', label: 'Needs reach',  dot: T.inkMuted, count: counts.cold },
                // Recent activity's See all opens this one: a touch in the last 7 days, any warmth (state §0.339)
                { key: 'recent', label: 'Last 7 days', dot: T.ok,      count: counts.recent },
            ].map(({ key, label, dot, count }) => {
                const active = warmthFilter === key;
                return (
                    <button key={key} onClick={() => setWarmthFilter(key)} style={{
                        display: 'inline-flex', alignItems: 'center', gap: 4,
                        padding: '4px 9px',
                        background: active ? T.ink : 'transparent',
                        border: `1px solid ${active ? T.ink : 'transparent'}`,
                        color: active ? T.surface : T.inkMid,
                        borderRadius: T.r, fontSize: 12, fontWeight: active ? 600 : 400,
                        cursor: 'pointer', fontFamily: T.sans, transition: 'all 100ms',
                        marginBottom: -1,
                    }}
                    onMouseEnter={e => { if (!active) { e.currentTarget.style.background = T.surface2; e.currentTarget.style.borderColor = T.border; }}}
                    onMouseLeave={e => { if (!active) { e.currentTarget.style.background = 'transparent'; e.currentTarget.style.borderColor = 'transparent'; }}}>
                        {dot && <span style={{ width: 6, height: 6, borderRadius: '50%', background: active ? 'rgba(255,255,255,0.7)' : dot, display: 'inline-block', flexShrink: 0 }} />}
                        {label}
                        <span style={{ fontSize: 11, color: active ? 'rgba(255,255,255,0.7)' : T.inkMuted, marginLeft: 1 }}>{count}</span>
                    </button>
                );
            })}

            <div style={{ flex: 1 }} />

            {/* Sort toggle */}
            <button onClick={() => { if (sortField !== 'name') { setSortField('name'); setSortDir('asc'); } else setSortDir(d => d === 'asc' ? 'desc' : 'asc'); }}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans, marginBottom: -1, marginRight: 6 }}
                onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M3 6h18M7 12h10M11 18h2"/>
                </svg>
                Sort: {sortField === 'name' ? (sortDir === 'asc' ? 'A–Z' : 'Z–A') : 'Signal'}
            </button>

            {/* Filter button */}
            <div style={{ position: 'relative', marginBottom: -1 }}>
                <button onClick={() => setFilterOpen(o => !o)}
                    style={{
                        display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px',
                        background: activePanelFilterCount > 0 ? T.ink : 'transparent',
                        border: `1px solid ${activePanelFilterCount > 0 ? T.ink : T.border}`,
                        borderRadius: T.r, fontSize: 12, fontWeight: activePanelFilterCount > 0 ? 600 : 400,
                        color: activePanelFilterCount > 0 ? T.surface : T.inkMid,
                        cursor: 'pointer', fontFamily: T.sans,
                    }}
                    onMouseEnter={e => { if (!activePanelFilterCount) e.currentTarget.style.background = T.surface2; }}
                    onMouseLeave={e => { if (!activePanelFilterCount) e.currentTarget.style.background = 'transparent'; }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3"/>
                    </svg>
                    Filter{activePanelFilterCount > 0 ? ` ${activePanelFilterCount}` : ''}
                </button>
                <FilterPanel
                    open={filterOpen}
                    onClose={() => setFilterOpen(false)}
                    industries={boxChoices.industries}
                    settings={settings}
                    currentFilters={panelFilters}
                    onApply={setPanelFilters}
                    ownerChoices={boxChoices.owners}
                    assignRepChoices={boxChoices.assignReps}
                />
            </div>
        </div>
    );

    return (
        <div className="tab-page" style={{ fontFamily: T.sans }}>
            {headerJSX}

            {/* Combined toolbar: tabs + warmth + sort + filter */}
            {toolbarJSX}
            {group && <GroupBanner words={groupWords(group)} onClear={() => setGroup(null)} />}
            {mineNote && <div role="status" style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, padding: '0 0 8px' }}>{mineNote}</div>}

            {/* Sub-account side drawer */}
            {drawerAccount && (
                <SubAccountDrawer
                    parentAccount={drawerAccount.account}
                    subAccounts={drawerAccount.subs}
                    contactCounts={contactCounts}
                    onClose={() => setDrawerAccount(null)}
                    onView={(acc) => { setDrawerAccount(null); setViewingAccount(acc); }}
                />
            )}

            {view === 'list'     && <AccountTable rows={listOrder(filtered, sortedFiltered, sortField)} {...tableProps} />}
            {view === 'business' && <BusinessBookView filtered={filtered} warmthMap={warmthMap} empty={empty} laneProps={laneProps} />}
            {view === 'signal'   && <AccountTable rows={sortedFiltered} {...tableProps} />}
        </div>
    );
}
