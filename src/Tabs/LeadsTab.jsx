import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useLocalLayer } from '../hooks/useLocalLayer';
import { createPortal } from 'react-dom';
import { useApp } from '../AppContext';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../utils/storage';
import { popoverPlacement } from '../utils/popoverPlacement.js';
import { T } from '../tokens.js';
import { matchSearch } from '../utils/searchMatch.js';
import { canEditCrm } from '../utils/roles.js';
import { isOwnedBy, isUnassigned, rosterById, ownerShownOf } from '../utils/recordOwner.js';
import { mineNoteOf } from '../utils/accountOwner.js';
// The members a lead may be given, by id (state §0.366): the picker Pipeline's rule + you, the round-robin reps and lead
// owners (Q3); a pick sends the member's id with the owner the list showed (`fromOwnerId`), never a name.
import { ownerRefsOf, ownerOptionsOf, leadRouteOptionsOf, convertOwnerSeedOf, autoAssignTallyWords } from '../utils/ownerPicks.js';
import { daysSince } from '../utils/dateLocal';
import { readRefusal, failureWords, refusalWords, heardRefusal, landedBefore, maybeSaid } from '../utils/refusalWords.js';
import { pressNoticeOf } from '../utils/pressNotice.js';
// A converted lead's deal name fits its column (state §0.335): first, last and company together reached 769.
import { fitText, COLUMN_MAX } from '../utils/columnFit.js';
// What the lists show and what a press on the ticked rows says (state §0.373; guide §18b187).
import { tickedIn, hiddenTicksWords } from '../utils/tickedRows.js';
import { useTabScope } from '../hooks/useTabScope.js';
import { LEAD_GROUPS, inLeadFilter, leadListTitle, leadFound, bulkConvertWords, bulkRefusedWords, CONVERT_AGAIN_WORDS } from '../utils/leadLists.js';

// ── Design tokens ────────────────────────────────────────────

// ── Status + source palettes ─────────────────────────────────
const STATUS_STYLES = {
    'New':       { dot:'#b0a088', bg:'rgba(176,160,136,0.12)', ink:'#5a544c' },
    'Contacted': { dot:'#c8a978', bg:'rgba(200,169,120,0.15)', ink:'#7a5a3c' },
    'Working':   { dot:'#b87333', bg:'rgba(184,115,51,0.14)',  ink:'#8a4f1c' },
    'Qualified': { dot:'#7a5a3c', bg:'rgba(122,90,60,0.14)',   ink:'#5a3e24' },
    'Converted': { dot:'#4d6b3d', bg:'rgba(77,107,61,0.14)',   ink:'#3a5530' },
    'Dead':      { dot:'#9c3a2e', bg:'rgba(156,58,46,0.10)',   ink:'#7a2a22' },
};

const SOURCE_COLORS = {
    'LinkedIn': '#3a5a7a', 'Referral': '#7a5a3c', 'Trade Show': '#b87333',
    'Cold Outreach': '#5a544c', 'Webinar': '#4d6b3d',
    'Partner Referral': '#b0a088', 'Website': '#9aa89a',
};

const SCORE_COLORS = { hot:'#b85a35', warm:'#c89a6b', cool:'#9aa89a', cold:'#c9c0b0' };
const scoreBand = (s) => s >= 70 ? 'hot' : s >= 50 ? 'warm' : s >= 30 ? 'cool' : 'cold';

// ── Field normaliser — real DB schema → design fields ────────
const norm = (l) => ({
    id:       l.id,
    first:    l.firstName  || (l.name||'').split(' ')[0] || '',
    last:     l.lastName   || (l.name||'').split(' ').slice(1).join(' ') || '',
    company:  l.company    || l.accountName || '',
    title:    l.title      || l.jobTitle    || '',
    source:   l.source     || l.leadSource  || '',
    status:   l.status     || 'New',
    score:    parseFloat(l.score || l.leadScore) || 0,
    rev:      parseFloat(l.estimatedARR || l.rev || l.arr) || 0,
    assignee: l.assignedTo || l.assignee    || null,
    // Ownership id (usr_<uuid>), distinct from the display name above: the
    // Mine/All scope keys on this, never on `assignee` (§18b22). Null means
    // UNASSIGNED — visible under All only; Mine is strictly owned-by-me
    // (Jeff's call, 1 Sep, from the first rep-path browser pass).
    ownerId:  l.ownerId    || null,
    orgId:    l.orgId      || null,   // the org it is from: Mine asks it (isOwnedBy, state §0.356)
    notes:    l.notes      || '',
    createdAt: l.createdAt || l.created_at  || null,
    lastTouch: l.lastActivity || l.lastTouch || null,
    fit:       (l.leadScoreFit != null ? Number(l.leadScoreFit) : null),
    eng:       (l.leadScoreEngagement != null ? Number(l.leadScoreEngagement) : null),
    bucket:    l.leadScoreBucket || null,
    breakdown: l.scoreBreakdown || null,
    raw:      l,
});

// Who a lead is drawn as being with, by its owner id (state §0.366; OPEN_ITEMS "Left by §0.365" (o)): the member's name
// now, a former member's stored name; none for a lead with no owner id — a name typed for no member is nobody's, in the
// pool with the unassigned (the Distribute pool and the Unassigned chip read the id too).
const assigneeShownOf = (raw, byId) => {
    const shown = ownerShownOf(raw, byId, 'lead');
    if (shown.kind === 'member') return shown.name;
    if (shown.kind === 'former') return shown.name || 'A former member';
    return null;
};

const fmtRev = (n) => n >= 1000000 ? '$'+(n/1000000).toFixed(1)+'M' : n >= 1000 ? '$'+Math.round(n/1000)+'K' : n > 0 ? '$'+n : '—';

const relAge = (iso) => {
    if (!iso) return null;
    // createdAt arrives as a FULL ISO timestamp from the DB; the unconditional
    // +'T12:00:00' built an invalid date from it and every age rendered as
    // "NaNyr" (the queued §0.54 timeline bug). Counted in calendar days since
    // state §0.240 (dateLocal.js daysSince): a date-only value is that day, never
    // shifted by a timezone -- measured from its noon it read -1 all morning --
    // and a timestamp counts as the local day it falls on.
    const d = daysSince(iso);
    if (d == null) return null;
    if (d === 0) return 'today';
    if (d === 1) return '1d';
    if (d < 30)  return d + 'd';
    if (d < 365) return Math.round(d/30) + 'mo';
    return Math.round(d/365) + 'yr';
};

// ── Avatar ───────────────────────────────────────────────────
const AV_PALETTE = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
const avBg = (name) => { let h=0; for (const c of (name||'')) h=(h*31+c.charCodeAt(0))|0; return AV_PALETTE[Math.abs(h)%AV_PALETTE.length]; };
const Av = ({ name, size=28 }) => {
    const init = (name||'').split(' ').filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase();
    return <div style={{ width:size, height:size, borderRadius:'50%', background:avBg(name), color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:Math.round(size*0.35), fontWeight:700, flexShrink:0 }}>{init}</div>;
};

// ── Shared lead primitives ────────────────────────────────────
const bucketColor = (b) => b === 'hot' ? SCORE_COLORS.hot : b === 'warm' ? SCORE_COLORS.warm : SCORE_COLORS.cold;

const BDSection = ({ title, rows }) => (
    <div style={{ marginBottom: 6 }}>
        <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, marginBottom: 3, fontFamily: T.sans }}>{title}</div>
        {(rows && rows.length) ? rows.map((r, i) => (
            <div key={i} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: 11.5, color: T.inkMid, padding: '1px 0', fontFamily: T.sans }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.label}</span>
                <span style={{ fontWeight: 700, color: T.ink }}>+{r.points}</span>
            </div>
        )) : <div style={{ fontSize: 11, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>No matching signals</div>}
    </div>
);

const LeadScore = ({ lead, score, size = 'md' }) => {
    const fit = lead?.fit, eng = lead?.eng;
    const hasAxes = lead && lead.bucket && (fit != null || eng != null);
    const band = hasAxes ? lead.bucket : scoreBand(score ?? lead?.score ?? 0);
    const color = hasAxes ? bucketColor(band) : (SCORE_COLORS[band] || SCORE_COLORS.cold);
    const headline = hasAxes ? Math.max(fit || 0, eng || 0) : (score ?? lead?.score ?? 0);
    const w = size === 'sm' ? 30 : size === 'lg' ? 42 : 36;
    const h = size === 'sm' ? 22 : size === 'lg' ? 30 : 26;
    const fs = size === 'sm' ? 11 : size === 'lg' ? 15 : 13;
    const [open, setOpen] = useState(false);
    // The popover is position: fixed, placed from the badge's rect (state §0.128;
    // the popover rule). Absolute under the badge, the Triage rows — which scroll
    // sideways — clipped it and grew a scrollbar to hold it (Jeff, 13 Sep).
    const [at, setAt] = useState(null);
    const wrapRef = useRef(null);
    const badgeRef = useRef(null);
    const cardRef = useRef(null);      // the portal's box — not a DOM child of the wrapper
    const toggle = (e) => {
        e.stopPropagation();
        if (open) { setOpen(false); return; }
        setAt(popoverPlacement(badgeRef.current.getBoundingClientRect(), { width: 232, height: 300 }));
        setOpen(true);
    };
    useEffect(() => {
        if (!open) return;
        const close = () => setOpen(false);
        const onDoc = (e) => { if (!wrapRef.current?.contains(e.target) && !cardRef.current?.contains(e.target)) close(); };
        document.addEventListener('mousedown', onDoc);
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => {
            document.removeEventListener('mousedown', onDoc);
            window.removeEventListener('scroll', close, true);
            window.removeEventListener('resize', close);
        };
    }, [open]);
    const bd = lead?.breakdown;
    const canExplain = hasAxes && bd && (((bd.fit || []).length) || ((bd.engagement || []).length));
    // A popover in the one Escape order (state §0.230), at its place's 12000 — it was 60, under
    // every rail and window.
    useLocalLayer(!!(open && canExplain), { onClose: () => setOpen(false), place: 'tabPopover' });
    return (
        <div ref={wrapRef} style={{ position: 'relative', display: 'inline-block' }}>
            <div
                ref={badgeRef}
                onClick={canExplain ? toggle : undefined}
                title={hasAxes ? `Fit ${fit || 0} · Eng ${eng || 0} · ${String(band).toUpperCase()}` : undefined}
                style={{ width: w, height: h, borderRadius: T.r, background: band === 'hot' ? color : 'transparent', border: `1.5px solid ${color}`, color: band === 'hot' ? T.surface : color, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: fs, fontWeight: 700, fontFamily: T.sans, cursor: canExplain ? 'pointer' : 'default' }}>
                {headline}
            </div>
            {hasAxes && size !== 'sm' && (
                <div style={{ fontSize: 9.5, color: T.inkMuted, fontFamily: T.sans, textAlign: 'center', marginTop: 2, whiteSpace: 'nowrap' }}>F{fit || 0}·E{eng || 0}{bd && bd.probability != null ? ` ·P${bd.probability}` : ''}</div>
            )}
            {/* A portal, not a child: the Triage card lifts on hover (transform:
                translateY(-1px)), and a transformed ancestor is the containing
                block for a fixed box — rendered here, the popover sat inside the
                hovered card, clipped by the strip, and grew its scrollbar. */}
            {open && canExplain && createPortal(
                <div ref={cardRef} onClick={e => e.stopPropagation()} style={{ position: 'fixed', ...at, zIndex: 12000, width: 232, background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, boxShadow: '0 8px 24px rgba(42,38,34,0.16)', padding: '10px 12px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                        <span style={{ fontSize: 11, fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.6, color: T.ink, fontFamily: T.sans }}>Why this score</span>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color, textTransform: 'uppercase', fontFamily: T.sans }}>{band}</span>
                    </div>
                    {bd.probability != null && (
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '6px 8px', marginBottom: 8, background: T.surface2, borderRadius: T.r }}>
                            <span style={{ fontSize: 11.5, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>Win probability</span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: T.goldInk, fontFamily: T.sans }}>{bd.probability}%</span>
                        </div>
                    )}
                    <BDSection title={`Fit · ${fit || 0}`} rows={bd.fit} />
                    <BDSection title={`Engagement · ${eng || 0}`} rows={bd.engagement} />
                </div>,
                document.body,
            )}
        </div>
    );
};

const LeadStatusPill = ({ status }) => {
    const s = STATUS_STYLES[status] || STATUS_STYLES['New'];
    return (
        <div style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'3px 9px', background:s.bg, color:s.ink, fontSize:11, fontWeight:600, borderRadius:999, whiteSpace:'nowrap' }}>
            <div style={{ width:5, height:5, borderRadius:'50%', background:s.dot }}/>
            {status}
        </div>
    );
};

const LeadSourceChip = ({ source }) => (
    <div style={{ display:'inline-flex', alignItems:'center', gap:5, fontSize:11.5, color:T.inkMid, fontWeight:500 }}>
        <div style={{ width:5, height:5, borderRadius:'50%', background:SOURCE_COLORS[source]||'#8a8378' }}/>
        {source || '—'}
    </div>
);

// `label`/`title` cover the rep-side request flow (§0.58): a rep sees
// "Request" / "✓ Requested" here instead of "+ Assign", because assignment is
// Manager/Admin-only and the server 403s a rep's ownership write. No onClick
// on an unassigned row renders a plain em-dash — a control the caller may not
// use is not rendered disabled, it is not rendered at all.
const LeadAssignee = ({ name, onClick, label = '+ Assign', title }) => {
    if (!name) {
        if (!onClick) return <span style={{ fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>—</span>;
        return (
            <button title={title} onClick={e => { e.stopPropagation(); onClick(e); }} style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'3px 9px', background:T.surface, border:`1px dashed ${T.borderStrong}`, color:T.goldInk, fontSize:11, fontWeight:600, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans, justifySelf:'start', width:'fit-content' }}>
                {label}
            </button>
        );
    }
    return (
        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <Av name={name} size={22}/>
            <span style={{ fontSize:12, color:T.inkMid, fontWeight:500 }}>{name.split(' ')[0]}</span>
        </div>
    );
};

// ── Status picker — the RepPickerPopover format applied to statuses ──────────
// Retires the bulk bar's window.prompt (Jeff's call, 2 Sep: the type-ahead
// picker format is the house pattern for enumerated choices, not only people).
// Free text into a status column was the same ghost factory as free text into
// name resolution: a typo writes a status nothing filters on.
const LEAD_STATUSES = Object.keys(STATUS_STYLES);
const StatusPickerPopover = ({ anchor, onPick, onClose }) => {
    const [query, setQuery] = useState('');
    const ref = useRef(null);
    useEffect(() => {
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [onClose]);
    // Escape closes it, the one on top only, and marks it (state §0.230): its own listener left
    // the Escape unmarked, and App acted on the same keypress.
    useLocalLayer(!!anchor, { onClose });
    if (!anchor) return null;
    const q = query.trim().toLowerCase();
    const shown = q ? LEAD_STATUSES.filter(s => s.toLowerCase().includes(q)) : LEAD_STATUSES;
    const W = 200, MAXH = 260;
    const left = Math.max(12, Math.min(anchor.left, window.innerWidth - W - 12));
    const top  = Math.max(12, Math.min(anchor.bottom + 6, window.innerHeight - MAXH - 12));
    return (
        <div ref={ref} onClick={e => e.stopPropagation()}
            style={{ position:'fixed', top, left, width:W, maxHeight:MAXH, overflowY:'auto', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, boxShadow:'0 8px 24px rgba(42,38,34,0.16)', zIndex:1000, fontFamily:T.sans }}>
            <div style={{ padding:'8px 10px', borderBottom:`1px solid ${T.border}`, position:'sticky', top:0, background:T.surface }}>
                <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Set status…"
                    style={{ width:'100%', border:`1px solid ${T.border}`, borderRadius:T.r, padding:'5px 8px', fontSize:12, fontFamily:T.sans, background:T.surface2, color:T.ink, outline:'none', boxSizing:'border-box' }}/>
            </div>
            {shown.length === 0 ? (
                <div style={{ padding:'12px 10px', fontSize:12, color:T.inkMuted, fontStyle:'italic' }}>No status matches.</div>
            ) : shown.map(s => (
                <div key={s} onClick={() => onPick(s)}
                    style={{ display:'flex', alignItems:'center', gap:8, padding:'7px 10px', cursor:'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.background='rgba(200,185,154,0.12)'}
                    onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                    <div style={{ width:6, height:6, borderRadius:'50%', background:STATUS_STYLES[s].dot }}/>
                    <span style={{ fontSize:12.5, color:T.ink, fontWeight:500 }}>{s}</span>
                </div>
            ))}
        </div>
    );
};

// ── Assignee picker ───────────────────────────────────────────
// Replaces the five free-text window.prompt assign controls. Free text into
// name resolution was a ghost factory: a misspelling resolves to no ownerId
// and writes a name-only assignment. The picker offers exactly the roster the
// server can resolve; the payload stays NAME-keyed on purpose — the server
// remains the resolver and still 409s ambiguity (resolveOwnerId trims and
// lowercases both sides, so case was never the risk; spelling was).
//
// Anchored with getBoundingClientRect + position:fixed (the house popover
// pattern). `anchor` is the trigger's DOMRect; null renders nothing.
// `onClear` (optional) renders an "Unassign" row — the §0.58 pool needs a way
// BACK in: only canSeeAll surfaces ever mount this picker, and an explicit
// blank assignedTo is the server's clear-the-owner (18b13).
const RepPickerPopover = ({ reps, anchor, onPick, onClose, onClear }) => {
    const [query, setQuery] = useState('');
    const ref = useRef(null);
    useEffect(() => {
        const onDown = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [onClose]);
    // Escape closes it, the one on top only, and marks it (state §0.230): its own listener left
    // the Escape unmarked, and App acted on the same keypress.
    useLocalLayer(!!anchor, { onClose });
    if (!anchor) return null;
    const { shown, more } = matchSearch(reps, query, { text: r => r.name });
    const W = 224, MAXH = 288;
    const left = Math.max(12, Math.min(anchor.left, window.innerWidth - W - 12));
    const top  = Math.max(12, Math.min(anchor.bottom + 6, window.innerHeight - MAXH - 12));
    return (
        <div ref={ref} onClick={e => e.stopPropagation()}
            style={{ position:'fixed', top, left, width:W, maxHeight:MAXH, overflowY:'auto', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, boxShadow:'0 8px 24px rgba(42,38,34,0.16)', zIndex:1000, fontFamily:T.sans }}>
            <div style={{ padding:'8px 10px', borderBottom:`1px solid ${T.border}`, position:'sticky', top:0, background:T.surface }}>
                <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Assign to…"
                    style={{ width:'100%', border:`1px solid ${T.border}`, borderRadius:T.r, padding:'5px 8px', fontSize:12, fontFamily:T.sans, background:T.surface2, color:T.ink, outline:'none', boxSizing:'border-box' }}/>
            </div>
            {shown.length === 0 ? (
                <div style={{ padding:'12px 10px', fontSize:12, color:T.inkMuted, fontStyle:'italic' }}>
                    {reps.length === 0 ? 'No reps in the roster.' : 'No reps match.'}
                </div>
            ) : shown.map(r => (
                <div key={r.id} onClick={() => onPick(r)}
                    style={{ display:'flex', alignItems:'center', gap:8, padding:'7px 10px', cursor:'pointer' }}
                    onMouseEnter={e => e.currentTarget.style.background='rgba(200,185,154,0.12)'}
                    onMouseLeave={e => e.currentTarget.style.background='transparent'}>
                    <Av name={r.name} size={22}/>
                    <span style={{ fontSize:12.5, color:T.ink, fontWeight:500 }}>{r.name}</span>
                </div>
            ))}
            <div style={{ position:'sticky', bottom:0, background:T.surface }}>
                {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{more} more — keep typing</div>}
                {onClear && (
                    <div onClick={onClear}
                        style={{ padding:'7px 10px', fontSize:12, color:T.goldInk, fontWeight:500, cursor:'pointer', borderTop:`1px solid ${T.border}`, background:T.surface }}
                        onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                        onMouseLeave={e => e.currentTarget.style.background=T.surface}>
                        ◌ Unassign — return to pool
                    </div>
                )}
            </div>
        </div>
    );
};

// ── Right rail panels ─────────────────────────────────────────
// `leads` here is the ORG-WIDE list (allLeads), never the scope-filtered one.
// The panel is a management surface: strict Mine contains no unassigned rows by
// construction, so feeding it the scoped list made "Auto-assign all" a silent
// no-op in Mine — the reported "does nothing" of 1 Sep. Jeff's call: the pool,
// the count, and the load bars ignore the Mine/All toggle.
// The rail draws the LOAD_SHOWN lightest-loaded reps — the ones to hand a lead to — its bars scaled to every rep's load,
// and says how many it leaves out (state §0.353): the bars were scaled to the eight drawn, so the 8th-lightest read full
// beside reps holding five times as many. Exported for its test.
export const LOAD_SHOWN = 8;
export const DistributePanel = ({ leads, reps, onSaveLead, canDistribute, onShowUnassigned, busy = false, setBusy, orgId, onTally }) => {
    // `busy`: held while a press's saves are out (state §0.361) — each answer takes its lead out of the pool, so a second
    // press would hand the ones still out to other reps. The tab's own state: a look at the Cockpit unmounts this panel.
    const pool = leads.filter(l => isUnassigned(l));
    const unassigned = pool.length;
    // Load bars key on ownerId, never the display name (§18b22): a stale
    // assignedTo string on an owner-less row is not load, and two reps sharing
    // a name must not pool their counts.
    const loadAll = reps.map(({ id, name }) => ({ id, name, count: leads.filter(l => isOwnedBy(l, id, { orgId })).length }))   // the rule, in the org (§0.366)
        .sort((a,b) => a.count - b.count);
    const loadByRep = loadAll.slice(0, LOAD_SHOWN);
    const maxLoad = Math.max(...loadAll.map(r => r.count), 1);
    const loadHeld = loadAll.length - loadByRep.length;
    return (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderLeft:`3px solid ${T.gold}`, borderRadius:T.r, padding:'12px 14px' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:10 }}>
                <div style={{ fontSize:11, fontWeight:700, color:T.ink, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans }}>Distribute Leads</div>
                <span style={{ fontSize:10, color:T.inkMuted, fontWeight:600, fontFamily:T.sans }}>{unassigned} unassigned</span>
            </div>
            {loadByRep.map(r => (
                <div key={r.id} style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 0' }}>
                    <Av name={r.name} size={22}/>
                    <div style={{ fontSize:11.5, color:T.ink, flex:1, fontWeight:500, fontFamily:T.sans, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.name}</div>
                    <div style={{ width:44, height:4, background:T.surface2, borderRadius:2, overflow:'hidden' }}>
                        <div style={{ height:'100%', width:(r.count/maxLoad*100)+'%', background:T.goldInk }}/>
                    </div>
                    <div style={{ fontSize:11, color:T.inkMid, fontWeight:600, width:12, textAlign:'right', fontFamily:T.sans }}>{r.count}</div>
                </div>
            ))}
            {loadHeld > 0 && (
                <div style={{ fontSize:10.5, color:T.inkMuted, padding:'3px 0 0 30px', fontFamily:T.sans }}>
                    The {loadByRep.length} lightest-loaded of {loadAll.length} reps shown
                </div>
            )}
            {/* The pool row (Jeff's call, 2 Sep): reps see from anywhere that
                unassigned leads EXIST — strict Mine hides them by design, so
                this is the signpost — and clicking jumps to All → Unassigned,
                where the Request button lives. */}
            <div onClick={unassigned > 0 && onShowUnassigned ? onShowUnassigned : undefined}
                title={unassigned > 0 ? 'Show the unassigned leads' : undefined}
                style={{ display:'flex', alignItems:'center', gap:8, marginTop:6, paddingTop:8, borderTop:`1px solid ${T.border}`, cursor: unassigned > 0 && onShowUnassigned ? 'pointer' : 'default' }}>
                <div style={{ width:22, height:22, borderRadius:'50%', border:`1px dashed ${T.borderStrong}`, color:T.goldInk, display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, flexShrink:0 }}>◌</div>
                <div style={{ fontSize:11.5, color: unassigned > 0 ? T.goldInk : T.inkMuted, flex:1, fontWeight:600, fontFamily:T.sans }}>Unassigned</div>
                <div style={{ fontSize:11, color: unassigned > 0 ? T.goldInk : T.inkMid, fontWeight:700, fontFamily:T.sans }}>{unassigned}{unassigned > 0 ? ' →' : ''}</div>
            </div>
            {/* Mass distribution is a management action. Found rendering for a
                rep by Karen's rep-path pass (1 Sep), when this client gate was
                the ONLY gate. Since §0.58 the server also 403s any rep
                ownership write — this gate remains as the UX half: never offer
                a control whose every click the server refuses. */}
            {canDistribute && (() => {
                // Disabled with a visible reason instead of the old silent early
                // return — a dead-looking button with no feedback is how the
                // "Auto-assign all does nothing" report happened.
                const empty = pool.length === 0 || reps.length === 0;
                return (<>
            <button disabled={empty || busy} onClick={async () => {
                if (busy || pool.length === 0 || reps.length === 0) return;
                const askedOrg = requestOrg();   // the tally is said only in the org the press began in
                setBusy(true);
                const answers = await Promise.all(pool.map((l, i) => {
                    const rep = reps[i % reps.length];
                    // By id (state §0.366): the member, and the owner the list showed — none — so a lead someone assigned
                    // after this list loaded is left as it is (409 stale), never handed on.
                    return onSaveLead ? onSaveLead(l.raw?.id || l.id, { ownerId: rep.id, fromOwnerId: null }, { quiet: true }) : null;
                }));   // saveLead never throws — what did not land is said once for the press, never a notice a lead (state §0.373)
                setBusy(false);
                if (onTally && stillOrg(askedOrg)) onTally(answers);
            }} style={{ marginTop:10, width:'100%', background: empty ? T.surface2 : T.ink, color: empty ? T.inkMuted : T.surface, opacity: busy ? 0.6 : 1, border: empty ? `1px solid ${T.border}` : 'none', borderRadius:T.r, padding:'7px 12px', fontSize:12, fontWeight:600, cursor: empty ? 'default' : 'pointer', fontFamily:T.sans, display:'inline-flex', alignItems:'center', justifyContent:'center', gap:6 }}>
                {busy ? 'Assigning…' : 'Auto-assign all'}
            </button>
            {empty && (
                <div style={{ marginTop:6, fontSize:11, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans, textAlign:'center' }}>
                    {reps.length === 0 ? 'No reps in the roster.' : 'No unassigned leads in the organization.'}
                </div>
            )}
                </>);
            })()}
        </div>
    );
};

// A claim request's press notice is titled by its lead, as the panel names it (§0.249); a lead not in the list is "A lead".
const claimTitleOf = (leads, leadId) => {
    const lead = (leads || []).find(l => l.id === leadId);
    return (lead && (`${lead.first || ''} ${lead.last || ''}`.trim() || lead.company)) || 'A lead';
};

// A Sales Rep's request on one lead, from the list as read (§0.249, the review's round 2): `unread` when the list did
// not load — a failed read is never "no request", so neither Request nor Cancel is offered over it (a pending request
// would be filed twice, and its Cancel has no id to send); `loading` while the read has not landed (the review's round
// 3) — the empty list it starts as is not "no request" either, so neither is offered and the screens say "Checking
// requests…"; else the pending request, or none.
const myRequestOf = (leadRequests, requestsError, requestsLanded, leadId) => (requestsError
    ? { unread: true, loading: false, pending: null }
    : !requestsLanded ? { unread: false, loading: true, pending: null }
    : { unread: false, loading: false, pending: (leadRequests || []).find(r => r.leadId === leadId && r.status === 'pending') || null });

// What a Sales Rep's Triage rail says when their requests did not load (§0.249, the review's round 2): the read's words,
// kept until a load lands (the list is read once, when Leads opens). The Assignment Requests panel is the managers'.
const RequestsUnread = ({ words }) => (
    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderLeft:`3px solid ${T.danger}`, borderRadius:T.r, padding:'12px 14px' }}>
        <div style={{ fontSize:11, fontWeight:700, color:T.ink, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans, marginBottom:6 }}>Your Requests</div>
        <div style={{ fontSize:11, color:T.danger, fontFamily:T.sans, overflowWrap:'anywhere' }}>Your requests could not be read — {words}</div>
        <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans, marginTop:4 }}>Request and Cancel are off until they load. Reload the page to try again.</div>
    </div>
);

// ── Assignment requests panel (§0.58) — renders for canSeeAll only ───────────
// Pending claim requests, org-wide like DistributePanel above it. Approve
// assigns the lead to the requester ON THE SERVER (which also denies sibling
// requests for the same lead); the caller mirrors the result locally. Hidden
// entirely when nothing is pending — an empty approvals queue is not
// information worth a panel. A read that failed is not nothing pending
// (§0.249): the panel stays and says it could not be read (`readError`).
const RequestsPanel = ({ requests, leads, reps, onResolve, onReview, readError }) => {
    const pending = requests.filter(r => r.status === 'pending');
    if (pending.length === 0 && !readError) return null;
    const nameOf = (id) => reps.find(r => r.id === id)?.name || 'Unknown rep';
    const leadLabel = (id) => {
        const lead = leads.find(l => l.id === id);
        if (!lead) return 'a lead no longer visible';
        return `${lead.first} ${lead.last}`.trim() || lead.company || id;
    };
    return (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderLeft:`3px solid ${T.goldInk}`, borderRadius:T.r, padding:'12px 14px' }}>
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
                <div style={{ fontSize:11, fontWeight:700, color:T.ink, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans }}>Assignment Requests</div>
                <span style={{ fontSize:10, color:T.inkMuted, fontWeight:600, fontFamily:T.sans }}>{readError ? '—' : `${pending.length} pending`}</span>
            </div>
            {readError && <div style={{ fontSize:11, color:T.danger, fontFamily:T.sans, overflowWrap:'anywhere' }}>The requests could not be read — {readError}</div>}
            {pending.map((r, i) => (
                <div key={r.id} style={{ padding:'8px 0', borderTop: i === 0 ? 'none' : `1px solid ${T.border}` }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                        <Av name={nameOf(r.requesterId)} size={22}/>
                        <div style={{ flex:1, minWidth:0 }}>
                            <div style={{ fontSize:12, fontWeight:600, color:T.ink, fontFamily:T.sans, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{nameOf(r.requesterId)}</div>
                            <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>wants {leadLabel(r.leadId)}</div>
                        </div>
                    </div>
                    {r.note && <div style={{ fontSize:11, color:T.inkMid, fontStyle:'italic', fontFamily:T.sans, margin:'4px 0 0 30px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>“{r.note}”</div>}
                    <div style={{ display:'flex', gap:6, margin:'6px 0 0 30px' }}>
                        <button onClick={() => onResolve(r.id, 'approve')} style={{ padding:'3px 10px', background:T.ink, color:T.surface, border:'none', borderRadius:T.r, fontSize:11, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Approve</button>
                        <button onClick={() => onResolve(r.id, 'deny')} style={{ padding:'3px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontWeight:500, cursor:'pointer', fontFamily:T.sans }}>Deny</button>
                        {/* Review before deciding (Jeff's call, 2 Sep): opens the
                            requested lead in Cockpit, request stays pending. */}
                        {onReview && <button onClick={() => onReview(r.leadId)} style={{ padding:'3px 10px', background:'transparent', color:T.goldInk, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontWeight:500, cursor:'pointer', fontFamily:T.sans }}>Review</button>}
                    </div>
                </div>
            ))}
        </div>
    );
};

const LeadSourcesPanel = ({ leads }) => {
    const sourceMap = {};
    leads.forEach(l => { if (l.source) sourceMap[l.source] = (sourceMap[l.source]||0) + 1; });
    const sources = Object.entries(sourceMap).sort((a,b)=>b[1]-a[1]).map(([name,count]) => ({
        name, count, pct: Math.round(count/leads.length*100), color: SOURCE_COLORS[name]||'#8a8378',
    }));
    return (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'12px 14px' }}>
            <div style={{ fontSize:11, fontWeight:700, color:T.ink, textTransform:'uppercase', letterSpacing:0.8, marginBottom:10, fontFamily:T.sans }}>Lead Sources</div>
            {sources.map(s => (
                <div key={s.name} style={{ display:'flex', alignItems:'center', gap:8, padding:'4px 0' }}>
                    <div style={{ width:5, height:5, borderRadius:'50%', background:s.color, flexShrink:0 }}/>
                    <div style={{ fontSize:11.5, color:T.inkMid, flex:1, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontFamily:T.sans }}>{s.name}</div>
                    <div style={{ width:50, height:3, background:T.surface2, borderRadius:2, overflow:'hidden' }}>
                        <div style={{ height:'100%', width:s.pct+'%', background:s.color }}/>
                    </div>
                    <div style={{ fontSize:11, color:T.inkMid, fontWeight:600, width:30, textAlign:'right', fontFamily:T.sans }}>{s.pct}%</div>
                </div>
            ))}
            {sources.length === 0 && <div style={{ fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>No leads yet.</div>}
        </div>
    );
};

// ─────────────────────────────────────────────────────────────
// TRIAGE VIEW (V1)
// ─────────────────────────────────────────────────────────────
const TriageCard = ({ lead, accent, onClick }) => {
    const [hov, setHov] = useState(false);
    // Each side by itself: a changed `border` shorthand overwrote the accent edge on the
    // first hover (state §0.179).
    const edge = `1px solid ${hov ? T.borderStrong : T.border}`;
    return (
        <div onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
            onClick={onClick}
            style={{ flex:'0 0 260px', background:T.surface, borderTop:edge, borderRight:edge, borderBottom:edge, borderLeft:`3px solid ${accent}`, borderRadius:T.r, padding:'10px 12px', cursor:'pointer', transition:'all 120ms', transform: hov ? 'translateY(-1px)' : 'none' }}>
            <div style={{ display:'flex', alignItems:'flex-start', gap:8, marginBottom:8 }}>
                <LeadScore lead={lead} size="sm"/>
                <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:13, fontWeight:600, color:T.ink, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', fontFamily:T.sans }}>{lead.first} {lead.last}</div>
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:2, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', fontFamily:T.sans }}>{lead.company}</div>
                </div>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:8, paddingTop:8, borderTop:`1px solid ${T.border}` }}>
                <LeadSourceChip source={lead.source}/>
                <div style={{ flex:1 }}/>
                <div style={{ fontSize:12, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{fmtRev(lead.rev)}</div>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:8 }}>
                <LeadAssignee name={lead.assignee}/>
                <div style={{ flex:1 }}/>
                <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                    {lead.lastTouch ? relAge(lead.lastTouch) + ' ago' : 'not yet touched'}
                </span>
            </div>
        </div>
    );
};

const TriageLane = ({ title, subtitle, leads, accent, onSeeAll, onOpenLead }) => {
    if (leads.length === 0) return null;
    return (
        <div style={{ marginBottom:18 }}>
            <div style={{ display:'flex', alignItems:'flex-end', gap:10, padding:'0 0 8px' }}>
                <div style={{ width:3, height:22, background:accent, borderRadius:1.5 }}/>
                <div style={{ flex:1 }}>
                    <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
                        <div style={{ fontSize:15, fontFamily:T.serif, fontStyle:'italic', color:T.ink, lineHeight:1 }}>{title}</div>
                        <div style={{ fontSize:11, color:T.inkMuted, fontWeight:500, fontFamily:T.sans }}>{leads.length}</div>
                    </div>
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>
                </div>
                <button type="button" onClick={onSeeAll} aria-label={`See all: ${title}`} style={{ background:'none', border:'none', padding:0, fontSize:11, color:T.inkMid, fontWeight:500, cursor:'pointer', fontFamily:T.sans }}>
                    See all
                </button>
            </div>
            <div style={{ display:'flex', gap:10, overflow:'auto', paddingBottom:4 }}>
                {leads.map(l => (
                    <TriageCard key={l.id} lead={l} accent={accent} onClick={() => onOpenLead && onOpenLead(l.id)}/>
                ))}
            </div>
        </div>
    );
};

export const TriageView = ({ leads, allLeads, reps, ownerReps, routeReps, orgId, onTally, onBulkAnswers, onOpenLead, setLeads, showConfirm, saveLead, convertLead, logActivity, canEdit, canDistribute, canDelete, deleteLead, requestsLanded, leadRequests, requestsError, requestLead, cancelRequest, resolveRequest, showAllScope, distributing, setDistributing }) => {
    const [statusFilter, setStatusFilter] = useState('all');
    const [selected,     setSelected    ] = useState({});
    const [search,       setSearch      ] = useState('');
    // Assignee picker state: { rect, mode:'bulk' } for the selection bar,
    // { rect, leadId } for a single row. Null = closed.
    const [repPick, setRepPick] = useState(null);
    // Status picker anchor (DOMRect) for the bulk bar; null = closed.
    const [statusPick, setStatusPick] = useState(null);
    // What the bulk Convert said (state §0.253): one lead converts at a time — each opens its deal window — the rest kept
    // selected. Said in the bar, beside the control, for the rows it was said of: any change to them (a box, Assign, Change
    // status, Clear, a filter) retires it — never a count left standing over another selection.
    const [bulkNote, setBulkNote] = useState(null);   // { text, forKeys } | null

    // By id (state §0.366): the member picked, and the owner the row showed when it was picked (`fromOwnerId`) — a lead
    // someone else assigned since is refused, never taken from them unseen. Each read off the org's whole list (the review
    // of §0.366): a lead ticked under All, then the scope switched to Mine, is still the lead it was — never a from of
    // none, refused as assigned since, nor skipped.
    const shownLead = (id) => allLeads.find(l => l.id === id);
    const handleRepPick = (rep) => {
        if (!repPick) return;
        if (repPick.mode === 'bulk') {
            saveTicked((lead) => ({ ownerId: rep.id, fromOwnerId: lead.ownerId ?? null }));
        } else if (repPick.leadId) {
            const lead = shownLead(repPick.leadId);
            saveLead(repPick.leadId, { ownerId: rep.id, fromOwnerId: lead?.ownerId ?? null });
        }
        setRepPick(null);
    };

    // Explicit blank = clear the owner (18b13); ownerId nulled locally so the
    // scope/pool recompute without a refetch. canSeeAll-only by construction —
    // the picker never mounts for a rep.
    const handleRepClear = () => {
        if (!repPick) return;
        const clearOf = (lead) => ({ ownerId: null, fromOwnerId: lead?.ownerId ?? null });   // as a pick (§0.366)
        if (repPick.mode === 'bulk') {
            saveTicked(clearOf);
        } else if (repPick.leadId) {
            saveLead(repPick.leadId, clearOf(shownLead(repPick.leadId)));
        }
        setRepPick(null);
    };

    const held = (k) => leads.filter(l => inLeadFilter(k, l));
    const filters = [
        { k:'all',       l:'All',        c:leads.length },
        { k:'hot',       l:'Hot',        c:held('hot').length, dot:SCORE_COLORS.hot },
        { k:'new',       l:'New',        c:held('new').length, dot:STATUS_STYLES.New.dot },
        { k:'working',   l:'Working',    c:held('working').length, dot:STATUS_STYLES.Working.dot },
        { k:'unassigned',l:'Unassigned', c:held('unassigned').length, dot:T.goldInk },
    ];

    const allForTable = useMemo(() => leads.filter(l => inLeadFilter(statusFilter, l) && leadFound(l, search))
        .sort((a,b) => b.score - a.score), [leads, statusFilter, search]);

    // A press acts on the ticked rows in the list on screen alone (state §0.373; Jeff, 19 Dec: "Only ticked rows you can see");
    // one a filter, the search or the scope hides stays ticked, left as it is, and the bar says how many.
    const { rows: ticked, hidden: hiddenTicks } = tickedIn(allForTable, selected, allLeads);
    const selectedKeys = ticked.map(l => l.id).sort().join('|');
    const bulkNoteNow = bulkNote && bulkNote.forKeys === selectedKeys ? bulkNote.text : '';
    const untick = (rows) => setSelected(s => { const left = { ...s }; rows.forEach(l => { delete left[l.id]; }); return left; });
    // One notice for the press, whatever number of its rows did not land — never one a row (state §0.373).
    const saveTicked = async (patchOf) => {
        const askedOrg = requestOrg();
        untick(ticked); setBulkNote(null);
        const several = ticked.length > 1;   // one row says its own, as its row's press does
        const answers = await Promise.all(ticked.map(l => saveLead(l.id, patchOf(l), { quiet: several })));
        if (several && stillOrg(askedOrg)) onBulkAnswers(answers);
    };
    const totalRev = leads.reduce((s,l)=>s+l.rev,0);

    return (
        <div style={{ flex:1, minHeight:0, overflow:'hidden', display:'flex', flexDirection:'column' }}>
            {/* Filter bar */}
            <div style={{ padding:'0 0 14px', display:'flex', gap:8, alignItems:'center', flexWrap:'wrap' }}>
                {filters.map(chip => {
                    const active = statusFilter === chip.k;
                    return (
                        <button key={chip.k} onClick={() => setStatusFilter(chip.k)} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'5px 10px', border:`1px solid ${active ? T.ink : T.border}`, background: active ? T.ink : T.surface, color: active ? T.surface : T.ink, fontSize:11.5, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                            {chip.dot && <div style={{ width:6, height:6, borderRadius:'50%', background:chip.dot }}/>}
                            {chip.l}
                            <span style={{ background: active ? 'rgba(255,255,255,0.18)' : T.surface2, padding:'1px 6px', borderRadius:8, fontSize:10, fontWeight:600, color: active ? T.surface : T.inkMuted }}>{chip.c}</span>
                        </button>
                    );
                })}
                <div style={{ flex:1 }}/>
                {/* Search */}
                <div style={{ display:'flex', alignItems:'center', gap:6, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'4px 10px', width:240 }}>
                    <svg width={13} height={13} viewBox="0 0 24 24" fill="none" stroke={T.inkMuted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
                    <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search leads…" style={{ border:'none', outline:'none', background:'transparent', fontSize:12, color:T.ink, fontFamily:T.sans, flex:1 }}/>
                    {search && <button onClick={() => setSearch('')} style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:14, padding:0 }}>×</button>}
                </div>
            </div>

            {/* Body */}
            <div style={{ flex:1, minHeight:0, overflow:'hidden', display:'flex', gap:14 }}>
                {/* Main */}
                <div style={{ flex:1, minWidth:0, overflow:'auto' }}>
                    {/* Triage lanes — only when filter is 'all' and no search */}
                    {statusFilter === 'all' && !search.trim() && (
                        <>
                            {LEAD_GROUPS.map(g => (
                                <TriageLane key={g.k} title={g.title} subtitle={g.subtitle} leads={held(g.k)} accent={{ call: SCORE_COLORS.hot, touch: T.goldInk, working: STATUS_STYLES.Working.dot }[g.k]}
                                    onSeeAll={() => setStatusFilter(g.k)} onOpenLead={onOpenLead}/>
                            ))}
                        </>
                    )}

                    {/* Full table */}
                    <div style={{ marginTop: statusFilter === 'all' && !search.trim() ? 10 : 0 }}>
                        <div style={{ display:'flex', alignItems:'flex-end', gap:10, padding:'0 0 8px' }}>
                            <div style={{ width:3, height:22, background:T.inkMuted, borderRadius:1.5 }}/>
                            <div style={{ flex:1 }}>
                                <div style={{ fontSize:15, fontFamily:T.serif, fontStyle:'italic', color:T.ink, lineHeight:1 }}>
                                    {leadListTitle(statusFilter)} <span style={{ fontSize:11, color:T.inkMuted, fontWeight:500, fontFamily:T.sans, fontStyle:'normal', marginLeft:6 }}>{allForTable.length}</span>
                                </div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>Sorted by score · highest first</div>
                            </div>
                        </div>

                        {canEdit && ticked.length + hiddenTicks > 0 && (
                            <div style={{ marginBottom:8, padding:'8px 14px', background:T.ink, color:T.surface, borderRadius:T.r, display:'flex', alignItems:'center', gap:12, fontSize:12, fontFamily:T.sans }}>
                                <span style={{ fontWeight:600 }}>{ticked.length} selected</span>
                                {hiddenTicks > 0 && <span style={{ fontSize:11, opacity:0.85 }}>{hiddenTicksWords(hiddenTicks)}</span>}
                                {ticked.length > 0 && <>
                                {/* Bulk assign is a managed action (§0.58) — reps get no entry point. */}
                                {canDistribute && <>
                                <span style={{ opacity:0.5 }}>·</span>
                                <span style={{ cursor:'pointer' }} onClick={e => {
                                    setRepPick({ rect: e.currentTarget.getBoundingClientRect(), mode: 'bulk' });
                                }}>Assign</span>
                                </>}
                                <span style={{ opacity:0.5 }}>·</span>
                                <span style={{ cursor:'pointer' }} onClick={e => {
                                    setStatusPick(e.currentTarget.getBoundingClientRect());
                                }}>Change status</span>
                                <span style={{ opacity:0.5 }}>·</span>
                                <span style={{ cursor:'pointer' }} onClick={() => {
                                    // One at a time (state §0.253; Jeff, 16 Nov: "One at a time"): each convert opens its deal window, and one
                                    // window opens at once — a loop seeded every lead into one window and kept the last. The first in the
                                    // table's order converts, a lead already Converted never again; the rest stay
                                    // selected, and the bar says so.
                                    const picked = ticked.filter(l => l.status !== 'Converted');
                                    if (!picked.length) { setBulkNote({ text: 'Every lead selected here is Converted already.', forKeys: selectedKeys }); return; }
                                    convertLead(picked[0]);
                                    untick([picked[0]]);   // the rest stay selected, the ones not shown too
                                    const text = bulkConvertWords(picked.length - 1, ticked.length - picked.length);
                                    setBulkNote(text ? { text, forKeys: ticked.filter(l => l !== picked[0]).map(l => l.id).sort().join('|') } : null);
                                }}>Convert to opportunity</span>
                                </>}
                                {bulkNoteNow && <span style={{ fontSize:11, opacity:0.85 }}>{bulkNoteNow}</span>}
                                <div style={{ flex:1 }}/>
                                <span style={{ opacity:0.6, cursor:'pointer', fontSize:11 }} onClick={() => { setSelected({}); setBulkNote(null); }}>Clear</span>
                            </div>
                        )}

                        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, overflow:'hidden' }}>
                            {/* Column headers */}
                            <div style={{ display:'grid', gridTemplateColumns:'26px 50px 2fr 1fr 110px 1fr 90px 70px', gap:10, padding:'9px 14px', borderBottom:`1px solid ${T.border}`, background:T.surface2, alignItems:'center', fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6, fontFamily:T.sans }}>
                                <div/><div>Score</div><div>Name · Company</div><div>Source</div><div>Status</div><div>Assignee</div><div style={{ textAlign:'right' }}>Est. Revenue</div><div/>
                            </div>

                            {allForTable.length === 0 ? (
                                <div style={{ padding:'3rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                                    {search ? `No leads match "${search}".` : 'No leads in this filter.'}
                                </div>
                            ) : allForTable.map(l => {
                                const isSel = !!selected[l.id];
                                return (
                                    <div key={l.id}
                                        onClick={() => onOpenLead && onOpenLead(l.id)}
                                        style={{ display:'grid', gridTemplateColumns:'26px 50px 2fr 1fr 110px 1fr 90px 70px', gap:10, padding:'10px 14px', borderBottom:`1px solid ${T.border}`, alignItems:'center', cursor:'pointer', background: isSel ? 'rgba(200,185,154,0.12)' : 'transparent', transition:'background 100ms' }}
                                        onMouseEnter={e => { if (!isSel) e.currentTarget.style.background='rgba(200,185,154,0.06)'; }}
                                        onMouseLeave={e => { if (!isSel) e.currentTarget.style.background=isSel?'rgba(200,185,154,0.12)':'transparent'; }}>
                                        {/* The selection feeds only the bulk bar's writes, so a
                                            role that cannot edit gets no checkbox (state §0.191). */}
                                        {canEdit ? (
                                        <div onClick={e => { e.stopPropagation(); setSelected(s => ({ ...s, [l.id]:!s[l.id] })); setBulkNote(null); }}
                                            style={{ width:16, height:16, borderRadius:3, border:`1.5px solid ${isSel ? T.ink : T.borderStrong}`, background: isSel ? T.ink : 'transparent', display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer' }}>
                                            {isSel && <span style={{ color:T.surface, fontSize:9, fontWeight:800 }}>✓</span>}
                                        </div>
                                        ) : <div/>}
                                        <LeadScore lead={l}/>
                                        <div style={{ minWidth:0 }}>
                                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{l.first} {l.last}</div>
                                            <div style={{ fontSize:11, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{l.company} {l.title && <span style={{ opacity:0.5 }}>· {l.title}</span>}</div>
                                        </div>
                                        <LeadSourceChip source={l.source}/>
                                        <LeadStatusPill status={l.status}/>
                                        {/* Managers pick a rep; a rep REQUESTS an unassigned
                                            lead (§0.58) — the button toggles their pending
                                            request. An owned row renders display-only. */}
                                        {canDistribute ? (
                                            <LeadAssignee name={l.assignee} onClick={e => {
                                                setRepPick({ rect: e.currentTarget.getBoundingClientRect(), leadId: l.id });
                                            }}/>
                                        ) : !canEdit ? (
                                            <LeadAssignee name={l.assignee}/>
                                        ) : (() => {
                                            // A list that did not load offers neither Request nor Cancel (§0.249, the review's
                                            // round 2): the rail says why; an owned lead is drawn as before. Nor one that has not
                                            // landed yet (round 3): "Checking requests…" until it does.
                                            const mine = myRequestOf(leadRequests, requestsError, requestsLanded, l.id);
                                            if (mine.unread) return l.assignee ? <LeadAssignee name={l.assignee}/>
                                                : <span title={`Your requests could not be read — ${requestsError}`} style={{ fontSize:11, color:T.danger, fontWeight:600, fontFamily:T.sans }}>Requests not read</span>;
                                            if (mine.loading) return l.assignee ? <LeadAssignee name={l.assignee}/>
                                                : <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>Checking requests…</span>;
                                            const myPending = mine.pending;
                                            return (
                                                <LeadAssignee name={l.assignee}
                                                    label={myPending ? '✓ Requested' : 'Request'}
                                                    title={myPending ? 'Click to cancel your request' : 'Ask a manager to assign this lead to you'}
                                                    onClick={() => myPending ? cancelRequest(myPending.id) : requestLead(l.id)}/>
                                            );
                                        })()}
                                        <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{fmtRev(l.rev)}</div>
                                        <div style={{ display:'flex', gap:4, justifyContent:'flex-end' }}>
                                            {canEdit && <button onClick={e => { e.stopPropagation(); convertLead(l); }} title="Convert to opportunity" style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:26, height:26, background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, color:T.inkMid, cursor:'pointer', fontFamily:T.sans, fontSize:11 }}>↗</button>}
                                            {/* Admin-only: the server's DELETE is requireRole(Admin) —
                                                reps and Managers were offered a button whose click was
                                                also never sent to the server at all (setLeads-only). */}
                                            {canDelete && <button onClick={e => { e.stopPropagation(); showConfirm(`Delete lead "${l.first} ${l.last}"?`, () => deleteLead(l.id)); }} title="Delete" style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:26, height:26, background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, color:T.inkMid, cursor:'pointer' }}>🗑</button>}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>
                </div>

                {/* Right rail */}
                <div style={{ width:260, flexShrink:0, display:'flex', flexDirection:'column', gap:12, overflow:'auto' }}>
                    {/* Org-wide lists on purpose — see the comment on DistributePanel. */}
                    {canDistribute && <RequestsPanel requests={leadRequests || []} leads={allLeads} reps={reps} onResolve={resolveRequest} onReview={onOpenLead} readError={requestsError}/>}
                    {!canDistribute && canEdit && requestsError && <RequestsUnread words={requestsError}/>}
                    <DistributePanel leads={allLeads} reps={routeReps} orgId={orgId} onTally={onTally} onSaveLead={saveLead} canDistribute={canDistribute} busy={distributing} setBusy={setDistributing}
                        onShowUnassigned={() => { setStatusFilter('unassigned'); if (showAllScope) showAllScope(); }}/>
                    <LeadSourcesPanel leads={leads}/>
                </div>
            </div>
            {repPick && <RepPickerPopover reps={ownerReps} anchor={repPick.rect} onPick={handleRepPick} onClear={handleRepClear} onClose={() => setRepPick(null)}/>}
            {statusPick && <StatusPickerPopover anchor={statusPick} onPick={(status) => {
                saveTicked(() => ({ status }));
                setStatusPick(null);
            }} onClose={() => setStatusPick(null)}/>}
        </div>
    );
};

// ─────────────────────────────────────────────────────────────
// COCKPIT VIEW (V3) — split list + detail
// ─────────────────────────────────────────────────────────────
const CockpitListRow = ({ lead, active, onClick }) => (
    <div onClick={onClick}
        style={{ display:'grid', gridTemplateColumns:'38px 1fr auto', gap:10, padding:'10px 12px', borderLeft:`3px solid ${active ? SCORE_COLORS[scoreBand(lead.score)] : 'transparent'}`, background: active ? T.surface2 : 'transparent', borderBottom:`1px solid ${T.border}`, alignItems:'center', cursor:'pointer' }}
        onMouseEnter={e => { if (!active) e.currentTarget.style.background='rgba(200,185,154,0.06)'; }}
        onMouseLeave={e => { if (!active) e.currentTarget.style.background=active?T.surface2:'transparent'; }}>
        <LeadScore lead={lead} size="sm"/>
        <div style={{ minWidth:0 }}>
            <div style={{ fontSize:13, fontWeight: active ? 700 : 600, color:T.ink, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', fontFamily:T.sans }}>{lead.first} {lead.last}</div>
            <div style={{ fontSize:11, color:T.inkMuted, marginTop:1, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', fontFamily:T.sans }}>{lead.company}</div>
        </div>
        <LeadStatusPill status={lead.status}/>
    </div>
);

const CockpitDetail = ({ lead, reps, saveLead, convertLead, logActivity, showConfirm, requestsLanded, canEdit, canAssign, leadRequests, requestsError, requestLead, cancelRequest }) => {
    // Assignee picker anchor (DOMRect); null = closed. Declared before the
    // empty-state return — hooks must run on every render path.
    const [repPick, setRepPick] = useState(null);
    if (!lead) return (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, height:'100%', display:'flex', alignItems:'center', justifyContent:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
            Select a lead from the list
        </div>
    );

    // A rep's GET returns only their own requests, so any pending request for
    // this lead in the list is theirs — no identity needed client-side.
    // A list that did not load is never "no request" (§0.249, the review's round 2): a rep who may request is told so,
    // and offered neither Request nor Cancel. Nor over one that has not landed yet (round 3): "Checking requests…".
    const mine = canAssign ? { unread: false, loading: false, pending: null } : myRequestOf(leadRequests, requestsError, requestsLanded, lead.id);
    const myPending = mine.pending;
    const requestsUnread = canEdit && mine.unread;
    const requestsChecking = canEdit && mine.loading;

    const nextAction = lead.status === 'New' && isUnassigned(lead) ? (canAssign ? 'Assign to a rep' : !canEdit ? 'Waiting to be assigned' : requestsUnread ? 'Your requests could not be read — reload the page to request this lead' : requestsChecking ? 'Checking requests…' : myPending ? 'Requested — awaiting approval' : 'Request this lead')
        : lead.status === 'New'       ? 'Send first-touch email'
        : lead.status === 'Contacted' ? 'Schedule qualification call'
        : lead.status === 'Working'   ? 'Check in — keep the ball moving'
        : lead.status === 'Qualified' ? 'Convert to opportunity'
        : lead.status === 'Converted' ? 'Handoff complete — review opp'
        : 'Archive this lead';

    const timeline = [
        { label:'Lead created', time: lead.createdAt ? relAge(lead.createdAt)+' ago' : '—', icon:'✦' },
        lead.source && { label:`Came from ${lead.source}`, time: lead.createdAt ? relAge(lead.createdAt)+' ago' : '—', icon:'●' },
        lead.assignee && { label:`Assigned to ${lead.assignee}`, time:'—', icon:'◎' },
        lead.lastTouch && { label:'Last outreach', time: relAge(lead.lastTouch)+' ago', icon:'✉' },
    ].filter(Boolean);

    return (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, height:'100%', overflow:'auto', display:'flex', flexDirection:'column' }}>
            {/* Hero */}
            <div style={{ padding:'18px 22px 16px', borderBottom:`1px solid ${T.border}`, background:T.surface2 }}>
                <div style={{ display:'flex', alignItems:'flex-start', gap:14 }}>
                    <LeadScore lead={lead} size="lg"/>
                    <div style={{ flex:1, minWidth:0 }}>
                        <div style={{ display:'flex', alignItems:'baseline', gap:10, flexWrap:'wrap' }}>
                            <div style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:300, fontSize:24, color:T.ink, letterSpacing:-0.4, lineHeight:1 }}>{lead.first} {lead.last}</div>
                            <LeadStatusPill status={lead.status}/>
                        </div>
                        <div style={{ fontSize:12.5, color:T.inkMid, marginTop:5, fontFamily:T.sans }}>
                            {lead.title} {lead.title && lead.company && <span style={{ color:T.inkMuted }}> at </span>} <strong style={{ fontWeight:600 }}>{lead.company}</strong>
                        </div>
                        <div style={{ display:'flex', gap:14, marginTop:10, alignItems:'center', flexWrap:'wrap' }}>
                            <LeadSourceChip source={lead.source}/>
                            {lead.rev > 0 && <>
                                <span style={{ opacity:0.4, color:T.inkMuted }}>·</span>
                                <div style={{ fontSize:12, color:T.inkMid, fontFamily:T.sans }}>
                                    <span style={{ color:T.inkMuted }}>Est. Revenue</span>{' '}
                                    <strong style={{ fontWeight:600 }}>{fmtRev(lead.rev)}</strong>
                                </div>
                            </>}
                            {lead.createdAt && <>
                                <span style={{ opacity:0.4, color:T.inkMuted }}>·</span>
                                <div style={{ fontSize:12, color:T.inkMid, fontFamily:T.sans }}>
                                    <span style={{ color:T.inkMuted }}>Created</span> {relAge(lead.createdAt)} ago
                                </div>
                            </>}
                        </div>
                    </div>
                </div>
                {/* Every button here writes (a deal, an activity) — none for a role
                    that cannot edit (state §0.191). */}
                {canEdit && <div style={{ display:'flex', gap:6, marginTop:12, flexWrap:'wrap' }}>
                    <button onClick={() => convertLead && convertLead(lead)} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'6px 12px', background:T.ink, border:'none', color:T.surface, fontSize:12, fontWeight:600, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>↗ Convert to opportunity</button>
                    {['Email','Call','Schedule'].map(a => (
                        <button key={a} onClick={() => logActivity && logActivity(lead, a)} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'5px 10px', background:'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>{a}</button>
                    ))}
                </div>}
            </div>

            {/* Next action */}
            <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}` }}>
                <div style={{ fontSize:11, fontWeight:700, color:T.goldInk, textTransform:'uppercase', letterSpacing:0.8, marginBottom:6, fontFamily:T.sans }}>Recommended next action</div>
                <div style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', background:'rgba(200,185,154,0.15)', border:`1px solid ${T.gold}`, borderRadius:T.r }}>
                    <div style={{ flex:1, fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{nextAction}</div>
                    {canEdit && !((requestsUnread || requestsChecking) && lead.status === 'New' && isUnassigned(lead)) && <button onClick={e => {
                        if (!lead) return;
                        if (lead.status === 'New' && isUnassigned(lead)) {
                            // Managers pick a rep; a rep files/cancels a claim
                            // request (§0.58) — the server 403s their direct write.
                            if (canAssign) setRepPick(e.currentTarget.getBoundingClientRect());
                            else if (myPending) cancelRequest && cancelRequest(myPending.id);
                            else requestLead && requestLead(lead.id);
                        } else if (lead.status === 'New' || lead.status === 'Contacted') {
                            if (logActivity) logActivity(lead, 'Email');
                        } else if (lead.status === 'Working') {
                            if (logActivity) logActivity(lead, 'Call');
                        } else if (lead.status === 'Qualified') {
                            if (convertLead) convertLead(lead);
                        }
                    }} style={{ background:T.ink, color:T.surface, border:'none', borderRadius:T.r, padding:'5px 12px', fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                        {lead.status === 'New' && isUnassigned(lead) && !canAssign ? (myPending ? 'Cancel' : 'Request') : 'Do it'}
                    </button>}
                </div>
            </div>

            {/* Assignee */}
            <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}` }}>
                <div style={{ fontSize:11, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, marginBottom:6, fontFamily:T.sans }}>Assigned to</div>
                {/* Reassign/Assign are managed actions (§0.58): managers get the
                    picker, a rep gets Request/Cancel on an unassigned lead and
                    display-only on an owned one. */}
                {lead.assignee ? (
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <Av name={lead.assignee} size={32}/>
                        <div style={{ flex:1 }}>
                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{lead.assignee}</div>
                            <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>AE · owner{lead.createdAt ? ' since '+relAge(lead.createdAt)+' ago' : ''}</div>
                        </div>
                        {canAssign && <button onClick={e => {
                            setRepPick(e.currentTarget.getBoundingClientRect());
                        }} style={{ padding:'5px 10px', background:'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>Reassign</button>}
                    </div>
                ) : (
                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                        <div style={{ width:32, height:32, borderRadius:'50%', border:`1px dashed ${T.borderStrong}`, color:T.goldInk, display:'flex', alignItems:'center', justifyContent:'center', fontSize:14 }}>+</div>
                        <div style={{ flex:1, fontSize:13, color: requestsUnread ? T.danger : T.inkMid, fontFamily:T.sans, overflowWrap:'anywhere' }}>
                            {canAssign ? 'Not yet assigned' : requestsUnread ? `Your requests could not be read — ${requestsError}` : requestsChecking ? 'Checking requests…' : myPending ? 'Requested — awaiting a manager\'s approval' : 'Not yet assigned'}
                        </div>
                        {canAssign ? (
                            <button onClick={e => {
                                setRepPick(e.currentTarget.getBoundingClientRect());
                            }} style={{ padding:'6px 12px', background:T.ink, border:'none', color:T.surface, fontSize:12, fontWeight:600, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>Assign now</button>
                        ) : !canEdit ? null : myPending ? (
                            <button onClick={() => cancelRequest && cancelRequest(myPending.id)} style={{ padding:'6px 12px', background:'transparent', border:`1px solid ${T.border}`, color:T.inkMid, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>Cancel request</button>
                        ) : (requestsUnread || requestsChecking) ? null : (
                            <button onClick={() => requestLead && requestLead(lead.id)} style={{ padding:'6px 12px', background:T.ink, border:'none', color:T.surface, fontSize:12, fontWeight:600, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>Request assignment</button>
                        )}
                    </div>
                )}
            </div>

            {/* Notes */}
            {lead.notes && (
                <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ fontSize:11, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, marginBottom:6, fontFamily:T.sans }}>Notes</div>
                    <div style={{ fontSize:12.5, color:T.inkMid, lineHeight:1.5, fontFamily:T.sans }}>{lead.notes}</div>
                </div>
            )}

            {/* Activity timeline */}
            <div style={{ padding:'14px 22px' }}>
                <div style={{ fontSize:11, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, marginBottom:10, fontFamily:T.sans }}>Activity</div>
                <div style={{ position:'relative', paddingLeft:18 }}>
                    <div style={{ position:'absolute', left:6, top:6, bottom:6, width:1, background:T.border }}/>
                    {timeline.map((t, i) => (
                        <div key={i} style={{ display:'flex', alignItems:'flex-start', gap:10, marginBottom:10, position:'relative' }}>
                            <div style={{ position:'absolute', left:-18, top:2, width:13, height:13, borderRadius:'50%', background:T.surface, border:`1.5px solid ${T.borderStrong}`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:7, color:T.inkMid }}>
                                {t.icon}
                            </div>
                            <div style={{ flex:1 }}>
                                <div style={{ fontSize:12.5, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{t.label}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{t.time}</div>
                            </div>
                        </div>
                    ))}
                    {timeline.length === 0 && <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No activity yet.</div>}
                </div>
            </div>
            {repPick && <RepPickerPopover reps={reps || []} anchor={repPick} onPick={rep => {
                if (saveLead) saveLead(lead.id, { ownerId: rep.id, fromOwnerId: lead.ownerId ?? null });   // by id (§0.366)
                setRepPick(null);
            }} onClear={!isUnassigned(lead) ? () => {
                if (saveLead) saveLead(lead.id, { ownerId: null, fromOwnerId: lead.ownerId ?? null });
                setRepPick(null);
            } : undefined} onClose={() => setRepPick(null)}/>}
        </div>
    );
};

export const CockpitView = ({ leads, allLeads, reps, saveLead, convertLead, logActivity, showConfirm, canEdit, canAssign, requestsLanded, leadRequests, requestsError, requestLead, cancelRequest, search, setSearch }) => {
    const sorted = useMemo(() => [...leads].sort((a,b) => b.score - a.score), [leads]);
    const [filter,     setFilter    ] = useState('all');
    // A deep-link id (row click, request Review, save-and-open) wins over the
    // top-scored default. Consumed once — a later manual visit starts fresh.
    const [selectedId, setSelectedId] = useState(() => {
        try {
            const id = localStorage.getItem('tab:leads:cockpitLead');
            if (id) { localStorage.removeItem('tab:leads:cockpitLead'); return id; }
        } catch { /* storage unavailable */ }
        return sorted[0]?.id || null;
    });

    const filterDefs = [
        { k:'all',       l:'All',        c:leads.length },
        { k:'hot',       l:'Hot',        c:leads.filter(l=>inLeadFilter('hot',l)).length, dot:SCORE_COLORS.hot },
        { k:'new',       l:'New',        c:leads.filter(l=>inLeadFilter('new',l)).length, dot:STATUS_STYLES.New.dot },
        { k:'unassigned',l:'Unassigned', c:leads.filter(l=>inLeadFilter('unassigned',l)).length, dot:T.goldInk },
    ];

    const filtered = sorted.filter(l => inLeadFilter(filter, l) && leadFound(l, search));

    // The lead picked stays in the pane when it leaves the list — handed to a rep while the scope is Mine (state §0.361): the
    // pane moved to another lead under the next press.
    const selected = leads.find(l => l.id === selectedId) || allLeads.find(l => l.id === selectedId) || sorted[0] || null;

    return (
        <div style={{ flex:1, minHeight:0, display:'flex', gap:12 }}>
            {/* Left list */}
            <div style={{ width:300, flexShrink:0, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, display:'flex', flexDirection:'column', overflow:'hidden' }}>
                <div style={{ padding:'10px 12px', borderBottom:`1px solid ${T.border}`, background:T.surface2 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:6, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'4px 10px', marginBottom:8 }}>
                        <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke={T.inkMuted} strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round"><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
                        <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search leads…" aria-label="Search leads" style={{ border:'none', outline:'none', background:'transparent', fontSize:12, color:T.ink, fontFamily:T.sans, flex:1, minWidth:0 }}/>
                        {search && <button onClick={() => setSearch('')} aria-label="Clear search" style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:14, padding:0 }}>×</button>}
                    </div>
                    <div style={{ display:'flex', gap:4, flexWrap:'wrap' }}>
                        {filterDefs.map(f => {
                            const active = filter === f.k;
                            return (
                                <button key={f.k} onClick={() => setFilter(f.k)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'3px 8px', border:`1px solid ${active ? T.ink : T.border}`, background: active ? T.ink : T.surface, color: active ? T.surface : T.ink, fontSize:11, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                                    {f.dot && <div style={{ width:5, height:5, borderRadius:'50%', background:f.dot }}/>}
                                    {f.l}
                                    <span style={{ background: active ? 'rgba(255,255,255,0.18)' : T.surface2, padding:'0 5px', borderRadius:6, fontSize:10, fontWeight:600, color: active ? T.surface : T.inkMuted }}>{f.c}</span>
                                </button>
                            );
                        })}
                    </div>
                </div>
                <div style={{ flex:1, overflow:'auto' }}>
                    {filtered.length === 0 ? (
                        <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>{search.trim() ? `No leads match "${search.trim()}".` : 'No leads match.'}</div>
                    ) : filtered.map(l => (
                        <CockpitListRow key={l.id} lead={l} active={l.id === selectedId} onClick={() => setSelectedId(l.id)}/>
                    ))}
                </div>
            </div>

            {/* Detail pane */}
            <div style={{ flex:1, minWidth:0 }}>
                <CockpitDetail key={selected?.id || 'none'} lead={selected} reps={reps} saveLead={saveLead} convertLead={convertLead} logActivity={logActivity} showConfirm={showConfirm}
                    canEdit={canEdit} canAssign={canAssign} requestsLanded={requestsLanded} leadRequests={leadRequests} requestsError={requestsError} requestLead={requestLead} cancelRequest={cancelRequest}/>
            </div>
        </div>
    );
};

// ─────────────────────────────────────────────────────────────
// Main export
// ─────────────────────────────────────────────────────────────
export default function LeadsTab() {
    const {
        leads: rawLeads, setLeads,
        settings, currentUser, myIdHere, activeOrgId, userRole, canSeeAll, visibleAllPipelines,
        showConfirm, exportToCSV,
        setEditingOpp, setShowModal, setNewDealSeed,
        setEditingActivity, setShowActivityModal, setActivityInitialContext,
        setActiveTab,
        setShowLeadImportModal,
        showLeadModal, setShowLeadModal,
        setPressNotices,
    } = useApp();

    // The CRM write roles (state §0.191): a ReadOnly user or a Dispatcher reads
    // the leads and is offered nothing the server refuses them (requireWrite on
    // leads, lead-requests and the activity and deal saves behind each button).
    const canEdit = canEditCrm(userRole);

    const [tab, setTab] = useState(() => {
        try { return localStorage.getItem('tab:leads:subTab') || 'triage'; } catch { return 'triage'; }
    });

    const setTabPersist = useCallback((t) => {
        setTab(t);
        try { localStorage.setItem('tab:leads:subTab', t); } catch {}
    }, []);

    // ── Mine/All scope (§0.52) ─────────────────────────────
    // Persisted PREFERENCE only — never data. An unrecognised stored value
    // renders as Mine (§16's unmatched-select rule). The filter keys on
    // ownerId, never the display name (§18b22).
    //
    // Mine is STRICTLY owned-by-me (Jeff's call, 1 Sep, on the first rep-path
    // browser pass — it previously included unassigned rows, which made Mine
    // and All identical in an org with no other owners): the rule's isOwnedBy
    // by the member's app id here, in the org (state §0.356, B6 — Q3 A) — never
    // an unassigned lead, nor any while the member is not known (18b22), which
    // the tab says. Unassigned leads live under All, the Unassigned chip, and
    // the triage lane.
    const [scope, setScopePersist] = useTabScope('leads', activeOrgId);   // kept per org (state §0.374)

    // Normalise real DB leads to design field names, then scope. One edit at
    // the source: both views, the source panel and the subtitle counts all
    // follow the scope with zero downstream edits. The Distribute panel is the
    // deliberate EXCEPTION — it receives allLeads (see its comment): strict
    // Mine zeroes the unassigned pool by construction, which made Auto-assign
    // all a silent no-op in Mine (Jeff's call, 1 Sep).
    const rosterIds = useMemo(() => rosterById(settings?.users), [settings]);
    const allLeads = useMemo(() => (rawLeads || []).map(norm).map(l => ({ ...l, assignee: assigneeShownOf(l.raw, rosterIds) })), [rawLeads, rosterIds]);
    const leads = useMemo(() => scope === 'mine'
        ? allLeads.filter(l => isOwnedBy(l, myIdHere, { orgId: activeOrgId }))
        : allLeads, [scope, allLeads, myIdHere, activeOrgId]);
    const mineNote = mineNoteOf({ me: myIdHere, mine: scope === 'mine', noun: 'leads', one: 'lead' });   // none here, said (§0.356)

    // Rep names from settings for the Distribute panel
    // {id, name} pairs — id is the usr_ roster id (settings.users is the
    // users.mjs flatten() shape; even reps receive the id/name directory).
    // The Distribute load bars count leads by ownerId === id; names are for
    // display and the assignment payload, which the server resolves back to
    // an ownerId itself.
    const reps = useMemo(() =>
        (settings?.users || [])
            .filter(u => u.id && u.name && u.userType !== 'ReadOnly')
            .map(u => ({ id: u.id, name: u.name }))
            .sort((a, b) => a.name.localeCompare(b.name)),
    [settings]);
    // The members a lead may be GIVEN to, by id (state §0.366; src/utils/ownerPicks.js): the picker Pipeline's rule + you
    // (Q16 A, counted over the org's leads); Distribute's bars and Auto-assign's round-robin the Sales Reps and the members
    // who already own a lead (Q3 "Reps + lead owners") — each active and joined. `reps` above names every member (a
    // request's requester, deactivated since, is still named).
    const ownerReps = useMemo(() => ownerRefsOf(ownerOptionsOf(settings?.users, rawLeads, { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll })), [settings, rawLeads, myIdHere, activeOrgId, canSeeAll]);
    const routeReps = useMemo(() => ownerRefsOf(leadRouteOptionsOf(settings?.users, rawLeads, { orgId: activeOrgId })), [settings, rawLeads, activeOrgId]);
    // What a press on several leads did not land, said once — never a notice a lead (state §0.373).
    const sayBulk = useCallback((answers, title = 'Leads') => {
        const words = bulkRefusedWords(answers.map(a => a && { ...a, name: claimTitleOf(allLeads, a.id) }));
        if (words) setPressNotices(list => [...list, pressNoticeOf(title, words)]);
    }, [allLeads, setPressNotices]);
    // Auto-assign's leads someone assigned after the list loaded are a count of their own (Q1).
    const sayTally = useCallback((answers) => {
        const moved = answers.filter(a => a && a.stale).length;
        if (moved) setPressNotices(list => [...list, pressNoticeOf('Auto-assign', autoAssignTallyWords(answers.filter(a => a && a.ok).length, moved))]);
        sayBulk(answers.filter(a => a && !a.stale), 'Auto-assign');
    }, [setPressNotices, sayBulk]);

    // What a press on a lead, or on its claim request, did not do is said in a press notice titled by the lead (§0.249,
    // docs/design/refusal-sweep Part 12; Jeff's Q1): kept until its ✕, never the one-slot undo toast a later toast replaces —
    // the server's words with their ref, else "The server returned N.", or "The server could not be reached.". A lead's own
    // Save and Delete said theirs on that toast until §0.373.
    const sayClaim = useCallback((leadId, words) => {
        setPressNotices(list => [...list, pressNoticeOf(claimTitleOf(allLeads, leadId), words)]);
    }, [allLeads, setPressNotices]);

    // ── Persist a lead field change to DB + local state ────────
    // After an org switch an answer changes nothing on screen (state §0.175).
    // Since §0.261 (the unknown-save rule, Part 3 — Jeff's Q1, Q2): an answer that proves nothing keeps the change and says
    // it may have been saved; the server's own refusal puts back only this row's changed fields, and only while the row
    // still shows them — it put back the whole list as it stood before the press, undoing the other rows a bulk press
    // changed at the same time (census-B L1).
    const [distributing, setDistributing] = useState(false);   // an Auto-assign's saves are out
    // The presses in order; by lead, the last assign pressed and the last one the server answered.
    // `stored`: the owner and name the last answer taken stored — a refusal putting the owner back puts its name with it.
    const assigns = useRef({ asked: 0, last: {}, taken: {}, stored: {} });
    // Answers { ok, id, stale, unknown, error }; `quiet` (a press on several leads) leaves the words to its caller (state §0.373).
    const saveLead = useCallback(async (id, patch, { quiet } = {}) => {
        const askedOrg = requestOrg();
        const asked = ++assigns.current.asked;
        if ('ownerId' in patch) assigns.current.last[id] = asked;
        // The owner the press saw is the request's, never the row's (CRITIQUE A9).
        const { fromOwnerId: _from, ...shown } = patch;
        let before = null;
        setLeads(prev => prev.map(l => { if (l.id !== id) return l; before = l; return { ...l, ...shown }; }));
        // dbFetch resolves for ANY status (guide 18b1), so the old catch fired on a
        // network failure only and a rejected edit stayed on screen until reload.
        const r = await dbWrite(`/.netlify/functions/leads?id=${id}`, {
            method: 'PUT',
            body: JSON.stringify({ id, ...patch }),
        });
        if (!stillOrg(askedOrg)) return { ok: false };
        // An assign names the member by id; the server answers with whose the lead is (state §0.361), and the row takes it —
        // the owner and the name it stored. The newest press answered stands, whatever the row shows by now.
        // An older press answered while a newer one is out leaves the newer one drawn — unless the row shows what it sent.
        const newest = () => assigns.current.last[id] === asked;
        if (r.ok) {
            const stored = r.data?.lead;
            if (stored && 'ownerId' in patch && asked > (assigns.current.taken[id] || 0)) {
                assigns.current.taken[id] = asked;
                assigns.current.stored[id] = { ownerId: stored.ownerId ?? null, assignedTo: stored.assignedTo ?? null };
                setLeads(prev => prev.map(l => (l.id === id && (newest() || l.ownerId === (shown.ownerId ?? null))
                    ? { ...l, ownerId: stored.ownerId ?? null, assignedTo: stored.assignedTo ?? null } : l)));
            }
            return { ok: true };
        }
        if (r.unknown) { if (!quiet) sayClaim(id, maybeSaid('The lead', 'saved', r.error)); return { ok: false, id, unknown: true, error: r.error }; }
        // Assigned by someone else after the list loaded (state §0.366, Q1 "Keep edits, name owner"): the row takes who has it
        // now, and the words say so — a second press gives it to the pick.
        if (r.current) {
            if (newest()) setLeads(prev => prev.map(l => (l.id === id ? { ...l, ownerId: r.current.ownerId, assignedTo: r.current.name ?? null } : l)));
            if (!quiet) sayClaim(id, `Not saved: ${r.error}`);
            return { ok: false, id, stale: true, error: r.error };
        }
        const keys = Object.keys(shown).filter(k => k !== 'ownerId');
        // The owner id a press sent is put back unless an assign answered since gave the row another — with the name an
        // answer stored for that owner, else the row's (the review of §0.366: an older assign that landed while this press
        // was out left its owner under the name the row had before).
        const landedPair = assigns.current.stored[id];
        const nameBack = () => (landedPair && landedPair.ownerId === (before.ownerId ?? null) ? { assignedTo: landedPair.assignedTo } : {});
        const ownerBack = (l) => ('ownerId' in shown && l.ownerId === shown.ownerId ? { ownerId: before.ownerId, ...nameBack() } : {});
        if (before) setLeads(prev => prev.map(l => (l.id === id && keys.every(k => l[k] === shown[k])
            ? { ...l, ...Object.fromEntries(keys.map(k => [k, before[k]])), ...ownerBack(l) } : l)));
        if (!quiet) sayClaim(id, `Not saved: ${r.error}`);
        return { ok: false, id, error: r.error };
    }, [setLeads, sayClaim]);

    // ── Lead claim requests (§0.58) ────────────────────────────
    // Assignment is Manager/Admin-only on the server; a rep REQUESTS an
    // unassigned lead here and an approver assigns it. Server-first, then
    // local state — the server is the resolver, and every read follows the
    // canonical res.ok → res.json() → adopt shape (§0.57's scanner class).
    const [leadRequests, setRequestsRead] = useState([]);
    // The Cockpit's search, held here: the Cockpit starts again at Mine / All, and the text typed stays (state §0.373).
    const [cockpitSearch, setCockpitSearch] = useState('');
    // Non-empty when the list did not load (§0.249, docs/design/refusal-sweep Part 12): the Assignment Requests panel
    // says it could not be read — a failed read is never drawn as nothing pending.
    const [requestsError, setRequestsError] = useState('');
    // True once the list has landed (§0.249, the review's round 3): until then the empty list it starts as is not "no
    // request" — a rep's Triage and Cockpit say "Checking requests…" and offer neither Request nor Cancel. It starts
    // false on each mount, and an org switch remounts the tab (App.jsx keys it by the org), so each org's read starts it.
    const [requestsLanded, setRequestsLanded] = useState(false);
    // The list read, by the mount and again after a press an earlier press had landed (state §0.261, Part 6): `mine` says
    // whether its answer is still this screen's.
    // A read that a press's answer overtook is the list as it stood before it — a request denied meanwhile would be drawn
    // pending again — so it is read again (state §0.373): `requestsChanged` counts the presses answered.
    const requestsChanged = useRef(0);
    const setLeadRequests = useCallback((f) => { requestsChanged.current += 1; setRequestsRead(f); }, []);   // a press's
    const loadRequests = useCallback(async (mine) => {
        for (let at = null; at !== requestsChanged.current;) try {
            at = requestsChanged.current;
            const res = await dbFetch('/.netlify/functions/lead-requests');
            if (!mine()) return;
            if (!res.ok) { const words = await readRefusal(res); if (mine()) setRequestsError(words); return; }
            const data = await res.json();
            if (!mine()) return;
            if (!Array.isArray(data?.leadRequests)) throw new Error('Its answer could not be read.');
            if (at !== requestsChanged.current) continue;
            setRequestsRead(data.leadRequests);
            setRequestsError('');
            setRequestsLanded(true);
        } catch (e) {
            if (mine()) setRequestsError(failureWords(e));   // never "Failed to fetch" or a parse error's words
        }
    }, []);
    useEffect(() => {
        let cancelled = false;
        const askedOrg = requestOrg();   // an answer for an org switched away from is dropped (state §0.173)
        loadRequests(() => !cancelled && stillOrg(askedOrg));
        return () => { cancelled = true; };
    }, [loadRequests]);

    // ── Delete a lead — server FIRST, then local state ─────────
    // The row's delete used to be setLeads-only: the lead vanished until the
    // next refresh and the database never heard about it (the persistent-data
    // rule, violated in place). Server-side delete is Admin-only (leads.mjs
    // DELETE requireRole), so the button is offered to Admins alone.
    const deleteLead = useCallback(async (id) => {
        const askedOrg = requestOrg();
        const r = await dbWrite(`/.netlify/functions/leads?id=${id}`, { method: 'DELETE' });
        if (!stillOrg(askedOrg)) return;
        // Gone already (state §0.271): an earlier press landed — done, the row taken off.
        if (r.ok || r.landed) setLeads(prev => prev.filter(l => l.id !== id));
        // An answer that proves nothing may have deleted it (state §0.261, the unknown-save rule): said so, the row kept.
        else sayClaim(id, r.unknown ? maybeSaid('The lead', 'deleted', r.error) : `Not deleted: ${r.error}`);
    }, [setLeads, sayClaim]);

    // A request keeps its id once an answer proved nothing (state §0.261, the unknown-save rule, Part 6): the same request
    // pressed again sends that id, and the server's answer that it is already filed (`code: 'already'`) is read as the
    // earlier press landed — the list read again. Keyed by the lead and the note sent; a request that lands, or is
    // refused in the server's own words, gives its id up.
    const heldRequestIds = useRef({});
    const requestLead = useCallback(async (leadId, note) => {
        const askedOrg = requestOrg();
        const key = `${leadId}\n${note || ''}`;
        const held = heldRequestIds.current[key];
        const id = held || ('lcr_' + crypto.randomUUID());
        let res;
        try {
            res = await dbFetch('/.netlify/functions/lead-requests', {
                method: 'POST',
                body: JSON.stringify({ id, leadId, note: note || null }),
            });
        } catch (e) {
            if (!stillOrg(askedOrg)) return;
            heldRequestIds.current[key] = id;
            sayClaim(leadId, maybeSaid('The request', 'sent', failureWords(e)));
            return;
        }
        if (!stillOrg(askedOrg)) return;
        if (!res.ok) {
            const refused = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;
            if (held && landedBefore(res.status, refused)) { delete heldRequestIds.current[key]; loadRequests(() => stillOrg(askedOrg)); return; }
            if (!heardRefusal(res.status, refused)) { heldRequestIds.current[key] = id; sayClaim(leadId, maybeSaid('The request', 'sent', refusalWords(res, refused))); return; }
            delete heldRequestIds.current[key];
            sayClaim(leadId, `Request not sent: ${refusalWords(res, refused)}`);
            return;
        }
        delete heldRequestIds.current[key];
        // Landed: an answer that cannot be read is said as landed — the request was filed (its Cancel waits for a reload).
        const data = await res.json().catch(() => null);
        if (!stillOrg(askedOrg)) return;
        if (data?.leadRequest) setLeadRequests(prev => [data.leadRequest, ...prev]);
        else sayClaim(leadId, 'Requested — Its answer could not be read. Reload the page to see the request.');
    }, [sayClaim, loadRequests]);

    // A request answered as already resolved (a 409 with it as stored, state §0.279; an Approve or Deny too since §0.373) shows as
    // it stands — never still pending with its buttons — and one approved shows its lead as the rep's, as a landed Approve does.
    const takeResolved = useCallback((resolved) => {
        setLeadRequests(prev => prev.map(r => r.id === resolved.id ? resolved : r));
        if (resolved.status !== 'approved') return;
        const requester = reps.find(r => r.id === resolved.requesterId);
        setLeads(prev => prev.map(l => l.id === resolved.leadId
            ? { ...l, ownerId: resolved.requesterId, assignedTo: requester?.name || l.assignedTo }
            : l));
    }, [reps, setLeads]);

    const cancelRequest = useCallback(async (id) => {
        const askedOrg = requestOrg();
        const leadId = leadRequests.find(r => r.id === id)?.leadId;
        let res;
        try {
            res = await dbFetch(`/.netlify/functions/lead-requests?id=${id}`, { method: 'DELETE' });
        // No answer, or one that proves nothing, may have cancelled it (state §0.261, the unknown-save rule): said so.
        } catch (e) { if (stillOrg(askedOrg)) sayClaim(leadId, maybeSaid('The request', 'cancelled', failureWords(e))); return; }
        if (!stillOrg(askedOrg)) return;
        const refused = res.ok ? null : await res.json().catch(() => null);
        // Gone already (state §0.271): an earlier Cancel landed — done, the request taken off.
        if (res.ok || landedBefore(res.status, refused)) {
            setLeadRequests(prev => prev.filter(r => r.id !== id));
        } else {
            const words = refusalWords(res, refused);
            // Resolved since the list was read (state §0.279, a 409 in the server's words, the request as stored): the request
            // shows as it stands — never still pending with its Cancel — and an approve that landed shows the lead as the
            // rep's, as a landed Approve does (the review: the lead was left drawn unassigned, offering Request again);
            // a lead another rep was given is the reload's to show, and the words say so.
            const resolved = res.status === 409 && heardRefusal(res.status, refused) ? refused.leadRequest : null;
            if (stillOrg(askedOrg)) sayClaim(leadId, heardRefusal(res.status, refused) ? `Request not cancelled: ${words}${resolved ? ' Reload the page to see the lead as stored.' : ''}` : maybeSaid('The request', 'cancelled', words));
            if (resolved?.id === id && stillOrg(askedOrg)) takeResolved(resolved);
        }
    }, [leadRequests, sayClaim, takeResolved]);

    const resolveRequest = useCallback(async (id, action) => {
        const askedOrg = requestOrg();
        const leadId = leadRequests.find(r => r.id === id)?.leadId;
        const verb = action === 'approve' ? 'approved' : 'denied';
        let res;
        try {
            res = await dbFetch('/.netlify/functions/lead-requests', {
                method: 'PUT',
                body: JSON.stringify({ id, action }),
            });
        } catch (e) { if (stillOrg(askedOrg)) sayClaim(leadId, maybeSaid('The request', verb, failureWords(e))); return; }
        if (!stillOrg(askedOrg)) return;
        if (!res.ok) {
            const refused = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;
            const words = refusalWords(res, refused);
            // Already approved (or denied) as asked — an earlier press, or another approver (state §0.261, Part 6): it is
            // done, never "not approved"; the requests are read again and the server's words said.
            const heard = heardRefusal(res.status, refused);
            // Resolved by another press since the list was read (state §0.373): it stood there pending, its buttons refused
            // again, until a reload. As stored now; one no longer there (a 404: cancelled since) goes. The list is read again
            // either way: the approve that resolved it denied its siblings.
            const resolved = heard && refused.leadRequest?.id === id ? refused.leadRequest : null;
            const gone = heard && res.status === 404, landed = landedBefore(res.status, refused);
            if (resolved) takeResolved(resolved);
            if (gone) setLeadRequests(prev => prev.filter(r => r.id !== id));
            if (resolved || gone || landed) loadRequests(() => stillOrg(askedOrg));
            if (landed) { sayClaim(leadId, `${words} Reload the page to see the lead as stored.`); return; }
            sayClaim(leadId, heard ? `Request not ${verb}: ${words}${resolved ? ' Reload the page to see the lead as stored.' : ''}` : maybeSaid('The request', verb, words));
            return;
        }
        // Landed: the server assigned (or denied) it — an answer that cannot be read is said as landed, never as refused.
        const data = await res.json().catch(() => null);
        if (!stillOrg(askedOrg)) return;
        const resolved = data?.leadRequest;
        if (!resolved) { sayClaim(leadId, `Request ${verb} — Its answer could not be read. Reload the page to see the lead and its requests.`); return; }
        if (action === 'approve') {
            // The server assigned the lead and denied the sibling pending
            // requests in the same stroke — mirror all three locally.
            const requester = reps.find(r => r.id === resolved.requesterId);
            setLeads(prev => prev.map(l => l.id === resolved.leadId
                ? { ...l, ownerId: resolved.requesterId, assignedTo: requester?.name || l.assignedTo }
                : l));
            setLeadRequests(prev => prev.map(r =>
                r.id === resolved.id ? resolved
                : (r.leadId === resolved.leadId && r.status === 'pending') ? { ...r, status: 'denied' }
                : r));
        } else {
            setLeadRequests(prev => prev.map(r => r.id === resolved.id ? resolved : r));
        }
    }, [reps, setLeads, leadRequests, sayClaim, loadRequests, takeResolved]);

    // ── Convert a lead to an opportunity ─────────────────────
    const openConvert = useCallback((lead) => {
        const normalized = typeof lead.raw === 'object' ? lead : lead;
        const oppSeed = {
            opportunityName: fitText([normalized.first, normalized.last].filter(Boolean).join(' ') + (normalized.company ? ' — ' + normalized.company : ''), COLUMN_MAX['opportunities.opportunity_name']),
            account:         normalized.company || '',
            arr:             normalized.rev || 0,
            // The Sales Rep by id (state §0.366, CRITIQUE A8 — today's behaviour kept): the lead's owner when the deal window
            // offers them, else the viewer for a lead with no owner, else none with words; a Sales Rep herself.
            ...(() => {
                const dealOpts = ownerOptionsOf(settings?.users, visibleAllPipelines, { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });
                const seeded = convertOwnerSeedOf(normalized.raw || normalized, dealOpts, { me: myIdHere, users: settings?.users, wholeOrg: canSeeAll });
                return { ownerId: seeded.value || null, ownerNote: seeded.note };
            })(),
        };
        // The window opens on the lead's values, and the lead is marked Converted once the deal lands (state §0.253; Jeff,
        // 16 Nov: "When the deal saves" — App's markLeadConverted, through useOpportunities). The seed was set as the
        // deal edited 50 ms after the window opened, and the form, taken as it mounts, never had it — a convert opened
        // blank — and the lead was marked Converted on this press: a Cancel left a Converted lead with no deal.
        setEditingOpp(null);
        setNewDealSeed({ ...oppSeed, fromLeadId: normalized.id });
        setShowModal(true);
    }, [setEditingOpp, setNewDealSeed, setShowModal, settings, visibleAllPipelines, myIdHere, activeOrgId, canSeeAll]);
    // A lead Converted already asks first (state §0.373; Jeff, 19 Dec: "Ask first") — the row's ↗ and the Cockpit's Convert alike.
    const convertLead = useCallback((lead) => {
        if (lead.status === 'Converted') showConfirm(CONVERT_AGAIN_WORDS, () => openConvert(lead), false, { confirm: 'Open another deal' });
        else openConvert(lead);
    }, [openConvert, showConfirm]);

    // ── Open activity modal pre-filled for a lead ─────────────
    const logActivity = useCallback((lead, type) => {
        setActivityInitialContext({
            leadId: lead.id,
            type,
            contactSearch: [lead.first, lead.last].filter(Boolean).join(' '),
            company: lead.company || '',
        });
        setEditingActivity(null);
        setShowActivityModal(true);
    }, [setActivityInitialContext, setEditingActivity, setShowActivityModal]);

    // The id has always been accepted here and always ignored — Cockpit opened
    // on the TOP-SCORED lead no matter which row was clicked. It rides the
    // same localStorage key ModalLayer's save-and-open path has been writing
    // (dormant until now); CockpitView consumes it once on mount.
    const openInCockpit = useCallback((id) => {
        try { if (id) localStorage.setItem('tab:leads:cockpitLead', id); } catch {}
        setTabPersist('cockpit');
    }, [setTabPersist]);

    const totalRev = leads.reduce((s,l) => s + l.rev, 0);
    const hotCount = leads.filter(l => l.score >= 70).length;
    const unassigned = leads.filter(l => !l.ownerId).length;

    const subtitle = tab === 'triage'
        ? `${leads.length} leads · ${hotCount} hot · ${unassigned} unassigned · est. pipeline ${fmtRev(totalRev)}`
        : `Work one lead at a time — next-best action, timeline, assignment`;

    return (
        <div className="tab-page" style={{ fontFamily:T.sans, display:'flex', flexDirection:'column', height:'100%' }}>
            {/* Page header */}
            <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:0 }}>
                <div>
                    <div style={{ fontSize:28, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, letterSpacing:-0.8, color:T.ink, lineHeight:1, marginBottom:5 }}>Leads</div>
                    <div style={{ fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>{subtitle}</div>
                </div>
                {canEdit && <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                    <button onClick={() => setShowLeadImportModal(true)} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'5px 10px', background:'transparent', border:`1px solid ${T.border}`, color:T.ink, fontSize:12, fontWeight:500, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>↗ Import</button>
                    <button onClick={() => setShowLeadModal(true)} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'6px 12px', background:T.ink, border:'none', color:T.surface, fontSize:12, fontWeight:600, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>+ New lead</button>
                </div>}
            </div>

            {/* Sub-tab strip */}
            <div style={{ display:'flex', alignItems:'flex-end', gap:0, borderBottom:`1px solid ${T.border}`, marginBottom:14, marginTop:12 }}>
                {[
                    { k:'triage',  label:'Triage',  sub:'Scan and dispatch' },
                    { k:'cockpit', label:'Cockpit', sub:'Focused work' },
                ].map(t => {
                    const active = tab === t.k;
                    return (
                        <button key={t.k} onClick={() => setTabPersist(t.k)} style={{ position:'relative', padding:'10px 18px 11px', background:'transparent', border:'none', cursor:'pointer', fontFamily:T.sans, textAlign:'left', borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent', marginBottom:-1, transition:'border-color 120ms' }}>
                            <div style={{ fontSize:14, fontWeight: active ? 700 : 500, color: active ? T.ink : T.inkMid, letterSpacing:-0.1, fontFamily:T.sans }}>{t.label}</div>
                            <div style={{ fontSize:10.5, color: active ? T.inkMid : T.inkMuted, marginTop:1, fontWeight:500, letterSpacing:0.3, fontFamily:T.sans }}>{t.sub}</div>
                        </button>
                    );
                })}
                <div style={{ flex:1 }}/>
                {/* Scope segmented control — §0.52, same control as Accounts/Contacts/Pipeline */}
                <div style={{ display:'inline-flex', border:`1px solid ${T.borderStrong}`, borderRadius:T.r, overflow:'hidden', flexShrink:0, marginBottom:8 }}>
                    {[{ k:'mine', l:'Mine' }, { k:'all', l:'All' }].map(s => {
                        const active = scope === s.k;
                        return (
                            <button key={s.k} onClick={() => setScopePersist(s.k)} style={{ padding:'4px 10px', fontSize:12, fontWeight: active ? 600 : 400, background: active ? T.ink : 'transparent', color: active ? T.surface : T.inkMid, border:'none', cursor:'pointer', fontFamily:T.sans, transition:'all 100ms' }}>
                                {s.l}
                            </button>
                        );
                    })}
                </div>
            </div>

            {mineNote && <div role="status" style={{ fontSize:12, color:T.inkMid, fontFamily:T.sans, padding:'0 0 8px', flexShrink:0 }}>{mineNote}</div>}

            {/* Tab body */}
            <div style={{ flex:1, minHeight:0, overflow:'hidden', display:'flex', flexDirection:'column' }}>
                {tab === 'triage' && (
                    <TriageView
                        leads={leads}
                        allLeads={allLeads}
                        reps={reps}
                        ownerReps={ownerReps}
                        routeReps={routeReps}
                        orgId={activeOrgId}
                        onTally={sayTally}
                        onBulkAnswers={sayBulk}
                        onOpenLead={openInCockpit}
                        setLeads={setLeads}
                        showConfirm={showConfirm}
                        saveLead={saveLead}
                        convertLead={convertLead}
                        logActivity={logActivity}
                        canEdit={canEdit}
                        canDistribute={canSeeAll}
                        canDelete={userRole === 'Admin'}
                        deleteLead={deleteLead}
                        showAllScope={() => setScopePersist('all')}
                        requestsLanded={requestsLanded}
                        leadRequests={leadRequests}
                        requestsError={requestsError}
                        requestLead={requestLead}
                        cancelRequest={cancelRequest}
                        resolveRequest={resolveRequest}
                        distributing={distributing}
                        setDistributing={setDistributing}
                    />
                )}
                {tab === 'cockpit' && (
                    <CockpitView
                        key={scope /* Mine or All opens on its own top lead, never the one left from the other */}
                        leads={leads}
                        allLeads={allLeads}
                        reps={ownerReps /* its one use: the lead's assign picker (state §0.365's review) */}
                        saveLead={saveLead}
                        convertLead={convertLead}
                        logActivity={logActivity}
                        showConfirm={showConfirm}
                        canEdit={canEdit}
                        canAssign={canSeeAll}
                        requestsLanded={requestsLanded}
                        leadRequests={leadRequests}
                        requestsError={requestsError}
                        requestLead={requestLead}
                        cancelRequest={cancelRequest}
                        search={cockpitSearch}
                        setSearch={setCockpitSearch}
                    />
                )}
            </div>
        </div>
    );
}
