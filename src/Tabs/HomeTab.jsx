import React from 'react';
import { useApp } from '../AppContext';
import { canEditCrm } from '../utils/roles.js';
import { useAuth } from '@clerk/clerk-react';
import { quarterOf, quarterStartDate, currentQuarter, fiscalStartOf } from '../utils/quarters';
import { isoLocal, daysSince, parseLocalDate } from '../utils/dateLocal';
import { dayOf } from '../utils/reportPeriod.js';
import { quarterAttainment } from '../utils/pipelineReport';
// Which records are the member's (state §0.350, guide §18b179): their owner id, checked against this org.
import { recordsOf, isMineOrOpen, rosterById, ownerShownOf, ownerWords } from '../utils/recordOwner.js';
import { laneReader } from '../utils/stages.js';
import { commitOf, openCommitArr } from '../utils/forecastCall.js';   // one Commit, Sales Manager's too (state §0.370)
import { quotaPlanOf } from '../utils/quotaPlan.js';
import { dealOwnerIds } from '../utils/sellers.js';
import { isAddressedTo, isReadBy, sortNotes, audienceLabel, notesUnreadWords } from '../utils/coachingNotes';
import { T } from '../tokens.js';
import { dbFetch, requestOrg, stillOrg } from '../utils/storage';
import { pressNoticeOf } from '../utils/pressNotice.js';
import { maybeSaid, readRefusal, failureWords } from '../utils/refusalWords.js';
import { useCalendarConnect } from '../hooks/useCalendarConnect.js';
// Pinned saved reports (state §0.135): the same engine and chart the Reports tab uses.
import { runReport, REPORT_CHARTS } from '../utils/reportQuery.js';
import { roleGateOf, reportDataIn } from '../utils/reportScope.js';
import ReportChart from '../components/ReportChart.jsx';
import { contactIndex, dealCommittee } from '../utils/dealEngagement.js';
import { accountLinks, logAccountName } from '../utils/accountRecords.js';
import { unreadWords, REPORT_LISTS } from '../utils/listLoads.js';
import { claimsOfMember, claimListsOf, claimStatusOf, claimReadOf } from '../utils/spiffClaims.js';   // a member's SPIFF claims by her id (state §0.367)

// ─────────────────────────────────────────────────────────────
//  Design tokens (V1 — matches variation1.jsx TOKENS exactly)
// ─────────────────────────────────────────────────────────────

const eyebrow = (color) => ({
    fontSize: 10, fontWeight: 700, color: color || T.inkMuted,
    letterSpacing: 1, textTransform: 'uppercase', fontFamily: T.sans,
});

const avatarBg = (name) => {
    const p = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
    let h = 0; for (let i = 0; i < (name||'').length; i++) h = (h * 31 + (name||'').charCodeAt(i)) | 0;
    return p[Math.abs(h) % p.length];
};

const fmtArr = v => v >= 1000000 ? '$'+(v/1000000).toFixed(1)+'M' : v >= 1000 ? '$'+Math.round(v/1000)+'K' : '$'+(v||0).toLocaleString();

// ─────────────────────────────────────────────────────────────
//  QuotaBar
// ─────────────────────────────────────────────────────────────
// `ready` is false until this org's profile and settings are in (state §0.203): the card waits
// rather than read the last org's figures or a default year. No quota is said, never "of $0".
// The bars fill and stop at full; the words say the real figure — 'Closed 140%' — as Sales Manager does (state §0.350,
// Jeff's Q6 A): `attainPct` is the rule's (quarterAttainment), never the capped bar's.
// `commit` is the whole quarter's, wins included (commitOf): the gold part is what it adds to Closed. `planSet` tells a
// quarter with no quota in a plan that has one later from no plan at all (state §0.370).
function QuotaBar({ closedArr, commit, commitEstimated, quota, planSet, attainPct, label, ready = true }) {
    const has = ready && quota > 0;   // the bars wait for this org too
    const closedPct = has ? Math.min(100, (closedArr / quota) * 100) : 0;
    const commitPct = has ? Math.min(100 - closedPct, Math.max(0, (commit - closedArr) / quota) * 100) : 0;

    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '1rem 1.25rem' }}>
            <div style={{ ...eyebrow(T.goldInk), marginBottom: '0.5rem' }}>{label || 'Q2 Quota'}</div>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.375rem', marginBottom: '0.25rem' }}>
                <span style={{ fontSize: '1.5rem', fontWeight: '700', color: T.ink, fontFamily: T.sans, lineHeight: 1 }}>{fmtArr(closedArr)}</span>
                <span style={{ fontSize: '0.8125rem', color: T.inkMid, fontFamily: T.sans }}>{!ready ? '…' : quota > 0 ? `of ${fmtArr(quota)}` : planSet ? 'No quota this quarter' : 'No quota set'}</span>
            </div>
            <div style={{ height: '8px', background: T.border, borderRadius: '2px', overflow: 'hidden', marginBottom: '0.5rem', display: 'flex' }}>
                <div style={{ width: closedPct + '%', background: T.ink, height: '100%', transition: 'width 0.4s' }}/>
                <div style={{ width: commitPct + '%', background: T.gold, height: '100%', transition: 'width 0.4s' }}/>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ display: 'inline-block', width: '8px', height: '8px', background: T.ink, borderRadius: '1px' }}/>
                    Closed {has ? attainPct + '%' : '—'}
                </span>
                <span style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <span style={{ display: 'inline-block', width: '8px', height: '8px', background: T.gold, borderRadius: '1px' }}/>
                    Commit {!ready ? '—' : fmtArr(commit)}{has ? ` · ${Math.round((commit / quota) * 100)}%` : ''}{ready && commitEstimated ? ' est.' : ''}
                </span>
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  SpiffPanel — active incentives + this rep's own claims
// ─────────────────────────────────────────────────────────────
const spiffRate = (s) => {
    const amt = parseFloat(s.amount) || 0;
    if (s.type === 'pct')        return `${amt}% of deal ARR`;
    if (s.type === 'multiplier') return `${amt}× commission`;
    return `$${amt.toLocaleString()} flat`;
};

const CLAIM_STATUS = {
    pending:  { label: 'Pending',  color: T.warn   },
    approved: { label: 'Approved', color: T.ok     },
    rejected: { label: 'Rejected', color: T.danger },
    paid:     { label: 'Paid',     color: T.info   },
};

// One claim (state §0.412): its SPIFF and deal in full, never cut to a line; its figure; where it stands; the day it was filed.
function ClaimRow({ claim: c }) {
    const status = claimStatusOf(c.status);
    const st = Object.hasOwn(CLAIM_STATUS, status) ? CLAIM_STATUS[status] : { label: status, color: T.inkMuted };
    const deal = c.opportunityName || c.account || '';
    const filed = parseLocalDate(c.claimedAt)?.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    return (
        <div style={{ marginBottom: '0.5rem' }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem' }}>
                <span style={{ flex: 1, minWidth: 0, fontSize: '0.75rem', color: T.inkMid, fontFamily: T.sans, overflowWrap: 'anywhere' }}>
                    {c.spiffName || 'SPIFF'}
                    {deal && <span style={{ color: T.inkMuted }}> · {deal}</span>}
                </span>
                <span style={{ fontSize: '0.75rem', fontWeight: '700', color: T.ink, fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                    {c.spiffType === 'multiplier' ? (c.multiplier == null ? '—' : `${c.multiplier}×`) : c.amount == null ? '—' : `$${Math.round(c.amount).toLocaleString()}`}
                </span>
            </div>
            {/* Under the names, never beside them: the column is 300 px wide. */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', marginTop: '2px' }}>
                <span style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>{filed ? `Filed ${filed}` : 'No filing date'}</span>
                <span style={{ fontSize: '0.5625rem', fontWeight: '700', textTransform: 'uppercase', letterSpacing: '0.04em', padding: '2px 6px', borderRadius: '999px', background: st.color + '22', color: st.color, fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                    {st.label}
                </span>
            </div>
        </div>
    );
}

// The lists the card's two buttons open (Jeff, 22 Dec).
const CLAIM_LISTS = [
    { key: 'approved', label: 'Approved', none: 'No approved claims yet.' },
    { key: 'rejected', label: 'Rejected', none: 'No rejected claims.' },
];

function SpiffPanel({ spiffs, claims, unread }) {
    const [openList, setOpenList] = React.useState(null);   // the button whose list is open; a second press shuts it
    const active = (spiffs || []).filter(s => s.active);
    const lists  = claimListsOf(claims);
    const shown  = CLAIM_LISTS.find(l => l.key === openList);
    // Nothing to say — don't take up a slot on the page.
    if (!active.length && !(claims || []).length) return null;

    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '1rem 1.25rem' }}>
            <div style={{ ...eyebrow(T.goldInk), marginBottom: '0.75rem' }}>SPIFFs</div>

            {active.length === 0 ? (
                <div style={{ fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans }}>
                    No active SPIFFs right now.
                </div>
            ) : active.map(s => (
                <div key={s.id} style={{ marginBottom: '0.625rem' }}>
                    <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink, fontFamily: T.sans }}>
                            {s.name || 'Unnamed SPIFF'}
                        </span>
                        <span style={{ fontSize: '0.75rem', fontWeight: '700', color: T.goldInk, fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                            {spiffRate(s)}
                        </span>
                    </div>
                    {s.condition && (
                        <div style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans, marginTop: '2px' }}>
                            {s.condition}
                        </div>
                    )}
                </div>
            ))}

            {/* The claims were not read (state §0.295): never a short list of them. */}
            {unread && <div role="status" style={{ marginTop: '0.75rem', fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans }}>{unread}</div>}
            {lists.waiting.length > 0 && !unread && (
                <div style={{ marginTop: '0.875rem', paddingTop: '0.75rem', borderTop: `1px solid ${T.border}` }}>
                    <div style={{ ...eyebrow(), marginBottom: '0.5rem' }}>My claims</div>
                    {lists.waiting.map(c => <ClaimRow key={c.id} claim={c} />)}
                </div>
            )}
            {!unread && (
                <div style={{ marginTop: '0.875rem', paddingTop: '0.75rem', borderTop: `1px solid ${T.border}` }}>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        {CLAIM_LISTS.map(({ key, label }) => (
                            <button key={key} type="button" onClick={() => setOpenList(o => (o === key ? null : key))} aria-expanded={openList === key} aria-controls={openList === key ? 'spiff-claims-list' : undefined}
                                style={{ flex: 1, padding: '0.375rem 0.5rem', background: openList === key ? T.ink : T.bg, color: openList === key ? T.surfaceInkFg : T.ink, border: `1px solid ${openList === key ? T.ink : T.border}`, borderRadius: T.r, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                {label} ({lists[key].length})
                            </button>
                        ))}
                    </div>
                    {shown && (
                        <div id="spiff-claims-list" role="region" aria-label={`${shown.label} claims`} style={{ marginTop: '0.625rem' }}>
                            {lists[shown.key].length === 0
                                ? <div style={{ fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans }}>{shown.none}</div>
                                : lists[shown.key].map(c => <ClaimRow key={c.id} claim={c} />)}
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  HomeTab
// ─────────────────────────────────────────────────────────────
export default function HomeTab() {
    const {
        opportunities, accounts, contacts, tasks, activities, settings,
        currentUser, userRole, canSeeAll, spiffClaims,
        getStageColor,
        getKpiColor,
        visibleAllPipelines, stages,   // every pipeline the caller may see (state §0.328) — the deal links' list
        calendarEvents, calendarConnected, calendarLoading, calendarError, fetchCalendarEvents, calendarRead, calendarPartial,
        setActiveTab, isMobile,
        coachingNotes, coachingNotesError, markCoachingNoteRead, currentUserId, setPressNotices,
        myProfile, myProfileHere, myIdHere, leads,   // myIdHere: my app id once my row is this org's (state §0.350)
        settingsOrgId, activeOrgId,
        setEditingOpp, setShowModal,
        setEditingTask,
        setTaskRailId, setTaskRailMode,
        setActivityInitialContext, setEditingActivity, setShowActivityModal,
        meetingPrepEvent, setMeetingPrepEvent,
        meetingPrepOpen, setMeetingPrepOpen,
        meetingPrepOppId, setMeetingPrepOppId,
        loads,   // whether each list was read (state §0.294)
    } = useApp();

    const { orgId } = useAuth();

    // ── Pinned reports (state §0.135) ─────────────────────────────────────────
    // The ids ride my profile (the library's Pin); the rows come from the
    // library endpoint, loaded per active org and never before one (§18b38);
    // each report is run HERE over what this viewer's role reads in Reports and drawn by the
    // chart the Reports tab draws. A template report has no query — it links.
    const [homeReports, setHomeReports] = React.useState([]);
    // The words of a read that failed ('' once one landed): pins that could not be read are never no pins (state §0.362).
    const [homeReportsUnread, setHomeReportsUnread] = React.useState('');
    const [homeReportsReads, setHomeReportsReads] = React.useState(0);
    React.useEffect(() => {
        if (!orgId || !currentUserId) { setHomeReports([]); return undefined; }
        let cancelled = false;
        (async () => {
            try {
                const r = await dbFetch('/.netlify/functions/saved-reports');
                if (!r.ok) throw new Error(await readRefusal(r));
                const d = await r.json();
                if (!Array.isArray(d?.reports)) throw new Error('Its answer could not be read.');
                if (!cancelled) { setHomeReports(d.reports); setHomeReportsUnread(''); }
            } catch (e) {
                if (!cancelled) setHomeReportsUnread(failureWords(e));
            }
        })();
        return () => { cancelled = true; };
    }, [orgId, currentUserId, homeReportsReads]);
    const hasPins = Array.isArray(myProfile?.pinnedReports) && myProfile.pinnedReports.length > 0;
    const pinnedReports = React.useMemo(() => {
        const ids = Array.isArray(myProfile?.pinnedReports) ? myProfile.pinnedReports : [];
        if (!ids.length || !homeReports.length) return [];
        // Whose records: the Reports tab's own rule, by role, with no slice (state §0.362) — the same report, the same rows.
        const gateIds = roleGateOf(userRole, { me: myIdHere, users: settings?.users, teams: settings?.teams });
        const data = reportDataIn({ opportunities: visibleAllPipelines, accounts, contacts, leads, activities, settings }, gateIds, { orgId: activeOrgId, role: userRole });
        const fiscalStart = fiscalStartOf(settings?.fiscalYearStart);
        return ids.map(id => homeReports.find(r => r.id === id)).filter(Boolean).map(r => ({
            report: r,
            chartType: REPORT_CHARTS.some(c => c.id === r.chartType) ? r.chartType : 'table',
            result: r.config?.templateId ? null : runReport({ source: r.source, dims: r.dims || [], metrics: r.metrics || [], period: r.filters?.period || 'all', from: r.filters?.from || '', to: r.filters?.to || '', where: r.filters?.where || [], limit: 8 }, data, { fiscalStart }),
        }));
    }, [myProfile, homeReports, visibleAllPipelines, accounts, contacts, leads, activities, settings, userRole, myIdHere, activeOrgId]);
    const openPinnedReport = (r) => {
        try { localStorage.setItem('tab:reports:subTab', 'custom'); localStorage.setItem('tab:reports:openReport', r.id); } catch { /* storage unavailable */ }
        setActiveTab('reports');
    };
    const [calSrc, setCalSrc] = React.useState('all'); // 'all' | 'user' | 'org'
    // calendarConnect.js (state §0.160): who and which org are the server's to say.
    const startCalendarConnect = useCalendarConnect();
    const connectMyCalendar = () => startCalendarConnect({ provider: 'google', scope: 'user', from: 'home' });

    // Who may change CRM records (src/utils/roles.js): Admin, Manager, a rep. A
    // Dispatcher and ReadOnly view; the server's requireWrite is the boundary.
    const canEdit    = canEditCrm(userRole);

    // ── Date / greeting ──────────────────────────────────────
    const now        = new Date();
    // isoLocal, not toISOString(): the latter converts to UTC before formatting, so
    // west of Greenwich it returns TOMORROW's date all evening (UTC-5 from 7pm) and
    // east of it yesterday's all morning. todayStr drives todayTasks, so an evening
    // user saw tomorrow's tasks under "due today" and none of today's.
    const todayStr   = isoLocal(now);
    const today12    = new Date(todayStr + 'T12:00:00');
    // Company calendar (Settings → Company → Company calendar) acts as the corporate calendar.
    // Entries are stored as 'MMM D' (e.g. 'Jun 4'), so match on that.
    const todayMMMD = now.toLocaleString('en-US', { month: 'short' }) + ' ' + now.getDate();
    const todayCompanyEntries = [...(settings?.federalHolidays || []), ...(settings?.customHolidays || [])]
        .filter(h => h.date === todayMMMD);
    const hasCorpEvents = (calendarEvents || []).some(ev => ev.source === 'org') || todayCompanyEntries.length > 0;
    const firstName  = currentUser ? currentUser.split(' ')[0] : 'there';
    const hour       = now.getHours();
    const greeting   = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const dayNames   = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

    // Q and week come from utils/quarters.js, the same helper the Pipeline list
    // uses. This block previously computed `Math.floor(now.getMonth() / 3) + 1`,
    // a CALENDAR quarter that ignored settings.fiscalYearStart entirely: with an
    // October fiscal year, August rendered as Q3 when it is Q4. The fiscal rule was
    // in scope (getQuarter, from the context) and simply not called; the quota card
    // now reads quarters.js and pipelineReport.js directly (§0.84).
    //
    // The start is read by quarters.js's fiscalStartOf, as on every screen (state
    // §0.203): January when the company has set none.
    const fiscalStart = fiscalStartOf(settings?.fiscalYearStart);
    const todayQk     = quarterOf(todayStr, fiscalStart);
    const quarter     = todayQk ? todayQk.q : Math.floor(now.getMonth() / 3) + 1;

    // Weeks INTO the fiscal quarter, counted from its real first day. The old
    // `weekNum - (quarter - 1) * 13` assumed every quarter is exactly 13 weeks
    // from Jan 1, which drifts within a year and cannot follow a fiscal start.
    const qStart      = todayQk ? quarterStartDate(todayQk.fiscalYear, todayQk.q, fiscalStart) : new Date(now.getFullYear(), 0, 1);
    const qWeek       = Math.floor((today12 - qStart) / 86400000 / 7) + 1;
    const dateContext = `${dayNames[now.getDay()]}, ${monthNames[now.getMonth()]} ${now.getDate()} · Q${quarter} · Week ${qWeek}`;

    // ── Coaching notes addressed to me (state §0.82) ──────────────────────────
    // The server already limits the list to what I may see; this narrows it to
    // what is FOR me — a direct recipient, or my team — for the Home block and
    // the unread count. Authors and Admins read the wider list on the Sales
    // Manager tab.
    // My team is my own profile's (state §0.371): a rep's member list carries names alone, so Home never showed a team's note.
    const myTeamId        = myProfileHere?.teamId || null;
    const myCoachingNotes = sortNotes((coachingNotes || []).filter(n => isAddressedTo(n, currentUserId, myTeamId)));
    const unreadCoaching  = myCoachingNotes.filter(n => !isReadBy(n, currentUserId)).length;
    // "Mark read" (state §0.246, docs/design/refusal-sweep 7b; Jeff's Q1): a refusal is said in a press notice,
    // bottom-left, kept until its ✕ — it ignored its answer, and the note stayed unread with no word. An answer after
    // an org switch says nothing (the notices are cleared by the switch; the hook changes nothing on screen).
    const markNoteRead = async (n) => {
        const askedOrg = requestOrg();
        const r = await markCoachingNoteRead(n.id);
        // An answer that proves nothing may have marked it (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe).
        if (!r.ok && stillOrg(askedOrg)) setPressNotices(list => [...list, pressNoticeOf('Coaching note', r.unknown ? maybeSaid('It', 'marked read', r.error) : `Not marked read: ${r.error}`)]);
    };

    // ── Whose (state §0.350, guide §18b179 — B2 of the rep-deals rule; Jeff, 13 Dec: Q1, Q3, Q5 A) ─────────────
    // Home is the signed-in member's own, by owner id — my id once my row is this org's (myIdHere), every record
    // in this org — read from every loaded record, never through the Viewing slice (Q5): my deals and activities
    // are mine alone, an unassigned deal nobody's (Q1); my tasks are mine and the open pool (Q3). They read the
    // stored name and the slice: a renamed member's deals fell off, a namesake's counted, an unassigned deal was
    // every rep's, and an Admin's plate listed every member's tasks.
    const myOwn      = (rows) => recordsOf(myIdHere, rows, { orgId: activeOrgId });
    const mineOrOpen = (t) => isMineOrOpen(t, myIdHere, { orgId: activeOrgId });
    const myTasks    = (tasks || []).filter(mineOrOpen);

    // ── Task / calendar data ──────────────────────────────────
    const openTasks    = myTasks.filter(t => (t.status || (t.completed ? 'Completed' : 'Open')) !== 'Completed');
    const overdueTasks = openTasks.filter(t => t.dueDate && new Date(t.dueDate + 'T12:00:00') < today12);
    const todayTasks   = openTasks.filter(t => t.dueDate === todayStr);

    const todayCalEvents = calendarConnected && calendarEvents
        ? calendarEvents
            .filter(ev => {
                const d = ev.start?.date || ev.start?.dateTime?.split('T')[0];
                return d === todayStr;
            })
            .filter(ev => calSrc === 'all' || (ev.source || 'user') === calSrc)
            .sort((a,b) => (a.start?.dateTime||'').localeCompare(b.start?.dateTime||''))
        : [];

    // Everything the calendar returned that has not happened yet. `todayCalEvents`
    // only covers today, so on a quiet day it is empty and the calendar becomes
    // invisible — which is exactly what made a freshly connected calendar look
    // broken.
    const upcomingCalEvents = calendarConnected && calendarEvents
        ? calendarEvents
            .filter(ev => {
                const d = ev.start?.date || ev.start?.dateTime?.split('T')[0];
                return d && d >= todayStr;
            })
            .sort((a, b) => (a.start?.dateTime || a.start?.date || '').localeCompare(b.start?.dateTime || b.start?.date || ''))
        : [];
    const nextCalEvent = upcomingCalEvents.find(ev => {
        const d = ev.start?.date || ev.start?.dateTime?.split('T')[0];
        return d > todayStr;
    });

    // ── "On Your Plate" — unified ordered list ────────────────
    // Order: overdue tasks → today calendar events → today tasks
    // A task's line names its account by its links (accountRecords.js logAccountName, state §0.339): its own, its
    // deal's, its first contact's. It read `t.account` — no task has one — so a task on an account said only its type.
    const plateLinks = React.useMemo(() => accountLinks({ accounts, deals: opportunities, contacts }), [accounts, opportunities, contacts]);
    const taskAccount = (t) => logAccountName(t, plateLinks, opportunities, { viaContacts: true });
    const plate = [];

    overdueTasks.forEach(t => {
        plate.push({
            type:      'task',
            urgency:   'overdue',
            timeLabel: 'Overdue',
            timeColor: T.danger,
            title:     t.title,
            sub:       [t.type, taskAccount(t)].filter(Boolean).join(' · ') || 'Task',
            arr:       null,
            stage:     null,
            ctaLabel:  'View task',
            onClick:   () => { setTaskRailId(t.id || t._id); setTaskRailMode('view'); },
            item:      t,
            isMeeting: false,
        });
    });

    todayCalEvents.forEach(ev => {
        const timeStr   = ev.start?.dateTime
            ? new Date(ev.start.dateTime).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})
            : 'All day';
        const linkedOpp = ev.oppId ? visibleAllPipelines.find(o => o.id === ev.oppId) : null;
        plate.push({
            type:      'meeting',
            urgency:   'meeting',
            timeLabel: timeStr,
            timeColor: T.inkMid,
            title:     ev.summary,
            sub:       (ev.source === 'org' ? 'Corporate · ' : '') + (ev.attendees?.[0]?.displayName || ev.location || 'Meeting'),
            arr:       linkedOpp ? parseFloat(linkedOpp.arr)||0 : null,
            stage:     linkedOpp?.stage || null,
            // "Open prep" wires to Meeting Prep panel
            ctaLabel:  linkedOpp ? 'Open prep' : null,
            onClick: linkedOpp
                ? () => {
                    setMeetingPrepEvent(ev);
                    setMeetingPrepOppId(linkedOpp.id);
                    setMeetingPrepOpen(true);
                }
                : null,
            item:      ev,
            isMeeting: true,
        });
    });

    // Corporate: company-calendar entries (holidays / company days) for today
    if (calSrc !== 'user') {
        todayCompanyEntries.forEach(h => {
            plate.push({
                type: 'meeting', urgency: 'meeting',
                timeLabel: 'All day', timeColor: T.inkMid,
                title: h.name, sub: 'Corporate · Company calendar',
                arr: null, stage: null, ctaLabel: null, onClick: null,
                item: h, isMeeting: true,
            });
        });
    }

    todayTasks.filter(t => !overdueTasks.includes(t)).forEach(t => {
        const relOpp = t.opportunityId ? visibleAllPipelines.find(o => o.id === t.opportunityId) : null;
        plate.push({
            type:      'task',
            urgency:   'today',
            timeLabel: t.dueTime || 'Today',
            timeColor: T.inkMid,
            title:     t.title,
            sub:       [t.type, taskAccount(t)].filter(Boolean).join(' · ') || 'Task',
            arr:       relOpp ? parseFloat(relOpp.arr)||0 : null,
            stage:     relOpp?.stage || null,
            ctaLabel:  relOpp ? 'Open deal' : 'View task',
            onClick: relOpp
                ? () => { setEditingOpp(relOpp); setShowModal(true); }
                : () => { setTaskRailId(t.id || t._id); setTaskRailMode('view'); },
            item:      t,
            isMeeting: false,
        });
    });

    const plateCount   = plate.length;
    const overdueCount = overdueTasks.length;

    // ── Quota data — THIS fiscal quarter's (state §0.84) ──────────────────────
    // The card divided the annual quota by four (a quarterly-plan user read $0)
    // and summed every Closed Won deal the rep ever had against it. Now: the
    // quarter's own figure and the deals won by close day inside it — one rule,
    // quarterAttainment, Sales Manager's and the digest's (§0.84, §0.328, §0.350) — and
    // commit = the call typed for the quarter, else closed plus the open deals forecast to close in it that are called commit
    // or, with no forecast category, sit in the org's last two open stages (commitOf, §0.370; laneReader, §0.301) — not
    // the typed list 'Negotiation','Closing',… which named stages no deal is in.
    //
    // Fiscal quarter window (currentQuarter), not the calendar one. With an October fiscal start the
    // two happen to coincide because the boundaries line up; with a start month of
    // 2, 3, 5, 6, 8, 9, 11 or 12 they do not. isoLocal rather than toISOString: the
    // latter converts to UTC first, so west of Greenwich it returns tomorrow's date
    // all evening.
    const period       = currentQuarter(fiscalStart, now);   // { q, fiscalYear, from, to } — the quarter todayQk names
    const quarterStart = period.from;
    const quarterEnd   = period.to;
    // The member's own row for this org (state §0.203): a rep's settings.users is the
    // directory, names only, so the card read $0 of $0. This quarter of THIS fiscal year's plan.
    const myUserObj      = myProfileHere;
    const quotaReady     = !!myProfileHere && !!activeOrgId && settingsOrgId === activeOrgId;

    // My own deals, every pipeline (state §0.328), by owner id (§0.350) — an Admin's and a Manager's too.
    const myOpps         = myOwn(opportunities);
    // The quarter's quota and wins by close day: Sales Manager's and the digest's rule, Home its third reader (§0.350).
    const { quota: quarterlyQuota, closedArr: myClosedWonARR, attainPct } = quarterAttainment(myUserObj, myOpps, period);
    const laneOf         = laneReader(settings);
    const myCommit       = commitOf(myUserObj, period.key, myClosedWonARR, openCommitArr(myOpps, laneOf, period));
    const myPlanSet      = quotaPlanOf(myUserObj, period.fiscalYear).set;
    // Who a quota can be set for (users.mjs): a Sales Rep, or a member who owns a deal here. For anyone else, with no plan
    // held, the card is left out — "No quota set" read as something missing (state §0.370). It waits while not known.
    const showQuota      = !quotaReady || userRole === 'User' || myPlanSet || dealOwnerIds(opportunities, activeOrgId).has(myIdHere);

    // The quarter's name the way the Sales Manager header and every report say
    // it. The old label was the FIRST forecast bucket's — whichever quarter held
    // the first dated deal — so "Closing Q1 2027" could sit over this quarter's count.
    const qLabel = todayQk ? `Q${todayQk.q} FY${todayQk.fiscalYear}` : `Q${quarter}`;

    // ── Pipeline summary (greeting subline) ───────────────────
    const activeMyOpps = myOpps.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
    const activePipelineARR = activeMyOpps.reduce((s,o) => s+(parseFloat(o.arr)||0), 0);

    // Closing this quarter (for "This Week" 4th tile) — the fiscal window is
    // computed with the quota data above (§0.84).
    const closingThisQ = myOpps.filter(o => {
        const cd = o.forecastedCloseDate || o.closeDate || '';
        return cd >= quarterStart && cd <= quarterEnd && !['Closed Won','Closed Lost'].includes(o.stage);
    });
    const closingThisQARR = closingThisQ.reduce((s,o) => s+(parseFloat(o.arr)||0), 0);

    // ── Activity feed ─────────────────────────────────────────
    // Mine regardless of role — Home is a personal dashboard (by owner id, §0.350)
    const myActivities = myOwn(activities);

    const roster = rosterById(settings?.users);   // the team, read before Home is drawn (TAB_LISTS.home)
    const recentFeed = [...myActivities]
        .sort((a,b) => (b.date||'').localeCompare(a.date||''))
        .slice(0, 5);

    const fmtRelDate = (dateStr) => {
        if (!dateStr) return '';
        const d = new Date(dateStr + 'T12:00:00');
        const diffDays = daysSince(dateStr, now);   // calendar days (state §0.240): it read -1 before noon
        if (diffDays == null) return '';
        if (diffDays === 0) return 'Today';
        if (diffDays === 1) return '1d ago';
        if (diffDays < 7)  return diffDays + 'd ago';
        if (diffDays < 30) return Math.floor(diffDays/7) + 'wk ago';
        return d.toLocaleDateString('en-US',{month:'short',day:'numeric'});
    };

    // ── "This Week" stats ─────────────────────────────────────
    const weekStart = new Date(now);
    weekStart.setDate(now.getDate() - now.getDay());
    weekStart.setHours(0,0,0,0);
    // Local midnight Sunday. toISOString() happens to survive this in negative UTC
    // offsets and loses a day in positive ones (Tokyo midnight is the previous day
    // in UTC), so it was right in Chicago and wrong in Sydney.
    const weekStartStr = isoLocal(weekStart);

    const prevWeekStart = new Date(weekStart);
    prevWeekStart.setDate(weekStart.getDate() - 7);
    const prevWeekEnd = new Date(weekStart);
    prevWeekEnd.setMilliseconds(-1);
    const prevWeekStartStr = isoLocal(prevWeekStart);
    // prevWeekEnd is Saturday 23:59:59.999 LOCAL, which in UTC-5 is Sunday 04:59
    // UTC — so toISOString() returned THIS Sunday and the previous-week range ran
    // [lastSunday .. thisSunday] inclusive, overlapping the current week by a day.
    // Today's activities were counted in both, inflating prevWeekActs and skewing
    // the delta arrow on the "This week" tile.
    const prevWeekEndStr   = isoLocal(prevWeekEnd);

    const weekActs      = myActivities.filter(a => a.date >= weekStartStr);
    const prevWeekActs  = myActivities.filter(a => a.date >= prevWeekStartStr && a.date <= prevWeekEndStr);
    const actDelta      = weekActs.length - prevWeekActs.length;

    const weekCompletedTasks = myTasks.filter(t => {
        const done = t.status === 'Completed' || t.completed;
        const comp = dayOf(t.completedDate || t.updatedAt);   // an instant by the member's day, not UTC's (state §0.427)
        return done && comp >= weekStartStr;
    });
    const stillOpenTasks = openTasks.length;

    const dealsAdvanced = myOpps.filter(o => {
        const sc = o.stageChangedDate || '';
        return sc >= weekStartStr && !['Closed Won','Closed Lost'].includes(o.stage);
    });
    const advancedNames = dealsAdvanced.slice(0,3).map(o => (o.opportunityName || o.account || '').split(' — ')[0]).join(', ');

    // ── "Worth Your Attention" ────────────────────────────────
    const worthAttention = (() => {
        const items = [];
        const activeOpps = myOpps.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
        const directory = contactIndex(contacts);   // the caller's contacts, indexed once for every deal below

        activeOpps.forEach(opp => {
            const oppActs     = (activities||[]).filter(a => a.opportunityId === opp.id).sort((a,b) => (b.date||'').localeCompare(a.date||''));
            const lastActDate = oppActs[0]?.date || opp.createdDate;
            const daysSinceAct = lastActDate ? daysSince(lastActDate, now) : null;
            const arr          = parseFloat(opp.arr) || 0;
            const name         = opp.opportunityName || opp.account || 'Unnamed';

            // Stalled
            if (daysSinceAct !== null && daysSinceAct >= 14) {
                items.push({
                    id: `stale-${opp.id}`, priority: daysSinceAct >= 21 ? 0 : 1,
                    category: 'Stalled deal', categoryColor: T.danger,
                    title: `${name} — ${daysSinceAct} days silent`,
                    body: `${fmtArr(arr)} in ${opp.stage} stage. Last ${oppActs[0]?.type?.toLowerCase() || 'email'} unanswered.`,
                    onClick: () => { setEditingOpp(opp); setShowModal(true); },
                    borderColor: T.danger,
                });
            }
            // Missing stakeholder (state §0.192): two or more people on a $20k deal and fewer
            // than two of them engaged — by the contact ids its activities carry. It read
            // activity.contactName, which no activity has, so it fired on every such deal, and
            // its title claimed an economic buyer it never looked for (Jeff, 9 Oct: "Reword,
            // same rule").
            const committee = dealCommittee(opp, directory, oppActs);
            const engagedHere = committee.filter(p => p.engagement.count > 0);
            if (committee.length >= 2 && engagedHere.length < 2 && arr >= 20000) {
                items.push({
                    id: `coverage-${opp.id}`, priority: 2,
                    category: 'Missing stakeholder', categoryColor: T.warn,
                    title: `${name} has ${committee.length} contacts, ${engagedHere.length} engaged`,
                    body: `${committee.find(p => p.engagement.count === 0 && p.name)?.name || 'Key contact'} not engaged.`,
                    onClick: () => { setEditingOpp(opp); setShowModal(true); },
                    borderColor: T.warn,
                });
            }
            // Velocity win
            const createdDays = opp.createdDate ? daysSince(opp.createdDate, now) : null;
            const stageCount  = (opp.stageHistory||[]).length;
            if (createdDays !== null && createdDays <= 14 && stageCount >= 2) {
                items.push({
                    id: `velocity-${opp.id}`, priority: 3,
                    category: 'Velocity win', categoryColor: T.ok,
                    title: `${name} moved ${opp.stageHistory?.[opp.stageHistory.length-2]?.stage || 'stage'} → ${opp.stage} in ${createdDays} days`,
                    // Only what is true (AI scoring batch 3 — Jeff, 17 Nov, Q4): it claimed "your avg (14d)", a fixed 14.
                    body: `${stageCount} stage moves in its first ${createdDays} ${createdDays === 1 ? 'day' : 'days'}. Keep the pace.`,
                    onClick: () => { setEditingOpp(opp); setShowModal(true); },
                    borderColor: T.ok,
                });
            }
        });

        return items.sort((a,b) => a.priority - b.priority).slice(0, 3);
    })();

    // ── Urgency left-border color ─────────────────────────────
    const urgencyBorder = (urgency) => {
        if (urgency === 'overdue')  return T.danger;
        if (urgency === 'meeting') return T.info;
        return T.warn;
    };

    // ─────────────────────────────────────────────────────────
    // The SPIFFs card — the roles that read claims: in the right column, or on a phone at the foot of its one.
    const spiffCard = claimReadOf(userRole) !== 'none' && (
        <SpiffPanel
            key={activeOrgId}
            spiffs={settings.spiffs}
            claims={claimsOfMember(spiffClaims, { id: myIdHere, name: myProfileHere?.name })}   // mine by my member id; one filed before it by my name in this org (state §0.367)
            unread={unreadWords(loads, ['spiffClaims'])}
        />
    );

    return (
        <div className="tab-page" style={{ gap: 0, padding: 0, background: T.bg, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>

            {/* ── Greeting header ── */}
            <div style={{ padding: '1.5rem 2rem 1.125rem', borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0 }}>
                <div style={{ fontSize: '1.875rem', fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, color: T.ink, letterSpacing: '-0.5px', lineHeight: 1.15, marginBottom: '0.25rem' }}>
                    {greeting},{' '}
                    <span style={{ fontWeight: 600 }}>{firstName}.</span>
                    {(overdueCount > 0 || plateCount > 0) && (
                        <span style={{ marginLeft: '1rem', fontSize: '0.9375rem', fontFamily: T.sans, fontStyle: 'normal', fontWeight: 400, color: T.inkMid, verticalAlign: 'baseline' }}>
                            {overdueCount > 0 && <span style={{ color: T.danger, fontWeight: 600 }}>{overdueCount} overdue</span>}
                            {overdueCount > 0 && plateCount > overdueCount && <span style={{ color: T.borderStrong }}> · </span>}
                            {plateCount > overdueCount && <span>{plateCount - overdueCount} on your plate today</span>}
                        </span>
                    )}
                </div>

                {/* Date context + pipeline summary */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <div style={{ fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans }}>{dateContext}</div>
                    {activePipelineARR > 0 && (
                        <>
                            <div style={{ width: '1px', height: '12px', background: T.border }}/>
                            <div style={{ fontSize: '0.75rem', color: T.inkMid, fontFamily: T.sans }}>
                                <span style={{ fontWeight: 600, color: T.ink }}>{fmtArr(activePipelineARR)}</span>
                                {' '}pipeline
                                {' · '}
                                <span style={{ fontWeight: 600, color: T.ink }}>{activeMyOpps.length}</span>
                                {' '}open {activeMyOpps.length === 1 ? 'deal' : 'deals'}
                                {closingThisQ.length > 0 && (
                                    <span style={{ color: T.inkMuted }}>
                                        {' · '}
                                        <span style={{ color: T.ok, fontWeight: 600 }}>{closingThisQ.length}</span>
                                        {' '}closing {qLabel}
                                    </span>
                                )}
                            </div>
                        </>
                    )}
                </div>
            </div>

            {/* ── Main body: two columns ── */}
            <div style={{
                flex: 1, display: 'grid',
                gridTemplateColumns: isMobile ? '1fr' : '1fr 300px',
                gap: 0, overflow: 'hidden',
            }}>

                {/* ── LEFT COLUMN ── */}
                <div style={{ overflowY: 'auto', padding: '1.5rem 1.75rem 2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>

                    {/* ON YOUR PLATE */}
                    <div>
                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.625rem' }}>
                            <div style={eyebrow()}>On your plate</div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                {hasCorpEvents && (
                                    <div style={{ display: 'flex', border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                                        {[{ k: 'all', l: 'Both' }, { k: 'user', l: 'Mine' }, { k: 'org', l: 'Corporate' }].map(o => (
                                            <button key={o.k} onClick={() => setCalSrc(o.k)} style={{ padding: '3px 9px', fontSize: '0.6875rem', fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, border: 'none', background: calSrc === o.k ? T.ink : T.surface, color: calSrc === o.k ? '#fbf8f3' : T.inkMid }}>{o.l}</button>
                                        ))}
                                    </div>
                                )}
                                <div style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>Ordered by time · urgency</div>
                            </div>
                        </div>

                        {plate.length === 0 ? (
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '2rem', textAlign: 'center' }}>
                                <div style={{ color: T.inkMuted, fontSize: '0.875rem', fontFamily: T.sans, marginBottom: '0.75rem' }}>
                                    All clear — nothing on your plate today.
                                </div>
                                {canEdit && (
                                    <button
                                        onClick={() => { setTaskRailId('new'); setTaskRailMode('new'); }}
                                        style={{ fontSize: '0.8125rem', color: T.goldInk, fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans }}>
                                        + Add a task
                                    </button>
                                )}
                            </div>
                        ) : (
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, overflow: 'hidden' }}>
                                <div style={{
                                    maxHeight: plate.length > 5 ? '325px' : 'none',
                                    overflowY: plate.length > 5 ? 'auto' : 'visible',
                                }}>
                                {plate.map((item, idx) => (
                                    <PlateRow
                                        key={idx}
                                        item={item}
                                        idx={idx}
                                        total={plate.length}
                                        urgencyBorder={urgencyBorder}
                                        getStageColor={getStageColor}
                                        T={T}
                                        fmtArr={fmtArr}
                                    />
                                ))}
                                </div>
                            </div>
                        )}
                    </div>

                    {/* NOTES FROM YOUR MANAGER — coaching notes addressed to me (state §0.82). A failed load is said, never
                        hidden as if there were none (state §0.246, Jeff's Q17). */}
                    {coachingNotesError && (
                        <div>
                            <div style={{ ...eyebrow(T.goldInk), marginBottom: '0.625rem' }}>Notes from your manager</div>
                            <div role="alert" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '0.75rem 1rem', fontSize: '0.8125rem', color: T.danger, fontFamily: T.sans, lineHeight: 1.45 }}>
                                {notesUnreadWords(coachingNotesError)}
                            </div>
                        </div>
                    )}
                    {!coachingNotesError && myCoachingNotes.length > 0 && (
                        <div>
                            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.625rem' }}>
                                <div style={eyebrow(T.goldInk)}>Notes from your manager</div>
                                {unreadCoaching > 0 && <div style={{ fontSize: '0.6875rem', color: T.goldInk, fontWeight: 600, fontFamily: T.sans }}>{unreadCoaching} unread</div>}
                            </div>
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, overflow: 'hidden' }}>
                                {myCoachingNotes.slice(0, 5).map((n, i) => {
                                    const unread = !isReadBy(n, currentUserId);
                                    return (
                                        <div key={n.id} style={{ display: 'flex', gap: 12, alignItems: 'flex-start', padding: '0.75rem 1rem', borderBottom: i < Math.min(myCoachingNotes.length, 5) - 1 ? `1px solid ${T.border}` : 'none', background: unread ? 'rgba(200,185,154,0.10)' : 'transparent' }}>
                                            <div style={{ width: 8, height: 8, borderRadius: '50%', marginTop: 6, background: unread ? T.goldInk : 'transparent', border: `1px solid ${unread ? T.goldInk : T.border}`, flexShrink: 0 }} />
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans }}>
                                                    {n.authorName || 'Your manager'} · {n.date ? new Date(n.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : ''}
                                                    {n.teamId ? ` · ${audienceLabel(n, settings?.users || [], settings?.teams || [])}` : ''}
                                                </div>
                                                <div style={{ fontSize: '0.875rem', color: T.ink, fontFamily: T.sans, marginTop: 2, lineHeight: 1.45 }}>{n.text}</div>
                                            </div>
                                            {unread && (
                                                <button onClick={() => markNoteRead(n)}
                                                    style={{ fontSize: '0.75rem', color: T.goldInk, fontWeight: 600, background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, flexShrink: 0 }}>
                                                    Mark read
                                                </button>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* THIS WEEK */}
                    <div>
                        <div style={{ ...eyebrow(), marginBottom: '0.625rem' }}>This week</div>
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
                            {/* Activities */}
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '0.875rem 1rem' }}>
                                <div style={{ ...eyebrow(), marginBottom: '0.3rem' }}>Activities</div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '1.75rem', fontWeight: '700', color: T.ink, fontFamily: T.sans, lineHeight: 1 }}>{weekActs.length}</span>
                                    {actDelta !== 0 && (
                                        <span style={{ fontSize: '0.75rem', color: actDelta > 0 ? T.ok : T.danger, fontWeight: '600', fontFamily: T.sans }}>
                                            {actDelta > 0 ? '+' : ''}{actDelta} vs last wk
                                        </span>
                                    )}
                                </div>
                            </div>
                            {/* Tasks completed */}
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '0.875rem 1rem' }}>
                                <div style={{ ...eyebrow(), marginBottom: '0.3rem' }}>Tasks done</div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '1.75rem', fontWeight: '700', color: T.ink, fontFamily: T.sans, lineHeight: 1 }}>{weekCompletedTasks.length}</span>
                                    {stillOpenTasks > 0 && (
                                        <span style={{ fontSize: '0.75rem', color: T.inkMid, fontFamily: T.sans }}>
                                            {stillOpenTasks} open
                                        </span>
                                    )}
                                </div>
                            </div>
                            {/* Deals advanced */}
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '0.875rem 1rem' }}>
                                <div style={{ ...eyebrow(), marginBottom: '0.3rem' }}>Deals advanced</div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '1.75rem', fontWeight: '700', color: T.ink, fontFamily: T.sans, lineHeight: 1 }}>{dealsAdvanced.length}</span>
                                    {advancedNames && (
                                        <span style={{ fontSize: '0.75rem', color: T.inkMid, fontFamily: T.sans, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100px' }}>{advancedNames}</span>
                                    )}
                                </div>
                            </div>
                            {/* Closing this quarter — NEW */}
                            <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '0.875rem 1rem' }}>
                                <div style={{ ...eyebrow(T.goldInk), marginBottom: '0.3rem' }}>Closing {qLabel}</div>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: '0.5rem', flexWrap: 'wrap' }}>
                                    <span style={{ fontSize: '1.75rem', fontWeight: '700', color: T.ink, fontFamily: T.sans, lineHeight: 1 }}>{closingThisQ.length}</span>
                                    {closingThisQARR > 0 && (
                                        <span style={{ fontSize: '0.75rem', color: T.inkMid, fontFamily: T.sans }}>
                                            {fmtArr(closingThisQARR)}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* WORTH YOUR ATTENTION */}
                    {worthAttention.length > 0 && (
                        <div>
                            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.625rem' }}>
                                <div style={eyebrow()}>Worth your attention</div>
                                {worthAttention.length >= 3 && (
                                    <button
                                        onClick={() => setActiveTab('pipeline')}
                                        style={{ fontSize: '0.75rem', color: T.goldInk, fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans }}>
                                        See all →
                                    </button>
                                )}
                            </div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '0.75rem' }}>
                                {worthAttention.map(item => (
                                    <div key={item.id} onClick={item.onClick}
                                        style={{ background: T.surface, border: `1px solid ${T.border}`, borderLeft: `3px solid ${item.borderColor}`, borderRadius: `0 ${T.rSm}px ${T.rSm}px 0`, padding: '0.875rem 1rem', cursor: 'pointer', transition: 'background 0.1s' }}
                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                        onMouseLeave={e => e.currentTarget.style.background = T.surface}>
                                        <div style={{ fontSize: '0.5625rem', fontWeight: '700', color: item.categoryColor, letterSpacing: '0.07em', textTransform: 'uppercase', marginBottom: '0.375rem', fontFamily: T.sans }}>{item.category}</div>
                                        <div style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink, lineHeight: 1.35, marginBottom: '0.375rem', fontFamily: T.sans }}>{item.title}</div>
                                        <div style={{ fontSize: '0.75rem', color: T.inkMid, lineHeight: 1.5, fontFamily: T.sans }}>{item.body}</div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* PINNED REPORTS (state §0.135) — saved reports pinned from the library, run over what this viewer's role reads in Reports */}
                    {(pinnedReports.length > 0 || (hasPins && homeReportsUnread)) && (
                        <div>
                            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', marginBottom: '0.625rem' }}>
                                <div style={eyebrow()}>Pinned reports</div>
                                <button onClick={() => { try { localStorage.setItem('tab:reports:subTab', 'custom'); } catch { /* storage unavailable */ } setActiveTab('reports'); }}
                                    style={{ fontSize: '0.75rem', color: T.goldInk, fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans }}>
                                    Manage in Reports →
                                </button>
                            </div>
                            {homeReportsUnread && (
                                <div role="alert" style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: '0.625rem', fontSize: '0.75rem', color: T.danger, fontWeight: 600, fontFamily: T.sans }}>
                                    <span style={{ flex: 1, minWidth: 0 }}>Your pinned reports could not be loaded — {homeReportsUnread}</span>
                                    <button onClick={() => setHomeReportsReads(n => n + 1)} style={{ padding: '5px 12px', fontSize: '0.75rem', fontWeight: 600, background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Try again</button>
                                </div>
                            )}
                            <div style={{ display: 'grid', gridTemplateColumns: isMobile ? '1fr' : 'repeat(2, 1fr)', gap: '0.75rem' }}>
                                {pinnedReports.map(({ report: r, result, chartType }) => (
                                    <div key={r.id} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rSm, padding: '0.875rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem', minWidth: 0 }}>
                                        <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 }}>
                                            <div style={{ minWidth: 0 }}>
                                                <div style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink, fontFamily: T.sans, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.name}</div>
                                                <div style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>{r.source || 'Opportunities'}{r.ownerName ? ` · ${r.ownerName}` : ''}</div>
                                            </div>
                                            <button onClick={() => openPinnedReport(r)} style={{ fontSize: '0.75rem', color: T.goldInk, fontWeight: '600', background: 'none', border: 'none', cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' }}>Open →</button>
                                        </div>
                                        {result && unreadWords(loads, REPORT_LISTS[r.source] || REPORT_LISTS.Opportunities)
                                            ? <div role="status" style={{ fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans }}>{unreadWords(loads, REPORT_LISTS[r.source] || REPORT_LISTS.Opportunities)}</div>
                                            : result
                                            ? <ReportChart result={result} chartType={chartType}/>
                                            : <div style={{ fontSize: '0.75rem', color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic' }}>A template report — open it in Reports.</div>}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Calendar status. Meetings are folded into ON YOUR PLATE rather
                        than shown as a calendar, so on a day with no meetings there was
                        previously nothing here at all — a freshly connected calendar
                        looked identical to no calendar. This strip is the one place that
                        always says which it is. A read that failed says so — never
                        "Connect", never a count (state §0.249, review fixes). */}
                    {calendarError ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '10px 12px', marginTop: '0.25rem' }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: T.danger, flexShrink: 0 }}/>
                            <div role="alert" style={{ flex: 1, minWidth: 0, fontSize: '0.8125rem', color: T.danger, fontWeight: 600, fontFamily: T.sans }}>{calendarError}</div>
                            {fetchCalendarEvents && (
                                <button onClick={() => fetchCalendarEvents()} style={{ padding: '5px 12px', fontSize: '0.75rem', fontWeight: 600, background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Try again</button>
                            )}
                        </div>
                    ) : !calendarConnected && (calendarLoading || !calendarRead) ? (
                        // A read in flight with no connection known — the first, or a Try again after one that failed
                        // (state §0.249, review fixes, round 2): checking, never "Connect" over a read not yet answered.
                        // Nor over a calendar never read in this org (round 3): Home's first frame, before App's effect
                        // starts its read (App.jsx, the Home tab's auto-fetch), says checking too.
                        <div role="status" style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '10px 12px', marginTop: '0.25rem' }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: T.inkMuted, flexShrink: 0 }}/>
                            <div style={{ flex: 1, minWidth: 0, fontSize: '0.8125rem', color: T.inkMid, fontFamily: T.sans }}>Checking your calendar…</div>
                        </div>
                    ) : !calendarConnected ? (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.surface, border: `1px dashed ${T.borderStrong}`, borderRadius: T.rMd, padding: '10px 12px', marginTop: '0.25rem' }}>
                            <div style={{ flex: 1, fontSize: '0.8125rem', color: T.inkMid, fontFamily: T.sans }}>Connect your calendar to see your meetings on Home.</div>
                            <button onClick={connectMyCalendar} style={{ padding: '5px 12px', fontSize: '0.75rem', fontWeight: 600, background: T.ink, color: '#fbf8f3', border: 'none', borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Connect calendar</button>
                        </div>
                    ) : (
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '10px 12px', marginTop: '0.25rem' }}>
                            <span style={{ width: 7, height: 7, borderRadius: '50%', background: calendarPartial ? T.warn : T.ok, flexShrink: 0 }}/>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontSize: '0.8125rem', color: T.ink, fontWeight: 600, fontFamily: T.sans }}>
                                    {todayCalEvents.length > 0
                                        ? `${todayCalEvents.length} meeting${todayCalEvents.length === 1 ? '' : 's'} today`
                                        : calendarPartial ? 'No meetings today in the calendars that were read' : 'Calendar connected — no meetings today'}
                                </div>
                                {/* The calendars that could not be read, beside what the others hold (state §0.421). */}
                                {calendarPartial && <div role="alert" style={{ fontSize: '0.75rem', color: T.danger, fontWeight: 600, marginTop: 2, fontFamily: T.sans }}>{calendarPartial}</div>}
                                <div style={{ fontSize: '0.75rem', color: T.inkMuted, marginTop: 2, fontFamily: T.sans }}>
                                    {nextCalEvent
                                        ? `Next: ${nextCalEvent.summary || 'Untitled'} · ${new Date((nextCalEvent.start?.dateTime || (nextCalEvent.start?.date + 'T12:00:00'))).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}`
                                        : calendarPartial ? 'Nothing else in the next 7 days in the calendars that were read.'
                                        : upcomingCalEvents.length === 0
                                            ? 'Nothing scheduled in the next 7 days.'
                                            : 'Nothing further scheduled this week.'}
                                </div>
                            </div>
                            {calendarLoading && (
                                <span style={{ fontSize: '0.6875rem', color: T.inkMuted, fontFamily: T.sans }}>Refreshing…</span>
                            )}
                            {calendarPartial && !calendarLoading && (
                                <button onClick={() => fetchCalendarEvents()} style={{ padding: '5px 12px', fontSize: '0.75rem', fontWeight: 600, background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>Try again</button>
                            )}
                        </div>
                    )}

                    {/* A phone draws no right column: the card stands last in the one it has, clear of the tab bar (state §0.412). */}
                    {isMobile && <div style={{ paddingBottom: '1.5rem' }}>{spiffCard}</div>}

                </div>

                {/* ── RIGHT COLUMN ── */}
                {!isMobile && (
                    <div style={{
                        borderLeft: `1px solid ${T.border}`,
                        background: T.surface,
                        overflowY: 'auto',
                        padding: '1.5rem 1.25rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '1.25rem',
                        flexShrink: 0,
                    }}>

                        {/* QUOTA */}
                        {showQuota && <QuotaBar
                            closedArr={myClosedWonARR}
                            commit={myCommit.value}
                            commitEstimated={myCommit.estimated}
                            quota={quarterlyQuota}
                            planSet={myPlanSet}
                            attainPct={attainPct}
                            label={`${qLabel} Quota`}
                            ready={quotaReady}
                        />}

                        {spiffCard}

                        {/* QUICK LOG */}
                        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, padding: '1rem 1.25rem' }}>
                            <div style={{ ...eyebrow(), marginBottom: '0.75rem' }}>Quick log</div>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
                                {[
                                    { label: 'Call',    icon: '☎', fn: () => { setActivityInitialContext({ type: 'Call' }); setEditingActivity(null); setShowActivityModal(true); } },
                                    { label: 'Email',   icon: '✉', fn: () => { setActivityInitialContext({ type: 'Email' }); setEditingActivity(null); setShowActivityModal(true); } },
                                    { label: 'Meeting', icon: '▶', fn: () => { setActivityInitialContext({ type: 'Meeting' }); setEditingActivity(null); setShowActivityModal(true); } },
                                    { label: 'Note',    icon: '◻', fn: () => { setActivityInitialContext({ type: 'Note' }); setEditingActivity(null); setShowActivityModal(true); } },
                                ].map(({ label, icon, fn }) => (
                                    <button key={label} onClick={canEdit ? fn : undefined}
                                        style={{
                                            display: 'flex', alignItems: 'center', gap: '0.5rem',
                                            justifyContent: 'center',
                                            padding: '0.5rem 0.75rem',
                                            background: T.bg, border: `1px solid ${T.border}`,
                                            borderRadius: T.rSm, color: T.ink,
                                            fontSize: '0.8125rem', fontWeight: '500',
                                            cursor: canEdit ? 'pointer' : 'not-allowed',
                                            fontFamily: T.sans, transition: 'background 0.1s, border-color 0.1s',
                                            opacity: canEdit ? 1 : 0.5,
                                        }}
                                        onMouseEnter={e => { if (canEdit) { e.currentTarget.style.background = T.surface2; e.currentTarget.style.borderColor = T.borderStrong; } }}
                                        onMouseLeave={e => { e.currentTarget.style.background = T.bg; e.currentTarget.style.borderColor = T.border; }}>
                                        <span style={{ fontSize: '0.875rem', color: T.inkMid }}>{icon}</span>
                                        {label}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* ACTIVITY FEED */}
                        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.rMd, overflow: 'hidden' }}>
                            <div style={{ padding: '0.875rem 1.25rem', borderBottom: `1px solid ${T.border}` }}>
                                <div style={eyebrow()}>Recent activity</div>
                            </div>
                            {recentFeed.length === 0 ? (
                                <div style={{ padding: '1.5rem', textAlign: 'center', color: T.inkMuted, fontSize: '0.8125rem', fontFamily: T.sans }}>No recent activity</div>
                            ) : (
                                <div>
                                    {recentFeed.map((act, idx) => {
                                        // whose, by id — the owner's current name (state §0.350, Q4); every row here is mine
                                        const name     = ownerWords(ownerShownOf(act, roster, 'activity'));
                                        const initials = name.split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase();
                                        const relOpp   = act.opportunityId ? visibleAllPipelines.find(o => o.id === act.opportunityId) : null;

                                        return (
                                            <div key={act.id || idx} style={{
                                                display: 'flex', gap: '0.625rem',
                                                padding: '0.75rem 1.25rem',
                                                borderBottom: idx < recentFeed.length - 1 ? `1px solid ${T.border}` : 'none',
                                            }}>
                                                <div style={{
                                                    width: '28px', height: '28px', borderRadius: '50%',
                                                    background: avatarBg(name), color: '#fef4e6',
                                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    fontSize: '10px', fontWeight: '700', flexShrink: 0,
                                                    fontFamily: T.sans, letterSpacing: '0.3px',
                                                }}>
                                                    {initials}
                                                </div>
                                                <div style={{ flex: 1, minWidth: 0 }}>
                                                    <div style={{ fontSize: '0.8125rem', color: T.ink, lineHeight: 1.4, fontFamily: T.sans }}>
                                                        <span style={{ fontWeight: '600' }}>{name}</span>
                                                        {' '}{act.type ? act.type.toLowerCase() : 'logged activity'}
                                                        {relOpp && <span style={{ color: T.inkMid }}> · {(relOpp.opportunityName || relOpp.account || '').split(' — ')[0]}</span>}
                                                        {act.notes && !relOpp && <span style={{ color: T.inkMid }}> — {act.notes.slice(0,60)}{act.notes.length > 60 ? '…' : ''}</span>}
                                                    </div>
                                                    <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: '2px', fontFamily: T.sans }}>{fmtRelDate(act.date)}</div>
                                                </div>
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>

                    </div>
                )}
            </div>
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  PlateRow — extracted to keep HomeTab render clean
// ─────────────────────────────────────────────────────────────
// A plate row draws no Complete (since 7ae0608, 5 Jun 2026): each row opens the task window, which completes the task
// and says why when it does not. Its dead handler and the plate's onComplete closures left (state §0.245,
// docs/design/refusal-sweep 2d; Jeff's Q5).
function PlateRow({ item, idx, total, urgencyBorder, getStageColor, T, fmtArr }) {
    const sc = item.stage && getStageColor ? getStageColor(item.stage) : { text: T.inkMuted };

    const baseBg = idx === 0 && item.urgency === 'overdue' ? 'rgba(156,58,46,0.03)' : 'transparent';
    return (
        <div
            onClick={item.onClick || undefined}
            onMouseEnter={item.onClick ? (e => { e.currentTarget.style.background = T.surface2; }) : undefined}
            onMouseLeave={item.onClick ? (e => { e.currentTarget.style.background = baseBg; }) : undefined}
            style={{
                display: 'flex', alignItems: 'center', gap: '1rem',
                padding: '0.875rem 1.125rem',
                borderBottom: idx < total - 1 ? `1px solid ${T.border}` : 'none',
                borderLeft: `3px solid ${urgencyBorder(item.urgency)}`,
                background: baseBg,
                transition: 'background 0.1s',
                cursor: item.onClick ? 'pointer' : 'default',
            }}>
            {/* Time / urgency label. Wide enough for the longest stage name on its own
                line ("Negotiation/Review", "Evaluation (Demo)") — at 68px the stage wrapped
                under the amount and its unbreakable word ran across the title column
                (Jeff's screenshot, 15 Sep); the ellipsis is the guard for anything longer. */}
            <div style={{ width: '136px', flexShrink: 0, minWidth: 0 }}>
                <div style={{ fontSize: '0.6875rem', fontWeight: '700', color: item.timeColor, textTransform: 'uppercase', letterSpacing: '0.04em', fontFamily: T.sans }}>
                    {item.timeLabel}
                </div>
                {item.arr > 0 && item.stage && (
                    <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: '2px', fontFamily: T.sans, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={`${fmtArr(item.arr)} · ${item.stage}`}>
                        <span>{fmtArr(item.arr)}</span>
                        <span style={{ display: 'block', color: sc.text || T.inkMuted, overflow: 'hidden', textOverflow: 'ellipsis' }}>{item.stage}</span>
                    </div>
                )}
            </div>

            {/* Content */}
            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: '0.9375rem', fontWeight: '600', color: T.ink, lineHeight: 1.3, fontFamily: T.sans, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.title}
                </div>
                <div style={{ fontSize: '0.8125rem', color: T.inkMid, marginTop: '2px', fontFamily: T.sans, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {item.sub}
                </div>
            </div>

            {/* CTA button */}
            {item.ctaLabel && item.onClick && (
                <button onClick={(e) => { e.stopPropagation(); item.onClick(); }} style={{
                    flexShrink: 0, padding: '0.375rem 0.875rem',
                    border: `1px solid ${T.border}`,
                    borderRadius: T.rSm, background: T.surface,
                    color: T.ink, fontSize: '0.8125rem', fontWeight: '600',
                    cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap',
                    transition: 'background 0.1s, border-color 0.1s',
                }}
                    onMouseEnter={e => { e.currentTarget.style.background = T.surface2; e.currentTarget.style.borderColor = T.borderStrong; }}
                    onMouseLeave={e => { e.currentTarget.style.background = T.surface; e.currentTarget.style.borderColor = T.border; }}>
                    {item.ctaLabel}
                </button>
            )}
        </div>
    );
}
