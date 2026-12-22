import React, { useState, useEffect, useRef } from 'react';
import { orgStages, firstStageOf, reopenStage, FORECAST_CATEGORIES, categoryOf, categoryWords } from '../../utils/stages.js';
import { defaultOf, countedProbability, pressedProbability, probabilityOf, probabilityText } from '../../utils/dealProbability.js';
import { parseLocalDate, daysSince } from '../../utils/dateLocal';
import { dbFetch, requestOrg, stillOrg } from '../../utils/storage';
import { readRefusal, failureWords } from '../../utils/refusalWords.js';
import { useApp } from '../../AppContext';
import AccountPicker from '../rails/AccountPicker';
import RecordDocuments from '../documents/RecordDocuments';
import { useDraggable, useResizable } from '../../hooks/useDraggable';
import { useCloseRequest } from '../../hooks/useCloseRequest';
import { useListKeys } from '../../hooks/useListKeys';
import ResizeHandles from '../../hooks/ResizeHandles';
import { T } from '../../tokens.js';
import { capMatches, matchSearch, searchKey } from '../../utils/searchMatch.js';
import { contactsToAdd } from '../../utils/buyingCommittee.js';
import { storedScore, signalKind, isExplanation, earlierScoresOf, movedWords } from '../../utils/aiScore.js';
// Who may ask Claude, and the model a score names (state §0.238).
import { mayUseAi, aiAccessWords, modelLabel } from '../../utils/aiModels.js';
import { NO_NAME, dealCommittee, engagedContacts, listedContacts, onDealOf, personLabel, withoutPerson } from '../../utils/dealEngagement.js';
import { resolveDealAccount, dealAccountSeed, heldAccountId, siteAsAccountTyped, sitesOf, isHiddenAccount, HIDDEN_ACCOUNT_WORDS } from '../../utils/dealAccount.js';
import { unarchived, HIDDEN_ACCOUNT } from '../../utils/pickLink.js';
import { unreadWords } from '../../utils/listLoads.js';
import { leaveOut, sameList } from '../../utils/leaveOut.js';
import { untouchedFields } from '../../utils/dealForm.js';
import { lostReasonsOf, wonReasonsOf, heldReason, movesIntoWon } from '../../utils/closeReasons.js';
import { pipelineIdOf } from '../../utils/pipelines.js';
import { mayChangeNote } from '../../utils/dealNotes.js';
import { closeDateMovesOf } from '../../utils/dealHistory.js';
import { taskDay } from '../../utils/historyFeed.js';
import { statusOf } from '../../utils/taskStatus.js';
import { quarterOf, fiscalStartOf } from '../../utils/quarters.js';
import { painPointGroups } from '../../utils/painPoints.js';
// The Sales Rep by id (state §0.366): the members Pipeline offers + you, those who may own a deal named anew; the held one drawn
// as itself; a save sends the id and the owner the window opened on, never a name.
import { ownerOptionsOf, heldOwnerOption, openedOwnerOf, ownerSaveOf, adoptedOwnerOf } from '../../utils/ownerPicks.js';
import { sliceSeedNoteOf } from '../../utils/viewingSlice.js';
import { ownerIdOf } from '../../utils/recordOwner.js';
import OwnerSelect from '../ui/OwnerSelect.jsx';

// ─────────────────────────────────────────────────────────────
//  Design tokens (inline — no build-time import needed)
// ─────────────────────────────────────────────────────────────

// Eyebrow / label style helper
const ey = (color) => ({
    fontSize: 10.5, fontWeight: 600, color: color || T.inkMuted,
    letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans,
});

// ─────────────────────────────────────────────────────────────
//  Small shared atoms (self-contained, no external import)
// ─────────────────────────────────────────────────────────────

// Stroke icon — matches primitives set
const Icon = ({ name, size = 14, color = 'currentColor', sw = 1.5 }) => {
    const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round' };
    switch (name) {
        case 'x':        return <svg {...p}><path d="M6 6l12 12M18 6L6 18"/></svg>;
        case 'check':    return <svg {...p}><path d="M4 12l5 5L20 6"/></svg>;
        case 'plus':     return <svg {...p}><path d="M12 5v14M5 12h14"/></svg>;
        case 'phone':    return <svg {...p}><path d="M5 4h4l2 5-3 2a12 12 0 006 6l2-3 5 2v4a2 2 0 01-2 2A17 17 0 013 6a2 2 0 012-2z"/></svg>;
        case 'mail':     return <svg {...p}><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/></svg>;
        case 'meeting':  return <svg {...p}><rect x="3" y="6" width="13" height="12" rx="2"/><path d="M16 10l5-3v10l-5-3"/></svg>;
        case 'doc':      return <svg {...p}><path d="M7 3h7l5 5v13a1 1 0 01-1 1H7a1 1 0 01-1-1V4a1 1 0 011-1z"/><path d="M14 3v5h5"/></svg>;
        case 'layers':   return <svg {...p}><path d="M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 18l9 5 9-5"/></svg>;
        case 'clock':    return <svg {...p}><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>;
        case 'alert':    return <svg {...p}><path d="M12 3l10 17H2L12 3z"/><path d="M12 10v5M12 18v.5" strokeWidth={sw*1.2}/></svg>;
        case 'sparkle':  return <svg {...p}><path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2 2-6z"/></svg>;
        case 'chevron-r':return <svg {...p}><path d="M9 6l6 6-6 6"/></svg>;
        case 'grip':     return <svg {...p}><circle cx="9" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="15" cy="17" r="1"/></svg>;
        default:         return null;
    }
};

// Avatar — deterministic warm colour from name hash
const _initials = (n) => String(n || '?').split(' ').filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
const _avatarBg = (n) => {
    const p = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
    let h = 0; for (let i = 0; i < (n||'').length; i++) h = (h * 31 + (n||'').charCodeAt(i)) | 0;
    return p[Math.abs(h) % p.length];
};
const Avatar = ({ name = '?', size = 28 }) => (
    <div style={{ width: size, height: size, borderRadius: '50%', background: _avatarBg(name), color: '#fef4e6',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontSize: Math.round(size * 0.38), fontWeight: 600, letterSpacing: 0.3, flexShrink: 0, userSelect: 'none' }}>
        {_initials(name)}
    </div>
);

// Engagement dot
const ENG = { hot: T.danger, warm: T.warn, cool: T.info, stale: T.inkMuted };
const EngDot = ({ level = 'stale', size = 8 }) => (
    <span style={{ display: 'inline-block', width: size, height: size, borderRadius: '50%', background: ENG[level] || T.inkMuted, flexShrink: 0 }}/>
);

// A person on a deal the caller's contacts do not hold and the deal's text does not name (state §0.192).
const UNLISTED_CONTACT = 'Contact not in your list';

// Role badge
const RoleBadge = ({ role }) => (
    <span style={{ fontSize: 9.5, letterSpacing: 0.4, textTransform: 'uppercase', fontWeight: 700,
        color: T.goldInk, background: 'rgba(200,185,154,0.22)', padding: '2px 6px', borderRadius: 2, fontFamily: T.sans, whiteSpace: 'nowrap' }}>
        {role}
    </span>
);

// The forecast categories' colours as chosen (the list is stages.js's).
const CATEGORY_TONES = {
    commit:    { bg: 'rgba(42,38,34,0.08)',  fg: T.ink,    bd: T.borderStrong },
    best_case: { bg: 'rgba(58,90,122,0.10)', fg: T.info,   bd: 'rgba(58,90,122,0.35)' },
    pipeline:  { bg: T.surface2,             fg: T.inkMid, bd: T.border },
    omit:      { bg: 'rgba(156,58,46,0.07)', fg: T.danger, bd: 'rgba(156,58,46,0.28)' },
};

// Signal chip — AI insight
const SIGNAL = {
    positive: { bg: 'rgba(77,107,61,0.09)',  border: 'rgba(77,107,61,0.3)',  icon: T.ok,     ic: 'check' },
    neutral:  { bg: T.surface2,              border: T.border,               icon: T.inkMid, ic: 'clock'  },
    warning:  { bg: 'rgba(184,115,51,0.09)', border: 'rgba(184,115,51,0.3)', icon: T.warn,   ic: 'alert'  },   // an AI signal's warning (state §0.188)
    risk:     { bg: 'rgba(156,58,46,0.07)',  border: 'rgba(156,58,46,0.28)', icon: T.danger, ic: 'alert'  },
};
const SignalChip = ({ kind = 'neutral', text }) => {
    const c = SIGNAL[kind] || SIGNAL.neutral;
    return (
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 7, padding: '7px 10px',
            background: c.bg, border: `1px solid ${c.border}`, borderRadius: T.r }}>
            <Icon name={c.ic} size={12} color={c.icon} sw={2} />
            <span style={{ fontSize: 12, color: T.ink, lineHeight: 1.45, fontFamily: T.sans }}>{text}</span>
        </div>
    );
};

// Status badge
const STATUS_MAP = {
    'Open':      { bg: T.surface2,             fg: T.inkMid,  bd: T.border },
    'Won':       { bg: 'rgba(77,107,61,0.12)', fg: T.ok,      bd: 'rgba(77,107,61,0.3)'   },
    'Lost':      { bg: 'rgba(156,58,46,0.1)',  fg: T.danger,  bd: 'rgba(156,58,46,0.3)'  },
    'At risk':   { bg: 'rgba(184,115,51,0.1)', fg: T.warn,    bd: 'rgba(184,115,51,0.35)' },
    'Commit':    { bg: 'rgba(42,38,34,0.08)',  fg: T.ink,     bd: T.borderStrong          },
    'Best-case': { bg: 'rgba(58,90,122,0.1)',  fg: T.info,    bd: 'rgba(58,90,122,0.3)'   },
};
const StatusBadge = ({ status }) => {
    const s = STATUS_MAP[status] || STATUS_MAP['Open'];
    return (
        <span style={{ fontSize: 10, letterSpacing: 0.7, textTransform: 'uppercase', fontWeight: 700,
            color: s.fg, background: s.bg, border: `1px solid ${s.bd}`,
            padding: '2px 7px', borderRadius: 2, fontFamily: T.sans, whiteSpace: 'nowrap' }}>
            {status}
        </span>
    );
};

// Ghost button
const GhostBtn = ({ children, icon, onClick, size = 'sm', danger = false, disabled = false, type = 'button' }) => {
    const [h, setH] = useState(false);
    const sm = size === 'sm';
    return (
        <button type={type} onClick={onClick} disabled={disabled}
            onMouseEnter={() => setH(true)} onMouseLeave={() => setH(false)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5,
                padding: sm ? '4px 9px' : '7px 13px',
                background: h ? (danger ? 'rgba(156,58,46,0.08)' : T.surface2) : 'transparent',
                border: `1px solid ${danger ? T.danger : T.border}`,
                color: danger ? T.danger : T.ink,
                fontSize: sm ? 11.5 : 12.5, fontWeight: 500,
                borderRadius: T.r, cursor: disabled ? 'not-allowed' : 'pointer',
                fontFamily: T.sans, whiteSpace: 'nowrap', opacity: disabled ? 0.5 : 1,
                transition: 'background 100ms' }}>
            {icon && <Icon name={icon} size={sm ? 12 : 13} color={danger ? T.danger : T.inkMid}/>}
            {children}
        </button>
    );
};

// Primary button
const PrimaryBtn = ({ children, icon, onClick, saving = false, disabled = false, type = 'submit' }) => (
    <button type={type} onClick={onClick} disabled={disabled || saving}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6,
            padding: '7px 16px',
            background: (disabled || saving) ? T.inkMuted : T.ink,
            border: 'none', color: T.surface,
            fontSize: 12.5, fontWeight: 600,
            borderRadius: T.r, cursor: (disabled || saving) ? 'not-allowed' : 'pointer',
            fontFamily: T.sans, whiteSpace: 'nowrap',
            opacity: (disabled || saving) ? 0.65 : 1, transition: 'opacity 120ms' }}>
        {saving && <span style={{ width: 12, height: 12, borderRadius: '50%', border: '2px solid rgba(255,255,255,0.3)', borderTopColor: T.surface, display: 'inline-block', animation: 'opp-spin 0.7s linear infinite' }}/>}
        {!saving && icon && <Icon name={icon} size={13} color={T.surface}/>}
        {children}
    </button>
);

// Section label (eyebrow in the rail)
const RailLabel = ({ children, color, action, onAction }) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <div style={{ ...ey(color || T.inkMuted) }}>{children}</div>
        {action && <GhostBtn icon="plus" size="sm" onClick={onAction}>{action}</GhostBtn>}
    </div>
);

// Band date for the closed-deal outcome strip
const fmtBandDate = (d) => parseLocalDate(d)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) || '';

// Chevron stage ribbon
// A contact's name, one of one word too: a contact with no last name was put on the deal as "Madonna null" (state §0.372).
const personName = (c) => [c.firstName, c.lastName].filter(Boolean).join(' ');

const StageRibbon = ({ allStages, current, onStage }) => {
    const displayStages = allStages.filter(s => !s.startsWith('Closed'));
    const curIdx = displayStages.indexOf(current);
    return (
        <div style={{ display: 'flex', gap: 0, width: '100%', overflow: 'hidden', borderRadius: T.r }}>
            {displayStages.map((s, i) => {
                const done = i < curIdx, cur = i === curIdx;
                const bg = cur ? T.ink : done ? T.goldInk : T.surface2;
                const fg = cur ? T.surface : done ? '#fef4e6' : T.inkMuted;
                const clip = i === 0
                    ? 'polygon(0 0, calc(100% - 9px) 0, 100% 50%, calc(100% - 9px) 100%, 0 100%)'
                    : 'polygon(0 0, calc(100% - 9px) 0, 100% 50%, calc(100% - 9px) 100%, 0 100%, 9px 50%)';
                return (
                    <div key={s} onClick={() => onStage && onStage(s)} title={s}
                        style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', padding: '7px 14px 7px 18px', marginLeft: i === 0 ? 0 : -7,
                            background: bg, color: fg, clipPath: clip,
                            fontSize: 11, fontWeight: cur ? 700 : 500,
                            textAlign: 'center', cursor: onStage ? 'pointer' : 'default',
                            whiteSpace: 'nowrap', fontFamily: T.sans,
                            transition: 'background 120ms', userSelect: 'none' }}>
                        {s}
                    </div>
                );
            })}
        </div>
    );
};

// ─────────────────────────────────────────────────────────────
//  Deal History — preserved from original, accessible via rail
//  "See all" link
// ─────────────────────────────────────────────────────────────
// A deal's close-date moves, newest first (state §0.239; docs/design/close-date-history, Jeff's Q3): from → to, who,
// when — as the server recorded them, only entries that read as entries. Nothing when the date never moved.
const fmtMoveDay = (d) => (d ? (parseLocalDate(d)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) || d) : 'none');
function CloseDateMoves({ deal }) {
    const moves = closeDateMovesOf(deal);
    if (moves.length === 0) return null;
    return (
        <div style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: '0.75rem' }}>
                <span style={{ fontSize: '0.875rem', fontWeight: '700', color: T.ink, fontFamily: T.sans }}>Close date changes</span>
                <span style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{moves.length === 1 ? 'Moved once' : `Moved ${moves.length} times`}</span>
            </div>
            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, background: T.surface }}>
                {moves.map((m, i) => (
                    <div key={`${m.timestamp}-${i}`} style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '8px 12px', borderTop: i ? `1px solid ${T.border}` : 'none', fontFamily: T.sans, fontSize: 12.5 }}>
                        <span style={{ color: T.inkMuted, flexShrink: 0 }}>{fmtMoveDay(m.date)}</span>
                        <span style={{ color: T.ink, fontWeight: 600 }}>{fmtMoveDay(m.from)} → {fmtMoveDay(m.to)}</span>
                        <span style={{ marginLeft: 'auto', color: T.inkMuted, textAlign: 'right' }}>{m.author || 'Unknown'}{m.source === 'import' ? ' · import' : ''}</span>
                    </div>
                ))}
            </div>
        </div>
    );
}

// The History tab's activity being typed, held by the window (state §0.372): the tab held it, and another tab picked dropped
// it with nothing said. It goes with the window, whose close asks first.
function useActivityDraft() {
    const [showLogActivity, setShowLogActivity] = React.useState(false);
    // Its id is given with the form, kept until it saves (state §0.261, the unknown-save rule's Part 6): a second press after
    // an answer that proved nothing is the same activity, never a second.
    const [newActivity, setNewActivity] = React.useState(() => ({
        type: 'Call',
        date: [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-'),
        notes: '',
        id: 'id_' + crypto.randomUUID(),
    }));
    // The activity is saved, not only shown (state §0.177): it set the list on
    // screen and was gone on reload. A failed save keeps the form and says why.
    const [logState, setLogState] = React.useState({ saving: false, error: null });
    // Who the activity was with — the deal's people, nobody picked to start (state §0.192;
    // Jeff, 9 Oct: "Add it, nobody pre-picked"). It saved no contact, so nothing logged
    // here ever counted for anyone on the deal.
    const [logWith, setLogWith] = React.useState([]);
    // What the window's close, and the deal's own save, read of it (state §0.252): its notes, or the people it was with.
    const typed = showLogActivity && (newActivity.notes.trim() !== '' || logWith.length > 0);
    return { showLogActivity, setShowLogActivity, newActivity, setNewActivity, logState, setLogState, logWith, setLogWith, typed };
}

function DealHistoryTab({ opportunity, oppActivities, oppTasks = [], stages, settings, contacts, activityTypeIcon, onSaveActivity, onDeleteActivity, currentUser, onClose, saving, onUpdate, draft }) {
    const { setViewingActivity } = useApp();   // a history row opens the read-only viewer (§0.93)
    const { showLogActivity, setShowLogActivity, newActivity, setNewActivity, logState, setLogState, logWith, setLogWith } = draft;
    const logActivity = async () => {
        if (!onSaveActivity || logState.saving) return;
        setLogState({ saving: true, error: null });
        const r = await onSaveActivity({ ...newActivity, opportunityId: opportunity.id, contactIds: logWith });
        if (!r?.ok) { setLogState({ saving: false, error: r?.error || 'The activity was not saved.' }); return; }
        setLogState({ saving: false, error: null });
        setNewActivity({ type: 'Call', date: [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-'), notes: '', id: 'id_' + crypto.randomUUID() });
        setLogWith([]);
        setShowLogActivity(false);
    };
    const activityTypes = ['Call', 'Email', 'Meeting', 'Demo', 'Proposal Sent', 'Follow-up', 'Other'];

    const stageHistory = opportunity.stageHistory || [];
    const allStages = stages;   // the org's (orgStages), the window's own

    const stageDateMap = {};
    if (opportunity.createdDate) {
        const firstStage = stageHistory.length > 0 ? stageHistory[0].prevStage : opportunity.stage;
        if (firstStage) stageDateMap[firstStage] = opportunity.createdDate;
    }
    stageHistory.forEach(h => { if (!stageDateMap[h.stage]) stageDateMap[h.stage] = h.date; });

    const currentStageIdx = allStages.indexOf(opportunity.stage);
    const journeyStages = allStages.map((s, i) => ({
        name: s,
        date: stageDateMap[s] || null,
        status: i < currentStageIdx ? 'done' : i === currentStageIdx ? 'active' : 'future',
    }));

    const allDates = [
        opportunity.createdDate,
        ...oppActivities.map(a => a.date),
        ...stageHistory.map(h => h.date),
    ].map(d => parseLocalDate(d)?.getTime()).filter(t => t != null);
    const minTs = allDates.length ? Math.min(...allDates) : Date.now();
    const maxTs = allDates.length ? Math.max(...allDates) : Date.now() + 86400000;
    const tspan = maxTs - minTs || 1;
    const pct = (dateStr) => Math.max(2, Math.min(96, (((parseLocalDate(dateStr)?.getTime() ?? minTs) - minTs) / tspan) * 96 + 2));

    const byType = { Call: [], Email: [], Meeting: [], Demo: [], 'Proposal Sent': [], 'Follow-up': [], Other: [] };
    oppActivities.forEach(a => { const k = byType[a.type] ? a.type : 'Other'; byType[k].push(a); });
    const swimLanes = Object.entries(byType).filter(([, acts]) => acts.length > 0);

    const stageEvents = stageHistory.map(h => ({ date: h.date, label: `→ ${h.stage}`, prev: h.prevStage, next: h.stage }));
    if (opportunity.createdDate) stageEvents.unshift({ date: opportunity.createdDate, label: 'Deal opened', prev: null, next: allStages[0] });

    const today = new Date();
    const dealAge = opportunity.createdDate ? daysSince(opportunity.createdDate, today) : null;
    const timeInStage = opportunity.stageChangedDate ? daysSince(opportunity.stageChangedDate, today) : null;
    const actCounts = oppActivities.reduce((acc, a) => { acc[a.type] = (acc[a.type] || 0) + 1; return acc; }, {});

    // Contacts engaged: the people this deal's activities were logged with, by the contact
    // ids they carry (state §0.192). It read activity.contactName, which no activity has,
    // and seeded every name on the deal with a zero row — so it showed the contacts LISTED.
    const contactsEngaged = engagedContacts(oppActivities, contacts).length;
    // The deal's people the log form's "With" offers — those with an id and a name.
    const logPeople = dealCommittee(opportunity, contacts, []).filter((p) => p.id && p.name);

    // Timeline items fall back to a task's createdAt (an instant) when it has no due
    // date; parseLocalDate reads both kinds and never yields "Invalid Date" (0.62).
    const fmtDate = (d) => parseLocalDate(d)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) || '';

    // Merge activities + tasks into one history feed (newest first). Tasks linked to
    // this opp count alongside activities, matching the account/contact rollups.
    const historyItems = [
        ...oppActivities.map(a => ({
            id: a.id, kind: 'activity',
            icon: activityTypeIcon[a.type] || '📝',
            label: a.type, date: a.date, notes: a.notes, activity: a,
            onDelete: onDeleteActivity ? () => onDeleteActivity(a.id) : null,
        })),
        ...oppTasks.map(t => ({
            id: t.id, kind: 'task',
            icon: '✓',
            label: statusOf(t) === 'Completed' ? 'Task · done' : 'Task',
            date: taskDay(t),   // the day it was done, as the Tasks tab, Reports and the account read it (state §0.397)
            notes: t.title || t.description || '',
            onDelete: null,
        })),
    ].sort((a, b) => (parseLocalDate(b.date)?.getTime() ?? 0) - (parseLocalDate(a.date)?.getTime() ?? 0));

    const [tooltip, setTooltip] = React.useState(null);

    const typeColors = {
        Call: { bg: '#EAF3DE', text: '#3B6D11', dot: '#639922' },
        Email: { bg: '#E6F1FB', text: '#185FA5', dot: '#378ADD' },
        Meeting: { bg: '#EEEDFE', text: '#534AB7', dot: '#7F77DD' },
        Demo: { bg: '#FAEEDA', text: '#854F0B', dot: '#EF9F27' },
        'Proposal Sent': { bg: '#FBEAF0', text: '#993556', dot: '#D4537E' },
        'Follow-up': { bg: '#E1F5EE', text: '#0F6E56', dot: '#1D9E75' },
        Other: { bg: '#F1EFE8', text: '#5F5E5A', dot: '#888780' },
    };

    return (
        <div style={{ paddingBottom: '1rem' }}>
            {/* Stats row */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginBottom: '1.25rem' }}>
                {[
                    { val: dealAge !== null ? `${dealAge}d` : '—', lbl: 'Deal age', color: dealAge > 90 ? T.danger : dealAge > 60 ? T.warn : T.ok },
                    { val: timeInStage !== null ? `${timeInStage}d` : '—', lbl: 'In this stage', color: timeInStage > 30 ? T.danger : timeInStage > 14 ? T.warn : T.ok },
                    { val: oppActivities.length + oppTasks.length, lbl: 'Activities', color: T.info },
                    { val: contactsEngaged, lbl: 'Contacts engaged', color: T.inkMid },
                ].map(({ val, lbl, color }) => (
                    <div key={lbl} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '10px 12px' }}>
                        <div style={{ fontSize: '1.25rem', fontWeight: '700', color }}>{val}</div>
                        <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: '2px', fontFamily: T.sans }}>{lbl}</div>
                    </div>
                ))}
            </div>

            {/* Journey map + swim lanes — dark panel */}
            <div style={{ background: T.ink, borderRadius: '8px', padding: '1.25rem', marginBottom: '1.5rem' }}>
                <div style={{ marginBottom: '0.75rem', ...ey('rgba(255,255,255,0.45)') }}>Deal journey</div>
                {(() => {
                    const count = journeyStages.length;
                    const svgW = 760, padX = 30, trackY = 28;
                    const spacing = (svgW - padX * 2) / Math.max(count - 1, 1);
                    return (
                        <svg width="100%" viewBox={`0 0 ${svgW} 80`} style={{ display: 'block', marginBottom: oppActivities.length > 0 ? '1.25rem' : '0' }}>
                            {journeyStages.map((s, i) => {
                                if (i === 0) return null;
                                const x1 = padX + (i - 1) * spacing + 8, x2 = padX + i * spacing - 8;
                                const isDone = journeyStages[i - 1].status === 'done' || journeyStages[i - 1].status === 'active';
                                const color = isDone ? (s.status === 'future' ? 'rgba(255,255,255,0.15)' : T.ok) : 'rgba(255,255,255,0.15)';
                                return <rect key={`t-${i}`} x={x1} y={trackY - 2} width={Math.max(x2 - x1, 0)} height={4} rx={2} fill={color} opacity={s.status === 'future' ? 0.4 : 1}/>;
                            })}
                            {journeyStages.map((s, i) => {
                                const cx = padX + i * spacing;
                                const isDone = s.status === 'done', isActive = s.status === 'active';
                                const dotFill = isDone ? T.ok : isActive ? T.info : 'rgba(255,255,255,0.2)';
                                const labelColor = isActive ? 'rgba(255,255,255,1)' : isDone ? 'rgba(255,255,255,0.8)' : 'rgba(255,255,255,0.5)';   // the stage's own colour at a quarter was unreadable on this panel (state §0.372)
                                const r = isActive ? 9 : 7;
                                return (
                                    <g key={`d-${i}`}>
                                        {isActive && <circle cx={cx} cy={trackY} r={13} fill="none" stroke={T.info} strokeWidth={2} opacity={0.5}/>}
                                        <circle cx={cx} cy={trackY} r={r} fill={dotFill}/>
                                        <text x={cx} y={52} textAnchor="middle" fill={labelColor} fontSize={9} fontWeight={isActive ? '700' : '500'} fontFamily="inherit">
                                            {s.name.length > 12 ? s.name.replace('/', '/\u200B') : s.name}
                                        </text>
                                        {s.date && <text x={cx} y={65} textAnchor="middle" fill="rgba(255,255,255,0.5)" fontSize={8} fontFamily="inherit">{fmtDate(s.date)}</text>}
                                    </g>
                                );
                            })}
                        </svg>
                    );
                })()}

                {oppActivities.length > 0 && (
                    <>
                        <div style={{ marginBottom: '0.5rem', ...ey('rgba(255,255,255,0.45)') }}>Activity map</div>
                        <div style={{ position: 'relative', marginBottom: '0' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0', marginBottom: '10px' }}>
                                <div style={{ width: '72px', fontSize: '0.625rem', color: 'rgba(255,255,255,0.4)', flexShrink: 0 }}>Stages</div>
                                <div style={{ flex: 1, height: '2px', background: 'rgba(255,255,255,0.12)', borderRadius: '1px', position: 'relative' }}>
                                    {stageEvents.map((ev, i) => (
                                        <div key={i}
                                            style={{ position: 'absolute', left: `${pct(ev.date)}%`, top: '50%', transform: 'translate(-50%,-50%) rotate(45deg)', width: '10px', height: '10px', background: 'rgba(255,255,255,0.55)', borderRadius: '2px', cursor: 'pointer', border: `1.5px solid ${T.ink}` }}
                                            title={`${ev.label} · ${fmtDate(ev.date)}`}
                                            onMouseEnter={() => setTooltip({ title: ev.label, sub: fmtDate(ev.date) })}
                                            onMouseLeave={() => setTooltip(null)}
                                        />
                                    ))}
                                </div>
                            </div>
                            {swimLanes.map(([type, acts]) => {
                                const c = typeColors[type] || typeColors.Other;
                                return (
                                    <div key={type} style={{ display: 'flex', alignItems: 'center', gap: '0', marginBottom: '10px' }}>
                                        <div style={{ width: '72px', fontSize: '0.625rem', color: 'rgba(255,255,255,0.5)', flexShrink: 0 }}>{type}</div>
                                        <div style={{ flex: 1, height: '2px', background: 'rgba(255,255,255,0.12)', borderRadius: '1px', position: 'relative' }}>
                                            {acts.map((act, i) => (
                                                <div key={i}
                                                    style={{ position: 'absolute', left: `${pct(act.date)}%`, top: '50%', transform: 'translate(-50%,-50%)', width: '12px', height: '12px', borderRadius: '50%', background: c.dot, border: `2px solid ${T.ink}`, cursor: 'pointer' }}
                                                    onMouseEnter={() => setTooltip({ title: `${act.type} · ${fmtDate(act.date)}`, sub: act.notes ? act.notes.slice(0, 60) + (act.notes.length > 60 ? '…' : '') : '' })}
                                                    onMouseLeave={() => setTooltip(null)}
                                                />
                                            ))}
                                        </div>
                                    </div>
                                );
                            })}
                            {tooltip && (
                                <div style={{ position: 'absolute', bottom: 'calc(100% + 6px)', left: '80px', background: T.ink, color: '#fff', borderRadius: '6px', padding: '6px 10px', fontSize: '0.75rem', pointerEvents: 'none', zIndex: 50, maxWidth: '260px', whiteSpace: 'normal', lineHeight: 1.4, border: '1px solid rgba(255,255,255,0.1)' }}>
                                    <div style={{ fontWeight: '700' }}>{tooltip.title}</div>
                                    {tooltip.sub && <div style={{ opacity: 0.65, marginTop: '2px' }}>{tooltip.sub}</div>}
                                </div>
                            )}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', marginTop: '12px', paddingLeft: '72px' }}>
                                {swimLanes.map(([type]) => {
                                    const c = typeColors[type] || typeColors.Other;
                                    return (
                                        <div key={type} style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                            <div style={{ width: '8px', height: '8px', borderRadius: '50%', background: c.dot, flexShrink: 0 }}/>
                                            <span style={{ fontSize: '0.625rem', color: 'rgba(255,255,255,0.5)' }}>{type} ({(actCounts[type] || 0)})</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    </>
                )}
            </div>

            <CloseDateMoves deal={opportunity}/>

            {/* Activity list */}
            <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem' }}>
                    <span style={{ fontSize: '0.875rem', fontWeight: '700', color: T.ink, fontFamily: T.sans }}>Activity Log</span>
                    <GhostBtn icon="plus" size="sm" onClick={() => setShowLogActivity(v => !v)}>
                        {showLogActivity ? 'Cancel' : 'Log Activity'}
                    </GhostBtn>
                </div>

                {showLogActivity && (
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '0.875rem', marginBottom: '0.875rem' }}>
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.625rem', marginBottom: '0.625rem' }}>
                            <div>
                                <label style={{ ...ey(), display: 'block', marginBottom: 4 }}>Type</label>
                                <select value={newActivity.type} onChange={e => setNewActivity(p => ({ ...p, type: e.target.value }))}
                                    style={{ width: '100%', padding: '0.5rem 0.625rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem', fontFamily: T.sans, background: T.surface, color: T.ink }}>
                                    {activityTypes.map(t => <option key={t}>{t}</option>)}
                                </select>
                            </div>
                            <div>
                                <label style={{ ...ey(), display: 'block', marginBottom: 4 }}>Date</label>
                                <input type="date" value={newActivity.date} onChange={e => setNewActivity(p => ({ ...p, date: e.target.value }))}
                                    style={{ width: '100%', padding: '0.5rem 0.625rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem', fontFamily: T.sans, background: T.surface, color: T.ink }}/>
                            </div>
                        </div>
                        <div style={{ marginBottom: '0.625rem' }}>
                            <label style={{ ...ey(), display: 'block', marginBottom: 4 }}>Notes</label>
                            <textarea value={newActivity.notes} onChange={e => setNewActivity(p => ({ ...p, notes: e.target.value }))}
                                rows={2} placeholder="What happened?"
                                style={{ width: '100%', padding: '0.5rem 0.625rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem', fontFamily: T.sans, resize: 'vertical', background: T.surface, color: T.ink, boxSizing: 'border-box' }}/>
                        </div>
                        {logPeople.length > 0 && (
                            <div style={{ marginBottom: '0.625rem' }}>
                                <label style={{ ...ey(), display: 'block', marginBottom: 4 }}>With</label>
                                <div role="group" aria-label="Who the activity was with" style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                    {logPeople.map((p) => {
                                        const on = logWith.includes(p.id);
                                        return (
                                            <button key={p.key} type="button" aria-pressed={on}
                                                onClick={() => setLogWith((w) => (w.includes(p.id) ? w.filter((x) => x !== p.id) : [...w, p.id]))}
                                                style={{ padding: '4px 10px', fontSize: 12, fontWeight: 600, fontFamily: T.sans, borderRadius: T.r, cursor: 'pointer', border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : T.surface, color: on ? T.surface : T.inkMid }}>
                                                {p.name}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
                            <GhostBtn onClick={() => setShowLogActivity(false)}>Cancel</GhostBtn>
                            <PrimaryBtn type="button" saving={logState.saving} onClick={logActivity}>Save Activity</PrimaryBtn>
                        </div>
                        {logState.error && (
                            <div role="alert" style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: T.danger, fontFamily: T.sans, textAlign: 'right' }}>{logState.error}</div>
                        )}
                    </div>
                )}

                {historyItems.length === 0 && !showLogActivity && (
                    <div style={{ textAlign: 'center', padding: '2rem', color: T.inkMuted, fontSize: '0.8125rem', background: T.surface, borderRadius: T.r, border: `1px dashed ${T.border}`, fontFamily: T.sans }}>
                        No activities or tasks logged yet.
                    </div>
                )}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {historyItems.map(item => (
                        <div key={item.kind + '_' + item.id} onClick={item.activity ? () => setViewingActivity(item.activity) : undefined} title={item.activity ? 'Open' : undefined}
                            style={{ display: 'flex', gap: '0.625rem', padding: '0.625rem 0.75rem', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, cursor: item.activity ? 'pointer' : 'default' }}>
                            <div style={{ width: '28px', height: '28px', borderRadius: '50%', background: T.bg, border: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <span style={{ fontSize: '0.75rem' }}>{item.icon}</span>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' }}>
                                    <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink, fontFamily: T.sans }}>{item.label}</span>
                                    <span style={{ fontSize: '0.6875rem', color: T.inkMuted, flexShrink: 0, fontFamily: T.sans }}>{fmtDate(item.date)}</span>
                                </div>
                                {item.notes && <div style={{ fontSize: '0.75rem', color: T.inkMid, marginTop: '2px', lineHeight: 1.5, fontFamily: T.sans }}>{item.notes}</div>}
                            </div>
                            {item.onDelete && (
                                <button type="button" onClick={e => { e.stopPropagation(); item.onDelete(); }}
                                    style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '1rem', padding: '0.125rem', lineHeight: 1, borderRadius: T.r, flexShrink: 0 }}
                                    onMouseEnter={e => e.currentTarget.style.color = T.danger}
                                    onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>×</button>
                            )}
                        </div>
                    ))}
                </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', paddingTop: '1rem', borderTop: `1px solid ${T.border}` }}>
                <GhostBtn onClick={onClose}>Cancel</GhostBtn>
                <PrimaryBtn type="button" disabled={logState.saving} onClick={() => onUpdate && onUpdate()}>Save</PrimaryBtn>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  Contact Engagement Tab (preserved)
// ─────────────────────────────────────────────────────────────
function ContactEngagementTab({ opportunity, oppActivities, contacts, onClose, onUpdate, saving,
    selectedContacts, selectedContactIds, setSelectedContacts, setSelectedContactIds, handleChange }) {
    const fmtDate = (d) => parseLocalDate(d)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) || '—';
    const [ctSearch, setCtSearch] = useState('');

    // The deal's people as the form holds them now — a contact added here shows at once —
    // each with this deal's calls, emails and meetings and the last touch, by the contact
    // ids its activities carry (state §0.192). It read activity.contactName, which no
    // activity has (0 / 0 / 0 and "—" for everyone), and listed the saved names only.
    const committee = dealCommittee({ contactIds: selectedContactIds || [], contacts: (selectedContacts || []).join(', ') }, contacts, oppActivities);

    return (
        <div style={{ paddingBottom: '1rem' }}>
            {/* Add contact to buying committee */}
            {selectedContacts !== undefined && (() => {
                // A search, not a list: nothing is offered until the rep types, and a
                // contact already on the deal is not offered again (§0.154).
                const onDeal = onDealOf(committee, contacts);
                const filtered = contactsToAdd(contacts, ctSearch, selectedContacts).filter((c) => !onDeal(c));
                const { shown, more } = capMatches(filtered);
                return (
                    <div style={{ marginBottom: 16 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 8, fontFamily: T.sans }}>Add to buying committee</div>
                        <input type="text" value={ctSearch}
                            onChange={e => setCtSearch(e.target.value)}
                            placeholder="Search contacts…"
                            autoComplete="off"
                            style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, outline: 'none', boxSizing: 'border-box', marginBottom: 6 }}/>
                        {filtered.length > 0 && (
                            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                              <div style={{ maxHeight: 260, overflowY: 'auto' }}>
                                {shown.map((contact, i) => (
                                    <div key={contact.id}
                                        onClick={() => {
                                            const display = `${personName(contact)}${contact.title ? ` (${contact.title})` : ''}`;
                                            const contactId = contact.id;
                                            // Use functional updates to always read latest state, not stale closure
                                            setSelectedContacts(prev => {
                                                const updated = [...prev, display];
                                                handleChange('contacts', updated.join(', '));
                                                return updated;
                                            });
                                            setSelectedContactIds(prev => [...prev, contactId]);
                                            setCtSearch('');
                                        }}
                                        style={{ padding: '9px 12px', cursor: 'pointer', borderTop: i === 0 ? 'none' : `1px solid ${T.border}`, display: 'flex', alignItems: 'center', gap: 10, background: 'transparent' }}
                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                        <Avatar name={personName(contact)} size={28}/>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontWeight: 600, fontSize: 13, color: T.ink, fontFamily: T.sans }}>{contact.firstName} {contact.lastName}</div>
                                            {(contact.title || contact.company) && (
                                                <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                                    {[contact.title, contact.company].filter(Boolean).join(' · ')}
                                                </div>
                                            )}
                                        </div>
                                        <div style={{ fontSize: 11, color: T.info, fontWeight: 600, fontFamily: T.sans }}>+ Add</div>
                                    </div>
                                ))}
                                {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: T.surface, padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{more} more — keep typing</div>}
                              </div>
                            </div>
                        )}
                        {ctSearch.trim() && filtered.length === 0 && (
                            <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>No contacts found</div>
                        )}
                    </div>
                );
            })()}
            {committee.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2rem', color: T.inkMuted, fontSize: '0.8125rem', background: T.surface, borderRadius: T.r, border: `1px dashed ${T.border}`, fontFamily: T.sans }}>
                    No contacts linked yet.
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    {committee.map(c => (
                        <div key={c.key} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '0.75rem 0.875rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <Avatar name={c.name || '?'} size={36}/>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '0.875rem', fontWeight: '700', color: T.ink, fontFamily: T.sans }}>{c.name || UNLISTED_CONTACT}</div>
                                {c.title && <div style={{ fontSize: '0.75rem', color: T.inkMid, fontFamily: T.sans }}>{c.title}</div>}
                            </div>
                            <div style={{ display: 'flex', gap: '1rem', flexShrink: 0 }}>
                                {[['📞', c.engagement.calls], ['✉️', c.engagement.emails], ['🤝', c.engagement.meetings]].map(([icon, count], i) => (
                                    <div key={i} style={{ textAlign: 'center' }}>
                                        <div style={{ fontSize: '0.75rem' }}>{icon}</div>
                                        <div style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.ink, fontFamily: T.sans }}>{count}</div>
                                    </div>
                                ))}
                            </div>
                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                <div style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>Last touch</div>
                                <div style={{ fontSize: '0.75rem', fontWeight: '600', color: T.ink, fontFamily: T.sans }}>{c.engagement.lastTouch ? fmtDate(c.engagement.lastTouch) : '—'}</div>
                            </div>
                        </div>
                    ))}
                </div>
            )}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', paddingTop: '1rem', borderTop: `1px solid ${T.border}` }}>
                <GhostBtn onClick={onClose}>Cancel</GhostBtn>
                <PrimaryBtn type="button" onClick={() => onUpdate && onUpdate()}>Save</PrimaryBtn>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  AI Score Tab — the deal's score, asked of ai-score.mjs (state §0.188)
// ─────────────────────────────────────────────────────────────
// The tab read its score from `cachedScore` and its history from `scoreHistory` — a
// deal has neither; its score is `aiScore` — asked for a score with no `opportunityId`,
// which ai-score.mjs answers 400, and kept `data.score`, a number, where it reads an
// object. It shows the window's score (the deal's, or the one it just asked for), asks
// with the deal's id, and hands the answer to the window and the lists.
// `askWords`: null when this member's role may ask Claude; else the words saying who may ("Available to",
// state §0.238) — the score the deal keeps still shows, with no Score or Refresh.
function AiScoreTab({ opportunity, aiScore, askWords = null, onScored, onClose, onUpdate }) {
    const { setOpportunities, dealScoreOf } = useApp();
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [off, setOff] = useState(false);   // the org's switch, as the endpoint read it

    const fetchScore = async (forceRefresh = false) => {
        const dealId = opportunity?.id;
        if (!dealId) return;
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        setLoading(true); setError(null);
        try {
            const res = await dbFetch('/.netlify/functions/ai-score', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ opportunityId: dealId, forceRefresh }),
            });
            // The ok check first, the house words (state §0.248, docs/design/refusal-sweep Part 10): the server's words
            // with their ref, else "The server returned N." — never a raw message.
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json().catch(() => ({}));   // a landed answer that cannot be read carries no score, said below
            if (!stillOrg(askedOrg)) return;
            if (data.disabled) { setOff(true); return; }
            const score = storedScore(data);
            if (!score) throw new Error('The answer carried no score.');
            // The explanation, and the win chance as the server worked it out for it (AI scoring batch 2B): the deal on
            // screen takes both, so "explained at" and "now" read the same number.
            setOpportunities(prev => prev.map(o => (o.id === dealId ? { ...o, aiScore: score, ...(data.winChance ? { dealScore: data.winChance } : {}) } : o)));
            onScored(score);
        } catch (err) {
            if (!stillOrg(askedOrg)) return;   // after an org switch it says nothing
            setError(failureWords(err));
        } finally {
            setLoading(false);
        }
    };

    // The band's colours: the win chance's (Healthy / At Risk / Critical), and Claude's own verdicts for its earlier
    // scores (Strong / On Track, state §0.188).
    const verdictConfig = {
        'Strong':   { color: T.ok,     bg: 'rgba(77,107,61,0.09)',  border: 'rgba(77,107,61,0.3)'   },
        'On Track': { color: T.ok,     bg: 'rgba(77,107,61,0.09)',  border: 'rgba(77,107,61,0.3)'   },   // one of ai-score's four (state §0.188)
        'Healthy':  { color: T.ok,     bg: 'rgba(77,107,61,0.09)',  border: 'rgba(77,107,61,0.3)'   },
        'Neutral':  { color: T.inkMid, bg: T.surface2,              border: T.border                 },
        'At Risk':  { color: T.warn,   bg: 'rgba(184,115,51,0.09)', border: 'rgba(184,115,51,0.3)'  },
        'Critical': { color: T.danger, bg: 'rgba(156,58,46,0.09)',  border: 'rgba(156,58,46,0.3)'  },
    };
    // AI scoring batch 2B (Jeff, 17 Nov — Q1: Claude's own number retires now): the number is the deal's win chance, the
    // server's (dealScoreOf — none while Deal scoring is off); Claude's words explain it. A score Claude gave before is
    // its own, earlier — never the deal's number.
    const win = dealScoreOf ? dealScoreOf(opportunity) : null;
    const expl = isExplanation(aiScore) ? aiScore : null;
    const earlier = earlierScoresOf(aiScore);
    const moved = movedWords(aiScore, opportunity);

    return (
        <div style={{ paddingBottom: '1rem' }}>
            {loading && (
                <div style={{ textAlign: 'center', padding: '3rem' }}>
                    <div style={{ width: '32px', height: '32px', borderRadius: '50%', border: `3px solid ${T.border}`, borderTopColor: T.ink, margin: '0 auto 1rem', animation: 'opp-spin 0.7s linear infinite' }}/>
                    <div style={{ fontSize: '0.875rem', color: T.inkMid, fontFamily: T.sans }}>Asking Claude to explain this deal…</div>
                </div>
            )}
            {error && (
                <div style={{ padding: '1rem', background: 'rgba(156,58,46,0.07)', border: `1px solid rgba(156,58,46,0.3)`, borderRadius: T.r, color: T.danger, fontSize: '0.875rem', marginBottom: '1rem', fontFamily: T.sans }}>
                    {error}
                </div>
            )}
            {off && (
                <div style={{ padding: '1rem', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, color: T.inkMid, fontSize: '0.875rem', marginBottom: '1rem', fontFamily: T.sans }}>
                    AI scoring is off for this workspace — an Admin turns it on in Settings → Features &amp; AI.
                </div>
            )}
            {!loading && (() => {
                const vc = verdictConfig[win?.status] || verdictConfig['Neutral'];
                return (
                    <div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', padding: '1rem', background: vc.bg, border: `1px solid ${vc.border}`, borderRadius: T.r, marginBottom: '1.25rem' }}>
                            <div style={{ textAlign: 'center', minWidth: '64px' }}>
                                <div style={{ fontSize: '2rem', fontWeight: '800', color: vc.color, lineHeight: 1, fontFamily: T.sans }}>{win ? win.percent : '—'}</div>
                                <div style={{ fontSize: '0.625rem', fontWeight: '700', color: vc.color, textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: T.sans }}>{win ? `${win.status} · win chance` : 'Win chance'}</div>
                            </div>
                            <div style={{ flex: 1 }}>
                                {expl?.headline && <div style={{ fontSize: '0.875rem', color: T.ink, fontWeight: '600', lineHeight: 1.45, marginBottom: expl?.recommendation ? '0.5rem' : 0, fontFamily: T.sans }}>{expl.headline}</div>}
                                {/* The heading only over a next action (state §0.240): a score kept with none showed it over nothing. */}
                                {expl?.recommendation && (<>
                                <div style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '3px', fontFamily: T.sans }}>Recommended next action</div>
                                <div style={{ fontSize: '0.875rem', color: T.ink, fontWeight: '500', lineHeight: 1.5, fontFamily: T.sans }}>{expl.recommendation}</div>
                                </>)}
                                {!expl && <div style={{ fontSize: '0.8125rem', color: T.inkMid, lineHeight: 1.5, fontFamily: T.sans }}>{win ? 'Claude can explain this number and suggest the next step.' : 'This deal has no win chance yet. It is worked out when the deal or an activity on it is saved — or when Claude explains it.'}</div>}
                            </div>
                        </div>
                        {moved && (
                            <div style={{ padding: '0.625rem 0.875rem', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, color: T.inkMid, fontSize: '0.8125rem', marginBottom: '1rem', fontFamily: T.sans }}>{moved}</div>
                        )}
                        {(expl?.signals || []).some((s) => s?.text) && (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1.25rem' }}>
                                {expl.signals.filter((s) => s?.text).map((s, i) => (
                                    <SignalChip key={i} kind={signalKind(s)} text={s.text}/>
                                ))}
                            </div>
                        )}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', flexWrap: 'wrap' }}>
                            <div style={{ fontSize: '0.6875rem', color: T.inkMuted, lineHeight: 1.5, fontFamily: T.sans }}>
                                {expl ? `Explained by Claude ${modelLabel(expl.model)}` : 'Explained by Claude'} · Deal data is sent to Anthropic's API
                            </div>
                            {askWords
                                ? <div style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>{askWords}</div>
                                : expl
                                    ? <GhostBtn onClick={() => fetchScore(true)}>↻ Refresh</GhostBtn>
                                    : <PrimaryBtn type="button" onClick={() => fetchScore(false)}>Explain this deal</PrimaryBtn>}
                        </div>
                        {earlier.length > 0 && (
                            <div style={{ marginTop: '1rem', paddingTop: '1rem', borderTop: `1px solid ${T.border}` }}>
                                <div style={{ ...ey(), marginBottom: 8 }}>Claude's earlier scores — its own, before the win chance</div>
                                <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                                    {earlier.map((h, i) => {
                                        const hvc = verdictConfig[h.verdict] || verdictConfig['Neutral'];
                                        const ageLabel = h.scoredAt ? (() => {
                                            const m = Math.floor((Date.now() - new Date(h.scoredAt).getTime()) / 60000);
                                            return m < 60 ? m + 'm ago' : m < 1440 ? Math.floor(m/60) + 'h ago' : Math.floor(m/1440) + 'd ago';
                                        })() : null;
                                        return (
                                            <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '5px', padding: '4px 10px', background: hvc.bg, border: `0.5px solid ${hvc.border}`, borderRadius: T.r }}>
                                                <span style={{ fontSize: '0.8125rem', fontWeight: '700', color: hvc.color, fontFamily: T.sans }}>{h.score}</span>
                                                <span style={{ fontSize: '0.6875rem', color: hvc.color, opacity: 0.75, fontFamily: T.sans }}>{h.verdict}</span>
                                                {ageLabel && <span style={{ fontSize: '0.625rem', color: T.inkMuted, fontFamily: T.sans }}>· {ageLabel}</span>}
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                );
            })()}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.5rem', paddingTop: '1rem', borderTop: `1px solid ${T.border}` }}>
                <GhostBtn onClick={onClose}>Cancel</GhostBtn>
                <PrimaryBtn type="button" onClick={() => onUpdate && onUpdate()}>Save</PrimaryBtn>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  Quotes panel (preserved)
// ─────────────────────────────────────────────────────────────
function OppQuotesPanel({ opportunity, contacts, onClose }) {
    const { quotes, setActiveTab, setQuotesDeepLinkOppId, loads, settings } = useApp();
    const quotesUnread = unreadWords(loads, ['quotes']);   // the deal's quotes were not read (state §0.294)
    const oppQuotes = React.useMemo(() =>
        (quotes || []).filter(q => q.opportunityId === opportunity?.id).sort((a, b) => (b.version || 1) - (a.version || 1)),
        [quotes, opportunity?.id]
    );
    const fmtCurrency = (v) => v == null ? '—' : new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(v);
    const statusColors = {
        'Draft':            { bg: T.surface2,              color: T.inkMid  },
        'Pending Approval': { bg: 'rgba(184,115,51,0.12)', color: T.warn    },
        'Approved':         { bg: 'rgba(77,107,61,0.12)',  color: T.ok      },
        'Sent to Customer': { bg: 'rgba(58,90,122,0.12)',  color: T.info    },
        'Accepted':         { bg: 'rgba(77,107,61,0.16)',  color: T.ok      },
        'Rejected / Lost':  { bg: 'rgba(156,58,46,0.1)',   color: T.danger  },
    };
    // To the deal's quotes once the window has closed — never while its save is out, and with typed work only on
    // "Discard" (state §0.252): the tab switched under the window, then the window closed over its form.
    const handleNavigate = () => {
        // Quotes off here: the switch says so, and the window keeps its form.
        if (settings?.quotesEnabled === false) { setActiveTab('quotes'); return; }
        const go = () => {
            if (setQuotesDeepLinkOppId) setQuotesDeepLinkOppId(opportunity?.id);
            if (setActiveTab) setActiveTab('quotes');
        };
        if (onClose) onClose(go); else go();
    };
    // The deal's first person, by id (state §0.192): it matched the first name in the text
    // to the contacts in exact case.
    const primaryContact = React.useMemo(() => dealCommittee(opportunity, contacts, []).find((p) => p.name) || null, [opportunity, contacts]);

    return (
        <div style={{ padding: '0.5rem 0' }}>
            <div style={{ background: T.bg, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '0.875rem 1.125rem', marginBottom: '1.25rem', display: 'flex', gap: '1.5rem', flexWrap: 'wrap' }}>
                <div><div style={{ ...ey(), marginBottom: 2 }}>Opportunity</div><div style={{ fontSize: '0.875rem', fontWeight: '700', color: T.ink, fontFamily: T.sans }}>{opportunity?.opportunityName || opportunity?.account || '—'}</div></div>
                <div><div style={{ ...ey(), marginBottom: 2 }}>Account</div><div style={{ fontSize: '0.875rem', fontWeight: '600', color: T.inkMid, fontFamily: T.sans }}>{opportunity?.account || '—'}</div></div>
                {primaryContact && <div><div style={{ ...ey(), marginBottom: 2 }}>Primary Contact</div><div style={{ fontSize: '0.875rem', fontWeight: '600', color: T.inkMid, fontFamily: T.sans }}>{primaryContact.name}{primaryContact.title ? ` · ${primaryContact.title}` : ''}</div></div>}
                <div><div style={{ ...ey(), marginBottom: 2 }}>Revenue</div><div style={{ fontSize: '0.875rem', fontWeight: '700', color: T.ink, fontFamily: T.sans }}>{fmtCurrency(opportunity?.arr)}</div></div>
            </div>
            {oppQuotes.length === 0 ? (
                <div style={{ textAlign: 'center', padding: '2.5rem 1rem', color: T.inkMuted, fontSize: '0.875rem', fontFamily: T.sans }}>
                    <div style={{ fontSize: '2rem', marginBottom: '0.5rem' }}>📋</div>
                    <div style={{ fontWeight: '600', marginBottom: '0.25rem', color: T.inkMid }}>{quotesUnread || 'No quotes yet'}</div>
                    {!quotesUnread && <div>Click below to open the Quote Builder for this opportunity.</div>}
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1rem' }}>
                    {oppQuotes.map(q => {
                        const sc = statusColors[q.status] || { bg: T.surface2, color: T.inkMid };
                        return (
                            <div key={q.id} style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.75rem 1rem', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ fontWeight: '700', fontSize: '0.875rem', color: T.ink, fontFamily: T.sans }}>{q.name || q.quoteNumber} <span style={{ fontWeight: '400', color: T.inkMuted }}>v{q.version || 1}</span></div>
                                    {q.updatedAt && <div style={{ fontSize: '0.75rem', color: T.inkMuted, marginTop: '1px', fontFamily: T.sans }}>Updated {new Date(q.updatedAt).toLocaleDateString()}</div>}
                                </div>
                                <span style={{ background: sc.bg, color: sc.color, fontSize: '0.6875rem', fontWeight: '700', padding: '0.2rem 0.6rem', borderRadius: '999px', whiteSpace: 'nowrap', fontFamily: T.sans }}>{q.status}</span>
                                <div style={{ fontWeight: '700', fontSize: '0.9375rem', color: T.ink, flexShrink: 0, fontFamily: T.sans }}>{fmtCurrency(q.total ?? q.subtotal)}</div>
                            </div>
                        );
                    })}
                </div>
            )}
            <button onClick={handleNavigate} style={{ width: '100%', background: T.ink, color: T.surface, border: 'none', borderRadius: T.r, padding: '0.75rem', fontSize: '0.9375rem', fontWeight: '700', cursor: 'pointer', fontFamily: T.sans, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem' }}>
                📋 {oppQuotes.length === 0 && !quotesUnread ? 'Build First Quote' : 'Open in Quote Builder'} →
            </button>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  Right Rail — 3 sections (AI, Contacts, Activity)
// ─────────────────────────────────────────────────────────────
function RightRail({ opportunity, aiScore, aiOn, aiAsk, oppActivities, contacts, settings, onOpenActivity, onOpenContact, onOpenHistory, onOpenAi, onOpenContacts }) {
    const { setViewingActivity, dealScoreOf } = useApp();   // a recent-activity row opens the read-only viewer (§0.93)

    // Last touch recency → engagement level
    const engLevel = (lastActivityDate) => {
        if (!lastActivityDate) return 'stale';
        const days = daysSince(lastActivityDate);
        if (days == null) return 'stale';
        if (days <= 3) return 'hot';
        if (days <= 10) return 'warm';
        if (days <= 21) return 'cool';
        return 'stale';
    };

    // The deal's people — everyone on it in the count, the first five listed — each with
    // their last touch on this deal, by the contact ids its activities carry (state
    // §0.192). It read activity.contactName, which no activity has: every dot was stale.
    const committee = dealCommittee(opportunity, contacts, oppActivities);
    const shownCommittee = committee.slice(0, 5);

    // The deal's AI score — the window's (state §0.188): the one the deal was opened with,
    // or the one its AI Score tab just asked for. The rail read `cachedScore`, which no
    // deal has, so it never showed one.
    // Since AI scoring batch 2B the number is the deal's win chance, the server's; Claude's words explain it (Jeff, 17 Nov,
    // Q1). A score Claude gave before is its own — the AI Score tab lists it as earlier, never as the deal's number.
    const explained = isExplanation(aiScore);
    const aiSignals = explained ? (aiScore.signals || []) : [];
    const winView   = dealScoreOf ? dealScoreOf(opportunity) : null;

    // Recent activities for timeline (top 5)
    const recentActs = oppActivities.slice(0, 5);
    const actIconMap = { Call: 'phone', Email: 'mail', Meeting: 'meeting', Demo: 'meeting', 'Proposal Sent': 'doc', 'Follow-up': 'phone', Other: 'doc', stage: 'layers' };
    const actColorMap = { Call: T.info, Email: T.inkMid, Meeting: T.ok, Demo: T.ok, 'Proposal Sent': T.goldInk, 'Follow-up': T.info, Other: T.inkMuted, stage: T.goldInk };

    const fmtDateShort = (d) => parseLocalDate(d)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) || '';

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>

            {/* ── AI Read — the deal's score; Score and the full analysis while the org's switch
                is on (state §0.188): off, the AI Score tab is not offered, and "Score this deal"
                led to a tab whose every answer was "disabled". ── */}
            {(aiAsk || aiScore) && (
            <div>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                    <div style={{ ...ey(T.goldInk) }}>AI read</div>
                    {winView && (
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }} title={winView.words}>
                            <span style={{ fontSize: 18, fontWeight: 800, color: T.ink, fontFeatureSettings: '"tnum"', fontFamily: T.sans }}>{winView.percent}</span>
                            <span style={{ fontSize: 10, color: T[winView.tone], fontWeight: 700, fontFamily: T.sans }}>{winView.status}</span>
                        </div>
                    )}
                </div>
                {explained ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                        {aiSignals.filter((s) => s?.text).slice(0, 4).map((s, i) => (
                            <SignalChip key={i} kind={signalKind(s)} text={s.text}/>
                        ))}
                        {aiOn && (
                            <button type="button" onClick={onOpenAi}
                                style={{ background: 'none', border: 'none', padding: 0, textAlign: 'left', fontSize: 11, color: T.inkMuted, cursor: 'pointer', fontFamily: T.sans, textDecoration: 'underline', textDecorationColor: T.border }}>
                                Full AI analysis →
                            </button>
                        )}
                    </div>
                ) : (
                    <div style={{ padding: '12px', background: T.surface2, border: `1px dashed ${T.border}`, borderRadius: T.r, textAlign: 'center' }}>
                        <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans, marginBottom: 8 }}>Not explained yet</div>
                        <GhostBtn size="sm" icon="sparkle" onClick={onOpenAi}>Explain this deal</GhostBtn>
                    </div>
                )}
            </div>
            )}

            {/* ── Buying committee ────────────────────────────── */}
            <div>
                <RailLabel color={T.goldInk} action="Add" onAction={onOpenContact}>
                    Buying committee{committee.length > 0 ? ` · ${committee.length}` : ''}
                </RailLabel>
                {committee.length === 0 ? (
                    <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic', padding: '8px 0' }}>No contacts linked yet.</div>
                ) : (
                    <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                        {shownCommittee.map((c, i) => (
                            <div key={c.key} style={{ display: 'flex', gap: 10, padding: '9px 12px', alignItems: 'center', borderTop: i === 0 ? 'none' : `1px solid ${T.border}` }}>
                                <Avatar name={c.name || '?'} size={30}/>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                        <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{c.name || UNLISTED_CONTACT}</span>
                                        <EngDot level={engLevel(c.engagement.lastTouch)} size={7}/>
                                    </div>
                                    {c.title && <div style={{ fontSize: 11, color: T.inkMid, marginTop: 1, fontFamily: T.sans }}>{c.title}</div>}
                                </div>
                                {c.engagement.lastTouch && (
                                    <div style={{ fontSize: 10, color: T.inkMuted, flexShrink: 0, fontFamily: T.sans }}>
                                        {fmtDateShort(c.engagement.lastTouch)}
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
                {committee.length > 0 && (
                    <button type="button" onClick={onOpenContacts}
                        style={{ background: 'none', border: 'none', padding: '6px 0 0', textAlign: 'left', fontSize: 11, color: T.inkMuted, cursor: 'pointer', fontFamily: T.sans, textDecoration: 'underline', textDecorationColor: T.border }}>
                        Engagement details →
                    </button>
                )}
            </div>

            {/* ── Activity timeline ───────────────────────────── */}
            <div>
                <RailLabel action="Log" onAction={onOpenActivity}>
                    Activity{recentActs.length > 0 ? ` · ${oppActivities.length}` : ''}
                </RailLabel>
                {recentActs.length === 0 ? (
                    <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic', padding: '8px 0' }}>No activities yet.</div>
                ) : (
                    <div style={{ borderLeft: `1px solid ${T.border}`, paddingLeft: 14, position: 'relative' }}>
                        {recentActs.map((a, i) => (
                            <div key={a.id} onClick={() => setViewingActivity(a)} title="Open" style={{ position: 'relative', paddingBottom: i < recentActs.length - 1 ? 14 : 0, cursor: 'pointer' }}>
                                <div style={{ position: 'absolute', left: -19, top: 3, width: 10, height: 10, borderRadius: '50%',
                                    background: T.surface, border: `1.5px solid ${T.goldInk}`,
                                    display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Icon name={actIconMap[a.type] || 'doc'} size={6} color={T.goldInk} sw={2.5}/>
                                </div>
                                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                                    <div style={{ fontSize: 12, fontWeight: 600, color: T.ink, lineHeight: 1.3, fontFamily: T.sans }}>{a.type}</div>
                                    <div style={{ fontSize: 10.5, color: T.inkMuted, flexShrink: 0, marginLeft: 8, fontFamily: T.sans }}>{fmtDateShort(a.date)}</div>
                                </div>
                                {a.notes && (
                                    <div style={{ fontSize: 11, color: T.inkMid, marginTop: 3, lineHeight: 1.45, fontFamily: T.serif, fontStyle: 'italic' }}>"{a.notes.slice(0, 80)}{a.notes.length > 80 ? '…' : ''}"</div>
                                )}
                            </div>
                        ))}
                    </div>
                )}
                {oppActivities.length > 5 && (
                    <button type="button" onClick={onOpenHistory}
                        style={{ background: 'none', border: 'none', padding: '8px 0 0', textAlign: 'left', fontSize: 11, color: T.inkMuted, cursor: 'pointer', fontFamily: T.sans, textDecoration: 'underline', textDecorationColor: T.border }}>
                        See all {oppActivities.length} →
                    </button>
                )}
            </div>

        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  Main export
// ─────────────────────────────────────────────────────────────
export default function OpportunityModal({
    opportunity, accounts, contacts, settings, pipelines, activePipelineId,
    currentUser, currentUserId, activities, tasks, onSaveActivity, onDeleteActivity,
    onSaveComment, onEditComment, onDeleteComment,
    onClose, onSave,
    onAddRep, lastCreatedRepId, onLastCreatedRepUsed,
    errorMessage, onDismissError, saving, onNewContact, madeContact, onMadeContactTaken, seed, onSeedTaken }) {
    const { openMeetingPrep } = useApp();   // the header's Prep (state §0.187)
    const { escapeBlocked } = useApp();     // the Escape order (state §0.252)
    const { askWonReason } = useApp();      // why a deal was won, asked before the move is sent (state §0.386)
    const askingWon = useRef(false);        // the ask is open: no press of the window saves, and the window holds its close
    const [askingWonShown, setAskingWonShown] = useState(false);   // ... and is inert while it asks (the review, §0.386)
    // Who may be given the deal (state §0.366; Q16 A "Pipeline's rule + you"): counted over the deals the role sees, every
    // pipeline (visibleAllPipelines), in this org; a Sales Rep herself alone (Q13 A).
    const { myIdHere, activeOrgId, canSeeAll: seesAll, visibleAllPipelines, loads: ownerLoads } = useApp();
    // While the team was not read (§0.368, F-10): the Sales Rep held, the load's words beside it and as the held owner.
    const teamUnread = unreadWords(ownerLoads, ['users']);
    const [addedRepIds, setAddedRepIds] = useState([]);   // the members '+ New Rep' made here, offered by the same rule
    const ownerOpts = ownerOptionsOf(settings?.users, visibleAllPipelines, { me: myIdHere, orgId: activeOrgId, wholeOrg: seesAll, also: addedRepIds });
    const offered = (id) => !!id && ownerOpts.some((o) => o.value === id);
    const stages = orgStages(settings);   // the org's stages (state §0.299): an entry with no name closed every window here

    const allPipelines = (pipelines && pipelines.length > 0) ? pipelines : [{ id: 'default', name: 'New Business', color: T.info }];

    // ── Form state ──────────────────────────────────────────
    const [formData, setFormData] = useState(() => {
        // A new deal opens on its starting values when it has them (state §0.253 — a lead's convert: name, account, rep,
        // revenue and the lead it came from). They were set 50 ms after the window opened, as the deal it edited, and
        // the form, taken as it mounts, never had them: a convert opened blank.
        const seeded = !opportunity && seed ? {
            opportunityName: seed.opportunityName || '', account: seed.account || '', salesRep: seed.salesRep || '',
            arr: seed.arr || 0, fromLeadId: seed.fromLeadId || null,
        } : {};
        const base = opportunity || {
            opportunityName: '', account: '', site: '', salesRep: '',
            painPoints: '', contacts: '', stage: firstStageOf(settings),
            probability: null, forecastCategory: null, arr: 0, implementationCost: 0,
            forecastedCloseDate: [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-'),
            products: '', unionized: 'No', notes: '', nextSteps: '',
            pipelineId: activePipelineId || 'default',
            // A new deal's id is given here, once per window (state §0.261, the unknown-save rule's Part 6): a second Save
            // after an answer that proved nothing sends the same deal, never a second.
            id: 'id_' + crypto.randomUUID(),
            ...seeded,
        };
        return {
            ...base,
            opportunityName: base.opportunityName ?? '',
            account:         base.account ?? '',
            accountId:       base.accountId ?? '',
            site:            base.site ?? '',
            salesRep:        base.salesRep ?? '',
            painPoints:      base.painPoints ?? '',
            contacts:        base.contacts ?? '',
            stage:           base.stage ?? firstStageOf(settings),
            notes:           base.notes ?? '',
            nextSteps:       base.nextSteps ?? '',
            products:        base.products ?? '',
            unionized:       base.unionized ?? 'No',
            // A deal stored with no close date opens with the field empty (state §0.239 — the review; Jeff: "Open with the date
            // empty"): the field is required, so its first save asks for a date and whatever is picked — today too — is
            // the move recorded. A new deal (a lead's convert has no id) still opens on today.
            forecastedCloseDate: base.forecastedCloseDate ?? (opportunity?.id ? '' : [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-')),
            pipelineId:      base.pipelineId ?? activePipelineId ?? 'default',
            wonReason:       base.wonReason ?? '',
            lostCategory:    base.lostCategory ?? '',
            lostReason:      base.lostReason ?? '',
            arr:             parseFloat(base.arr) || 0,
            implementationCost: parseFloat(base.implementationCost) || 0,
            productRevenues: (base.productRevenues && typeof base.productRevenues === 'object') ? base.productRevenues : {},
        };
    });


    // The form as it opened, taken once (state §0.372; Jeff, Q9: "Send only what changed"): an edit's Save leaves out every field
    // that holds it still. A field a save sent goes again when that save's answer proved nothing — it may have landed, and the
    // field since put back to what it opened with.
    const openedForm = useRef(formData).current;
    const wentOut = useRef(new Set());
    const [contactSearch, setContactSearch]             = useState('');
    const [showContactSuggestions, setShowContactSuggestions] = useState(false);
    const [accountSearch, setAccountSearch]             = useState(opportunity?.account || (!opportunity && seed?.account) || '');
    // What the Account field opened with, taken once (state §0.198): a Save with the field
    // as it opened keeps the deal's link exactly as stored (D1) — never worked out again
    // from the live row, which a note posted from the window replaces.
    const accountSeed = useRef(dealAccountSeed(opportunity)).current;
    // The Site Name and the people the window opened with, taken once with it: an edit's Save
    // leaves out each link nobody touched — the Account (and its Site Name when that is as it
    // opened too) and the Contacts — so the deal's links stand as stored, whatever this
    // window's lists say of them (the pre-ship round; utils/leaveOut.js).
    const linksSeed = useRef({ site: opportunity?.site ?? '', contactIds: [...(opportunity?.contactIds || [])], contacts: opportunity?.contacts ?? '' }).current;
    // The close date the window opened with, taken once (state §0.239; Jeff's Q2): an edit's Save leaves it out when
    // it is as it opened — a date nobody touched is never written back over one moved elsewhere since, and an undated
    // deal (which opens on today) stays undated until someone picks a date.
    const closeSeed = useRef(formData.forecastedCloseDate ?? '').current;
    // An edit sends the stage, and the probability, only once each was pressed or typed here (state §0.300) — back again too, as
    // the pipeline: a newer one stands, and a move that names no probability takes the server's, from the deal as stored.
    const stageTouched = useRef(false), probTouched = useRef(false);
    // The forecast category likewise (state §0.301): a rule may have set it since.
    const categoryTouched = useRef(false);
    // Once a save that named the stage went out, the next names the probability too: its answer may have been lost, and the deal
    // moved by it.
    const stageWentOut = useRef(false);
    const pipelinePicked = useRef(false);   // an edit sends it only when one is picked here (state §0.297) — the first again too: an answer that proved nothing may have moved it
    const [siteSearch, setSiteSearch]                   = useState(opportunity?.site || '');
    // The Site Name the Account field emptied while its text stopped reading as the account
    // held — put back when the text reads as that account again, dropped by a pick or a Site Name
    // typed (state §0.198; utils/dealAccount.js siteAsAccountTyped).
    const keptSiteRef = useRef(null);
    const [showSiteSuggestions, setShowSiteSuggestions] = useState(false);
    // The Sales Rep picked, by id (state §0.366): an edit opens on the deal's owner (a name no member holds held as itself);
    // a new deal on the seed's member when offered (a lead's Convert, CRITIQUE A8), else a Sales Rep herself, else none —
    // an Admin or a Manager chooses (required, as before). `openedOwner`: what the save names as the owner it opened on —
    // a stale refusal adopts who has it now (Q1 "Keep edits, name owner"), so a second Save gives the deal to the pick.
    const openedOwner = useRef(opportunity?.id ? openedOwnerOf(opportunity, 'opportunity') : null);
    const [ownerPick, setOwnerPick] = useState(() => {
        if (opportunity?.id) return openedOwnerOf(opportunity, 'opportunity');
        const start = (!opportunity && seed?.ownerId) || ownerIdOf(opportunity);
        if (offered(start)) return start;
        return !seesAll && offered(myIdHere) ? myIdHere : '';
    });
    // Why a new deal's Sales Rep opened empty (a Convert of a lead whose owner cannot be given deals here, A8; a slice's rep
    // the window does not offer, said once the team was read — §0.368, F-2); kept until a pick.
    const [ownerNote, setOwnerNote] = useState(() => (opportunity?.id ? null
        : seed?.ownerNote || (teamUnread ? null : sliceSeedNoteOf('deal', seed, ownerOpts, { users: settings?.users }))));
    const [selectedContacts, setSelectedContacts]       = useState(() => listedContacts(opportunity?.contacts).map((t) => t.raw));
    const [selectedContactIds, setSelectedContactIds]   = useState(opportunity?.contactIds || []);
    const [validationErrors, setValidationErrors]       = useState({});
    // The form's people (state §0.192): its ids and its names read together, so a chip is a
    // person and its × removes that person whole — it removed the name and the id at one
    // index, and the two lists can be out of step.
    const formCommittee = dealCommittee({ contactIds: selectedContactIds, contacts: selectedContacts.join(', ') }, contacts, []);
    const formOnDeal = onDealOf(formCommittee, contacts);


    // Rail drawer state — which detail panel is open
    // null = show rail, 'history' | 'contacts' | 'ai-score' | 'quotes' = show full-width tab
    const [detailTab, setDetailTab] = useState(null);

    // The deal's AI score (state §0.188): the one it was opened with, or the one the AI
    // Score tab has just asked for — the right rail and the tab read this one.
    const [scoredNow, setScoredNow] = useState(null);   // { id, score }
    const aiScore = (scoredNow && scoredNow.id === opportunity?.id) ? scoredNow.score : (opportunity?.aiScore || null);
    const aiOn = !!settings?.aiScoringEnabled;
    // "Available to" (state §0.238 — Q3 "Asking Claude only"): a role it leaves out is offered no Score or
    // Refresh; the score the deal keeps, and its full analysis, still show.
    const { userRole: aiRole } = useApp();
    const aiAsk = aiOn && mayUseAi(aiRole, settings?.aiSettings);

    const activityDraft = useActivityDraft();   // the History tab's, kept while another tab is open (state §0.372)

    // Comment thread state (fully preserved)
    const [commentDraft, setCommentDraft]               = useState('');
    const [editingCommentId, setEditingCommentId]       = useState(null);
    const [editingCommentText, setEditingCommentText]   = useState('');
    const [noteState, setNoteState]                     = useState({ saving: false, error: null });   // state §0.177
    // A post whose answer proved nothing may have made the note (state §0.261): its id is the server's, so Post is held —
    // the window says to reload — never a second note.
    const [notePostHeld, setNotePostHeld]               = useState(false);
    const [mentionQuery, setMentionQuery]               = useState(null);
    const [mentionAnchorPos, setMentionAnchorPos]       = useState(0);
    const commentTextareaRef = useRef(null);
    // The starting values are taken as the window opens, and cleared, so the next new deal opens blank (state §0.253) —
    // and cleared, too, whenever a seed is set while the window is open (a Convert pressed again by its key behind the
    // window): the form is taken already, and a seed left would open the next blank new deal on that lead.
    useEffect(() => { if (seed && onSeedTaken) onSeedTaken(); }, [seed]);   // eslint-disable-line react-hooks/exhaustive-deps

    // What the window holds that a member typed, as one reading (state §0.252; OPEN_ITEMS §4.1): the form, the
    // Account, Site Name and Sales Rep fields' text, the contacts picked, and a team note being written or edited.
    // Typed work is measured against what the window opened with — taken the render it opens, as a tab's layer's is
    // (guide §18b116 rule 3) — never the `opportunity` prop, which a note posted from the window replaces.
    // A note's Edit opened and left as it opened is no typed work — measured against the text it opened with, never the
    // note as it stands now, which another member's edit or delete changes (the review, 16 Nov).
    const editBaseRef = useRef('');
    const editedNote = () => {
        if (!editingCommentId) return '';
        // A note gone since (another member's delete) is no longer drawn: nothing typed in it can be seen or kept.
        if (!(opportunity?.comments || []).some((c) => c.id === editingCommentId)) return '';
        return editingCommentText === editBaseRef.current ? '' : editingCommentText;
    };
    const typedNow = () => JSON.stringify([formData, accountSearch, siteSearch, ownerPick, selectedContacts, selectedContactIds, commentDraft, editedNote()]);
    const openedWith = useRef(null);
    if (openedWith.current === null) openedWith.current = typedNow();

    const comments = (opportunity?.comments || []).slice().sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    const teamMembers = (settings?.users || []).map(u => u.name).filter(Boolean).sort();
    // The owner the deal holds that the choices leave out — a deactivated member, a former one, a name no member holds — is
    // drawn as itself, disabled (§0.320); a save that leaves it keeps it (state §0.365's review, §0.366).
    const heldOwner = opportunity?.id ? heldOwnerOption(opportunity, 'opportunity', ownerOpts, settings?.users, { unread: teamUnread }) : null;

    // The member '+ New Rep' made, picked by id once (state §0.193, §0.366) — only while they may be given a deal: an
    // invitation not yet joined is said, never shown picked (the select would draw its first member).
    useEffect(() => {
        if (!lastCreatedRepId) return;
        if (ownerOptionsOf(settings?.users, [], { me: myIdHere, orgId: activeOrgId, wholeOrg: seesAll, also: [lastCreatedRepId] }).some((o) => o.value === lastCreatedRepId)) {
            setAddedRepIds((prev) => (prev.includes(lastCreatedRepId) ? prev : [...prev, lastCreatedRepId]));
            setOwnerPick(lastCreatedRepId);
            setOwnerNote(null);
        } else {
            setOwnerNote('The new member cannot be given deals until they have joined — choose the Sales Rep.');
        }
        if (onLastCreatedRepUsed) onLastCreatedRepUsed();
    }, [lastCreatedRepId]);   // eslint-disable-line react-hooks/exhaustive-deps

    // ── Fiscal quarter helper ────────────────────────────────
    // quarters.js, as every screen (state §0.203): this copy named a January company's
    // year one ahead (every month is >= 1) and read the date as UTC.
    const calculateCloseQuarter = (dateString) => {
        const qk = quarterOf(dateString, fiscalStartOf(settings?.fiscalYearStart));
        return qk ? `FY${qk.fiscalYear} Q${qk.q}` : '';
    };
    const closeQuarter = calculateCloseQuarter(formData.forecastedCloseDate);

    // ── The chosen account's sites ───────────────────────────
    // By its id, never its name (state §0.198): by name it took the first account of the
    // name, and of UKG's twins could list the other one's sites. Only accounts whose tier
    // is 'site', nothing merged away (D15, D12) — utils/dealAccount.js sitesOf.
    const getSitesForAccount = (accountId) => sitesOf(accounts, accountId);

    // ── Field change handler (fully preserved) ───────────────
    const handleChange = (field, value) => {
        if (validationErrors[field]) setValidationErrors(prev => { const n = {...prev}; delete n[field]; return n; });
        if (field === 'probability') probTouched.current = true;
        if (field === 'forecastCategory') categoryTouched.current = true;
        if (field === 'stage') {
            stageTouched.current = true;
            setFormData({ ...formData, [field]: value, probability: pressedProbability(opportunity, formData, probTouched.current || stageWentOut.current, value, settings?.funnelStages) });   // the server's rule for a board move (state §0.300)
        } else {
            setFormData({ ...formData, [field]: value });
        }
    };

    // A person put on the deal: one the search found, or the contact '+ New Contact' made (state §0.372).
    const addPerson = (contact) => {
        const display = `${personName(contact) || NO_NAME}${personName(contact) && contact.title ? ` (${contact.title})` : ''}`;   // one entry for each id
        const newContacts = [...selectedContacts, display];
        const newIds = [...selectedContactIds, contact.id];
        setSelectedContacts(newContacts);
        setSelectedContactIds(newIds);
        handleChange('contacts', newContacts.join(', '));
    };
    // '+ New Contact' opens the contact rail over this window; the contact as stored comes back here once, for this deal alone.
    useEffect(() => {
        if (!madeContact) return;
        if (madeContact.forDeal === formData.id && !selectedContactIds.includes(madeContact.contact.id)) addPerson(madeContact.contact);
        if (onMadeContactTaken) onMadeContactTaken();
    }, [madeContact]);   // eslint-disable-line react-hooks/exhaustive-deps

    // ── Deal outcome (Closed Won / Closed Lost) ──────────────
    // Closing is an outcome, not a journey step: the ribbon shows only open
    // stages, and these handlers drive the Won/Lost buttons + Reopen band.
    // The Closed Lost save path (LostReasonModal) is intercepted downstream
    // in useOpportunities.handleSave — unchanged.
    const isClosed = formData.stage === 'Closed Won' || formData.stage === 'Closed Lost';
    const prevOpenStageRef = useRef(null);
    const prevProbRef = useRef(null);   // its probability then (state §0.300)

    const setOutcome = (stageName) => {
        if (!isClosed) { prevOpenStageRef.current = formData.stage || null; prevProbRef.current = formData.probability; }
        stageTouched.current = true;
        // Outcomes force their probability: Won = 100, Lost = 0 (stage default wins if configured)
        setFormData({ ...formData, stage: stageName, probability: pressedProbability(opportunity, formData, probTouched.current || stageWentOut.current, stageName, settings?.funnelStages) });
    };

    const reopenDeal = () => {
        const target = reopenStage(stages, { left: prevOpenStageRef.current, held: opportunity?.stage, history: opportunity?.stageHistory });   // one the org has (state §0.299)
        stageTouched.current = true;
        // Reopened where it was closed from in this window: as it was then, a rep's own with it (state §0.300).
        const back = target === prevOpenStageRef.current ? prevProbRef.current : undefined;
        setFormData({ ...formData, stage: target, probability: back !== undefined ? back ?? null : pressedProbability(opportunity, formData, probTouched.current || stageWentOut.current, target, settings?.funnelStages) });
    };

    // ── Submit handler (fully preserved) ─────────────────────
    // The deal's save — the form's, and every detail tab's (state §0.188): the History and
    // AI Score tabs' Save submitted #opp-form, which a detail tab unmounts, so it did
    // nothing. A field missing opens the form, where its error shows.
    const saveDeal = () => {
        // A second press while the save is out sends nothing (state §0.252): the detail tabs' Saves are not disabled
        // mid-save, and a new deal's second POST was a second deal.
        if (saving) return;
        // Nor any while the Closed Won reason is asked (state §0.386): its answer sends the save the window asked about.
        if (askingWon.current) return;
        // Nor while a note, an activity or a documents batch is out (state §0.252): the deal's landed save closes the
        // window, and their answers — said in it — went nowhere.
        if (noteState.saving || activitiesOut > 0 || docsOut > 0) return;
        // Nor over an activity typed in the History tab (state §0.372): the landed save closes the window, and it went with it.
        if (activityDraft.typed) {
            setDetailTab('history');
            activityDraft.setLogState({ saving: false, error: 'This activity is not saved yet — save it or cancel it, then save the deal.' });
            return;
        }
        const errors = {};
        if (!formData.opportunityName || !formData.opportunityName.trim()) errors.opportunityName = 'Opportunity name is required';
        // The account is the record picked, never the first of its name (state §0.198;
        // Jeff, 11 Oct: "One match saves, two refuse"). utils/dealAccount.js decides, through
        // pickLink.js resolveLink: the field as it opened keeps the deal's link exactly as
        // stored; a row picked is kept while the field still reads as it, so an old pick
        // under new text never saves silently; a name typed in full is the one account — or
        // site, its row picked (D5) — the list holds by that name; two, none, or a site of an
        // account the user can't open (D11) are refused, and the field says why.
        const typedAccount = (accountSearch || '').trim();
        // A deal linked by id whose stored account text is empty is saved with the link as it stands (state §0.372): an untouched
        // Save was refused as having no account.
        const linkedAsOpened = !!accountSeed.id && formData.accountId === accountSeed.id;
        const resolvedAccount = typedAccount || linkedAsOpened
            ? resolveDealAccount({ text: accountSearch, heldId: formData.accountId, seed: accountSeed, accounts })
            : null;
        if (!resolvedAccount) errors.account = 'Account name is required';
        else if (resolvedAccount.error) errors.account = resolvedAccount.error;
        else if (resolvedAccount.how === 'typed') {
            // A name typed in full is its row picked: the fields show what is saved.
            setAccountSearch(resolvedAccount.name);
            if (resolvedAccount.site != null) setSiteSearch(resolvedAccount.site);
            setFormData(prev => ({ ...prev, account: resolvedAccount.name, accountId: resolvedAccount.id, ...(resolvedAccount.site != null ? { site: resolvedAccount.site } : {}) }));
        }
        if (!ownerPick) errors.salesRep = 'Sales rep is required';
        if (!formData.forecastedCloseDate) errors.forecastedCloseDate = 'Close date is required';
        if (formData.arr === '' || formData.arr === null || formData.arr === undefined || parseFloat(formData.arr) < 0)
            errors.arr = 'Revenue is required';
        // A probability typed here is a whole number from 0 to 100, or none — said, never cut to one (state §0.372); one the deal
        // holds is never asked.
        const asked = probabilityOf(formData.probability);
        if (probTouched.current && asked.refused) errors.probability = asked.refused;
        if (Object.keys(errors).length > 0) {
            setValidationErrors(errors);
            setDetailTab(null);
            setTimeout(() => { const el = document.querySelector('.opp-field-error'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 50);
            return;
        }
        setValidationErrors({});
        // A move to Closed Won asks why first (state §0.386; Jeff, 21 Dec: "Yes, ask for a reason", "Cancel puts it back"):
        // nothing is sent until the dialog answers — its Cancel sends nothing and the window stays with every edit; Skip sends
        // the move with no reason; a reason picked goes in the same request as the move, the SPIFF claim offered after it lands.
        if (askWonReason && movesIntoWon({ opened: opportunity, stage: formData.stage, pressed: stageTouched.current })) {
            askingWon.current = true;
            setAskingWonShown(true);
            const askedIn = requestOrg();   // an answer after an org switch sends nothing (state §0.175)
            askWonReason(formData.opportunityName || resolvedAccount.name).then((reason) => {
                askingWon.current = false;
                setAskingWonShown(false);
                if (!stillOrg(askedIn)) return;
                if (reason !== null) sendDeal(resolvedAccount, reason);   // '' is Skip
            });
            return;
        }
        sendDeal(resolvedAccount);
    };
    // The deal as saved: what changed, and `wonReason` — the reason the Closed Won dialog was answered with, '' for its Skip,
    // undefined where it asked nothing.
    const sendDeal = (resolvedAccount, wonReason) => {
        const accountKept = !!opportunity?.id && resolvedAccount.how === 'untouched';
        const left = !opportunity?.id ? [] : [
            ...untouchedFields(openedForm, formData),
            ...(accountKept ? ['account', 'accountId'] : []),
            ...(accountKept && (formData.site ?? '') === linksSeed.site ? ['site'] : []),
            ...(sameList(selectedContactIds, linksSeed.contactIds) && (formData.contacts ?? '') === linksSeed.contacts ? ['contactIds', 'contacts'] : []),
            ...((formData.forecastedCloseDate ?? '') === closeSeed ? ['forecastedCloseDate', 'closeQuarter'] : []),
        ].filter((k) => !wentOut.current.has(k));
        if (opportunity?.id) left.push(
            ...(pipelinePicked.current ? [] : ['pipelineId']),
            ...(stageTouched.current ? [] : ['stage']),
            ...(probTouched.current || stageWentOut.current ? [] : ['probability']),
            ...(categoryTouched.current ? [] : ['forecastCategory']),
        );
        if (stageTouched.current) stageWentOut.current = true;
        // The owner by id (state §0.366): left out untouched; a pick sends the member's id and the owner it opened on; a create
        // its pick, the name blank (CRITIQUE A3).
        const own = ownerSaveOf({ picked: ownerPick, opened: openedOwner.current, create: !opportunity?.id, entity: 'opportunity', again: wentOut.current.has('ownerId') });
        left.push(...own.leave);
        // A reason the dialog was answered with is sent, never left out as untouched; its Skip sends none — never a blank over
        // one an earlier press of unknown end may have stored (state §0.386).
        if (wonReason) left.splice(0, left.length, ...left.filter((k) => k !== 'wonReason'));
        else if (wonReason === '') left.push('wonReason');
        const answered = onSave(leaveOut({ ...formData, account: resolvedAccount.name, accountId: resolvedAccount.id, ...(resolvedAccount.site != null ? { site: resolvedAccount.site } : {}), arr: parseFloat(formData.arr) || 0, ...own.set, probability: opportunity?.id && !stageTouched.current ? formData.probability ?? null : countedProbability(formData, settings?.funnelStages), closeQuarter, contactIds: selectedContactIds, ...(wonReason ? { wonReason } : {}) }, left));
        // A stale refusal names who has the deal now (Q1): the window stays open with every edit and the pick, its words
        // kept until closed, and the owner it opened on is now theirs — a second Save gives the deal to the pick.
        const sent = [...Object.keys(formData), 'ownerId'].filter((k) => !left.includes(k));
        Promise.resolve(answered).then((x) => {
            if (x && x.current) openedOwner.current = adoptedOwnerOf(x.current);
            if (x && x.unproven) sent.forEach((k) => wentOut.current.add(k));
        });
    };
    const handleSubmit = (e) => { e.preventDefault(); saveDeal(); };

    // ── @mention helpers ─────────────────────────────────────
    // A note's mentions are the server's since §0.236 (src/utils/dealNotes.js mentionsIn, the same rule).
    const renderCommentText = (text) => {
        if (!text) return null;
        return text.split(/(@[\w][\w\s]*)/g).map((part, i) => {
            if (part.startsWith('@')) {
                const name = part.slice(1).trim();
                return teamMembers.includes(name)
                    ? <span key={i} style={{ background: 'rgba(58,90,122,0.15)', color: T.info, borderRadius: T.r, padding: '0.0625rem 0.375rem', fontWeight: '700', fontSize: '0.8125rem' }}>{part}</span>
                    : <span key={i}>{part}</span>;
            }
            return <span key={i}>{part}</span>;
        });
    };
    const handleCommentDraftChange = (e) => {
        const val = e.target.value;
        const cursor = e.target.selectionStart;
        setCommentDraft(val);
        const textBeforeCursor = val.slice(0, cursor);
        const atMatch = textBeforeCursor.match(/@([\w\s]*)$/);
        if (atMatch) { setMentionQuery(atMatch[1]); setMentionAnchorPos(textBeforeCursor.lastIndexOf('@')); }
        else setMentionQuery(null);
    };
    const insertMention = (name) => {
        const before = commentDraft.slice(0, mentionAnchorPos);
        const after = commentDraft.slice(mentionAnchorPos).replace(/@[\w\s]*/, '');
        setCommentDraft(before + '@' + name + ' ' + after);
        setMentionQuery(null);
        if (commentTextareaRef.current) commentTextareaRef.current.focus();
    };
    // A mention matches the start of a name, as before (OPEN_ITEMS §4.8 holds the every-word
    // alternative, Jeff's to decide); six drawn, the rest announced (state §0.194).
    const { shown: filteredMentions, more: moreMentions } = capMatches(mentionQuery !== null ? teamMembers.filter(m => m.toLowerCase().startsWith(mentionQuery.toLowerCase())) : [], 6);

    // The Site Name's offers, worked out here so its keys and Escape know whether the list is drawn.
    const available = getSitesForAccount(heldAccountId(accountSearch, formData));
    const { shown: siteOffers, more: moreSites } = showSiteSuggestions ? matchSearch(available, siteSearch, { text: s => s.name }) : { shown: [], more: 0 };

    // ── Activity data for this opp ────────────────────────────
    const oppActivities = opportunity
        ? (activities || []).filter(a => a.opportunityId === opportunity.id).sort((a, b) => new Date(b.date + 'T12:00:00') - new Date(a.date + 'T12:00:00'))
        : [];
    const oppTasks = opportunity ? (tasks || []).filter(t => t.opportunityId === opportunity.id) : [];

    const activityTypeIcon = { Call: '📞', Email: '✉️', Meeting: '🤝', Demo: '🖥️', 'Proposal Sent': '📄', 'Follow-up': '🔄', Other: '📝' };

    // ── Drag + resize (unchanged) ─────────────────────────────
    const { dragHandleProps, dragOffsetStyle, overlayStyle, clickCatcherStyle, clickCatcherProps, containerRef, onTop } = useDraggable();
    // An Escape is theirs only while this window is on top and no refused save is said over it. A detail tab draws no form:
    // its lists shut with it, by whichever press the tab opened.
    useEffect(() => { setShowSiteSuggestions(false); setShowContactSuggestions(false); }, [detailTab]);
    const listsTop = () => onTop() && !errorMessage;
    const siteKeys = useListKeys({ open: siteOffers.length > 0, query: siteSearch, onOpen: () => setShowSiteSuggestions(true), onClose: () => setShowSiteSuggestions(false), host: 'draggable', onTop: listsTop });
    const contactKeys = useListKeys({ open: showContactSuggestions, query: contactSearch, onOpen: () => setShowContactSuggestions(!!searchKey(contactSearch)), onClose: () => setShowContactSuggestions(false), host: 'draggable', onTop: listsTop });
    const { size, getResizeHandleProps } = useResizable(1100, 780, 760, 540);   // never wider or taller than the screen (§0.372)
    const narrow = size.w < 900;

    // ── Closing (state §0.252; OPEN_ITEMS §4.1; Jeff, 16 Nov: "Deal + lead") ──
    // One close for the ×, the Cancels (the form's and each detail tab's), a move to the deal's quotes and Escape:
    // nothing while the save is out (guide §18b80 rule 4); with typed work, "Discard changes?"; else the window's
    // own close. A new deal with its name, account and rep filled closed at once on Cancel, and Escape closed the
    // window — App's handler, which never read the save — while its save was out.
    // The History tab's activities being logged, counted by the window — the tab may close before an answer lands.
    const [activitiesOut, setActivitiesOut] = useState(0);
    // A documents batch sending from the Documents tab (RecordDocuments' onBusy), counted the same way.
    const [docsOut, setDocsOut] = useState(0);
    const onDocsBusy = React.useCallback((b) => setDocsOut((n) => n + (b ? 1 : -1)), []);
    // The header's tabs stay put while a History log or a documents batch is out: their answers are said in the tab.
    const pickTab = (t) => { if (activitiesOut > 0 || docsOut > 0) return; setDetailTab(t); };
    const saveActivityHeld = React.useCallback(async (data) => {
        setActivitiesOut((n) => n + 1);
        try { return await onSaveActivity(data); } finally { setActivitiesOut((n) => n - 1); }
    }, [onSaveActivity]);
    const closeDeal = useCloseRequest({
        onClose,
        dirty: () => typedNow() !== openedWith.current || activityDraft.typed,
        // The deal's save, a team note being posted or edited, the History tab's activity being logged: each is a save
        // the window shows the answer to.
        busy: () => saving || noteState.saving || activitiesOut > 0 || docsOut > 0 || askingWon.current,
    });
    // The window's Escape: on document, after the form's own (the @mention list marks the one it takes), while no
    // layer above the windows is open and no window is drawn over this one — "+ New Rep"'s user window, which one
    // Escape left open as it closed this one (guide §18b80 rule 5).
    const escapeHeld = escapeBlocked('draggable');
    useEffect(() => {
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || escapeHeld) return;
            if (!onTop()) return;   // the window drawn over this one takes it
            e.preventDefault();
            // A refused save showing over the window: Escape dismisses it, not the window and its form (state §0.193).
            if (errorMessage) { onDismissError(); return; }
            closeDeal();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [escapeHeld, errorMessage, onDismissError, onTop, closeDeal]);

    // ── Deal age metadata ─────────────────────────────────────
    const dealAgeInfo = opportunity ? (() => {
        const today = new Date();
        const dealAge = opportunity.createdDate ? daysSince(opportunity.createdDate, today) : null;
        const timeInStage = opportunity.stageChangedDate ? daysSince(opportunity.stageChangedDate, today) : null;
        return { dealAge, timeInStage };
    })() : null;

    // Whether to show the split layout or single column (below min-width)
    const showSplit = size.w >= 760 && !detailTab;

    // ── Inline input styles ───────────────────────────────────
    const inputStyle = (err) => ({
        width: '100%', padding: '7px 10px',
        border: `1px solid ${err ? T.danger : T.border}`,
        borderRadius: T.r, fontSize: 13, fontFamily: T.sans,
        background: err ? 'rgba(156,58,46,0.04)' : T.surface,
        color: T.ink, boxSizing: 'border-box', outline: 'none',
    });
    const fieldLabelStyle = { ...ey(), display: 'block', marginBottom: 4 };

    const suggestionDropStyle = {
        position: 'absolute', top: '100%', left: 0, right: 0,
        background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
        marginTop: 3, maxHeight: 200, overflowY: 'auto', zIndex: 1000,
        boxShadow: '0 4px 12px rgba(42,38,34,0.12)',
    };
    const suggestionItemStyle = (hovered) => ({
        padding: '8px 10px', cursor: 'pointer', fontSize: 13, fontFamily: T.sans,
        background: hovered ? T.surface2 : 'transparent',
        borderBottom: `1px solid ${T.border}`, color: T.ink,
    });

    // ─────────────────────────────────────────────────────────
    //  RENDER
    // ─────────────────────────────────────────────────────────
    // Team notes are saved as they are posted, edited or deleted (state §0.177) —
    // they set the deal on screen only. A failure keeps the draft, or the edit, and
    // says why; the delete asks first (ModalLayer), and a cancel answers nothing.
    // The text alone goes (state §0.236): the server writes the author, the time, the id and the mentions.
    const postNote = async () => {
        const text = commentDraft.trim();
        if (!text || noteState.saving || notePostHeld || !onSaveComment) return;
        setNoteState({ saving: true, error: null });
        const r = await onSaveComment(opportunity.id, text);
        if (r?.unknown) setNotePostHeld(true);
        if (!r?.ok) { setNoteState({ saving: false, error: r?.error || 'The note was not saved.' }); return; }
        setNoteState({ saving: false, error: null });
        setCommentDraft(''); setMentionQuery(null);
    };
    const saveNoteEdit = async (commentId) => {
        const text = editingCommentText.trim();
        if (!text || noteState.saving || !onEditComment) return;
        setNoteState({ saving: true, error: null });
        const r = await onEditComment(opportunity.id, commentId, text);
        if (!r?.ok) { setNoteState({ saving: false, error: r?.error || 'The note was not saved.' }); return; }
        setNoteState({ saving: false, error: null });
        setEditingCommentId(null);
    };
    // A delete asks first and is out only once confirmed (ModalLayer calls `sending` then): from there the window holds
    // as for a post (state §0.252) — a cancel never answers, so nothing is held for it.
    const deleteNote = async (commentId) => {
        if (!onDeleteComment || noteState.saving) return;
        let sent = false;
        const r = await onDeleteComment(opportunity.id, commentId, () => { sent = true; setNoteState({ saving: true, error: null }); });
        if (r && !r.ok) setNoteState({ saving: false, error: r.error || 'The note was not deleted.' });
        else if (sent) setNoteState({ saving: false, error: null });
    };

    return (
        <>
            <style>{`@keyframes opp-spin { to { transform: rotate(360deg); } }`}</style>

            {/* Three-div overlay pattern — UNCHANGED */}
            <div style={{ ...overlayStyle }} />
            <div {...clickCatcherProps} />

            {/* Modal container */}
            <div
                ref={containerRef}
                // Inert while the Closed Won reason is asked (state §0.386): no tap, key or field of the window reaches it, so
                // the save the answer sends is the window as shown.
                inert={askingWonShown ? '' : undefined}
                onClick={e => e.stopPropagation()}
                style={{
                    ...dragOffsetStyle,
                    width: size.w, height: size.h,
                    background: T.bg,
                    borderRadius: 6,
                    boxShadow: '0 24px 60px rgba(42,38,34,0.32), 0 4px 12px rgba(42,38,34,0.16)',
                    border: `1px solid ${T.borderStrong}`,
                    display: 'flex', flexDirection: 'column',
                    overflow: 'hidden', fontFamily: T.sans,
                }}
            >
            {/* A refused save, drawn by the WINDOW, over it (state §0.193). It was a fixed
                overlay at z 9999 beside a window at 10000 and up (useDraggable): on a
                desktop the message sat under the window it belonged to, and a refused
                deal save said nothing — the other half of the prod 9 Oct report. Fixed,
                so it covers and centres on the screen (the window can be wider than a
                phone, or dragged); a child of the window, so it draws above it. */}
            {errorMessage && (
                <div style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.45)' }}
                    onClick={e => e.stopPropagation()}>
                    <div style={{ background: T.surface, borderRadius: 8, boxShadow: '0 20px 60px rgba(0,0,0,0.25)', padding: '2rem', maxWidth: '420px', width: '90%', textAlign: 'center', fontFamily: T.sans }}>
                        <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: 'rgba(156,58,46,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem', fontSize: '1.5rem' }}>⚠️</div>
                        <h3 style={{ margin: '0 0 0.5rem', fontSize: '1.0625rem', fontWeight: '700', color: T.ink }}>Failed to Save Opportunity</h3>
                        <p style={{ margin: '0 0 1.5rem', fontSize: '0.875rem', color: T.inkMid, lineHeight: 1.6 }}>{errorMessage}</p>
                        <GhostBtn onClick={onDismissError}>OK</GhostBtn>
                    </div>
                </div>
            )}
                {/* ── Header bar ─────────────────────────────────── */}
                <div {...dragHandleProps} style={{
                    ...dragHandleProps.style,
                    background: T.surfaceInk,
                    padding: narrow ? '6px 20px 6px 12px' : '0 20px',   // 20 at the right: the × clears the corner that resizes
                    minHeight: 50, boxSizing: 'border-box',
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: narrow ? 'wrap' : 'nowrap', gap: narrow ? 8 : 0,
                    flexShrink: 0,
                    borderRadius: '6px 6px 0 0',
                }}>
                    {/* Left: deal name + pipeline */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 14, minWidth: narrow ? 90 : 0, flex: narrow ? '1 1 90px' : undefined }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, cursor: 'inherit', userSelect: 'none' }}>
                            <Icon name="grip" size={14} color="rgba(230,221,208,0.35)" sw={1.5}/>
                        </div>
                        <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: 14, fontWeight: 700, color: T.surfaceInkFg, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 400, cursor: 'inherit', userSelect: 'none' }}>
                                {opportunity ? (opportunity.opportunityName || opportunity.account || 'Edit Opportunity') : 'New Opportunity'}
                            </div>
                            {opportunity && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 1 }}>
                                    {opportunity.account && <span style={{ fontSize: 11, color: T.gold }}>{opportunity.account}</span>}
                                    {opportunity.stage && <StatusBadge status={opportunity.stage === 'Closed Won' ? 'Won' : opportunity.stage === 'Closed Lost' ? 'Lost' : 'Open'}/>}
                                </div>
                            )}
                        </div>
                    </div>
                    {/* Right: ID + detail tabs + close */}
                    <div style={{ display: narrow ? 'contents' : 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        {opportunity && !narrow && (
                            <span style={{ fontSize: 10, fontWeight: 600, color: 'rgba(245,241,235,0.35)', background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: T.r, padding: '2px 8px', fontFamily: 'monospace', letterSpacing: '0.03em' }}>
                                {opportunity.id}
                            </span>
                        )}
                        {/* Detail tab pills (only for existing opps) */}
                        {opportunity && (
                            // On a narrow screen a row of their own, wrapped, never a strip that scrolls: the window's touch rule stops a sideways swipe.
                            <div style={{ display: 'flex', gap: 2, ...(narrow ? { order: 1, flex: '1 0 100%', flexWrap: 'wrap' } : {}) }}>
                                {/* Opp — always visible, navigates back to main deal view */}
                                <button type="button" onClick={() => pickTab(null)}
                                    style={{ padding: '3px 10px', fontSize: 11, fontWeight: !detailTab ? 700 : 500, fontFamily: T.sans, flexShrink: 0, whiteSpace: 'nowrap',
                                        cursor: 'pointer', border: 'none',
                                        borderBottom: !detailTab ? `2px solid ${T.gold}` : '2px solid transparent',
                                        background: 'transparent',
                                        color: !detailTab ? T.gold : 'rgba(230,221,208,0.55)',
                                        transition: 'all 0.15s' }}>
                                    Opp
                                </button>
                                {[
                                    { id: 'history',   label: 'History'   },
                                    { id: 'contacts',  label: 'Contacts'  },
                                    ...(settings?.aiScoringEnabled && (aiAsk || aiScore) ? [{ id: 'ai-score', label: 'AI read' }] : []),
                                    { id: 'quotes',    label: 'Quotes'    },
                                    { id: 'documents', label: 'Documents' },
                                ].map(tab => (
                                    <button key={tab.id} type="button" onClick={() => pickTab(detailTab === tab.id ? null : tab.id)}
                                        style={{ padding: '3px 10px', fontSize: 11, fontWeight: detailTab === tab.id ? 700 : 500, fontFamily: T.sans, flexShrink: 0, whiteSpace: 'nowrap',
                                            cursor: 'pointer', border: 'none',
                                            borderBottom: detailTab === tab.id ? `2px solid ${T.gold}` : '2px solid transparent',
                                            background: 'transparent',
                                            color: detailTab === tab.id ? T.gold : 'rgba(230,221,208,0.55)',
                                            transition: 'all 0.15s' }}>
                                        {tab.label}
                                    </button>
                                ))}
                            </div>
                        )}
                        {/* Meeting prep on this deal (state §0.187) */}
                        {opportunity && openMeetingPrep && (
                            <button type="button" onClick={() => openMeetingPrep(`Meeting with ${opportunity.account || opportunity.opportunityName || 'the customer'}`, opportunity.id)}
                                title="Meeting prep for this deal"
                                style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: T.r, color: T.surfaceInkFg, cursor: 'pointer', height: 28, padding: '0 10px', fontSize: 11, fontWeight: 600, fontFamily: T.sans, display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0, marginLeft: 4, whiteSpace: 'nowrap' }}>
                                📋 Prep
                            </button>
                        )}
                        <button type="button" onClick={closeDeal}
                            style={{ background: 'rgba(255,255,255,0.08)', border: '1px solid rgba(255,255,255,0.12)', borderRadius: T.r, color: T.surfaceInkFg, cursor: 'pointer', width: 28, height: 28, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, marginLeft: 4 }}>
                            <Icon name="x" size={14} color={T.surfaceInkFg} sw={2}/>
                        </button>
                    </div>
                </div>

                {/* ── Body ───────────────────────────────────────── */}
                <div style={{ flex: 1, display: 'flex', overflow: 'hidden', minHeight: 0 }}>

                    {/* ── Detail tabs (full width, replaces split layout) ── */}
                    {detailTab && opportunity && (
                        <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px' }}>
                            {detailTab === 'history' && (
                                <DealHistoryTab opportunity={opportunity} oppActivities={oppActivities} oppTasks={oppTasks} stages={stages} settings={settings} contacts={contacts}
                                    activityTypeIcon={activityTypeIcon} onSaveActivity={saveActivityHeld} onDeleteActivity={onDeleteActivity}
                                    currentUser={currentUser} onClose={closeDeal} saving={saving} draft={activityDraft}
                                    onUpdate={saveDeal}/>
                            )}
                            {detailTab === 'contacts' && (
                                <ContactEngagementTab opportunity={opportunity} oppActivities={oppActivities} contacts={contacts}
                                    onClose={closeDeal} saving={saving}
                                    selectedContacts={selectedContacts} selectedContactIds={selectedContactIds}
                                    setSelectedContacts={setSelectedContacts} setSelectedContactIds={setSelectedContactIds}
                                    handleChange={handleChange}
                                    onUpdate={saveDeal}/>
                            )}
                            {detailTab === 'ai-score' && (
                                <AiScoreTab opportunity={opportunity} aiScore={aiScore}
                                    askWords={aiAsk ? null : aiAccessWords(settings?.aiSettings)}
                                    onScored={(score) => setScoredNow({ id: opportunity.id, score })}
                                    onClose={closeDeal}
                                    onUpdate={saveDeal}/>
                            )}
                            {detailTab === 'quotes' && (
                                <OppQuotesPanel opportunity={opportunity} contacts={contacts} onClose={closeDeal}/>
                            )}
                            {detailTab === 'documents' && (
                                <RecordDocuments onBusy={onDocsBusy} recordType="opportunity" recordId={opportunity.id} recordName={opportunity.opportunityName || opportunity.account} recordSub={opportunity.stage} />
                            )}
                        </div>
                    )}

                    {/* ── Split cockpit ─────────────────────────────── */}
                    {!detailTab && (
                        <>
                            {/* LEFT — scrollable form */}
                            <div style={{ flex: 1, overflow: 'auto', padding: '20px 24px', borderRight: showSplit ? `1px solid ${T.border}` : 'none', minWidth: 0 }}>
                                <form id="opp-form" noValidate onSubmit={handleSubmit}>

                                    {/* ── Why it was lost: the dialog's two answers, edited here once the deal is stored lost (state §0.372) —
                                        a deal pressed Lost here is asked by the dialog on Save. ── */}
                                    {opportunity && opportunity.stage === 'Closed Lost' && formData.stage === 'Closed Lost' && (() => {
                                        const reasons = lostReasonsOf(settings);
                                        const held = heldReason(formData.lostCategory, reasons);
                                        return (
                                            <div style={{ padding: '0.75rem 0.875rem', background: 'rgba(156,58,46,0.07)', border: `1px solid rgba(156,58,46,0.25)`, borderRadius: T.r, marginBottom: '1rem' }}>
                                                <div style={{ ...ey(T.danger), marginBottom: 6 }}>Loss Reason</div>
                                                <select aria-label="Loss reason" value={formData.lostCategory || ''} onChange={e => handleChange('lostCategory', e.target.value)}
                                                    style={{ ...inputStyle(false), cursor: 'pointer', marginBottom: 8 }}>
                                                    <option value="">Not recorded</option>
                                                    {held && <option value={held} disabled>{held} (not in your lost reasons)</option>}
                                                    {reasons.map(r => <option key={r} value={r}>{r}</option>)}
                                                </select>
                                                <textarea aria-label="What happened" value={formData.lostReason || ''} onChange={e => handleChange('lostReason', e.target.value)}
                                                    placeholder="What specifically happened? (optional)" rows={2}
                                                    style={{ ...inputStyle(false), resize: 'vertical', lineHeight: 1.5, display: 'block' }}/>
                                            </div>
                                        );
                                    })()}

                                    {/* ── Deal age strip ── */}
                                    {opportunity && dealAgeInfo && (dealAgeInfo.dealAge !== null || dealAgeInfo.timeInStage !== null) && (
                                        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, marginBottom: '1rem', padding: '7px 12px', display: 'flex', gap: '1.25rem', flexWrap: 'wrap', alignItems: 'center' }}>
                                            {dealAgeInfo.dealAge !== null && (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                    <span style={{ ...ey() }}>Deal Age</span>
                                                    <span style={{ fontSize: 12.5, fontWeight: 700, color: dealAgeInfo.dealAge > 90 ? T.danger : dealAgeInfo.dealAge > 60 ? T.warn : T.ok, fontFamily: T.sans }}>{dealAgeInfo.dealAge}d</span>
                                                </div>
                                            )}
                                            {dealAgeInfo.timeInStage !== null && (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                    <span style={{ ...ey() }}>In Stage</span>
                                                    <span style={{ fontSize: 12.5, fontWeight: 700, color: dealAgeInfo.timeInStage > 30 ? T.danger : dealAgeInfo.timeInStage > 14 ? T.warn : T.ok, fontFamily: T.sans }}>{dealAgeInfo.timeInStage}d</span>
                                                    {dealAgeInfo.timeInStage > 14 && opportunity.stage !== 'Closed Won' && opportunity.stage !== 'Closed Lost' && (
                                                        <span style={{ fontSize: 10, color: dealAgeInfo.timeInStage > 30 ? T.danger : T.warn, fontWeight: 700, background: dealAgeInfo.timeInStage > 30 ? 'rgba(156,58,46,0.08)' : 'rgba(184,115,51,0.08)', padding: '1px 6px', borderRadius: T.r, border: `1px solid ${dealAgeInfo.timeInStage > 30 ? 'rgba(156,58,46,0.25)' : 'rgba(184,115,51,0.25)'}`, fontFamily: T.sans }}>⚠ Stale</span>
                                                    )}
                                                </div>
                                            )}
                                            {oppActivities.length > 0 && (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                                                    <span style={{ ...ey() }}>Last Activity</span>
                                                    <span style={{ fontSize: 12.5, fontWeight: 600, color: T.inkMid, fontFamily: T.sans }}>
                                                        {new Date(oppActivities[0].date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {oppActivities[0].type}
                                                    </span>
                                                </div>
                                            )}
                                            {oppActivities.length === 0 && opportunity.stage !== 'Closed Won' && opportunity.stage !== 'Closed Lost' && (
                                                <span style={{ fontSize: 11, fontWeight: 700, color: T.danger, background: 'rgba(156,58,46,0.08)', padding: '2px 8px', borderRadius: T.r, border: `1px solid rgba(156,58,46,0.22)`, fontFamily: T.sans }}>⚠ No activities</span>
                                            )}
                                        </div>
                                    )}

                                    {/* ── Stage ribbon + deal outcome ── */}
                                    <div style={{ marginBottom: 20 }}>
                                        <div style={{ ...ey(T.goldInk), marginBottom: 6 }}>Stage</div>
                                        {!isClosed ? (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: narrow ? 'wrap' : 'nowrap' }}>
                                                <div style={{ flex: narrow ? '1 1 320px' : 1, minWidth: 0 }}>
                                                    <StageRibbon allStages={stages} current={formData.stage} onStage={(s) => handleChange('stage', s)}/>
                                                </div>
                                                <div style={{ display: 'flex', gap: 6, flexShrink: 0 }}>
                                                    <button type="button" onClick={() => setOutcome('Closed Won')}
                                                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: T.sans, fontSize: 11, fontWeight: 700, padding: '7px 12px', borderRadius: T.r, cursor: 'pointer', color: T.ok, background: 'rgba(77,107,61,0.10)', border: '1px solid rgba(77,107,61,0.35)' }}>
                                                        ✓ Won
                                                    </button>
                                                    <button type="button" onClick={() => setOutcome('Closed Lost')}
                                                        style={{ display: 'inline-flex', alignItems: 'center', gap: 5, fontFamily: T.sans, fontSize: 11, fontWeight: 700, padding: '7px 12px', borderRadius: T.r, cursor: 'pointer', color: T.danger, background: 'rgba(156,58,46,0.08)', border: '1px solid rgba(156,58,46,0.32)' }}>
                                                        ✕ Lost
                                                    </button>
                                                </div>
                                            </div>
                                        ) : (() => {
                                            const won = formData.stage === 'Closed Won';
                                            const persistedClosed = opportunity?.stage === formData.stage;
                                            const todayStr = [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-');
                                            const bandDate = persistedClosed ? ((!won && opportunity?.lostDate) || opportunity?.stageChangedDate || todayStr) : todayStr;
                                            const reason = !won && persistedClosed ? (opportunity?.lostReason || '') : '';
                                            return (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 10, borderRadius: T.r, padding: '8px 16px', fontSize: 12, fontWeight: 700, fontFamily: T.sans,
                                                    background: won ? 'rgba(77,107,61,0.12)' : 'rgba(156,58,46,0.10)',
                                                    border: `1px solid ${won ? 'rgba(77,107,61,0.35)' : 'rgba(156,58,46,0.32)'}`,
                                                    color: won ? T.ok : T.danger }}>
                                                    {formData.stage}
                                                    <span style={{ fontWeight: 500, fontSize: 11.5, opacity: 0.75 }}>· {fmtBandDate(bandDate)}</span>
                                                    {reason && <span style={{ fontWeight: 500, fontSize: 11.5, fontFamily: T.serif, fontStyle: 'italic', opacity: 0.85, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>— {reason}</span>}
                                                    <button type="button" onClick={reopenDeal}
                                                        style={{ marginLeft: 'auto', fontSize: 11, fontWeight: 600, color: T.inkMid, background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, padding: '5px 11px', cursor: 'pointer', fontFamily: T.sans, flexShrink: 0 }}>
                                                        Reopen
                                                    </button>
                                                </div>
                                            );
                                        })()}
                                        {(() => {
                                            if (isClosed) {
                                                const closingEntry = [...(opportunity?.stageHistory || [])].reverse().find(h => h.stage && h.stage.startsWith('Closed'));
                                                const from = closingEntry?.prevStage || prevOpenStageRef.current;
                                                const prob = countedProbability(formData, settings?.funnelStages);
                                                return (
                                                    <div style={{ fontSize: 11.5, color: T.inkMuted, marginTop: 6, fontFamily: T.serif, fontStyle: 'italic' }}>
                                                        {from ? `Closed from ${from}` : 'Closed'} · {probabilityText(prob)} probability
                                                    </div>
                                                );
                                            }
                                            const stageDefault = defaultOf(settings?.funnelStages, formData.stage);
                                            const timeInStage = opportunity?.stageChangedDate ? daysSince(opportunity.stageChangedDate) : null;
                                            if (stageDefault === null && timeInStage === null) return null;
                                            return (
                                                <div style={{ fontSize: 11.5, color: T.inkMuted, marginTop: 6, fontFamily: T.serif, fontStyle: 'italic' }}>
                                                    {timeInStage !== null ? `${timeInStage} days in ${formData.stage}` : formData.stage}
                                                    {stageDefault !== null && ` · ${stageDefault}% default probability`}
                                                </div>
                                            );
                                        })()}
                                    </div>

                                    {/* ── Opp name + Pipeline ── */}
                                    <div style={{ display: 'grid', gridTemplateColumns: allPipelines.length > 1 ? '1fr 180px' : '1fr', gap: 12, marginBottom: 16 }}>
                                        <div>
                                            <label style={fieldLabelStyle}>Opportunity Name *</label>
                                            <input type="text" value={formData.opportunityName}
                                                onChange={e => handleChange('opportunityName', e.target.value)}
                                                placeholder="e.g. Acme Corp — Q3 Expansion"
                                                style={inputStyle(validationErrors.opportunityName)}/>
                                            {validationErrors.opportunityName && <div className="opp-field-error" style={{ color: T.danger, fontSize: 11, fontWeight: 600, marginTop: 3, fontFamily: T.sans }}>⚠ {validationErrors.opportunityName}</div>}
                                        </div>
                                        {allPipelines.length > 1 && (
                                            <div>
                                                <label style={fieldLabelStyle}>Pipeline</label>
                                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                                                    {allPipelines.map(p => {
                                                        const sel = pipelineIdOf(formData, allPipelines) === p.id;   // one the org does not have counts in its default
                                                        return (
                                                            <button key={p.id} type="button" onClick={() => { pipelinePicked.current = true; handleChange('pipelineId', p.id); }}
                                                                style={{ padding: '5px 12px', border: `1.5px solid ${sel ? p.color : T.border}`, borderRadius: T.r, background: sel ? p.color + '18' : T.surface, color: sel ? p.color : T.inkMid, fontSize: 12, fontWeight: sel ? 700 : 500, cursor: 'pointer', fontFamily: T.sans, transition: 'all 120ms' }}>
                                                                {p.name}
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        )}
                                    </div>

                                    {/* ── Account + Site ── */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                                        {/* Account */}
                                        <div style={{ position: 'relative' }}>
                                            <label style={fieldLabelStyle}>Account *</label>
                                            {/* A link to an account the user can't open (D16, Jeff, 11 Oct: "Say so,
                                                allow removing"): the name the deal stores, said so, and an × that
                                                removes the link — the field then asks for an account. Untouched, a
                                                Save keeps it (utils/dealAccount.js). */}
                                            {isHiddenAccount(formData.accountId, accounts) ? (
                                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '7px 8px 7px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, background: T.surface2, fontSize: 13, color: T.ink, fontFamily: T.sans }}>
                                                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                                        {accountSearch ? <>{accountSearch} <span style={{ color: T.inkMuted }}>{HIDDEN_ACCOUNT_WORDS}</span></> : <span style={{ color: T.inkMuted }}>{HIDDEN_ACCOUNT}</span>}
                                                    </span>
                                                    <button type="button" title="Remove the account" onClick={() => { setAccountSearch(''); setFormData(prev => ({ ...prev, account: '', accountId: '' })); }}
                                                        style={{ marginLeft: 'auto', background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, lineHeight: 1, padding: '0 2px', flexShrink: 0 }}>×</button>
                                                </div>
                                            ) : (
                                                // Site Name belongs to the account held: the moment the text stops
                                                // reading as it, Site Name empties, as a click on another row empties
                                                // it — so a Site Name typed after the account is the one saved — and
                                                // comes back when the text reads as that account again, a typo fixed
                                                // (state §0.198, F5 and G1 as fixed; siteAsAccountTyped; D5: a site
                                                // typed in full still fills it at Save). A pick drops what was kept.
                                                <AccountPicker
                                                    host="draggable" onTop={listsTop}
                                                    value={accountSearch}
                                                    onChange={(v) => { setAccountSearch(v); if (validationErrors.account) setValidationErrors(prev => { const n = { ...prev }; delete n.account; return n; }); if (!v.trim()) setFormData(prev => ({ ...prev, account: '', accountId: '' })); const s = siteAsAccountTyped(v, formData, siteSearch, keptSiteRef.current, accountSeed); if (s) { keptSiteRef.current = s.kept; setSiteSearch(s.shown); setFormData(prev => ({ ...prev, site: s.site })); } }}
                                                    onSelectAccount={(acc) => { setAccountSearch(acc.name); setFormData(prev => ({ ...prev, account: acc.name, accountId: acc.id, site: '' })); setSiteSearch(''); keptSiteRef.current = null; setValidationErrors(prev => { const n = { ...prev }; delete n.account; return n; }); const sites = getSitesForAccount(acc.id); if (sites.length > 0) setShowSiteSuggestions(true); }}
                                                    onSelectSite={(site, parent) => { setAccountSearch(parent.name); setFormData(prev => ({ ...prev, account: parent.name, accountId: parent.id, site: site.name })); setSiteSearch(site.name); keptSiteRef.current = null; setShowSiteSuggestions(false); setValidationErrors(prev => { const n = { ...prev }; delete n.account; return n; }); }}
                                                    onError={(msg) => setValidationErrors(prev => { const n = { ...prev }; if (msg) n.account = msg; else delete n.account; return n; })}
                                                    filterFn={(a) => a.accountTier !== 'site'}
                                                    offerCreate={!!formData.fromLeadId}
                                                    /* Made of the name typed: a Site Name typed for it stays (state §0.373) — a pick of another account empties it. */
                                                    onCreateAccount={(acc) => { setAccountSearch(acc.name); setFormData(prev => ({ ...prev, account: acc.name, accountId: acc.id })); keptSiteRef.current = null; setValidationErrors(prev => { const n = { ...prev }; delete n.account; return n; }); }}
                                                    placeholder="Start typing account name…"
                                                />
                                            )}
                                            {validationErrors.account && (
                                                <div className="opp-field-error" style={{ color: T.danger, fontSize: 11, fontWeight: 600, marginTop: 3, fontFamily: T.sans }}>⚠ {validationErrors.account}</div>
                                            )}
                                        </div>
                                        {/* Site */}
                                        <div style={{ position: 'relative' }}>
                                            <label style={fieldLabelStyle}>Site Name</label>
                                            <input type="text" value={siteSearch}
                                                onChange={e => { setSiteSearch(e.target.value); handleChange('site', e.target.value); setShowSiteSuggestions(true); keptSiteRef.current = null; }}
                                                onFocus={() => setShowSiteSuggestions(true)}
                                                onBlur={() => setTimeout(() => setShowSiteSuggestions(false), 200)}
                                                placeholder="Plant / location…"
                                                onKeyDown={siteKeys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!siteKeys.listId} aria-controls={siteKeys.listId} aria-activedescendant={siteKeys.activeId}
                                                style={inputStyle(false)}/>
                                            {siteOffers.length > 0 && (
                                                    <div style={suggestionDropStyle} {...siteKeys.list}>
                                                        {siteOffers.map(s => (
                                                            <div key={s.id} {...siteKeys.row(s.id)} onMouseDown={e => e.preventDefault()}
                                                                onClick={() => { setSiteSearch(s.name); handleChange('site', s.name); setShowSiteSuggestions(false); keptSiteRef.current = null; }}
                                                                style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: `1px solid ${T.border}`, fontSize: 13, fontFamily: T.sans }}
                                                                onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                                onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                                                {s.name}
                                                            </div>
                                                        ))}
                                                        {moreSites > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: T.surface, padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{moreSites} more — keep typing</div>}
                                                    </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* ── Rep + Close date ── */}
                                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 16 }}>
                                        {/* Sales rep */}
                                        <div style={{ position: 'relative' }}>
                                            <label style={fieldLabelStyle}>Sales Rep *</label>
                                            <OwnerSelect options={ownerOpts} value={ownerPick} held={heldOwner} ariaLabel="Sales Rep"
                                                invalid={!!validationErrors.salesRep} style={inputStyle(validationErrors.salesRep)} disabled={!!teamUnread}
                                                onChange={(v) => { setOwnerPick(v); setOwnerNote(null); if (validationErrors.salesRep) setValidationErrors(prev => { const n = { ...prev }; delete n.salesRep; return n; }); }}/>
                                            {(teamUnread || ownerNote) && <div role="note" style={{ fontSize: 11, color: T.inkMuted, marginTop: 3, fontFamily: T.sans }}>{teamUnread || ownerNote}</div>}
                                            {validationErrors.salesRep && <div className="opp-field-error" style={{ color: T.danger, fontSize: 11, fontWeight: 600, marginTop: 3, fontFamily: T.sans }}>⚠ {validationErrors.salesRep}</div>}
                                            {/* '+ New Rep' where a member may be made and given a deal (an Admin or a Manager; §0.366). */}
                                            {seesAll && onAddRep && (
                                                <button type="button" onClick={() => onAddRep()}
                                                    style={{ marginTop: 4, padding: 0, background: 'none', border: 'none', color: T.info, fontWeight: 600, fontSize: 12, cursor: 'pointer', fontFamily: T.sans }}>
                                                    + New Rep
                                                </button>
                                            )}
                                        </div>
                                        {/* Close date */}
                                        <div>
                                            <label style={fieldLabelStyle}>
                                                Close Date * {closeQuarter && <span style={{ color: T.inkMuted, fontWeight: 400, textTransform: 'none', letterSpacing: 0, fontSize: 11 }}>{closeQuarter}</span>}
                                            </label>
                                            <input type="date" value={formData.forecastedCloseDate}
                                                onChange={e => handleChange('forecastedCloseDate', e.target.value)}
                                                style={inputStyle(validationErrors.forecastedCloseDate)}/>
                                            {validationErrors.forecastedCloseDate && <div className="opp-field-error" style={{ color: T.danger, fontSize: 11, fontWeight: 600, marginTop: 3, fontFamily: T.sans }}>⚠ {validationErrors.forecastedCloseDate}</div>}
                                        </div>
                                    </div>

                                    {/* ── Probability ── */}
                                    {(() => {
                                        const defaultProb = defaultOf(settings?.funnelStages, formData.stage);
                                        const effectiveProb = countedProbability(formData, settings?.funnelStages);
                                        const isOverridden = (formData.probability ?? null) !== null && formData.probability !== defaultProb;
                                        return (
                                            <div style={{ marginBottom: 16 }}>
                                                <label style={{ ...fieldLabelStyle, display: 'flex', alignItems: 'center', gap: 6 }}>
                                                    Probability (%)
                                                    {isOverridden && <span style={{ fontSize: 10, fontWeight: 700, color: T.warn, background: 'rgba(184,115,51,0.1)', border: `1px solid rgba(184,115,51,0.3)`, padding: '1px 6px', borderRadius: T.r, letterSpacing: '0.03em', fontFamily: T.sans }}>✎ OVERRIDDEN</span>}
                                                    {!isOverridden && defaultProb !== null && <span style={{ fontSize: 10, color: T.inkMuted, fontWeight: 400, fontFamily: T.sans }}>stage default</span>}
                                                </label>
                                                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                                                    <input type="number" min="0" max="100"
                                                        value={(effectiveProb !== null && effectiveProb !== undefined && !isNaN(effectiveProb)) ? effectiveProb : ''}
                                                        placeholder={defaultProb !== null ? String(defaultProb) : '0'}
                                                        onChange={e => { const typed = probabilityOf(e.target.value); handleChange('probability', typed.refused ? e.target.value : typed.value); }}
                                                        style={{ ...inputStyle(validationErrors.probability), flex: 1 }}/>
                                                    {isOverridden && (
                                                        <GhostBtn type="button" onClick={() => handleChange('probability', null)}>↺ Reset</GhostBtn>
                                                    )}
                                                </div>
                                                {isOverridden && defaultProb !== null && (
                                                    <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 3, fontFamily: T.sans }}>
                                                        Stage default: {defaultProb}% · your override: {formData.probability}%
                                                    </div>
                                                )}
                                                {validationErrors.probability && <div className="opp-field-error" style={{ color: T.danger, fontSize: 11, fontWeight: 600, marginTop: 3, fontFamily: T.sans }}>⚠ {validationErrors.probability}</div>}
                                            </div>
                                        );
                                    })()}

                                    {/* ── Forecast Category ── */}
                                    <div style={{ marginBottom: 16 }}>
                                        <label style={{ ...fieldLabelStyle, display: 'flex', alignItems: 'center', gap: 8 }}>
                                            Forecast Category
                                            <span style={{ fontSize: 10, color: T.inkMuted, fontWeight: 400, textTransform: 'none', letterSpacing: 0, fontFamily: T.sans }}>drives commit and best case</span>
                                        </label>
                                        <div style={{ display: 'flex', gap: 6 }}>
                                            {FORECAST_CATEGORIES.map(({ value, label, hint }) => {
                                                const { bg, fg, bd } = CATEGORY_TONES[value];
                                                const sel = categoryOf(formData) === value;
                                                return (
                                                    <button key={value} type="button"
                                                        title={sel ? `${hint} · press again for none` : hint}
                                                        onClick={() => handleChange('forecastCategory', sel ? null : value)}
                                                        style={{
                                                            flex: 1, padding: '7px 4px',
                                                            border: `1.5px solid ${sel ? bd : T.border}`,
                                                            borderRadius: T.r,
                                                            background: sel ? bg : T.surface,
                                                            color: sel ? fg : T.inkMuted,
                                                            fontSize: 12, fontWeight: sel ? 700 : 500,
                                                            cursor: 'pointer', fontFamily: T.sans,
                                                            transition: 'all 120ms', textAlign: 'center',
                                                        }}>
                                                        {label}
                                                    </button>
                                                );
                                            })}
                                        </div>
                                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 4, fontFamily: T.sans }}>
                                            {categoryWords(formData, settings)}
                                        </div>
                                    </div>

                                    {/* ── Revenue ── */}
                                    <div style={{ marginBottom: 16 }}>
                                        <label style={fieldLabelStyle}>Revenue ($)</label>
                                        <input type="number" min="0"
                                            value={formData.arr ?? 0}
                                            onChange={e => handleChange('arr', e.target.value)}
                                            placeholder="0"
                                            style={inputStyle(validationErrors.arr)}/>
                                        {validationErrors.arr && (
                                            <div className="opp-field-error" style={{ color: T.danger, fontSize: 11, fontWeight: 600, marginTop: 3, fontFamily: T.sans }}>⚠ {validationErrors.arr}</div>
                                        )}
                                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 4, fontFamily: T.sans }}>
                                            Total deal value — product line items are managed in the Quotes tab.
                                        </div>
                                    </div>

                                    {/* ── Contacts ── */}
                                    <div style={{ marginBottom: 16, position: 'relative' }}>
                                        <label style={fieldLabelStyle}>Contacts</label>
                                        {formCommittee.length > 0 && (
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 8 }}>
                                                {formCommittee.map(p => (
                                                    <span key={p.key} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '3px 8px', fontSize: 12, color: T.ink, fontFamily: T.sans }}>
                                                        {p.name ? personLabel(p) : UNLISTED_CONTACT}
                                                        <button type="button" onClick={() => {
                                                            const next = withoutPerson(selectedContacts, selectedContactIds, p);
                                                            setSelectedContacts(next.contacts);
                                                            setSelectedContactIds(next.contactIds);
                                                            handleChange('contacts', next.contacts.join(', '));
                                                        }} style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '0.875rem', padding: 0, lineHeight: 1 }}
                                                            onMouseEnter={e => e.currentTarget.style.color = T.danger}
                                                            onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>×</button>
                                                    </span>
                                                ))}
                                            </div>
                                        )}
                                        <input type="text" value={contactSearch}
                                            onChange={e => { setContactSearch(e.target.value); setShowContactSuggestions(!!searchKey(e.target.value)); }}
                                            onFocus={() => setShowContactSuggestions(!!searchKey(contactSearch))}
                                            onBlur={() => setTimeout(() => setShowContactSuggestions(false), 200)}
                                            placeholder="Search contacts to link…"
                                            onKeyDown={contactKeys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!contactKeys.listId} aria-controls={contactKeys.listId} aria-activedescendant={contactKeys.activeId}
                                            style={inputStyle(false)}/>
                                        {showContactSuggestions && (() => {
                                            // Not one already on the deal — by id (state §0.192); it hid any
                                            // name another linked name began with ("Dana Whit" / "Dana Whitaker").
                                            const { shown, more } = matchSearch(unarchived(contacts).filter((c) => !formOnDeal(c)), contactSearch, { text: personName });
                                            return (
                                            <div style={{ ...suggestionDropStyle, top: 'auto', bottom: '100%', marginTop: 0, marginBottom: 3 }} {...contactKeys.list}>
                                                {shown.map(contact => (
                                                    <div key={contact.id} {...contactKeys.row(contact.id)}
                                                        onMouseDown={e => e.preventDefault()}
                                                        onClick={() => {
                                                            addPerson(contact);
                                                            setContactSearch('');
                                                            setShowContactSuggestions(false);
                                                        }}
                                                        style={{ padding: '8px 10px', cursor: 'pointer', borderBottom: `1px solid ${T.border}`, fontWeight: 600, fontSize: 13, fontFamily: T.sans }}
                                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                                        <div style={{ color: T.ink }}>{contact.firstName} {contact.lastName}</div>
                                                        {contact.title && <div style={{ fontSize: 11, color: T.inkMuted, fontWeight: 400 }}>{contact.title}</div>}
                                                    </div>
                                                ))}
                                                <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: T.surface }}>
                                                {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{more} more — keep typing</div>}
                                                <div {...contactKeys.row('new')} onMouseDown={e => e.preventDefault()}
                                                    onClick={(e) => { e.stopPropagation(); setShowContactSuggestions(false); const [firstName, ...rest] = contactSearch.trim().split(/\s+/); onNewContact?.({ firstName, lastName: rest.join(' '), forDeal: formData.id }); setContactSearch(''); }}
                                                    style={{ padding: '8px 10px', cursor: 'pointer', color: T.info, fontWeight: 600, fontSize: 13, fontFamily: T.sans }}
                                                    onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                                    + New Contact
                                                </div>
                                                </div>
                                            </div>
                                            );
                                        })()}
                                    </div>

                                    {/* ── Pain points ── */}
                                    <div style={{ marginBottom: 16 }}>
                                        <label style={fieldLabelStyle}>Pain Points</label>
                                        {(() => {
                                            const selectedPainPoints = formData.painPoints ? formData.painPoints.split(', ').filter(p => p) : [];

                                            // The library is categories ([{ cat, items }]) once saved in Settings, a flat list of names before:
                                            // one rule reads both (state §0.227). Fall back to a flat default list if it holds none.
                                            const configured = painPointGroups(settings?.painPoints);
                                            const groups = configured.length
                                                ? configured
                                                : [{ cat: 'Pain Points', items: ['High Turnover', 'Scheduling Complexity', 'Compliance Issues', 'Manual Processes', 'Poor Visibility'] }];

                                            return (
                                                <>
                                                    {selectedPainPoints.length > 0 && (
                                                        <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
                                                            {selectedPainPoints.map((pp, idx) => (
                                                                <span key={idx} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, background: 'rgba(184,115,51,0.12)', border: `1px solid rgba(184,115,51,0.3)`, borderRadius: T.r, padding: '3px 8px', fontSize: 12, color: T.warn, fontFamily: T.sans }}>
                                                                    {pp}
                                                                    <button type="button" onClick={() => handleChange('painPoints', selectedPainPoints.filter((_, i) => i !== idx).join(', '))}
                                                                        style={{ background: 'none', border: 'none', color: T.warn, cursor: 'pointer', fontSize: '0.875rem', padding: 0, lineHeight: 1 }}>×</button>
                                                                </span>
                                                            ))}
                                                        </div>
                                                    )}
                                                    <select value="" onChange={e => {
                                                        const value = e.target.value;
                                                        if (value && !selectedPainPoints.includes(value))
                                                            handleChange('painPoints', [...selectedPainPoints, value].join(', '));
                                                    }} style={{ ...inputStyle(false), cursor: 'pointer' }}>
                                                        <option value="">Add a pain point…</option>
                                                        {groups.map((g, gi) => (
                                                            <optgroup key={gi} label={g.cat}>
                                                                {(g.items || []).map(pp => (
                                                                    <option key={pp} value={pp} disabled={selectedPainPoints.includes(pp)}>
                                                                        {pp}{selectedPainPoints.includes(pp) ? ' ✓' : ''}
                                                                    </option>
                                                                ))}
                                                            </optgroup>
                                                        ))}
                                                    </select>
                                                </>
                                            );
                                        })()}
                                    </div>

                                    {/* ── Reason Won: on a deal stored as won, to change it after — a deal pressed Won here is asked by the
                                         dialog on Save (state §0.386), as a lost one is ── */}
                                    {opportunity?.stage === 'Closed Won' && formData.stage === 'Closed Won' && (() => {
                                        const reasons = wonReasonsOf(settings), held = heldReason(formData.wonReason, reasons);
                                        return (
                                            <div style={{ marginBottom: 16 }}>
                                                <label style={fieldLabelStyle}>Reason Won</label>
                                                <select aria-label="Reason won" value={formData.wonReason || ''} onChange={e => handleChange('wonReason', e.target.value)}
                                                    style={{ ...inputStyle(false), cursor: 'pointer' }}>
                                                    <option value="">Select a reason…</option>
                                                    {held && <option value={held} disabled>{held} (not in your won reasons)</option>}
                                                    {reasons.map(r => <option key={r} value={r}>{r}</option>)}
                                                </select>
                                            </div>
                                        );
                                    })()}

                                    {/* ── Next steps (prominent gold accent) ── */}
                                    <div style={{ marginBottom: 16 }}>
                                        <label style={{ ...ey(T.goldInk), display: 'block', marginBottom: 6 }}>Next Steps</label>
                                        <div style={{ border: `1px solid ${T.border}`, borderLeft: `3px solid ${T.gold}`, borderRadius: T.r, background: T.surface, overflow: 'hidden' }}>
                                            <textarea value={formData.nextSteps} onChange={e => handleChange('nextSteps', e.target.value)}
                                                placeholder="Actions to move this deal forward…"
                                                rows={3}
                                                style={{ width: '100%', padding: '10px 12px', border: 'none', fontSize: 13, fontFamily: T.sans, resize: 'vertical', background: 'transparent', color: T.ink, outline: 'none', boxSizing: 'border-box', lineHeight: 1.55 }}/>
                                        </div>
                                    </div>

                                    {/* ── Deal notes (serif italic) ── */}
                                    <div style={{ marginBottom: 16 }}>
                                        <label style={fieldLabelStyle}>Description / Background</label>
                                        <textarea value={formData.notes} onChange={e => handleChange('notes', e.target.value)}
                                            placeholder="Deal context, background, key details…"
                                            rows={3}
                                            style={{ width: '100%', padding: '10px 12px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontFamily: T.sans, resize: 'vertical', background: T.surface, color: T.ink, outline: 'none', boxSizing: 'border-box', lineHeight: 1.6 }}/>
                                    </div>

                                    {/* ── Custom fields ── */}
                                    {(() => {
                                        const customFields = (settings?.customFieldsByObject?.Opportunities || []).filter(f => (f.visibility||'').includes('Detail'));
                                        if (customFields.length === 0) return null;
                                        return (
                                            <div style={{ marginBottom: 16 }}>
                                                <div style={{ fontSize: '0.6875rem', fontWeight: '700', color: '#c8b99a', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: '0.875rem', paddingBottom: '0.5rem', borderTop: `1px solid ${T.border}`, paddingTop: '1rem' }}>Custom Fields</div>
                                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                                                    {customFields.map(f => {
                                                        const apiKey = f.api.replace(/^[^.]+\./, '');
                                                        const val = formData[apiKey] ?? formData[f.api] ?? '';
                                                        return (
                                                            <div key={f.api}>
                                                                <label style={{ display: 'block', fontSize: '0.6875rem', fontWeight: '700', color: '#8a8378', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: 5 }}>
                                                                    {f.label}{f.required && <span style={{ color: '#9c3a2e', marginLeft: 3 }}>*</span>}
                                                                </label>
                                                                {f.type === 'Toggle' ? (
                                                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                                        <input type="checkbox" checked={!!val} onChange={e => handleChange(apiKey, e.target.checked)}
                                                                            style={{ cursor: 'pointer', width: 16, height: 16 }}/>
                                                                        <span style={{ fontSize: 13, color: '#2a2622', fontFamily: 'inherit' }}>{val ? 'Yes' : 'No'}</span>
                                                                    </div>
                                                                ) : f.type === 'Date' ? (
                                                                    <input type="date" value={val} onChange={e => handleChange(apiKey, e.target.value)}
                                                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: '#2a2622', background: T.surface, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}/>
                                                                ) : (
                                                                    <input type={f.type === 'Number' ? 'number' : f.type === 'Email' ? 'email' : f.type === 'Phone' ? 'tel' : f.type === 'URL' ? 'url' : 'text'}
                                                                        value={val} onChange={e => handleChange(apiKey, e.target.value)}
                                                                        placeholder={f.label}
                                                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: '#2a2622', background: T.surface, outline: 'none', boxSizing: 'border-box', fontFamily: 'inherit' }}/>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        );
                                    })()}

                                    {/* ── Comments thread ── */}
                                    {opportunity && (
                                        <div style={{ borderTop: `1px solid ${T.border}`, marginTop: 8, paddingTop: 20 }}>
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 12 }}>
                                                <span style={{ fontSize: 13, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>💬 Team Notes</span>
                                                {comments.length > 0 && (
                                                    <span style={{ background: 'rgba(58,90,122,0.12)', color: T.info, border: `1px solid rgba(58,90,122,0.25)`, padding: '1px 7px', borderRadius: '999px', fontSize: 10, fontWeight: 700, fontFamily: T.sans }}>
                                                        {comments.length}
                                                    </span>
                                                )}
                                                <span style={{ fontSize: 11, color: T.inkMuted, marginLeft: 2, fontFamily: T.sans }}>Visible to all team members</span>
                                            </div>

                                            {/* Compose box */}
                                            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 12 }}>
                                                <Avatar name={currentUser || 'A'} size={28}/>
                                                <div style={{ flex: 1, position: 'relative' }}>
                                                    <textarea ref={commentTextareaRef} value={commentDraft} onChange={handleCommentDraftChange}
                                                        onKeyDown={e => {
                                                            if (mentionQuery !== null && filteredMentions.length > 0) {
                                                                if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); setMentionQuery(null); return; }
                                                                if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey) { e.preventDefault(); insertMention(filteredMentions[0]); return; }
                                                            }
                                                            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && commentDraft.trim()) {
                                                                e.preventDefault();
                                                                postNote();
                                                            }
                                                        }}
                                                        placeholder="Add a note… Type @ to mention someone (⌘/Ctrl+Enter to post)"
                                                        rows={2}
                                                        style={{ width: '100%', padding: '7px 10px', border: `1.5px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontFamily: T.sans, resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5, background: T.surface, color: T.ink, transition: 'border-color 0.15s' }}
                                                        onFocus={e => e.target.style.borderColor = T.ink}
                                                        onBlur={e => { e.target.style.borderColor = T.border; setTimeout(() => setMentionQuery(null), 150); }}/>
                                                    {/* @mention dropdown */}
                                                    {mentionQuery !== null && filteredMentions.length > 0 && (
                                                        <div style={{ position: 'absolute', bottom: 'calc(100% - 0.5rem)', left: 0, zIndex: 300, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, boxShadow: '0 4px 16px rgba(42,38,34,0.14)', minWidth: 180, overflow: 'hidden' }}>
                                                            <div style={{ padding: '5px 10px', ...ey(), borderBottom: `1px solid ${T.border}` }}>Mention a teammate</div>
                                                            {filteredMentions.map(name => (
                                                                <div key={name} onMouseDown={e => { e.preventDefault(); insertMention(name); }}
                                                                    style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px', cursor: 'pointer' }}
                                                                    onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
                                                                    <Avatar name={name} size={22}/>
                                                                    <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{name}</span>
                                                                </div>
                                                            ))}
                                                            {moreMentions > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{moreMentions} more — keep typing</div>}
                                                        </div>
                                                    )}
                                                    {commentDraft.trim() && (
                                                        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 4, gap: 6 }}>
                                                            <GhostBtn onClick={() => { setCommentDraft(''); setMentionQuery(null); }}>Discard</GhostBtn>
                                                            <PrimaryBtn type="button" saving={noteState.saving} disabled={notePostHeld} onClick={postNote}>Post Note</PrimaryBtn>
                                                        </div>
                                                    )}
                                                    {noteState.error && (
                                                        <div role="alert" style={{ marginTop: 6, fontSize: 12, color: T.danger, fontFamily: T.sans }}>{noteState.error}</div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Comment list */}
                                            {comments.length === 0 && (
                                                <div style={{ textAlign: 'center', padding: '1.25rem', color: T.inkMuted, fontSize: 12.5, background: T.surface, borderRadius: T.r, border: `1px dashed ${T.border}`, fontFamily: T.sans }}>
                                                    No team notes yet. Be the first to leave a note.
                                                </div>
                                            )}
                                            {comments.length > 0 && (
                                                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: 280, overflowY: 'auto' }}>
                                                    {comments.map(c => {
                                                        const isOwn = mayChangeNote(c, { id: currentUserId, name: currentUser });   // the server's rule (state §0.236)
                                                        const ts = new Date(c.timestamp), now = new Date();
                                                        const diffMs = now - ts, diffMins = Math.floor(diffMs / 60000), diffHours = Math.floor(diffMs / 3600000), diffDays = Math.floor(diffMs / 86400000);
                                                        const timeAgo = diffMins < 1 ? 'just now' : diffMins < 60 ? `${diffMins}m ago` : diffHours < 24 ? `${diffHours}h ago` : diffDays < 7 ? `${diffDays}d ago` : ts.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: ts.getFullYear() !== now.getFullYear() ? 'numeric' : undefined });
                                                        const fullDate = ts.toLocaleString('en-US', { month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
                                                        const isEditing = editingCommentId === c.id;
                                                        return (
                                                            <div key={c.id} style={{ display: 'flex', gap: 10, padding: '8px 10px', background: isOwn ? 'rgba(58,90,122,0.06)' : T.surface, border: `1px solid ${isOwn ? 'rgba(58,90,122,0.18)' : T.border}`, borderRadius: T.r, alignItems: 'flex-start' }}>
                                                                <Avatar name={c.author || 'A'} size={28}/>
                                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 3, flexWrap: 'wrap' }}>
                                                                        <span style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>{c.author}</span>
                                                                        <span title={fullDate} style={{ fontSize: 11, color: T.inkMuted, cursor: 'default', fontFamily: T.sans }}>{timeAgo}</span>
                                                                        {c.edited && <span style={{ fontSize: 10, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>(edited)</span>}
                                                                    </div>
                                                                    {isEditing ? (
                                                                        <div>
                                                                            <textarea autoFocus value={editingCommentText} onChange={e => setEditingCommentText(e.target.value)} rows={2}
                                                                                style={{ width: '100%', padding: '6px 8px', border: `1.5px solid ${T.ink}`, borderRadius: T.r, fontSize: 12.5, fontFamily: T.sans, resize: 'vertical', outline: 'none', boxSizing: 'border-box', lineHeight: 1.5, background: T.surface, color: T.ink }}/>
                                                                            <div style={{ display: 'flex', gap: 6, marginTop: 4, justifyContent: 'flex-end' }}>
                                                                                <GhostBtn onClick={() => setEditingCommentId(null)}>Cancel</GhostBtn>
                                                                                <PrimaryBtn type="button" saving={noteState.saving} onClick={() => saveNoteEdit(c.id)}>Save</PrimaryBtn>
                                                                            </div>
                                                                        </div>
                                                                    ) : (
                                                                        <div style={{ fontSize: 12.5, color: T.inkMid, lineHeight: 1.55, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontFamily: T.sans }}>{renderCommentText(c.text)}</div>
                                                                    )}
                                                                </div>
                                                                {isOwn && !isEditing && (
                                                                    <div style={{ display: 'flex', gap: 3, flexShrink: 0 }}>
                                                                        <button type="button" onClick={() => { setEditingCommentId(c.id); setEditingCommentText(c.text); editBaseRef.current = c.text; }} title="Edit"
                                                                            style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '0.75rem', padding: '2px 4px', lineHeight: 1, borderRadius: T.r }}
                                                                            onMouseEnter={e => e.currentTarget.style.color = T.info}
                                                                            onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>✏️</button>
                                                                        <button type="button" onClick={() => deleteNote(c.id)} title="Delete"
                                                                            style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '0.75rem', padding: '2px 4px', lineHeight: 1, borderRadius: T.r }}
                                                                            onMouseEnter={e => e.currentTarget.style.color = T.danger}
                                                                            onMouseLeave={e => e.currentTarget.style.color = T.inkMuted}>✕</button>
                                                                    </div>
                                                                )}
                                                            </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )}

                                    {/* ── Validation summary ── */}
                                    {Object.keys(validationErrors).length > 0 && (
                                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '8px 12px', background: 'rgba(156,58,46,0.07)', border: `1px solid rgba(156,58,46,0.25)`, borderRadius: T.r, marginTop: 12, color: T.danger, fontSize: 12.5, fontWeight: 600, fontFamily: T.sans }}>
                                            ⚠ Please check the fields marked above before saving.
                                        </div>
                                    )}

                                    {/* ── Footer actions ── */}
                                    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 20, paddingTop: 16, borderTop: `1px solid ${T.border}` }}>
                                        <GhostBtn type="button" onClick={closeDeal} disabled={saving}>Cancel</GhostBtn>
                                        {/* Waits, too, while a team note is out: the deal's landed save closes the window (state §0.252). */}
                                        <PrimaryBtn saving={saving} disabled={noteState.saving}>
                                            {saving ? 'Saving…' : opportunity ? 'Save' : 'Create'}
                                        </PrimaryBtn>
                                    </div>

                                </form>
                            </div>

                            {/* RIGHT RAIL — context panel */}
                            {showSplit && (
                                <div style={{ width: 340, minWidth: 300, overflow: 'auto', padding: '20px 18px', background: T.surface, borderLeft: `1px solid ${T.border}`, flexShrink: 0 }}>
                                    {opportunity ? (
                                        <RightRail
                                            opportunity={opportunity}
                                            aiScore={aiScore}
                                            aiOn={aiOn}
                                            aiAsk={aiAsk}
                                            oppActivities={oppActivities}
                                            contacts={contacts}
                                            settings={settings}
                                            onOpenActivity={() => setDetailTab('history')}
                                            onOpenContact={() => setDetailTab('contacts')}
                                            onOpenHistory={() => setDetailTab('history')}
                                            onOpenAi={() => setDetailTab('ai-score')}
                                            onOpenContacts={() => setDetailTab('contacts')}
                                        />
                                    ) : (
                                        /* New opp — empty rail hint */
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', textAlign: 'center', gap: 8, padding: '2rem 1rem' }}>
                                            <div style={{ fontSize: 32, opacity: 0.25 }}>✦</div>
                                            <div style={{ fontSize: 12.5, color: T.inkMuted, lineHeight: 1.6, fontFamily: T.sans }}>
                                                Save this opportunity to start tracking activity, contacts, and AI signals.
                                            </div>
                                        </div>
                                    )}
                                </div>
                            )}
                        </>
                    )}
                </div>

                <ResizeHandles getResizeHandleProps={getResizeHandleProps}/>
            </div>

        </>
    );
}
