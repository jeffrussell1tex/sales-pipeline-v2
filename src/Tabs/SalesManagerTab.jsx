import React, { useState, useMemo, useEffect } from 'react';
import { audienceLabel, sortNotes, notesUnreadWords } from '../utils/coachingNotes';
import { useApp } from '../AppContext';
import { dbFetch, requestOrg, stillOrg } from '../utils/storage';
import { refusalWords, failureWords, maybeSaid } from '../utils/refusalWords.js';
import { todayLocal, daysSince } from '../utils/dateLocal';
import { currentQuarter, fiscalStartOf, fiscalMonthOf } from '../utils/quarters';
import { cleanQuotaPeriods, quotaPlanOf, quotaDraftRow, editQuotaDraft, checkQuotaSave, quotaRefusal, quotaYearsOffered } from '../utils/quotaPlan.js';
import { fiscalRange } from '../utils/reportPeriod';
import { closeDayInRange, quarterAttainment } from '../utils/pipelineReport';
import { withForecastCall, commitOf, openCommitArr, bestCaseOf } from '../utils/forecastCall';
import { paceOf, pacePctOf, paceWords, paceTone, earlyWords } from '../utils/quotaPace.js';   // Actual and Pace (state §0.370)
import { repHealth, HEALTH_WORDS, STUCK_DAYS } from '../utils/repHealth.js';   // the health score, the Monday digest's too
import { laneReader } from '../utils/stages.js';
import { figureToSave } from '../utils/forecastCall.js';   // a blur that changed nothing saves nothing (state §0.315)
import { T } from '../tokens.js';
import { useRegisterSave } from './settings/shared/useRegisterSave.js';
import { useGuardNote } from './settings/shared/useGuardNote.js';
import { guardFailureOf } from './settings/shared/leaveGuard.js';
import { writeSettings, takeLatestSettings } from './settings/shared/saveSettings.js';
import { listChanged, revsAfter } from '../utils/settingsRevs.js';
import { recordsOf, isOwnedBy, memberIdSet, inMembers, rosterById, ownerShownOf, ownerWords } from '../utils/recordOwner.js';
import { teamIdOfMember, teamMemberIds, territoryNamesOf, standsInTerritory } from '../utils/teamMembership.js';
import { sellersOf, isSalesRep, canCoach } from '../utils/sellers.js';
import { claimInMembers, claimRepNameOf, SPIFF_TYPES, spiffsRefused } from '../utils/spiffClaims.js';   // a SPIFF claim's member by id, drawn by their name now (state §0.367); the board's figures (§0.409)
import { commissionTiersRefused } from '../utils/settingsNumbers.js';
import { ROLE_OPTIONS } from '../utils/roles.js';

// ── V1 Design tokens ──────────────────────────────────────────

const fmtV = v => { const n = parseFloat(v)||0; return n >= 1e6 ? '$'+(n/1e6).toFixed(1)+'M' : n >= 1e3 ? '$'+Math.round(n/1e3)+'K' : '$'+n.toLocaleString(); };

const avatarBg = name => {
    const p = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
    let h = 0; for (let i = 0; i < (name||'').length; i++) h = (h*31 + (name||'').charCodeAt(i))|0;
    return p[Math.abs(h) % p.length];
};

const Avatar = ({ name, size=28 }) => {
    const initials = (name||'').split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase();
    return (
        <div style={{ width:size, height:size, borderRadius:'50%', background:avatarBg(name), color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:size*0.33, fontWeight:700, flexShrink:0 }}>
            {initials}
        </div>
    );
};

// Said on a quota row a Manager sees and only an Admin may set (users.mjs refuses it too, state §0.359).
const ADMIN_SETS = ' · quota set by an Admin';
// The word a row with no territory or team reads by: a Sales Rep's "AE", any other member's role by its label.
const roleWord = (rep) => rep.userType === 'User' ? 'AE' : (ROLE_OPTIONS.find(o => o.value === rep.userType)?.label || rep.userType);

// How many stuck deals the Today card lists — the longest-stuck first; the tile and the header count them all (§0.352).
export const STUCK_SHOWN = 8;

// The health bands as this tab draws them (repHealth.js decides them).
const HEALTH = {
    strong:  { label: 'STRONG +',      color: T.ok     },
    ontrack: { label: 'ON TRACK →',    color: T.ok     },
    behind:  { label: 'BEHIND PACE ↓', color: T.warn   },
    wobbly:  { label: 'WOBBLY ~',      color: T.warn   },
    risk:    { label: 'AT RISK ↓',     color: T.danger },
};
// A pace's colour: none while nothing is due, quiet in the early days, when it counts against no one.
const paceColor = p => T[paceTone(p)];

// ── Per-rep stats computation ─────────────────────────────────
// `period` is the current fiscal quarter from currentQuarter(): { q, fiscalYear, from, to }.
// Closed and quota are QUARTER-TO-DATE — the deals won inside it by close day
// (closeDayInRange, §0.75) against that quarter of THIS fiscal year's plan
// (userQuotaFor, state §0.203 — 0 when the year has none; quarterAttainment since §0.328). They used to be every Closed
// Won deal the rep ever had against the ANNUAL quota, under a header that names
// a quarter (state §0.80; Jeff's call). wonOpps and lostOpps stay all-time: the
// Team tab's win rate reads them.
// Whose a record is (state §0.351, B3 of the rep-deals rule): its owner id, in this org — recordsOf (recordOwner.js),
// the input the Monday digest hands quarterAttainment (digest.mjs). A rep's deals, logs and tasks by the stored name
// dropped a renamed rep's records and pooled two members of one name; an unassigned record is nobody's (Q1).
// Exported for its test (tests/record-owner.test.mjs MR4).
// `laneOf` (stages.js laneReader) says which open deals are commit; `byMonth`, that the company sets quotas by month.
export function buildRepStats(rep, opportunities, activities, tasks, period, orgId, { laneOf, byMonth }) {
    const day         = todayLocal();
    const theirs      = (rows) => recordsOf(rep, rows, { orgId });
    const allRepOpps  = theirs(opportunities);
    const activeOpps  = allRepOpps.filter(o => !['Closed Won','Closed Lost'].includes(o.stage));
    const wonOpps     = allRepOpps.filter(o => o.stage === 'Closed Won');
    const lostOpps    = allRepOpps.filter(o => o.stage === 'Closed Lost');
    const wonInQ      = wonOpps.filter(o => closeDayInRange(o, period.from, period.to));
    const pipelineArr = activeOpps.reduce((s,o) => s+(parseFloat(o.arr)||0), 0);

    // Closed, quota and attainment — this quarter's: one rule with the Monday team digest (state §0.328).
    const { quota, closedArr, attainPct } = quarterAttainment(rep, allRepOpps, period);

    // Commit and Best case — the rep's forecast call for THIS quarter, from
    // profile.forecastCalls keyed by quarter (state §0.84). `rep.commit` was a
    // key users.mjs never stored, so the ledger's Commit was 0 on every refresh,
    // and one number per rep could never reset when the quarter turned. With no
    // call typed each is an estimate, flagged for its cell: Commit is Home's
    // figure (commitOf, state §0.370), Best case 60% of open pipeline.
    const call     = commitOf(rep, period.key, closedArr, openCommitArr(activeOpps, laneOf, period));
    const commit   = call.value;
    const commitEstimated = call.estimated;
    const best     = bestCaseOf(rep, period.key, pipelineArr, Math.max(commit, closedArr));   // a typed Commit can stand below the wins
    const bestCase = best.value;
    const bestCaseEstimated = best.estimated;

    // Health and the warning — one rule with the Monday team digest (repHealth.js), the quota judged by Pace (state §0.370).
    const repActs     = theirs(activities);
    const repTasks   = theirs(tasks);
    const pace        = paceOf(rep, closedArr, period, day, { byMonth });
    const { score, band, trend, daysSinceAct, act7d, stuck, overdue: overdueCnt } =
        repHealth({ activities: repActs, openDeals: activeOpps, tasks: repTasks, day, attainPct, pace });
    const { label: healthLabel, color: healthColor } = HEALTH[band];

    return { rep, quota, closedArr, commit, commitEstimated, bestCase, bestCaseEstimated, pipelineArr, attainPct, pace, score, band, healthColor, healthLabel, trend, daysSinceAct, act7d, stuck, overdueCnt, wonOpps, wonInQ, lostOpps, activeOpps };
}

// ── QuotaRow ─────────────────────────────────────────────────
// One Sales Rep's quota plan for the board's fiscal year (state §0.203; Jeff, 15 Oct: "A rep has an annual quota
// that is broken down into 4 quarters ... It may ramp up into the year. the 4 quarters of quota do need to add up
// to their annual quota number", "some companies may do monthly quotas"): the yearly figure and its periods — four
// quarters, or twelve months grouped under their quarters — with what is left to allocate. The page's draft where
// typed, else the saved plan (quotaDraftRow). Module scope: inside the tab it would remount on every render and
// lose the input mid-edit.
const MONTH_ABBR = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
function QuotaRow({ u, row, breakdown, fiscalStart, won, dotColor, subtitle, disabled, onChange }) {
    const months = breakdown === 'months';
    const inputSt = { padding:'4px 6px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontFamily:T.sans, background:disabled?T.surface2:T.surface, color:T.ink, width:months?72:96, outline:'none', textAlign:'right' };
    const annual = Number.isFinite(row.annual) ? row.annual : 0;
    const attain = annual > 0 && won != null ? Math.min((won / annual) * 100, 100) : null;
    const aColor = attain === null ? T.inkMuted : attain >= 100 ? T.ok : attain >= 75 ? T.warn : attain >= 40 ? T.info : T.inkMuted;
    const gap = row.unallocated;
    const chip = gap === null ? { text:'Whole dollars only', color:T.warn }
        : gap === 0 ? { text: annual > 0 ? 'Adds up' : 'No quota set', color: annual > 0 ? T.ok : T.inkMuted }
        : gap > 0 ? { text:`$${gap.toLocaleString('en-US')} left to allocate`, color:T.warn }
        : { text:`$${(-gap).toLocaleString('en-US')} over`, color:T.warn };
    const monthLabel = (k) => MONTH_ABBR[fiscalMonthOf(k, fiscalStart) - 1];
    const initials = (u.name||'').split(' ').map(n=>n[0]).join('').slice(0,2).toUpperCase();
    const periodInput = (i, label) => (
        <input type="number" min="0" step="1" aria-label={`${u.name} ${label} quota`} value={row.periodTexts[i]} placeholder="0" disabled={disabled}
            onChange={e => onChange(u.id, { period: i, text: e.target.value })} style={inputSt} />
    );
    return (
        <div style={{ display:'grid', gridTemplateColumns:'1.4fr 0.9fr 3.4fr 1.1fr 1fr', gap:10, padding:'10px 16px', borderBottom:`1px solid ${T.border}`, alignItems:'center', fontFamily:T.sans }}>
            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <div style={{ width:28, height:28, borderRadius:'50%', background:dotColor+'44', display:'flex', alignItems:'center', justifyContent:'center', fontSize:9, fontWeight:700, color:dotColor, flexShrink:0 }}>{initials}</div>
                <div>
                    <div style={{ fontSize:12, fontWeight:600, color:T.ink }}>{u.name}</div>
                    <div style={{ fontSize:10, color:T.inkMuted }}>{subtitle}</div>
                </div>
            </div>
            <div>
                <input type="number" min="0" step="1" aria-label={`${u.name} yearly quota`} value={row.annualText} placeholder="0" disabled={disabled}
                    onChange={e => onChange(u.id, { annual: e.target.value })} style={{ ...inputSt, width:110 }} />
            </div>
            <div style={{ display:'flex', flexWrap:'wrap', gap:10 }}>
                {[1,2,3,4].map(q => (
                    <div key={q} style={{ display:'flex', flexDirection:'column', gap:2 }}>
                        <div style={{ fontSize:8, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.4 }}>Q{q} · {monthLabel(3*q-2)}–{monthLabel(3*q)}</div>
                        {months ? (
                            <div style={{ display:'flex', gap:3 }}>
                                {[0,1,2].map(j => { const k = 3*(q-1)+j; return (
                                    <div key={k} style={{ display:'flex', flexDirection:'column', gap:1 }}>
                                        <div style={{ fontSize:8, color:T.inkMuted }}>{monthLabel(k+1)}</div>
                                        {periodInput(k, monthLabel(k+1))}
                                    </div>
                                ); })}
                            </div>
                        ) : periodInput(q-1, `Q${q}`)}
                    </div>
                ))}
                {months && row.set && !row.monthsSaved && (
                    <div style={{ fontSize:9, color:T.inkMuted, fontStyle:'italic', alignSelf:'flex-end' }}>Months not saved yet — each quarter shown split three ways</div>
                )}
            </div>
            <div style={{ display:'flex', flexDirection:'column', gap:4, alignItems:'flex-start' }}>
                <span style={{ fontSize:10, fontWeight:700, color:chip.color }}>{chip.text}</span>
                <button onClick={() => onChange(u.id, { split: true })} disabled={disabled || !(annual > 0)}
                    style={{ padding:'2px 8px', background:'transparent', color:T.ink, border:`1px solid ${T.ink}`, borderRadius:T.r, fontSize:10, fontWeight:600, cursor:(disabled || !(annual > 0)) ? 'default' : 'pointer', opacity:(disabled || !(annual > 0)) ? 0.45 : 1, fontFamily:T.sans }}>Split evenly</button>
            </div>
            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                <div style={{ flex:1, height:5, background:T.surface2, borderRadius:T.r }}>
                    <div style={{ height:'100%', width:(attain||0)+'%', background:aColor, borderRadius:T.r }} />
                </div>
                <span style={{ fontSize:11, fontWeight:700, color:aColor, minWidth:36, textAlign:'right' }}>{attain === null ? '—' : attain.toFixed(1)+'%'}</span>
            </div>
        </div>
    );
}

// The forecast calls on their way (state §0.371), kept here so that leaving the tab and coming back forgets none, each key
// opening with its org. `turn`: a figure's last save. `out`: a member's calls out now, and whether two were at once.
// `unproven`: a figure's last one sent, until an answer proves it landed or was refused.
const calls = { turn: {}, out: {}, unproven: {} };
const figureKey = (org, userId, quarter, field) => `${org}:${userId}:${quarter}:${field}`;

// A forecast-call cell (Commit / Best case): click to type, blur or Enter to
// save, Escape to keep the old value. `estimated` renders the fallback muted
// and in italics with an "est." tag, so a figure the rep never called is not
// read as one they did (state §0.84). Module scope: defined inside the tab it
// would remount on every render and lose the input mid-edit.
// `basis` says what an estimate is made of, for the tooltip. `unproven`: a save of this figure is out, or may have landed.
function CallCell({ value, estimated, basis, unproven, editing, onEdit, onCancel, onSave, color }) {
    const skip = React.useRef(false), touched = React.useRef(false);
    if (editing) return (
        <input type="number" min="0" defaultValue={estimated ? '' : value} placeholder={estimated ? String(Math.round(value)) : '0'}
            autoFocus
            onChange={() => { touched.current = true; }}
            onBlur={e => { const again = unproven && touched.current; touched.current = false; if (skip.current) { skip.current = false; onCancel(); return; } const typed = figureToSave(e.target.value, estimated ? '' : value, e.target.validity?.badInput, again); if (typed === undefined) { onCancel(); return; } onSave(typed); }}
            onKeyDown={e => { if (e.key === 'Enter') e.target.blur(); if (e.key === 'Escape' && !e.defaultPrevented && (e.preventDefault(), true)) { skip.current = true; e.target.blur(); } }}
            style={{ width:80, padding:'3px 6px', border:`1.5px dashed ${T.goldInk}`, borderRadius:T.r, fontSize:12, fontFamily:T.sans, background:T.surface2, color:T.ink, textAlign:'right', outline:'none' }} />
    );
    return (
        <span onClick={onEdit} title={estimated ? `Estimated: ${basis} — click to set a figure` : 'Click to change; blank clears it'}
            style={{ fontSize:13, fontWeight:600, color: estimated ? T.inkMuted : color, fontStyle: estimated ? 'italic' : 'normal', cursor:'text', display:'inline-block', border:`1px dashed ${T.gold}`, padding:'2px 6px', borderRadius:2 }}>
            {fmtV(value)}{estimated ? ' est.' : ''}
        </span>
    );
}

// A claim action's answer in words (state §0.204): a refusal says the server's own, with its log ref when it
// sent one (a 500's requestId is what finds its log line); an answer lost, or a server error that said nothing,
// is not "not done" — the write may have landed (the quota board's rule, §0.203), so it says to reload and see.
// Since §0.249 (the refusal sweep's review fixes, round 3) a refusal's words are the house words, refusalWords — the
// server's with their ref, else "The server returned N."; it said its own lowercase "the server returned N", no period.
// Since round 4 only the server's own refusal — a 4xx with its words — says "Not saved" / "Not deleted": it is the one
// answer that proves nothing was written (the quota board's rule, §0.203; the document record step's). A 5xx, a gateway's
// page or a 4xx with no words of its own may have written it: it says to reload and see, in refusalWords' words — typed
// and trimmed. Round 3 said a wordless 4xx was "Not saved", and the 5xx a raw d.error ("—    .", "[object Object]").
// Since the last pass that test is ownRefusal, the tab's one: every save the tab sends itself reads its answer by it — a
// claim's Approve, Reject and Delete, the quota board, a forecast call. Each server sends its worded 4xx before it writes
// (spiff-claims.mjs, users.mjs), and may answer a 500 after (the audit, the caller's name); a JSON null body is none.
const ownRefusal = (status, d) => status >= 400 && status < 500 && typeof d?.error === 'string' && !!d.error.trim();
// A save another module sent — writeSettings, the coaching hook — says itself whether its answer proves nothing
// (`unknown`, read off the body: heardRefusal); it was judged on its words, rebuilt into a body (state §0.371).
const claimRefused = (done, d, status) => (ownRefusal(status, d)
    ? `Not ${done} — ${refusalWords({ status }, d)}`
    : `The claim may have been ${done} — reload the page to see whether it was: ${refusalWords({ status }, d)}`);
const claimUnanswered = (done) => `No answer from the server \u2014 reload the page to see whether the claim was ${done}.`;
// A coaching note's Delete refused (state §0.246, 7b; the last pass): "Not deleted" only for the server's own refusal;
// anything else — no answer, a 5xx (coaching-notes.mjs audits after it deletes), a gateway's page, a 4xx with no words — may have deleted it. The hook's words are readRefusal's, with its ref.
// Since §0.261 (the unknown-save rule, Part 3 — Jeff's Q1) a request that never answered may have deleted it too: only the
// server's own refusal is "Not deleted"; the hook's `unknown` says which (useCoachingNotes `answered`).
const noteNotDeleted = (r) => (!r.unknown
    ? `Not deleted — ${r.error}`
    : maybeSaid('The coaching note', 'deleted', r.error));

// A SPIFF's status on the SPIFF board (state §0.204 — Jeff asked for a clear Active / Inactive control on
// each SPIFF): Active is offered to reps on a Closed Won deal; Inactive is not, and claims already filed can
// still be approved. Two segments that write a boolean into the board's draft, saved by Save SPIFFs as the
// checkbox it replaces was (state §0.170). Module scope: a component inside the tab remounts on every render.
function SpiffStatus({ name, active, disabled, onChange }) {
    const opt = (value, label) => (
        <button type="button" disabled={disabled} aria-pressed={active === value}
            onClick={() => { if (!disabled && active !== value) onChange(value); }}
            style={{ padding:'3px 10px', border:'none', fontSize:10, fontWeight:700, fontFamily:T.sans,
                     cursor: disabled ? 'default' : 'pointer',
                     background: active === value ? T.ink : 'transparent', color: active === value ? T.surface : T.inkMid }}>{label}</button>
    );
    return (
        <div role="group" aria-label={`${name || 'SPIFF'} status`} style={{ display:'inline-flex', border:`1px solid ${T.border}`, borderRadius:999, overflow:'hidden', background:T.surface, opacity: disabled ? 0.55 : 1 }}>
            {opt(true, 'Active')}{opt(false, 'Inactive')}
        </div>
    );
}

// A card's unsaved changes (state §0.170): its Cancel and its Save. A failed save
// says why in the page's banner and keeps the draft; the click swallows the throw
// that the leave guard's "Save and continue" needs.
function DraftActions({ label, busy, onSave, onCancel }) {
    return (
        <div style={{ display:'flex', alignItems:'center', gap:6, marginLeft:'auto' }}>
            <span style={{ fontSize:10, fontWeight:700, color:T.warn, fontFamily:T.sans }}>Unsaved changes</span>
            <button onClick={onCancel} disabled={busy}
                style={{ padding:'4px 10px', background:'transparent', color:T.inkMid, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontWeight:600, cursor:busy?'default':'pointer', fontFamily:T.sans }}>Cancel</button>
            <button onClick={() => { onSave().catch(() => {}); }} disabled={busy}
                style={{ padding:'4px 10px', background:T.ink, color:T.surface, border:'none', borderRadius:T.r, fontSize:11, fontWeight:700, cursor:busy?'default':'pointer', opacity:busy?0.6:1, fontFamily:T.sans }}>{busy ? 'Saving…' : label}</button>
        </div>
    );
}

// The page's refusal again under the card whose save it was (state §0.411): the banner stands at the top of the page, out of
// sight from the SPIFF board — a refused Save SPIFFs looked like nothing.
function CardRefusal({ words, onClose }) {
    if (!words) return null;
    return (
        <div role="alert" style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 16px', background:'rgba(156,58,46,0.10)', borderBottom:`1px solid ${T.border}`, fontSize:11.5, fontWeight:600, color:T.danger, fontFamily:T.sans }}>
            <span style={{ flex:1 }}>{words}</span>
            <button type="button" onClick={onClose} title="Close"
                style={{ marginLeft:'auto', background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:14 }}>×</button>
        </div>
    );
}

// What an unset figure is made of (forecastCall.js commitOf, bestCaseOf): the tooltip's, the help line's and the export's words.
const COMMIT_BASIS    = 'closed plus open commit deals closing this quarter';
const BEST_CASE_BASIS = '60% of open pipeline, or Commit or Closed when higher';

// ════════════════════════════════════════════════════════
// FORECAST TAB
// ════════════════════════════════════════════════════════
// `period` is the current fiscal quarter (currentQuarter): the calls are keyed
// by its `key` and the export is named by it (state §0.84).
function ForecastTab({ lines, say, commitHasEstimates, card, cardHdr, eyebrow, repStats, teamAttain, teamPace, earlyNote, teamBest, teamClosed, teamCommit, teamPipe, teamQuota, saveForecastCall, callUnproven, period, exportToCSV, exportingCSV, showCoachingNote, myIdHere }) {
    const [editing, setEditing] = useState(null);   // { id, field: 'commit' | 'bestCase' }

    // The tab's one export: the ledger as CSV, one row per rep plus the team
    // total. The header's dead "Export" button was removed in §0.80 and nothing
    // in the tab called exportToCSV (handoff item 19).
    const exportLedger = () => exportToCSV(`forecast-${period.key}.csv`,
        ['Rep', 'Team', 'Territory', 'Quarter', 'Quota', 'Closed', 'Commit', 'Commit basis', 'Best case', 'Best case basis', 'Open pipeline', 'Attainment %', 'Pace %', 'Health', 'Days since activity', 'Stuck deals', 'Overdue tasks'],
        [
            ...repStats.map(rs => [rs.rep.name, rs.rep.team || '', rs.territoryLabel, period.label, rs.quota, rs.closedArr, rs.commit, rs.commitEstimated ? `estimate (${COMMIT_BASIS})` : 'rep call', Math.round(rs.bestCase),
                rs.bestCaseEstimated ? `estimate (${BEST_CASE_BASIS})` : 'rep call', rs.pipelineArr, rs.attainPct ?? '', rs.pace.pacePct ?? '', rs.healthLabel, rs.daysSinceAct ?? '', rs.stuck, rs.overdueCnt]),
            ['Team total', '', '', period.label, teamQuota, teamClosed, teamCommit, '', Math.round(teamBest), '', teamPipe, teamAttain ?? '', teamPace.pacePct ?? '', '', '', '', ''],
        ],
        'forecast');

    // Stacked bar widths
    const barTotal = Math.max(teamQuota, teamPipe);
    const closedW  = barTotal > 0 ? (teamClosed/barTotal)*100 : 0;
    const commitW  = barTotal > 0 ? (teamCommit/barTotal)*100 : 0;
    const bestW    = barTotal > 0 ? (teamBest/barTotal)*100 : 0;
    const pipeW    = barTotal > 0 ? (teamPipe/barTotal)*100 : 0;
    const quotaW   = barTotal > 0 ? (teamQuota/barTotal)*100 : 0;

    return (
        <>
        {/* ── Roll-up strip — matches design: bar on left, divider, commit call on right ── */}
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'18px 20px', marginBottom:16, display:'flex', gap:28, alignItems:'center' }}>
            <div style={{ flex:1 }}>
                <div style={{ fontSize:10, letterSpacing:1, textTransform:'uppercase', color:T.inkMuted, fontWeight:700, fontFamily:T.sans }}>Team to quota</div>
                <div style={{ display:'flex', alignItems:'baseline', gap:10, marginTop:4 }}>
                    <span style={{ fontSize:28, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{fmtV(teamClosed)}</span>
                    <span style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>{teamQuota > 0 ? `of ${fmtV(teamQuota)}` : `no quota set for ${period.label}`}</span>
                    <span style={{ fontSize:12, fontWeight:600, color:teamAttain>=100?T.ok:T.inkMid, fontFamily:T.sans }}>{teamAttain !== null ? teamAttain+'%' : '—'}</span>
                    {teamPace.pacePct !== null && <span style={{ fontSize:12, fontWeight:600, color:paceColor(teamPace), fontFamily:T.sans }}>· {paceWords(teamPace.pacePct)} of pace</span>}
                </div>

                {/* Stacked bar — matches V1 design: flat, no borderRadius, segment order per spec */}
                <div style={{ position:'relative', height:8, background:T.surface2, overflow:'visible', marginTop:10, marginBottom:8, border:`1px solid ${T.border}` }}>
                    <div style={{ position:'absolute', inset:0, width:Math.min(pipeW,100)+'%', background:T.border }} />
                    <div style={{ position:'absolute', inset:0, width:Math.min(bestW,100)+'%', background:T.gold }} />
                    <div style={{ position:'absolute', inset:0, width:Math.min(commitW,100)+'%', background:T.goldInk }} />
                    <div style={{ position:'absolute', inset:0, width:Math.min(closedW,100)+'%', background:T.ok }} />
                    {teamQuota > 0 && <div style={{ position:'absolute', left:quotaW+'%', top:-3, bottom:-3, width:2, background:T.ink, zIndex:3 }} />}
                </div>

                {/* Legend */}
                <div style={{ display:'flex', gap:16, fontSize:11, color:T.inkMid, fontFamily:T.sans }}>
                    <span style={{ display:'flex', alignItems:'center', gap:5 }}><div style={{ width:8, height:8, background:T.ok }}/> Closed {fmtV(teamClosed)}</span>
                    <span style={{ display:'flex', alignItems:'center', gap:5 }}><div style={{ width:8, height:8, background:T.goldInk }}/> Commit {fmtV(teamCommit)}</span>
                    <span style={{ display:'flex', alignItems:'center', gap:5 }}><div style={{ width:8, height:8, background:T.gold }}/> Best-case {fmtV(teamBest)}</span>
                    <span style={{ display:'flex', alignItems:'center', gap:5 }}><div style={{ width:8, height:8, border:`1px solid ${T.border}` }}/> Open pipeline {fmtV(teamPipe)}</span>
                </div>
            </div>

            {/* Vertical divider */}
            <div style={{ width:1, height:60, background:T.border, flexShrink:0 }} />

            {/* Commit call */}
            <div style={{ flexShrink:0 }}>
                <div style={{ fontSize:10, letterSpacing:1, textTransform:'uppercase', color:T.inkMuted, fontWeight:700, fontFamily:T.sans }}>Commit call</div>
                <div style={{ fontSize:22, fontWeight:700, color:T.ink, marginTop:4, fontFamily:T.sans }}>{fmtV(teamCommit)}</div>
                {commitHasEstimates && <div style={{ fontSize:11, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>includes estimates</div>}
                {teamQuota > 0 && (
                    <div style={{ fontSize:11, fontWeight:600, color:teamCommit >= teamQuota ? T.ok : T.warn, fontFamily:T.sans }}>
                        {teamCommit >= teamQuota ? 'Above quota' : 'Under quota by ' + fmtV(teamQuota - teamCommit)}
                    </div>
                )}
            </div>
        </div>

        {/* ── Ledger table ── */}
        <RefusalLines lines={lines} say={say} />
        <div style={card}>
            <div style={cardHdr}>
                <div>
                    <div style={eyebrow}>Forecast ledger · {period.label}</div>
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>Click a Commit or Best case figure to set this quarter's call. A figure in italics is an estimate. Commit: {COMMIT_BASIS}. Best case: {BEST_CASE_BASIS}.</div>
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>Attain is wins against the whole quarter's quota; Pace is wins against the part due by today — 100% is on pace. {earlyNote}</div>
                </div>
                <button onClick={exportLedger} disabled={!!exportingCSV}
                    style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 11px', background:'transparent', border:`1px solid ${T.border}`, color:T.inkMid, fontSize:11, borderRadius:T.r, cursor: exportingCSV ? 'not-allowed' : 'pointer', fontFamily:T.sans, opacity: exportingCSV ? 0.5 : 1 }}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
                    {exportingCSV === 'forecast' ? 'Exporting…' : 'Export CSV'}
                </button>
            </div>
            {/* Column headers */}
            <div style={{ display:'grid', gridTemplateColumns:'180px 90px 90px 100px 100px 90px 70px 60px 60px 80px', alignItems:'center', padding:'8px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}`, fontSize:9, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6, fontFamily:T.sans }}>
                <div>Rep</div><div style={{textAlign:'right'}}>Quota</div><div style={{textAlign:'right'}}>Closed</div>
                <div style={{textAlign:'right'}}>Commit</div><div style={{textAlign:'right'}}>Best case</div>
                <div style={{textAlign:'right'}}>Pipeline</div><div style={{textAlign:'right'}}>Attain</div><div style={{textAlign:'right'}}>Pace</div>
                <div style={{textAlign:'center'}}>Health</div><div style={{textAlign:'center'}}>Action</div>
            </div>

            {/* Rep rows */}
            {repStats.map((rs, i) => {
                return (
                    <div key={rs.rep.id} style={{ display:'grid', gridTemplateColumns:'180px 90px 90px 100px 100px 90px 70px 60px 60px 80px', alignItems:'center', padding:'12px 16px', borderBottom:`1px solid ${T.border}`, background: i%2===0 ? T.surface : T.bg, fontFamily:T.sans, transition:'background 80ms' }}
                        onMouseEnter={e => e.currentTarget.style.background=T.surface2}
                        onMouseLeave={e => e.currentTarget.style.background=i%2===0 ? T.surface : T.bg}>

                        {/* Rep name */}
                        <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                            <Avatar name={rs.rep.name} size={30} />
                            <div>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{rs.rep.name}</div>
                                <div style={{ fontSize:10.5, color:T.inkMuted }}>{rs.territoryLabel || rs.rep.team || roleWord(rs.rep)}</div>
                            </div>
                        </div>

                        {/* Quota */}
                        <div style={{ textAlign:'right', fontSize:12.5, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace' }}>{rs.quota > 0 ? fmtV(rs.quota) : '—'}</div>

                        {/* Closed */}
                        <div style={{ textAlign:'right', fontSize:13, color:T.ink, fontWeight:600, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmtV(rs.closedArr)}</div>

                        {/* Commit and Best case — this quarter's call, saved per quarter in
                            profile.forecastCalls (state §0.84), one figure at a time through
                            PUT /users?forecast=true (§0.315); click to set, blank to clear.
                            Either one unset shows its estimate (state §0.370). */}
                        <div style={{ textAlign:'right' }}>
                            <CallCell value={rs.commit} estimated={rs.commitEstimated} basis={COMMIT_BASIS} color={T.goldInk} unproven={callUnproven(rs.rep.id, period.key, 'commit')}
                                editing={editing?.id === rs.rep.id && editing.field === 'commit'}
                                onEdit={() => setEditing({ id: rs.rep.id, field: 'commit' })}
                                onCancel={() => setEditing(null)}
                                onSave={v => { saveForecastCall(rs.rep.id, period.key, { commit: v }); setEditing(null); }} />
                        </div>
                        <div style={{ textAlign:'right' }}>
                            <CallCell value={rs.bestCase} estimated={rs.bestCaseEstimated} basis={BEST_CASE_BASIS} color={T.inkMid} unproven={callUnproven(rs.rep.id, period.key, 'bestCase')}
                                editing={editing?.id === rs.rep.id && editing.field === 'bestCase'}
                                onEdit={() => setEditing({ id: rs.rep.id, field: 'bestCase' })}
                                onCancel={() => setEditing(null)}
                                onSave={v => { saveForecastCall(rs.rep.id, period.key, { bestCase: v }); setEditing(null); }} />
                        </div>

                        {/* Pipeline */}
                        <div style={{ textAlign:'right', fontSize:12.5, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmtV(rs.pipelineArr)}</div>

                        {/* Attain % + mini bar: the bar's length is the actual, its colour the pace */}
                        <div style={{ textAlign:'right' }}>
                            <div style={{ fontSize:13, fontWeight:700, color:rs.attainPct === null ? T.inkMuted : rs.attainPct>=100 ? T.ok : T.ink }}>
                                {rs.attainPct !== null ? rs.attainPct+'%' : '—'}
                            </div>
                            <div style={{ height:3, background:T.border, marginTop:2, position:'relative' }}>
                                <div style={{ position:'absolute', left:0, top:0, bottom:0, width:Math.min(rs.attainPct||0,100)+'%', background:paceColor(rs.pace) }} />
                            </div>
                        </div>

                        {/* Pace */}
                        <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:paceColor(rs.pace) }}>{paceWords(rs.pace.pacePct)}</div>

                        {/* Health dot + trend arrow */}
                        <div title={rs.healthLabel} style={{ display:'flex', alignItems:'center', justifyContent:'center', gap:4 }}>
                            <div style={{ width:7, height:7, borderRadius:'50%', background:rs.healthColor, flexShrink:0 }} />
                            <span style={{ fontSize:11, color:rs.trend==='up' ? T.ok : rs.trend==='down' ? T.danger : T.inkMuted, fontWeight:700 }}>
                                {rs.trend==='up' ? '↑' : rs.trend==='down' ? '↓' : '—'}
                            </span>
                        </div>

                        {/* Coach action */}
                        <div style={{ textAlign:'center' }}>
                            {canCoach(rs.rep, myIdHere) && <button onClick={() => showCoachingNote({ recipientIds: [rs.rep.id] })} title={`Coaching note to ${rs.rep.name}`}
                                style={{ fontSize:11, color:T.goldInk, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans, fontWeight:600 }}>Coach →</button>}
                        </div>
                    </div>
                );
            })}

            {/* Team total row */}
            <div style={{ display:'grid', gridTemplateColumns:'180px 90px 90px 100px 100px 90px 70px 60px 60px 80px', alignItems:'center', padding:'12px 16px', background:T.surface2, borderTop:`2px solid ${T.ink}`, fontFamily:T.sans }}>
                <div style={{ fontSize:12, fontWeight:700, color:T.ink, textTransform:'uppercase', letterSpacing:0.5 }}>Team Total</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{teamQuota > 0 ? fmtV(teamQuota) : '—'}</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.ok, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmtV(teamClosed)}</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.goldInk, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmtV(teamCommit)}</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmtV(teamBest)}</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmtV(teamPipe)}</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:teamAttain>=100?T.ok:T.inkMid }}>{teamAttain !== null ? teamAttain+'%' : '—'}</div>
                <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:paceColor(teamPace) }}>{paceWords(teamPace.pacePct)}</div>
                <div /><div />
            </div>
        </div>
        </>
    );
}

// ════════════════════════════════════════════════════════
// ADMINISTRATION TAB (unchanged logic, V1 tokens)
// ════════════════════════════════════════════════════════
// `fyRange` is the board's fiscal year { from, to } (planYear's): a rep's FY
// attainment is that year's won by close day against that year's plan — not
// every deal ever (state §0.80), and never another year's plan (§0.203).
function AdminTab({ cardWords, closeWords, card, cardHdr, currentUser, eyebrow, fyRange, isAdmin, opportunities, saveState, setActiveTab, setSettings, setSpiffClaims, settings, showConfirm, spiffClaims, visibleReps, activeOrgId,
                   planYear, setQuotaYear, thisYear, breakdown, fiscalStart, settingsLoaded,
                   quotaDrafts, onQuotaChange, tiersDraft, setTiersDraft, spiffsDraft, setSpiffsDraft, saveQuotas, quotaSending, cancelQuotas, saveCommission, cancelCommission, commissionSending, saveSpiffBoard, cancelSpiffBoard, spiffsSending, claimLines, say, claimFilter, setClaimFilter }) {
    // The territories a rep stands in (state §0.351; DESIGN.md Q9 A — Jeff, 13 Dec: "List, then name", "Under every list"):
    // every territory whose own list holds them, else the one named on their profile (teamMembership.js). A rep on two
    // lists is drawn in both groups — each group's header counts them, the board's total once. Every place below reads
    // these two: the groups, the filter chips, the "no territory" warning and rows — and a row's subtitle names the group it
    // sits under (Jeff, 13 Dec: "One rule everywhere").
    const onTerritory   = (u, terr) => standsInTerritory(u, terr, settings.territories);
    const onNoTerritory = (u) => territoryNamesOf(u, settings.territories).length === 0;
    // The warning asks for a Sales Rep's territory: a member listed for a deal they own (sellers.js, state §0.359) needs none.
    const unassignedReps = isAdmin ? visibleReps.filter(u => isSalesRep(u) && onNoTerritory(u)) : [];
    // A quota a Manager may see and not set: a member who is no Sales Rep — a Manager who sells, themselves among them —
    // has theirs set by an Admin (state §0.359; commission is worked out from it).
    const adminSets = (u) => !isAdmin && !isSalesRep(u);
    const visibleTerritories = [...new Set(visibleReps.flatMap(u => territoryNamesOf(u, settings.territories)))].sort();
    const terrFilter = isAdmin ? settings.__qbTerrFilter || 'all' : 'all';   // the filter's buttons are an Admin's
    const setTerrFilter = v => setSettings(prev => ({...prev, __qbTerrFilter:v}));
    const filteredReps = terrFilter !== 'all' ? visibleReps.filter(u => onTerritory(u, terrFilter)) : visibleReps;
    const renderTerritories = terrFilter !== 'all' ? [terrFilter] : visibleTerritories;
    // The year's plans (state §0.203): what is saved for planYear, and each row as typed.
    const savedYearly = (u) => quotaPlanOf(u, planYear).annual;
    const rowOf = (u) => quotaDraftRow(u, planYear, breakdown, quotaDrafts[u.id]);
    const wonOf = (u) => planYear > thisYear ? null
        : (opportunities||[]).filter(o=>o.stage==='Closed Won'&&isOwnedBy(o, u, { orgId: activeOrgId })&&closeDayInRange(o, fyRange.from, fyRange.to)).reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
    const filteredTotal = filteredReps.reduce((s,u)=>s+savedYearly(u),0);
    const notAddingUp = filteredReps.filter(u => rowOf(u).unallocated !== 0).length;
    const hasQuotaDrafts = Object.keys(quotaDrafts).length > 0;
    const yearsOffered = quotaYearsOffered(thisYear);
    const fyLabel = `${MONTH_ABBR[Number(fyRange.from.slice(5,7))-1]} ${fyRange.from.slice(0,4)} – ${MONTH_ABBR[Number(fyRange.to.slice(5,7))-1]} ${fyRange.to.slice(0,4)}`;
    const terrColors = ['#9c6b4a','#4a6b5a','#3a5a7a','#7a6a48','#9c3a2e'];
    const terrColorMap = {}; visibleTerritories.forEach((t,i) => { terrColorMap[t] = terrColors[i%terrColors.length]; });
    const smCard2 = { ...card };

    // Incentive config lives in settings.extra and is Admin-only server-side
    // (settings PUT is requireRole(['Admin'])). This tab also renders for
    // Managers, so gate the mutating controls rather than let them edit
    // something that can only ever come back 403.
    const canEditIncentives = isAdmin;

    // dbFetch returns a Response and does NOT throw on 4xx/5xx.
    // Claim status writes used .catch(console.error) then updated state
    // unconditionally. dbFetch resolves for ANY response (guide 18b1), so a 403
    // never reached the catch and the row flipped to Approved regardless.
    // Only the change is sent (state §0.204 — Jeff: "send only the change"): the server merges
    // it over the stored claim, so a copy loaded earlier never puts back what another save
    // changed, and an Approve names no deal or SPIFF to be asked. The list's own copy takes
    // the same change. A refusal says the server's words: a claim deleted since the list
    // loaded is a 404 (the Delete below).
    // The status the list shows is sent with the move (fromStatus, state §0.276): the server moves the claim only while it
    // is still that — one another Manager approved, rejected or paid since, or a second press after the first landed, is
    // refused in its words (409), and the list is read again to show what it is now. Since §0.367 (Q6 A) the time and the
    // approver are the server's: the press sends the move alone, and the list takes the claim the server answers.
    const sayClaim = (claim, msg) => say('admin', `claim:${claim.id}`, msg);
    const updateClaimStatus = async (claim, status) => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        const readClaimsAgain = () => dbFetch('/.netlify/functions/spiff-claims')
            .then(r => (r.ok ? r.json() : null))
            .then(data => { if (stillOrg(askedOrg) && Array.isArray(data?.spiffClaims)) setSpiffClaims(data.spiffClaims); })
            .catch(() => { /* the list as it was; the words say to reload */ });
        try {
            const res = await dbFetch('/.netlify/functions/spiff-claims', {
                method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: claim.id, status, fromStatus: claim.status || 'pending' }),
            });
            // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a refusal's body read for its words.
            if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                if (!stillOrg(askedOrg)) return;
                // Not found (404) in the server's words (spiff-claims.mjs: "Claim not found in your organization"): a claim
                // deleted since the list loaded is gone — its row goes too. A 404 with no words (a gateway's page) proves
                // nothing: the row stays, and the words say to reload and see (§0.249, the last pass).
                if (res.status === 404 && ownRefusal(res.status, d)) setSpiffClaims(prev => prev.filter(c => c.id !== claim.id));
                // Changed since the list loaded (409 in the server's words, §0.276): the claims read again, to show it as it is.
                if (res.status === 409 && ownRefusal(res.status, d)) readClaimsAgain();
                sayClaim(claim, claimRefused('saved', d, res.status));
                return;
            }
            // Landed: the claim as the server stored it — its status, time and approver (state §0.367; the list kept its own
            // copy, the browser's clock and name) — once it is this claim. An answer that cannot be read: the move it sent, and
            // the claims read again.
            let payload = null;
            try { payload = await res.json(); } catch { /* an answer that is no JSON */ }
            if (!stillOrg(askedOrg)) return;
            const stored = payload && payload.spiffClaim && payload.spiffClaim.id === claim.id ? payload.spiffClaim : null;
            if (stored) setSpiffClaims(prev => prev.map(c => (c.id === claim.id ? stored : c)));
            else { setSpiffClaims(prev => prev.map(c => (c.id === claim.id ? { ...c, status } : c))); readClaimsAgain(); }
            sayClaim(claim, null);
        } catch (err) {
            console.error('[SalesManagerTab] claim ' + status, err);
            if (stillOrg(askedOrg)) sayClaim(claim, claimUnanswered('saved'));
        }
    };

    // A claim's Delete (state §0.204 — Jeff's addition: "the server already deletes, audited"):
    // any claim in view, any status, for an Admin or a Manager — the only roles this tab renders
    // for (App.jsx); a Manager's are their own team's (the claims in view, below). Confirmed first; the server deletes it for good and audits it, so there is no
    // Undo. The row's buttons wait for the answer, which changes nothing after an org switch
    // (state §0.175). Its SPIFF can then be claimed again on that deal.
    // Each Delete holds its own row while it is out — one slot let a second Delete's answer free the first's row.
    const [deletingIds, setDeletingIds] = useState(() => new Set());
    const deleteClaim = (claim) => showConfirm(`Delete ${claimRepNameOf(claim, settings.users) || 'this rep'}'s ${claim.spiffName || 'SPIFF'} claim (${claim.status || 'pending'})? This cannot be undone.`, async () => {
        const askedOrg = requestOrg();
        setDeletingIds(s => new Set(s).add(claim.id));
        try {
            const res = await dbFetch(`/.netlify/functions/spiff-claims?id=${encodeURIComponent(claim.id)}`, { method: 'DELETE' });
            // The ok check first (state §0.249): only a refusal's body is read, for its words.
            if (!res.ok) {
                const d = await res.json().catch(() => ({}));
                if (!stillOrg(askedOrg)) return;
                sayClaim(claim, claimRefused('deleted', d, res.status));
                return;
            }
            if (!stillOrg(askedOrg)) return;
            setSpiffClaims(prev => prev.filter(c => c.id !== claim.id));
            sayClaim(claim, null);
        } catch (err) {
            console.error('[SalesManagerTab] claim delete', err);
            if (stillOrg(askedOrg)) sayClaim(claim, claimUnanswered('deleted'));
        } finally {
            setDeletingIds(s => { const n = new Set(s); n.delete(claim.id); return n; });
        }
    }, true);

    // The claims in view (state §0.204 — Jeff, 16 Oct: "Narrow to their team"): a Manager's are the claims of their own
    // team's Sales Reps, the reps the quota board shows them (visibleReps, by team id), so a Delete — for good — reaches only
    // those; an Admin's are every claim. Since §0.367 (Q3 A: the server stays org-wide, the screen narrows by id) a claim is
    // its member's by id — a renamed rep's stays in view, and a new member taking a removed rep's name gains none; a claim
    // filed before rep_id by the name it holds (src/utils/spiffClaims.js). The Sales Reps' alone (state §0.359): a claim of a
    // Manager who sells, or of any other member who owns a deal, is an Admin's to see — as before the board listed them.
    const teamReps = visibleReps.filter(isSalesRep);
    const claimInView = (c) => isAdmin || claimInMembers(c, teamReps);

    // The commission plan and the SPIFF board on screen: the page's draft while
    // one is open (state §0.170), else what is saved. They used to change the
    // app's copy as typed and save on blur — "+ Add SPIFF" put a blank, active $0
    // SPIFF live before its name was typed. The saves are the page's (above the
    // sub-tabs), so a draft outlives a sub-tab switch and the leave guard can save it.
    const tierList  = tiersDraft  ?? ((settings.quotaData || {}).commissionTiers || []);
    const spiffList = spiffsDraft ?? (settings.spiffs || []);
    const editTiers  = next => setTiersDraft(next);
    const editSpiffs = next => setSpiffsDraft(next);
    const busy = saveState.status === 'saving' || quotaSending;
    const cardSaid = (card) => <CardRefusal words={cardWords[card]} onClose={() => closeWords(cardWords[card])}/>;
    const yearLocked = hasQuotaDrafts || busy || !settingsLoaded;
    // The commission plan and the SPIFF board are locked while a save is out (state §0.228), as the quota board is:
    // what was typed then was lost — the save out sends the draft it began with and, landed, drops the draft, and
    // the leave guard's "Save changes and continue", sharing that save, said it was saved. `busy` holds every card
    // while the banner says a save is out, the quotas' included; each card's own flag holds it through its own
    // save, whatever another save (the other card's) does to the banner. A disabled fieldset holds every control
    // in the card — its fields, the status, ×, + Add Tier, + Add SPIFF, Remove, and its Cancel and Save.
    const tiersLocked  = busy || commissionSending;
    const spiffsLocked = busy || spiffsSending;
    // A SPIFF's Remove asks first and is answered later (state §0.228): the answer reads the board as drawn then —
    // never the list from when × was clicked — removes that SPIFF (by its id, else the entry itself), and changes
    // nothing while the board is locked or when the SPIFF is no longer on it.
    const spiffBoard = React.useRef(null);
    spiffBoard.current = { locked: spiffsLocked, list: spiffList, edit: editSpiffs };
    const removeSpiff = (spiff) => {
        const now = spiffBoard.current;
        if (now.locked) return;
        const kept = now.list.filter(s => (spiff.id ? s.id !== spiff.id : s !== spiff));
        if (kept.length !== now.list.length) now.edit(kept);
    };

    return (
        <>
        {/* Save status — a failed write must never look like a success */}
        {saveState.status !== 'idle' && (
            <div style={{
                padding:'8px 14px', marginBottom:12, borderRadius:T.r, fontFamily:T.sans,
                fontSize:11.5, fontWeight:600, display:'flex', alignItems:'center', gap:8,
                background: saveState.status === 'error' ? 'rgba(156,58,46,0.10)' : T.surface2,
                border: `1px solid ${saveState.status === 'error' ? T.danger : T.border}`,
                color: saveState.status === 'error' ? T.danger : T.inkMid,
            }}>
                <span>{saveState.status === 'saving' ? '…' : saveState.status === 'saved' ? '✓' : '⚠'}</span>
                <span>{saveState.status === 'saving' ? 'Saving…'
                     : saveState.status === 'saved' ? 'Changes saved'
                     : saveState.msg}</span>
                {saveState.status === 'error' && (
                    <button onClick={() => closeWords(saveState.msg)}
                        style={{ marginLeft:'auto', background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:14 }}>×</button>
                )}
            </div>
        )}

        {!canEditIncentives && (
            <div style={{ padding:'8px 14px', marginBottom:12, borderRadius:T.r, background:T.surface2,
                border:`1px solid ${T.border}`, fontFamily:T.sans, fontSize:11.5, color:T.inkMid }}>
                Commission tiers and SPIFFs are read-only — only Admins can change them.
            </div>
        )}

        {/* Unassigned warning */}
        {unassignedReps.length > 0 && (
            <div style={{ background:'rgba(184,115,51,0.1)', border:`1.5px solid ${T.warn}`, borderRadius:T.r+1, padding:'12px 16px', marginBottom:16, display:'flex', alignItems:'center', gap:12, fontFamily:T.sans }}>
                <span style={{ fontSize:16 }}>⚠️</span>
                <div style={{ flex:1 }}>
                    <div style={{ fontWeight:700, color:T.warn, fontSize:12 }}>{unassignedReps.length} rep{unassignedReps.length>1?'s have':' has'} no territory: <strong>{unassignedReps.map(u=>u.name).join(', ')}</strong></div>
                    <div style={{ fontSize:11, color:T.inkMid, marginTop:2 }}>Assign via Settings → Team Builder.</div>
                </div>
                <button onClick={()=>setActiveTab('settings')} style={{ padding:'4px 10px', background:T.warn, color:'#fff', border:'none', borderRadius:T.r, fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:T.sans }}>Go to Settings</button>
            </div>
        )}

        {/* Quota Board — a fiscal year's plan per Sales Rep (state §0.203), and per other member who owns a deal (§0.359) */}
        <div style={smCard2}>
            <div style={{ ...cardHdr, flexWrap:'wrap', gap:8 }}>
                <div>
                    <div style={eyebrow}>Assign Quotas</div>
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>
                        FY{planYear} · {fyLabel} · by {breakdown === 'months' ? 'month' : 'quarter'} · ${filteredTotal.toLocaleString()} assigned{notAddingUp > 0 ? ` · ${notAddingUp} ${notAddingUp === 1 ? 'doesn\'t' : 'don\'t'} add up` : ''}
                    </div>
                </div>
                <div style={{ display:'flex', gap:8, alignItems:'center', flexWrap:'wrap', marginLeft:'auto' }}>
                    {isAdmin && visibleTerritories.length > 1 && (
                        <div style={{ display:'flex', gap:4 }}>
                            {['all',...visibleTerritories].map(t => (
                                <button key={t} onClick={()=>setTerrFilter(t)} style={{ padding:'3px 9px', borderRadius:999, border:`1px solid ${terrFilter===t?T.ink:T.border}`, cursor:'pointer', fontFamily:T.sans, fontSize:10, fontWeight:600, background:terrFilter===t?T.ink:'transparent', color:terrFilter===t?T.surface:T.inkMid, transition:'all 120ms' }}>
                                    {t==='all'?'All':t}
                                </button>
                            ))}
                        </div>
                    )}
                    {Object.keys(quotaDrafts).length > 0 && (
                        <DraftActions label="Save quotas" busy={busy} onSave={saveQuotas} onCancel={cancelQuotas}/>
                    )}
                    {/* The year: held while a draft is open, so a save names the year its figures were typed for. */}
                    <select aria-label="Quota fiscal year" value={planYear} disabled={yearLocked}
                        title={hasQuotaDrafts ? `Save or cancel FY${planYear}'s changes first` : undefined}
                        onChange={e => setQuotaYear(parseInt(e.target.value, 10))}
                        style={{ padding:'3px 6px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontFamily:T.sans, background:T.surface, color:T.ink }}>
                        {yearsOffered.map(y => (
                            <option key={y} value={y}>FY{y}{y === thisYear ? ' (this year)' : y < thisYear ? ' (last year)' : ' (next year)'}</option>
                        ))}
                    </select>
                </div>
            </div>
            {cardSaid('quotas')}
            <div style={{ padding:'6px 16px', fontSize:10.5, color:T.inkMuted, fontFamily:T.sans, borderBottom:`1px solid ${T.border}` }}>
                Each rep's {breakdown === 'months' ? 'months' : 'quarters'} must add up to their yearly quota. Each fiscal year has its own plan — nothing carries over. Whether quotas are broken into quarters or months is set by an Admin in Settings → Company → Fiscal year.
            </div>

            {/* Column headers */}
            <div style={{ display:'grid', gridTemplateColumns:'1.4fr 0.9fr 3.4fr 1.1fr 1fr', gap:10, padding:'6px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}`, fontSize:9, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6, fontFamily:T.sans }}>
                <div>Rep</div><div>Yearly quota</div><div>{breakdown === 'months' ? 'Months, by quarter' : 'Quarters'}</div><div>Allocation</div><div>FY attainment</div>
            </div>

            {!settingsLoaded ? (
                <div style={{ padding:'2.5rem', textAlign:'center', color:T.inkMuted, fontSize:12, fontFamily:T.sans }}>Loading this organization's settings…</div>
            ) : visibleReps.length === 0 ? (
                <div style={{ padding:'2.5rem', textAlign:'center', color:T.inkMuted, fontSize:12, fontFamily:T.sans }}>No reps configured yet.</div>
            ) : (
                <>
                {renderTerritories.map(terr => {
                    const terrReps = filteredReps.filter(u => onTerritory(u, terr));
                    if (!terrReps.length) return null;
                    const dotColor = terrColorMap[terr] || T.inkMuted;
                    const terrTotal = terrReps.reduce((s,u)=>s+savedYearly(u),0);
                    return (
                        <div key={terr}>
                            {/* A Manager's board too (state §0.371; Jeff, 15 Dec: "Headers for Managers too, the rep under each
                                territory"): a rep on two lists was two rows alike. */}
                            {terrFilter==='all' && (
                                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'5px 16px', background:dotColor+'18', borderBottom:`1px solid ${dotColor}33`, fontFamily:T.sans }}>
                                    <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                                        <div style={{ width:3, height:14, borderRadius:1, background:dotColor }} />
                                        <span style={{ fontSize:9, fontWeight:800, color:dotColor, textTransform:'uppercase', letterSpacing:0.8 }}>{terr}</span>
                                    </div>
                                    <span style={{ fontSize:9, color:dotColor }}>{terrReps.length} rep{terrReps.length!==1?'s':''} · ${terrTotal.toLocaleString()}</span>
                                </div>
                            )}
                            {terrReps.map(u => (
                                <QuotaRow key={u.id} u={u} row={rowOf(u)} breakdown={breakdown} fiscalStart={fiscalStart} won={wonOf(u)} dotColor={dotColor}
                                    subtitle={(u.team||terr)+(adminSets(u) ? ADMIN_SETS : '')} disabled={busy || adminSets(u)} onChange={onQuotaChange} />
                            ))}
                        </div>
                    );
                })}
                {/* Reps with no territory — a Manager's too (state §0.203) */}
                {filteredReps.filter(onNoTerritory).map(u => (
                    <QuotaRow key={u.id} u={u} row={rowOf(u)} breakdown={breakdown} fiscalStart={fiscalStart} won={wonOf(u)} dotColor={T.inkMuted}
                        subtitle={'No territory'+(adminSets(u) ? ADMIN_SETS : '')} disabled={busy || adminSets(u)} onChange={onQuotaChange} />
                ))}
                {/* Total */}
                {filteredReps.length > 0 && (
                    <div style={{ display:'grid', gridTemplateColumns:'1.4fr 0.9fr 3.4fr 1.1fr 1fr', gap:10, padding:'10px 16px', background:T.surface2, borderTop:`2px solid ${T.border}`, fontFamily:T.sans }}>
                        <div style={{ fontSize:9, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.5 }}>Total Assigned · FY{planYear}</div>
                        <div style={{ fontSize:13, fontWeight:700, color:T.ink }}>${filteredTotal.toLocaleString()}</div>
                        <div /><div /><div />
                    </div>
                )}
                </>
            )}
        </div>

        {/* Commission Plan + Preview (preserved from original) */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
            <div style={smCard2}>
                <fieldset disabled={tiersLocked} style={{ border:'none', margin:0, padding:0, minWidth:0 }}>
                <div style={cardHdr}>
                    <div>
                        <div style={eyebrow}>Commission Plan</div>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>Tiered rates applied to all reps based on quota attainment %</div>
                    </div>
                    {canEditIncentives && tiersDraft !== null && (
                        <DraftActions label="Save plan" busy={busy} onSave={saveCommission} onCancel={cancelCommission}/>
                    )}
                </div>
                {cardSaid('tiers')}
                <div style={{ padding:'16px 20px' }}>
                    {tierList.map((tier,idx) => (
                        <div key={idx} style={{ display:'flex', gap:8, marginBottom:8, alignItems:'center', padding:'8px 10px', background:T.surface2, borderRadius:T.r, border:`1px solid ${T.border}` }}>
                            {['minPercent','maxPercent','rate'].map((field,fi) => (
                                <input key={fi} type="number" value={field==='maxPercent'&&tier.maxPercent>=999?'':tier[field]} placeholder={field==='maxPercent'?'∞':field==='rate'?'%':'%'}
                                    disabled={!canEditIncentives}
                                    onChange={e => { const t=[...tierList]; t[idx]={...t[idx],[field]:parseFloat(e.target.value)||(field==='maxPercent'?999:0)}; editTiers(t); }}
                                    style={{ width:55, padding:'3px 6px', border:`1.5px solid ${T.border}`, borderRadius:T.r, fontSize:11, textAlign:'center', fontFamily:T.sans, background:T.surface, outline:'none', color:T.ink }}
                                    onFocus={e=>e.target.style.borderColor=T.info}
                                    onBlur={e=>{ e.target.style.borderColor=T.border; }} />
                            ))}
                            <span style={{ fontSize:10, color:T.inkMuted, fontWeight:600 }}>% rate</span>
                            {canEditIncentives && tierList.length>1 && (
                                <button onClick={()=>editTiers(tierList.filter((_,i)=>i!==idx))} style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:14, padding:'0', marginLeft:'auto' }}>×</button>
                            )}
                        </div>
                    ))}
                    {canEditIncentives && <button onClick={()=>editTiers([...tierList,{minPercent:0,maxPercent:999,rate:0}])}
                        style={{ marginTop:4, background:T.surface2, border:`1.5px dashed ${T.border}`, borderRadius:T.r, padding:'6px 12px', cursor:'pointer', fontSize:11, fontWeight:700, color:T.inkMid, fontFamily:T.sans, width:'100%' }}>
                        + Add Tier
                    </button>}
                </div>
                </fieldset>
            </div>

            {/* SPIFF Board */}
            <div style={smCard2}>
                <fieldset disabled={spiffsLocked} style={{ border:'none', margin:0, padding:0, minWidth:0 }}>
                <div style={{ ...cardHdr }}>
                    <div>
                        <div style={eyebrow}>SPIFF Board</div>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>One-time incentive bonuses</div>
                    </div>
                    {canEditIncentives && spiffsDraft !== null && (
                        <DraftActions label="Save SPIFFs" busy={busy} onSave={saveSpiffBoard} onCancel={cancelSpiffBoard}/>
                    )}
                    {canEditIncentives && <button onClick={()=>editSpiffs([...spiffList,{id:'spiff_'+Date.now(),name:'',amount:'',type:'flat',condition:'',active:true}])}
                        style={{ padding:'4px 10px', background:T.ink, color:T.surface, border:'none', borderRadius:T.r, fontSize:11, fontWeight:700, cursor:'pointer', fontFamily:T.sans, marginLeft: spiffsDraft !== null ? 6 : 'auto' }}>+ Add SPIFF</button>}
                </div>
                {cardSaid('spiffs')}
                <div style={{ padding:'12px 16px' }}>
                    {spiffList.length === 0
                        ? <div style={{ textAlign:'center', padding:'1.5rem', color:T.inkMuted, fontSize:11, fontFamily:T.sans }}>No SPIFFs defined yet.</div>
                        : spiffList.map((spiff,si) => (
                            <div key={spiff.id} style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'8px 10px', marginBottom:8 }}>
                                {/* An Inactive SPIFF is dimmed, with a caption under it (state §0.204) */}
                                <div style={{ display:'flex', gap:6, alignItems:'center', flexWrap:'wrap', opacity:spiff.active?1:0.62 }}>
                                    <input type="text" value={spiff.name} placeholder="SPIFF name"
                                        disabled={!canEditIncentives}
                                        onChange={e=>editSpiffs(spiffList.map((s,i)=>i===si?{...s,name:e.target.value}:s))}
                                        style={{ flex:2, minWidth:140, padding:'4px 8px', border:`1.5px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontFamily:T.sans, background:T.surface, outline:'none', color:T.ink }}
                                        onFocus={e=>e.target.style.borderColor=T.info}
                                        onBlur={e=>{ e.target.style.borderColor=T.border; }} />
                                    <select value={spiff.type ?? ''} disabled={!canEditIncentives}
                                        onChange={e=>editSpiffs(spiffList.map((s,i)=>i===si?{...s,type:e.target.value}:s))}
                                        style={{ padding:'4px 6px', border:`1.5px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontFamily:T.sans, background:T.surface, cursor:'pointer', outline:'none', color:T.ink }}>
                                        {/* A stored type off the three, or none, is drawn as itself — it showed as Flat $ (state §0.409) */}
                                        {!SPIFF_TYPES.includes(spiff.type) && <option value={spiff.type ?? ''} disabled>{spiff.type ? `${spiff.type} (not a SPIFF type)` : 'No type'}</option>}
                                        <option value="flat">Flat $</option><option value="pct">% Revenue</option><option value="multiplier">Multiplier</option>
                                    </select>
                                    <input type="number" value={spiff.amount} placeholder="0"
                                        disabled={!canEditIncentives}
                                        onChange={e=>editSpiffs(spiffList.map((s,i)=>i===si?{...s,amount:e.target.value}:s))}
                                        style={{ width:70, padding:'4px 6px', border:`1.5px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontFamily:T.sans, background:T.surface, textAlign:'right', outline:'none', color:T.ink }}
                                        onFocus={e=>e.target.style.borderColor=T.info}
                                        onBlur={e=>{ e.target.style.borderColor=T.border; }} />
                                    <SpiffStatus name={spiff.name} active={!!spiff.active} disabled={!canEditIncentives}
                                        onChange={v => editSpiffs(spiffList.map((s,i)=>i===si?{...s,active:v}:s))}/>
                                    {canEditIncentives && <button onClick={()=>showConfirm(`Remove SPIFF "${spiff.name||'this SPIFF'}"?`,()=>removeSpiff(spiff),true,{ confirm: 'Remove' })}
                                        style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:14, marginLeft:'auto' }}>×</button>}
                                </div>
                                {/* Description — stored on `condition`, which the claim modal already renders */}
                                <input type="text" value={spiff.condition||''} placeholder="Description (shown to reps)"
                                    disabled={!canEditIncentives}
                                    onChange={e=>editSpiffs(spiffList.map((s,i)=>i===si?{...s,condition:e.target.value}:s))}
                                    style={{ width:'100%', marginTop:6, padding:'4px 8px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11, fontFamily:T.sans, background:T.surface, outline:'none', color:T.inkMid, boxSizing:'border-box', opacity:spiff.active?1:0.62 }}
                                    onFocus={e=>e.target.style.borderColor=T.info}
                                    onBlur={e=>{ e.target.style.borderColor=T.border; }} />
                                {!spiff.active && (
                                    <div style={{ marginTop:6, fontSize:10, color:T.inkMuted, fontFamily:T.sans }}>Inactive — not offered to reps. Claims already filed can still be approved.</div>
                                )}
                            </div>
                        ))
                    }
                </div>
                </fieldset>
            </div>
        </div>

        {/* SPIFF Claims */}
        <div style={smCard2}>
            <div style={cardHdr}>
                <div>
                    <div style={eyebrow}>SPIFF Claims</div>
                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>Review and approve claims submitted by reps</div>
                </div>
                <div style={{ display:'flex', gap:4 }}>
                    {['all','pending','approved','rejected','paid'].map(s => (
                        <button key={s} onClick={() => setClaimFilter(s)}
                            style={{ padding:'2px 8px', borderRadius:999, border:'none', cursor:'pointer', fontSize:9, fontWeight:700, fontFamily:T.sans,
                                background:claimFilter===s?T.ink:T.surface2,
                                color:claimFilter===s?T.surface:T.inkMid }}>
                            {s.charAt(0).toUpperCase()+s.slice(1)}
                        </button>
                    ))}
                </div>
            </div>
            <div style={{ padding:'12px 16px' }}>
                <RefusalLines lines={claimLines} say={say} />
                {(() => {
                    const filter = claimFilter;
                    const filtered = spiffClaims.filter(c=>claimInView(c)&&(filter==='all'||c.status===filter)).sort((a,b)=>new Date(b.claimedAt)-new Date(a.claimedAt));
                    if (!filtered.length) return <div style={{ textAlign:'center', padding:'1.5rem', color:T.inkMuted, fontSize:11, background:T.surface2, borderRadius:T.r, fontFamily:T.sans }}>No {filter==='all'?'':filter} claims.</div>;
                    return filtered.map((claim,ci) => (
                        <div key={claim.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderBottom:ci<filtered.length-1?`1px solid ${T.border}`:'none', flexWrap:'wrap', fontFamily:T.sans }}>
                            <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontWeight:600, fontSize:12, color:T.ink }}>{claim.spiffName}</div>
                                <div style={{ fontSize:10, color:T.inkMuted }}>{claimRepNameOf(claim, settings.users)} · {claim.opportunityName} · {new Date(claim.claimedAt).toLocaleDateString()}</div>
                            </div>
                            <div style={{ fontWeight:700, color:claim.spiffType==='multiplier'?T.info:T.ok, fontSize:13 }}>
                                {/* No amount reads a dash: it threw here and took the whole tab down (state §0.204) */}
                                {claim.spiffType==='multiplier'?(claim.multiplier == null ? '—' : `${claim.multiplier}×`):claim.amount == null ? '—' : `$${claim.amount.toLocaleString()}`}
                            </div>
                            <span style={{ fontSize:9, padding:'2px 7px', borderRadius:999, fontWeight:700,
                                background:claim.status==='approved'?T.ok+'22':claim.status==='rejected'?T.danger+'22':claim.status==='paid'?T.info+'22':T.warn+'22',
                                color:claim.status==='approved'?T.ok:claim.status==='rejected'?T.danger:claim.status==='paid'?T.info:T.warn }}>
                                {claim.status.toUpperCase()}
                            </span>
                            {claim.status==='pending' && (
                                <div style={{ display:'flex', gap:4 }}>
                                    <button onClick={()=>updateClaimStatus(claim,'approved')} disabled={deletingIds.has(claim.id)}
                                        style={{ padding:'2px 8px', background:T.ok, color:'#fff', border:'none', borderRadius:T.r, fontSize:10, fontWeight:700, cursor:deletingIds.has(claim.id)?'default':'pointer', opacity:deletingIds.has(claim.id)?0.6:1, fontFamily:T.sans }}>✓ Approve</button>
                                    {/* Reject deletes nothing, so it is not red — red is only for delete (state §0.204) */}
                                    <button onClick={()=>updateClaimStatus(claim,'rejected')} disabled={deletingIds.has(claim.id)}
                                        style={{ padding:'1px 7px', background:'transparent', color:T.ink, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:10, fontWeight:700, cursor:deletingIds.has(claim.id)?'default':'pointer', opacity:deletingIds.has(claim.id)?0.6:1, fontFamily:T.sans }}>✕ Reject</button>
                                </div>
                            )}
                            {/* Delete: every claim in view, every status, an Admin's or a Manager's alike (state §0.204) */}
                            <button onClick={()=>deleteClaim(claim)} disabled={deletingIds.has(claim.id)} title="Delete this claim"
                                style={{ padding:'1px 7px', background:'transparent', color:T.danger, border:`1px solid ${T.danger}`, borderRadius:T.r, fontSize:10, fontWeight:600, cursor:deletingIds.has(claim.id)?'default':'pointer', opacity:deletingIds.has(claim.id)?0.6:1, fontFamily:T.sans }}>{deletingIds.has(claim.id) ? 'Deleting…' : 'Delete'}</button>
                        </div>
                    ));
                })()}
            </div>
        </div>
        </>
    );
}

// The refusals a press of this tab left, each kept until its own × (state §0.371): a forecast call's over the ledger, a
// SPIFF claim's on its card, a coaching note's Delete over Recent coaching — beside the control pressed, and over every
// other sub-tab while its own is closed. One status line was every save's: a refused call was said only on Team and
// Administration, and a claim's "Changes saved" took the place of a SPIFF save's refusal, or of its "Saving…".
function RefusalLines({ lines, say }) {
    return lines.map(({ key, msg }) => (
        <div key={key} role="alert" style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 12px', marginBottom:12, background:'rgba(156,58,46,0.08)', border:`1px solid rgba(156,58,46,0.3)`, borderRadius:T.r, fontSize:12, color:T.danger, fontFamily:T.sans }}>
            <span style={{ flex:1 }}>{msg}</span>
            <button onClick={() => say(null, key, null)} title="Close"
                style={{ marginLeft:'auto', background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:14 }}>×</button>
        </div>
    ));
}

// ── SUB-TAB HEADER ────────────────────────────────────────
const SubTabs = ({ subTab, setSubTab }) => (
    <div style={{ display:'flex', alignItems:'center', borderBottom:`1px solid ${T.border}`, marginBottom:16 }}>
        {[
            { id:'audit',      label:'Today'          },
            { id:'forecast',   label:'Forecast'       },
            { id:'team',       label:'Team'           },
            { id:'admin',      label:'Administration' },
        ].map(t => {
            const active = subTab === t.id;
            return (
                <button key={t.id} onClick={() => setSubTab(t.id)} style={{
                    padding:'8px 16px', border:'none',
                    borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent',
                    background:'transparent', color: active ? T.ink : T.inkMuted,
                    fontSize:12, fontWeight: active ? 600 : 400,
                    cursor:'pointer', fontFamily:T.sans, transition:'color 120ms, border-color 120ms',
                    whiteSpace:'nowrap', marginBottom:-1,
                }}
                onMouseEnter={e => { if (!active) e.currentTarget.style.color = T.inkMid; }}
                onMouseLeave={e => { if (!active) e.currentTarget.style.color = T.inkMuted; }}>
                    {t.label}
                </button>
            );
        })}
    </div>
);

// ════════════════════════════════════════════════════════
// TEAM TAB
// ════════════════════════════════════════════════════════
function TeamTab({ card, cardHdr, repStats, settings, qLabel, teamClosed, teamQuota, teamAttain, teamPace, teamCommit, commitHasEstimates, coachingNotes, coachingNotesError, showCoachingNote, deleteCoachingNote, currentUserId, myIdHere, isAdmin, setActiveTab, showConfirm, lines, say }) {
    const inBand  = (...bands) => repStats.filter(r => bands.includes(r.band)).length;
    const onTrack = inBand('strong', 'ontrack');
    const behind  = inBand('behind');
    const wobbly  = inBand('wobbly');
    const atRisk  = inBand('risk');

    // Coaching notes come from their own table (state §0.82), already filtered
    // by the server to what this caller may see. The one-time import of the old
    // settings-blob notes ran on dev and prod on 3 Sep 2026 and is gone (§0.83).
    const recentNotes = sortNotes(coachingNotes).slice(0, 8);
    const roster      = settings.users || [];
    const teams       = settings.teams || [];

    return (
        <>
        {/* Summary bar */}
        <div style={{ display:'flex', alignItems:'center', gap:20, padding:'10px 0', marginBottom:12, fontFamily:T.sans }}>
            <div style={{ fontSize:13, color:T.inkMid }}>
                Closed <strong style={{ color:T.ink }}>{fmtV(teamClosed)}</strong>{teamQuota > 0 ? ` of ${fmtV(teamQuota)} · ${teamAttain}%${teamPace.pacePct !== null ? ` · ${paceWords(teamPace.pacePct)} of pace` : ''}` : ` · no quota set for ${qLabel}`} · commit {fmtV(teamCommit)}{commitHasEstimates ? ' est.' : ''}
            </div>
            <div style={{ display:'flex', gap:12, fontSize:12 }}>
                {onTrack>0 && <span style={{ color:T.ok, fontWeight:600 }}>{onTrack} on track</span>}
                {behind>0  && <span style={{ color:T.warn, fontWeight:600 }}>{behind} behind pace</span>}
                {wobbly>0  && <span style={{ color:T.warn, fontWeight:600 }}>{wobbly} wobbly</span>}
                {atRisk>0  && <span style={{ color:T.danger, fontWeight:600 }}>{atRisk} at risk</span>}
            </div>
            <div style={{ marginLeft:'auto' }}>
                <button style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 11px', background:'transparent', border:`1px solid ${T.border}`, color:T.inkMid, fontSize:11, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}
                    onClick={showCoachingNote}>
                    + Add coaching note
                </button>
            </div>
        </div>

        {/* Rep cards grid */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:12, marginBottom:20 }}>
            {repStats.map(rs => (
                <div key={rs.rep.id} style={{ background:T.surface, border:`1px solid ${T.border}`, borderLeft:`3px solid ${rs.healthColor}`, borderRadius:`0 ${T.r+1}px ${T.r+1}px 0`, overflow:'hidden', fontFamily:T.sans }}>
                    {/* Card header */}
                    <div style={{ padding:'12px 14px', borderBottom:`1px solid ${T.border}` }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                            <Avatar name={rs.rep.name} size={30} />
                            <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{rs.rep.name}</div>
                                <div style={{ fontSize:10, color:T.inkMuted }}>{rs.territoryLabel ? roleWord(rs.rep)+' · '+rs.territoryLabel : rs.rep.team || roleWord(rs.rep)}</div>
                            </div>
                            <span style={{ fontSize:9, fontWeight:700, color:rs.healthColor, letterSpacing:0.5 }}>{rs.healthLabel}</span>
                        </div>

                        {/* Attainment bar */}
                        <div style={{ marginTop:10 }}>
                            <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4, fontSize:10, color:T.inkMuted }}>
                                <span>Attainment</span>
                                <span style={{ fontWeight:700, color:rs.attainPct !== null ? rs.healthColor : T.inkMuted }}>{rs.attainPct !== null ? rs.attainPct+'%' : '—'}</span>
                            </div>
                            <div style={{ height:4, background:T.border, borderRadius:2 }}>
                                <div style={{ height:'100%', width:Math.min(rs.attainPct||0,100)+'%', background:rs.healthColor, borderRadius:2, transition:'width 0.4s' }} />
                            </div>
                            <div style={{ display:'flex', justifyContent:'space-between', marginTop:4, fontSize:10, color:T.inkMuted }}>
                                <span>Pace</span>
                                <span style={{ fontWeight:700, color:paceColor(rs.pace) }}>{paceWords(rs.pace.pacePct)}</span>
                            </div>
                        </div>

                        {/* Closed / Commit / Quota */}
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:4, marginTop:10 }}>
                            {[
                                { v:fmtV(rs.closedArr), l:'closed' },
                                { v:fmtV(rs.commit),    l:rs.commitEstimated ? 'commit est.' : 'commit' },
                                { v:rs.quota > 0 ? fmtV(rs.quota) : '—', l:'quota'  },
                            ].map(({v,l}) => (
                                <div key={l}>
                                    <div style={{ fontSize:12, fontWeight:600, color:T.ink }}>{v}</div>
                                    <div style={{ fontSize:9, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.5 }}>{l}</div>
                                </div>
                            ))}
                        </div>
                    </div>

                    {/* Stats row */}
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:0 }}>
                        {[
                            { v:fmtV(rs.pipelineArr), l:'Pipeline'     },
                            { v:rs.act7d,              l:'Activity 7D'  },
                            { v:rs.stuck,              l:'Stuck',
                              color:rs.stuck>0?T.danger:undefined       },
                        ].map(({v,l,color}) => (
                            <div key={l} style={{ padding:'8px 14px', borderRight:`1px solid ${T.border}` }}>
                                <div style={{ fontSize:12, fontWeight:600, color:color||T.ink }}>{v}</div>
                                <div style={{ fontSize:9, color:T.inkMuted }}>{l}</div>
                            </div>
                        ))}
                    </div>

                    {/* Buttons */}
                    <div style={{ display:'flex', gap:8, padding:'8px 14px', borderTop:`1px solid ${T.border}` }}>
                        {/* Coach → the note dialog addressed to this rep; Pipeline → the Pipeline
                            tab narrowed to them by their app id (the Viewing slice) — state §0.84, §0.354 */}
                        {canCoach(rs.rep, myIdHere) && <button onClick={() => showCoachingNote({ recipientIds: [rs.rep.id] })} style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'4px 10px', background:'transparent', border:`1px solid ${T.border}`, color:T.inkMid, fontSize:11, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 00-3-3.87M16 3.13a4 4 0 010 7.75"/></svg>
                            Coach
                        </button>}
                        <button onClick={() => setActiveTab('pipeline', { viewing: rs.rep.id })} style={{ display:'inline-flex', alignItems:'center', gap:4, padding:'4px 10px', background:'transparent', border:`1px solid ${T.border}`, color:T.inkMid, fontSize:11, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>
                            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>
                            Pipeline
                        </button>
                        <span style={{ marginLeft:'auto', fontSize:10, color:T.inkMuted, alignSelf:'center' }}>{rs.activeOpps.length} open</span>
                    </div>
                </div>
            ))}
        </div>

        {/* ── Coaching Red Flags ─────────────────────────────────────
            Computed from repStats (buildRepStats) which uses live
            opportunities and activities scoped to visibleReps.
            Benchmarks: win rate < 45%, last activity > 7d, stuck deals > 14d.
        ────────────────────────────────────────────────────────────── */}
        {(() => {
            const WB = 45, AB = 7, SD = 14;
            const FC = {
                danger:  { bg:'rgba(156,58,46,0.08)',  border:'rgba(156,58,46,0.3)',  text:T.danger, dot:T.danger },
                warning: { bg:'rgba(184,115,51,0.10)', border:T.gold,                 text:T.warn,   dot:T.warn   },
                info:    { bg:'rgba(58,90,122,0.08)',  border:T.borderStrong,         text:T.info,   dot:T.info   },
            };

            const flagged = repStats.map(rs => {
                const fl = [];
                const rWon  = rs.wonOpps;
                const rLost = rs.lostOpps;   // by owner id, in this org — the list rWon comes from (state §0.351)
                const cl    = rWon.length + rLost.length;
                const wr    = cl > 0 ? Math.round(rWon.length / cl * 100) : null;

                if (wr !== null && wr < WB && cl >= 3)
                    fl.push({ t:'warning', s:`${wr}% win rate vs ${WB}% benchmark (${cl} closed deals)` });

                if (rs.daysSinceAct !== null && rs.daysSinceAct >= AB * 2)
                    fl.push({ t:'danger',  s:`${rs.daysSinceAct}d since last activity — above ${AB}d ideal` });
                else if (rs.daysSinceAct !== null && rs.daysSinceAct >= AB)
                    fl.push({ t:'warning', s:`${rs.daysSinceAct}d since last activity (ideal is ${AB}d)` });
                else if (rs.daysSinceAct === null)
                    fl.push({ t:'warning', s:'No activities logged' });

                if (rs.stuck > 0)
                    fl.push({ t:'danger',  s:`${rs.stuck} deal${rs.stuck>1?'s':''} stuck in stage 14+ days` });

                if (rs.activeOpps.length === 0 && rWon.length === 0)
                    fl.push({ t:'info',    s:'No open or won deals' });
                if (rs.band === 'behind') fl.push({ t:'warning', s:`${paceWords(rs.pace.pacePct)} of pace this quarter` });

                return fl.length > 0 ? { id:rs.rep.id, name:rs.rep.name, fl } : null;
            }).filter(Boolean);

            return (
                <div style={{ ...card }}>
                    <div style={{ ...cardHdr }}>
                        <span style={{ fontSize:14, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink }}>
                            🚩 Coaching red flags
                        </span>
                        <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                            {flagged.length} rep{flagged.length!==1?'s':''} flagged
                        </span>
                    </div>
                    <div style={{ padding:'8px 16px 12px' }}>
                        {flagged.length === 0 ? (
                            <div style={{ fontSize:13, color:T.ok, fontWeight:600, padding:'8px 0' }}>
                                No coaching concerns detected — team is healthy ✓
                            </div>
                        ) : (
                            <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                                {flagged.map(({ id, name, fl }) => (
                                    <div key={id} style={{ border:`1px solid ${T.border}`, borderRadius:T.r+1, overflow:'hidden' }}>
                                        <div style={{ padding:'7px 14px', background:T.surface2, borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', gap:8 }}>
                                            <Avatar name={name} size={20} />
                                            <span style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{name}</span>
                                            <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans, marginLeft:4 }}>{fl.length} flag{fl.length>1?'s':''}</span>
                                        </div>
                                        <div style={{ padding:'8px 14px', display:'flex', flexDirection:'column', gap:5 }}>
                                            {fl.map((f, fi) => {
                                                const c = FC[f.t] || FC.info;
                                                return (
                                                    <div key={fi} style={{ display:'flex', alignItems:'flex-start', gap:8, padding:'6px 10px', background:c.bg, border:`0.5px solid ${c.border}`, borderRadius:T.r }}>
                                                        <div style={{ width:7, height:7, borderRadius:'50%', background:c.dot, flexShrink:0, marginTop:4 }} />
                                                        <div style={{ fontSize:12, color:c.text, lineHeight:1.5, fontFamily:T.sans }}>{f.s}</div>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
            );
        })()}

        {/* A refused Delete of a note, kept until its Close (state §0.246; its own line since §0.371). */}
        <RefusalLines lines={lines} say={say} />
        {/* Recent coaching — the coaching_notes table, server-filtered (state §0.82). The
            inert "See all →" button is gone; the header states what the list is. A failed load is said, never
            hidden as if there were none (state §0.246, Jeff's Q17). */}
        {coachingNotesError && (
            <div style={card}>
                <div style={{ ...cardHdr }}>
                    <span style={{ fontSize:14, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink }}>Recent coaching</span>
                </div>
                <div role="alert" style={{ padding:'12px 16px', fontSize:12, color:T.danger, fontFamily:T.sans, lineHeight:1.45 }}>
                    {notesUnreadWords(coachingNotesError)}
                </div>
            </div>
        )}
        {!coachingNotesError && recentNotes.length > 0 && (
            <div style={card}>
                <div style={{ ...cardHdr }}>
                    <span style={{ fontSize:14, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink }}>Recent coaching</span>
                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{coachingNotes.length} note{coachingNotes.length !== 1 ? 's' : ''} you can see</span>
                </div>
                <div style={{ padding:'8px 0' }}>
                    {recentNotes.map((n,i) => {
                        const who = audienceLabel(n, roster, teams);
                        return (
                        <div key={n.id} style={{ display:'flex', gap:12, padding:'10px 16px', borderBottom:i<recentNotes.length-1?`1px solid ${T.border}`:'none' }}>
                            <Avatar name={who} size={26} />
                            <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontSize:12, fontWeight:600, color:T.ink }}>{who}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:1 }}>
                                    {n.date ? new Date(n.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}) : ''}
                                    {n.authorName ? ` · ${n.authorName}` : ''}{n.legacy ? ' · imported' : ''}
                                </div>
                                <div style={{ fontSize:12, color:T.inkMid, marginTop:4, fontStyle:'italic' }}>"{n.text}"</div>
                            </div>
                            {(isAdmin || n.authorId === currentUserId) && (
                                <button title="Delete this note"
                                    onClick={() => showConfirm('Delete this coaching note? The people it was addressed to will no longer see it. This cannot be undone.', async () => {
                                        const r = await deleteCoachingNote(n.id);
                                        say('team', `note:${n.id}`, r.ok ? null : noteNotDeleted(r));
                                    }, true)}
                                    style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:15, lineHeight:1, alignSelf:'flex-start', fontFamily:T.sans }}>×</button>
                            )}
                        </div>
                        );
                    })}
                </div>
            </div>
        )}
        </>
    );
}

// ════════════════════════════════════════════════════════
// PIPELINE AUDIT (Morning Brief)
// ════════════════════════════════════════════════════════
function AuditTab({ card, cardHdr, eyebrow, currentUser, repStats, visibleReps, opportunities, settings, activeOrgId, qLabel, weeksLeft, teamQuota, teamCommit, commitHasEstimates, showCoachingNote, scheduleOneOnOne, setActiveTab, myIdHere }) {
    const firstName = (currentUser||'').split(' ')[0];
    const today     = new Date();
    const hour      = today.getHours();
    const greeting  = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    const dayName   = today.toLocaleDateString('en-US',{weekday:'long'});
    const dateFmt   = today.toLocaleDateString('en-US',{month:'long',day:'numeric',year:'numeric'}).toUpperCase();

    // Reps at risk (score < 40)
    const needsCoaching = repStats.filter(r => r.band === 'risk');

    // A win to celebrate is one: a rep in good health who has closed something this quarter (state §0.370).
    const wins = repStats.filter(r => (r.band === 'strong' || r.band === 'ontrack') && r.closedArr > 0);

    // Stuck deals (14+ days no stage change) — the deals of the reps on screen, by owner id in this org, as every
    // other figure here (state §0.351; Jeff, 13 Dec: "Fix in B3"): a team Manager saw the whole org's.
    // The tile and the card's header count and total every stuck deal; the card lists the longest-stuck
    // STUCK_SHOWN (state §0.352): the tile counted the list after its cut, so 12 stuck deals read "8".
    const repIds = memberIdSet(visibleReps);
    const stuckDealsAll = (opportunities||[])
        .filter(o => inMembers(o, repIds, { orgId: activeOrgId }) && !['Closed Won','Closed Lost'].includes(o.stage) && o.stageChangedDate)
        .map(o => {
            const days = daysSince(o.stageChangedDate, today);   // calendar days (§0.240)
            return { ...o, daysSince:days };
        })
        .filter(o => o.daysSince >= STUCK_DAYS)
        .sort((a,b) => b.daysSince - a.daysSince);
    const stuckDeals = stuckDealsAll.slice(0, STUCK_SHOWN);
    const stuckArr   = stuckDealsAll.reduce((s,o) => s+(parseFloat(o.arr)||0), 0);

    // What is still to find: the quota less each rep's Commit, or their wins where those have passed it. Never below
    // nothing (a commit over the quota read as a negative gap).
    const gapToQuota  = Math.max(0, teamQuota - repStats.reduce((s, r) => s + Math.max(r.commit, r.closedArr), 0));
    const repsAtRisk  = needsCoaching.length;
    const behindPace  = repStats.filter(r => r.band === 'behind').length;

    return (
        <>
        {/* Morning Brief header */}
        <div style={{ marginBottom:20 }}>
            <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:1, textTransform:'uppercase', fontFamily:T.sans, marginBottom:4 }}>
                {dayName} · {dateFmt} · Morning Brief
            </div>
            <div style={{ fontSize:24, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink, lineHeight:1.2, marginBottom:4 }}>
                {greeting}, {firstName}.{' '}
                <span style={{ color:T.inkMid }}>Here's what needs you today.</span>
            </div>
        </div>

        {/* 4 KPI tiles */}
        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginBottom:20 }}>
            {[
                { label:'Team Commit',   value:fmtV(teamCommit),  sub:(teamQuota > 0 ? `of ${fmtV(teamQuota)} quota` : `no quota set for ${qLabel}`) + (commitHasEstimates ? ' · includes estimates' : ''), color:T.ink },
                { label:'Gap to Quota',  value:teamQuota > 0 ? fmtV(gapToQuota) : '—',  sub:teamQuota > 0 ? `after commit · ${weeksLeft} weeks · ${fmtV(gapToQuota/weeksLeft)}/wk needed` : `no quota set for ${qLabel}`, color:teamQuota > 0 ? (gapToQuota>0?T.danger:T.ok) : T.inkMuted },
                { label:'Reps at Risk',  value:repsAtRisk,         sub:repsAtRisk>0?needsCoaching.map(r=>r.rep.name.split(' ')[0]).join(', '):behindPace>0?`${behindPace} behind pace`:'None at risk', color:repsAtRisk>0?T.danger:T.ok },
                { label:'Stuck Deals',   value:stuckDealsAll.length,    sub:stuckDealsAll.length>0?`${fmtV(stuckArr)} at stake`:'Pipeline flowing well', color:stuckDealsAll.length>0?T.warn:T.ok },
            ].map(({label,value,sub,color}) => (
                <div key={label} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'12px 14px', fontFamily:T.sans }}>
                    <div style={{ fontSize:9, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, marginBottom:4 }}>{label}</div>
                    <div style={{ fontSize:22, fontWeight:700, color }}>{value}</div>
                    <div style={{ fontSize:10, color:T.inkMuted, marginTop:3 }}>{sub}</div>
                </div>
            ))}
        </div>

        {/* Two-column body */}
        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
            {/* LEFT column */}
            <div>
                {/* Needs coaching today */}
                <div style={{ ...card }}>
                    <div style={{ ...cardHdr }}>
                        <div>
                            <div style={eyebrow}>Needs Coaching Today</div>
                            {needsCoaching.length > 0
                                ? <div style={{ fontSize:15, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink, marginTop:2 }}>{needsCoaching.length === 1 ? 'One rep at risk' : `${needsCoaching.length} reps at risk`}</div>
                                : <div style={{ fontSize:13, color:T.ok, fontWeight:600, marginTop:2 }}>No reps at risk ✓</div>
                            }
                        </div>
                    </div>
                    {needsCoaching.length === 0 ? (
                        <div style={{ padding:'20px 16px', fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>{behindPace > 0 ? `${behindPace} behind pace, none at risk.` : 'No reps need attention today.'}</div>
                    ) : needsCoaching.map(rs => (
                        <div key={rs.rep.id} style={{ padding:'12px 16px', borderBottom:`1px solid ${T.border}` }}>
                            <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:6 }}>
                                <Avatar name={rs.rep.name} size={26} />
                                <div>
                                    <div style={{ fontSize:12, fontWeight:600, color:T.ink }}>{rs.rep.name}</div>
                                    <div style={{ fontSize:10, color:T.danger }}>
                                        {rs.attainPct !== null ? `${rs.attainPct}% of quota${rs.pace.pacePct !== null ? ` · ${paceWords(rs.pace.pacePct)} of pace` : ''}` : rs.pace.state === 'zero' ? 'no quota this quarter' : 'no quota set'} · {rs.stuck} stuck deals · {rs.act7d} activities this week
                                    </div>
                                </div>
                            </div>
                            <div style={{ display:'flex', gap:6 }}>
                                {/* Three real destinations (state §0.84): the coaching dialog addressed to
                                    this rep, a new 1:1 task in the rail, the Pipeline tab viewing as them. */}
                                {[
                                    { l:'Open coaching',  fn: () => showCoachingNote({ recipientIds: [rs.rep.id] }), off: !canCoach(rs.rep, myIdHere) },
                                    { l:'Schedule 1:1',   fn: () => scheduleOneOnOne(rs.rep), off: rs.rep.active === false || rs.rep.id === myIdHere },
                                    { l:'Their pipeline', fn: () => setActiveTab('pipeline', { viewing: rs.rep.id }) },
                                ].filter(b => !b.off).map(({l,fn}) => (
                                    <button key={l} onClick={fn} style={{ fontSize:10, padding:'3px 8px', background:'transparent', border:`1px solid ${T.border}`, color:T.inkMid, borderRadius:T.r, cursor:'pointer', fontFamily:T.sans }}>{l}</button>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>

                {/* Stuck deals */}
                <div style={card}>
                    <div style={{ ...cardHdr }}>
                        <div>
                            <div style={eyebrow}>Stuck Deals</div>
                            <div style={{ fontSize:13, color:T.ink, fontWeight:600, marginTop:2 }}>{stuckDealsAll.length} {stuckDealsAll.length===1?'opportunity':'opportunities'} aging in stage{stuckDealsAll.length > stuckDeals.length ? ` · the ${stuckDeals.length} longest shown` : ''}</div>
                        </div>
                    </div>
                    {stuckDeals.length === 0 ? (
                        <div style={{ padding:'20px 16px', fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>No stuck deals.</div>
                    ) : stuckDeals.map((o,i) => (
                        <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr 80px 30px 60px', alignItems:'center', gap:8, padding:'9px 16px', borderBottom:i<stuckDeals.length-1?`1px solid ${T.border}`:'none', fontFamily:T.sans }}>
                            <div>
                                <div style={{ fontSize:12, fontWeight:600, color:T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{o.opportunityName || o.account}</div>
                                <div style={{ fontSize:10, color:T.inkMuted }}>{ownerWords(ownerShownOf(o, rosterById(settings.users), 'opportunity'))}</div>
                            </div>
                            <div style={{ fontSize:11, color:T.inkMuted }}>{o.stage}</div>
                            <div style={{ fontSize:11, fontWeight:600, color:T.warn }}>{o.daysSince}d</div>
                            <div style={{ fontSize:11, fontWeight:600, color:T.ink, textAlign:'right' }}>{fmtV(o.arr)}</div>
                        </div>
                    ))}
                </div>
            </div>

            {/* RIGHT column */}
            <div>
                {/* Forecast Rhythm */}
                <div style={card}>
                    <div style={{ ...cardHdr }}>
                        <div>
                            <div style={eyebrow}>Forecast Rhythm</div>
                            <div style={{ fontSize:13, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink, marginTop:2 }}>Team at a glance</div>
                        </div>
                    </div>
                    <div style={{ padding:'8px 0' }}>
                        {repStats.map((rs,i) => (
                            <div key={rs.rep.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 16px', borderBottom:i<repStats.length-1?`1px solid ${T.border}`:'none', fontFamily:T.sans }}>
                                <div style={{ width:8, height:8, borderRadius:'50%', background:rs.healthColor, flexShrink:0 }} />
                                <div style={{ flex:1, fontSize:12, color:T.ink }}>{rs.rep.name}</div>
                                <div style={{ flex:2, height:4, background:T.border, borderRadius:2 }}>
                                    <div style={{ height:'100%', width:Math.min(rs.attainPct||0,100)+'%', background:rs.healthColor, borderRadius:2 }} />
                                </div>
                                <div style={{ fontSize:11, fontWeight:600, color:rs.attainPct !== null ? rs.healthColor : T.inkMuted, minWidth:32, textAlign:'right' }}>{rs.attainPct !== null ? rs.attainPct+'%' : '—'}</div>
                                <div title="Pace: wins against the part of the quota due by today" style={{ fontSize:11, fontWeight:600, color:paceColor(rs.pace), minWidth:64, textAlign:'right' }}>{rs.pace.pacePct !== null ? `${paceWords(rs.pace.pacePct)} pace` : ''}</div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Wins to celebrate */}
                <div style={card}>
                    <div style={{ ...cardHdr }}>
                        <div>
                            <div style={eyebrow}>Wins to Celebrate</div>
                            <div style={{ fontSize:13, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, color:T.ink, marginTop:2 }}>Team bright spots</div>
                        </div>
                    </div>
                    <div style={{ padding:'8px 0' }}>
                        {wins.slice(0,3).map((rs,i) => (
                            <div key={rs.rep.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 16px', borderBottom:i<Math.min(wins.length,3)-1?`1px solid ${T.border}`:'none', fontFamily:T.sans }}>
                                <Avatar name={rs.rep.name} size={28} />
                                <div>
                                    <div style={{ fontSize:12, fontWeight:600, color:T.ink }}>{rs.rep.name}</div>
                                    <div style={{ fontSize:10, color:T.inkMuted }}>
                                        {fmtV(rs.closedArr)} closed · {rs.act7d} activities · {HEALTH_WORDS[rs.band].toLowerCase()}
                                    </div>
                                </div>
                            </div>
                        ))}
                        {wins.length === 0 && (
                            <div style={{ padding:'16px', fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>Keep pushing — wins coming soon.</div>
                        )}
                    </div>
                </div>
            </div>
        </div>
        </>
    );
}

// ════════════════════════════════════════════════════════════
export default function SalesManagerTab() {
    const {
        settings, setSettings,
        opportunities, activities, tasks,
        currentUser, userRole, setMyProfile,
        exportToCSV, exportingCSV, showConfirm,
        coachingNotes, coachingNotesError, showCoachingNote, deleteCoachingNote, currentUserId, myIdHere,
        setActiveTab,
        setEditingTask, setTaskRailId, setTaskRailMode,
        spiffClaims, setSpiffClaims,
        activeOrgId, settingsOrgId,
        setSettingsDirty, settingsSaveRef,
    } = useApp();

    const isAdmin   = userRole === 'Admin';
    const [subTab, setSubTab] = useState(() => localStorage.getItem('tab:salesmgr:subTab') || 'forecast');
    // The claims list's filter, this screen's own (state §0.413): it was kept on the app's settings.
    const [claimFilter, setClaimFilter] = useState('pending');

    // Only an Admin or a Manager reaches this tab — App.jsx renders it for those
    // roles alone (state §0.173). It returned null here for any other role,
    // between its hooks: in the render of an org switch the role read as a rep,
    // the tab rendered fewer hooks than before, and React threw.

    const setSubTabPersist = t => { setSubTab(t); localStorage.setItem('tab:salesmgr:subTab', t); };

    // ── Common data ───────────────────────────────────────────
    const allUsers      = (settings.users||[]).filter(u => u.name);
    // The viewer by their app id once their row is this org's (myIdHere — state §0.350), never by name (state §0.351).
    const currentUserObj = rosterById(allUsers).get(myIdHere) || null;
    // Every Sales Rep, and any other member who owns a deal here (sellers.js, state §0.359 — Jeff, 15 Dec: "build A"): an
    // Admin's won deal counted in no row and no Team total. The Monday digest's rule too.
    const allReps       = sellersOf(allUsers, opportunities, { orgId: activeOrgId });
    // A Manager's reps are their team's (DESIGN.md Q9 A): by each rep's teamId, the stored team name only where a rep's
    // teamId is empty (teamMemberIds) — a rep on another team by id is not theirs, whatever name it carries; a Manager on
    // no team sees no reps. An Admin sees everyone listed.
    const myTeamIds     = teamMemberIds(teamIdOfMember(currentUserObj, settings.teams), allUsers, settings.teams);
    const visibleReps   = isAdmin ? allReps : allReps.filter(u =>
        myTeamIds.has(u.id)
    );

    // Quarter info — the org's FISCAL quarter from quarters.js, the helper Home
    // and every report already use. This block built a CALENDAR quarter from
    // now.getMonth() and never read settings.fiscalYearStart, so with an October
    // fiscal start the header read "Q3 2026 · 4 weeks remaining" on the day Home
    // read "Q4 · Week 10" (state §0.80). The start is quarters.js's fiscalStartOf,
    // as on every screen — January when none is set (state §0.203). weeksLeft counts
    // today and is never 0 — the Gap-to-Quota tile divides by it.
    const fiscalStart = fiscalStartOf(settings?.fiscalYearStart);
    const curQ      = currentQuarter(fiscalStart);
    const weeksLeft = curQ.weeksLeft;
    const qLabel    = curQ.label;
    // The quota board's fiscal year (state §0.203): this year until another is picked,
    // pinned by the first draft, so a save names the year its figures were typed for.
    const [quotaYear, setQuotaYear] = useState(null);
    const planYear  = quotaYear ?? curQ.fiscalYear;
    const fyRange   = fiscalRange(planYear, 'FY', fiscalStart);
    // How the company breaks its reps' yearly quotas down — quarters or months (Settings → Fiscal year).
    const quotaBreakdown = cleanQuotaPeriods(settings.quotaPeriods);
    const laneOf         = laneReader(settings);

    // A rep's territory label is the board's rule (state §0.351; Jeff, 13 Dec: "One rule everywhere"): every territory whose
    // list holds them, else their profile's — the Forecast row, the Team card and the export read it, never `rep.territory`.
    const repStats = useMemo(() =>
        visibleReps.map(rep => ({ ...buildRepStats(rep, opportunities, activities, tasks, curQ, activeOrgId, { laneOf, byMonth: quotaBreakdown === 'months' }), territoryLabel: territoryNamesOf(rep, settings.territories).join(', ') })),
        // curQ is a fresh object every render; its key names the quarter. The org decides whose records count.
        [visibleReps, opportunities, activities, tasks, curQ.key, activeOrgId, settings]   // eslint-disable-line react-hooks/exhaustive-deps
    );

    // The Administration page's saves — the quotas, the commission plan, the SPIFF board: its banner, and over another
    // sub-tab a refusal the leave guard's save left there.
    const [saveState, setSaveState] = useState({ status: 'idle', msg: '' });
    // What each card's last save was refused with ('quotas', 'tiers', 'spiffs'; state §0.411). The banner speaks of one save, the
    // last to end: with two out, one landing took the other's refusal away.
    const [cardWords, setCardWords] = useState({});
    const tell = (card, now) => { setSaveState(now); setCardWords(c => ({ ...c, [card]: now.status === 'error' ? now.msg : null })); };
    const closeWords = (msg) => { setSaveState(s => (s.msg === msg ? { status: 'idle', msg: '' } : s)); setCardWords(c => Object.fromEntries(Object.entries(c).filter(([, words]) => words !== msg))); };

    // The refusals of a call, a claim or a note, beside what was pressed (RefusalLines): `say` puts one in its place by its
    // key — a later press of the same control replaces or clears its own, never another's. No message clears it.
    const [said, setSaid] = useState([]);   // [{ tab, key, msg }]
    const say = (tab, key, msg) => setSaid(list => [...list.filter(l => l.key !== key), ...(msg ? [{ tab, key, msg }] : [])]);

    // A rep's forecast call — one quarter's one figure, { id, quarter, commit } or { id, quarter, bestCase } — to
    // PUT /users?forecast=true, which merges it into the calls the row holds (state §0.315, §0.205 — Jeff: "Send only what
    // changed"). The copy takes the member's calls as the server answers them (state §0.371), so another Manager's made
    // since shows too; it kept its own figure alone. An answer that cannot be read is landed: the figure typed goes onto the copy.
    // Only the server's own refusal (ownRefusal) is "Not saved" (§0.249): a 5xx, a page, a wordless 4xx or no answer may
    // have saved it. An answer after an org switch says and changes nothing (§0.175).
    const sendForecastCall = async (askedOrg, userId, quarter, patch) => {
        const rep = (settings.users || []).find(u => u.id === userId);
        if (!rep) return false;
        const who = rep.name || 'A member', key = `call:${userId}:${quarter}:${Object.keys(patch)[0]}`;
        const maybe = (words) => maybeSaid(`${who}'s forecast call`, 'saved', words);
        const figure = figureKey(askedOrg, userId, quarter, Object.keys(patch)[0]);
        const proven = () => { if (calls.unproven[figure] === patch) delete calls.unproven[figure]; };   // not a later one's, still out
        let res;
        try {
            res = await dbFetch('/.netlify/functions/users?forecast=true', {
                method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: userId, quarter, ...patch }),
            });
        } catch (err) {
            console.error('[SalesManagerTab] save forecast call', err);
            if (stillOrg(askedOrg)) say('forecast', key, maybe(failureWords(err)));
            return false;
        }
        if (!res.ok) {
            const d = await res.json().catch(() => null);
            const refused = ownRefusal(res.status, d);
            if (refused) proven();
            if (!stillOrg(askedOrg)) return false;
            say('forecast', key, refused ? `Not saved — ${who}: ${refusalWords(res, d)}`
                : res.status === 403 ? 'Not saved — only Admins and Managers can set a forecast call.'
                : maybe(refusalWords(res, d)));
            return false;
        }
        proven();
        const answer = await res.json().catch(() => null);
        if (!stillOrg(askedOrg)) return false;
        say('forecast', key, null);
        // Another call of the member's out beside this one: their rows can answer out of turn, so each puts its own figure on.
        const row = !calls.out[`${askedOrg}:${userId}`]?.many && answer?.user?.id === userId ? answer.user : null;
        const withCalls = (held) => ({ ...held, forecastCalls: row ? row.forecastCalls : withForecastCall(held, quarter, patch) });
        setSettings(prev => ({ ...prev, users: (prev.users || []).map(u => u.id === userId ? withCalls(u) : u) }));
        // The caller's own call is on Home's quota card too, which reads their own profile (state §0.370).
        if (userId === myIdHere) setMyProfile(prev => (prev ? withCalls(prev) : prev));
        return true;
    };
    // Each call is sent as it is pressed — a Best case never waits behind a Commit, where a switch or a reload would lose it
    // unsaid. One figure typed again while its first save is out waits for it, so the last typed is the one stored (state §0.371).
    const saveForecastCall = (userId, quarter, patch) => {
        const askedOrg = requestOrg();
        const figure = figureKey(askedOrg, userId, quarter, Object.keys(patch)[0]), member = `${askedOrg}:${userId}`;
        const flight = calls.out[member] || (calls.out[member] = { out: 0, many: false });
        flight.out += 1;
        if (flight.out > 1) flight.many = true;
        calls.unproven[figure] = patch;
        const sent = (calls.turn[figure] || Promise.resolve())
            .then(() => (stillOrg(askedOrg) ? sendForecastCall(askedOrg, userId, quarter, patch) : false))
            .finally(() => { flight.out -= 1; if (!flight.out) delete calls.out[member]; });
        calls.turn[figure] = sent;
        return sent;
    };
    const callUnproven = (userId, quarter, field) => !!calls.unproven[figureKey(requestOrg(), userId, quarter, field)];
    // ── The Administration page's drafts (state §0.170) ──
    // Quotas, the commission plan and the SPIFF board are drafts until their
    // card's Save; held here, above the sub-tabs, so a sub-tab switch keeps them
    // and the leave guard can save them while the Administration page is closed.
    const [quotaDrafts, setQuotaDrafts] = useState({});      // { [userId]: { annual, periods: [text], typed } } — planYear's
    const [tiersDraft,  setTiersDraft]  = useState(null);    // null = nothing unsaved
    const [spiffsDraft, setSpiffsDraft] = useState(null);
    // The token each draft began with (state §0.228 — JB3-5): its save names it, so a save of the same list that
    // another tab or another Admin landed since is refused, nothing written. Taken when the draft begins, from the
    // render its first edit is built from — never at save time; a draft dropped (saved, cancelled, refused, an org
    // switch) takes the token again with its next first edit.
    const [opened, setOpened] = useState({});
    // The drafts a save has landed (state §0.371). The leave guard's save holds the drafts of the moment it was pressed and
    // sends them in turn: one its own card's Save landed meanwhile went again with its old token, was refused as changed
    // since, and the guard said a saved change was not saved.
    const landedDrafts = React.useRef(new WeakSet());
    const draftTiers  = (next) => { if (tiersDraft === null) setOpened(o => ({ ...o, quotaData: settings.revs?.quotaData ?? null })); setTiersDraft(next); };
    const draftSpiffs = (next) => { if (spiffsDraft === null) setOpened(o => ({ ...o, spiffs: settings.revs?.spiffs ?? null })); setSpiffsDraft(next); };
    // A draft is this org's: an org switch drops it (state §0.162's rule), or a
    // save would send one org's figures with the next org's token.
    useEffect(() => { setQuotaDrafts({}); setTiersDraft(null); setSpiffsDraft(null); setCardWords({}); setSaveState({ status: 'idle', msg: '' }); setSaid([]); }, [activeOrgId]);   // the messages too: they were the other org's (state §0.371)
    // and the board goes back to this year (state §0.203).
    useEffect(() => { setQuotaYear(null); }, [activeOrgId]);
    useEffect(() => { setClaimFilter('pending'); }, [activeOrgId]);

    // One change on the board (quotaPlan.js editQuotaDraft): the yearly figure, a
    // period, or an even split. The first draft pins the year (state §0.203).
    const onQuotaChange = (userId, change) => {
        const rep = (settings.users || []).find(u => u.id === userId);
        if (!rep) return;
        setQuotaYear(y => y ?? planYear);
        setQuotaDrafts(prev => {
            const next = { ...prev };
            const draft = editQuotaDraft(rep, planYear, quotaBreakdown, prev[userId], change);
            if (draft) next[userId] = draft; else delete next[userId];
            return next;
        });
    };

    // Only over THIS org's loaded settings (state §0.162): the patch is built
    // from the settings on screen, which are the defaults until the org's load
    // succeeds — saving then would put default tiers, or a SPIFF list of one,
    // over the org's real ones.
    const settingsLoaded = !!activeOrgId && settingsOrgId === activeOrgId;
    const saveExtra = async (patch, label) => {
        const card = 'quotaData' in patch ? 'tiers' : 'spiffs';
        if (!settingsLoaded) {
            tell(card, { status: 'error', msg: `Not saved — this organization's settings have not loaded. Reload the page and try again.` });
            return false;
        }
        tell(card, { status: 'saving', msg: '' });
        // With the token its draft began with (state §0.228 — JB3-5). writeSettings never throws, and never settles
        // after an org switch.
        const w = await writeSettings(patch, opened);
        if (w.ok) {
            // The tokens it answered go in before the caller puts the values in: the next draft begins with them.
            setSettings(prev => ({ ...prev, revs: revsAfter(prev.revs, w.revs) }));
            tell(card, { status: 'saved', msg: '' });
            return true;
        }
        if (w.stale) {
            // Another save of the list landed first: the page takes the latest, drops the refused draft and says so.
            // The throw carries tookLatest, so the leave guard says J-B11's words; a card's own button swallows it.
            // Unread, the server's words below, and the draft kept.
            const latest = await takeLatestSettings(setSettings);
            if (latest) {
                if ('quotaData' in patch) setTiersDraft(null);
                if ('spiffs' in patch) setSpiffsDraft(null);
                const msg = listChanged('quotaData' in patch ? 'commission tier' : 'SPIFF');
                tell(card, { status: 'error', msg });
                throw Object.assign(new Error(msg), { stale: w.stale, tookLatest: true });
            }
        }
        tell(card, { status: 'error', msg: w.status === 403
            ? `Not saved — only Admins can change ${label}.`
            // Only the server's own refusal is "Not saved" (§0.249, §0.261): no answer, a 5xx, a page or a wordless 4xx may
            // have written it — settings.mjs answers a 500 after its transaction. writeSettings says which (`unknown`).
            : w.unknown ? maybeSaid(`The ${label}`, 'saved', w.error.trim(), true) : `Not saved — ${w.error.trim()}` });
        return w.unknown ? 'unknown' : false;
    };

    // Each save throws when nothing was saved — the page's banner says why — so
    // the leave guard's "Save and continue" stays; a card's own button swallows it.
    const refuse = (msg, card = 'quotas') => { tell(card, { status: 'error', msg: `Not saved — ${msg}` }); return new Error(msg); };
    const unsure = (msg) => { tell('quotas', { status: 'error', msg }); return Object.assign(new Error(msg), { unknown: true }); };   // the leave guard says it may have gone through (state §0.411)
    const notSaved = (words, how) => Object.assign(new Error(words), { unknown: how === 'unknown' });
    // A card's own refusal goes with the draft it was about (state §0.409): typed over, removed or cancelled. Any other words —
    // the server's, another card's, one that may have been saved — stay.
    const cardRefused = React.useRef({});
    const refuseCard = (card, msg) => { cardRefused.current[card] = `Not saved — ${msg}`; return refuse(msg, card); };
    const dropRefusal = (card) => { const words = cardRefused.current[card]; if (words) { delete cardRefused.current[card]; closeWords(words); } };
    useEffect(() => { dropRefusal('quotas'); }, [quotaDrafts]);
    useEffect(() => { dropRefusal('tiers'); }, [tiersDraft]);
    useEffect(() => { dropRefusal('spiffs'); }, [spiffsDraft]);
    // The year's plans in one request (state §0.203): every drafted row checked first —
    // its periods add up to its year, whole dollars — then PUT /users?quotas=true, the one
    // writer of a member's quota, and the screen takes the rows the answer gives back,
    // never the copy it sent. A refusal throws, so the leave guard keeps its dialog.
    const quotaSaving = React.useRef(null);
    const [quotaSending, setQuotaSending] = useState(false);
    const sendQuotas = async () => {
        if (landedDrafts.current.has(quotaDrafts)) return;
        if (!settingsLoaded) throw refuse('this organization\'s settings have not loaded. Reload the page and try again.');
        const members = [];
        const gone = [];
        // Typed for a member the board no longer lists — their last deal moved to someone else since (state §0.359): left
        // out and named. Sent, the server would refuse every other rep's figures with theirs, and no row is left to clear.
        const unlisted = [];
        for (const [userId, draft] of Object.entries(quotaDrafts)) {
            const rep = (settings.users || []).find(u => u.id === userId);
            if (!rep) { gone.push(userId); continue; }
            if (!visibleReps.some(u => u.id === userId)) { unlisted.push(rep.name); continue; }
            const row = quotaDraftRow(rep, planYear, quotaBreakdown, draft);
            const check = checkQuotaSave({ breakdown: quotaBreakdown, annual: row.annual, periods: row.periods });
            if (check) throw refuseCard('quotas', quotaRefusal(rep.name, planYear, check, quotaBreakdown));
            members.push({ id: userId, annual: row.annual, periods: row.periods });
        }
        const notHere = unlisted.length ? `${unlisted.join(', ')} ${unlisted.length === 1 ? 'is' : 'are'} no longer listed here` : '';
        if (!members.length) {
            setQuotaDrafts({});
            // tookLatest: the leave guard says the page shows the latest — never "Your changes are still here", the draft gone.
            if (notHere) throw Object.assign(refuse(`${notHere}.`), { tookLatest: true });
            if (gone.length) throw refuse(`${gone.length === 1 ? 'a rep was' : `${gone.length} reps were`} removed since the page loaded — reload it.`);
            return;
        }
        const askedOrg = requestOrg();
        tell('quotas', { status: 'saving', msg: '' });
        let res = null;
        try {
            res = await dbFetch('/.netlify/functions/users?quotas=true', {
                method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ fiscalYear: planYear, breakdown: quotaBreakdown, members }),
            });
        } catch (err) {
            console.error('[SalesManagerTab] save quotas', err);
        }
        if (!stillOrg(askedOrg)) return;   // the answer is the last org's
        // No answer, or one the server did not write (a timeout's 502), is not "not stored":
        // the plans may be in. The server's own refusals write nothing and say so.
        if (!res) throw unsure('No answer from the server — reload the page to see whether the quotas were saved.');
        // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a refusal's words with their ref.
        if (!res.ok) {
            const refused = await res.json().catch(() => ({}));
            if (!stillOrg(askedOrg)) return;
            // Only the server's own refusal (ownRefusal) wrote nothing (§0.249, the last pass): a wordless 4xx, a 5xx or a page
            // may have — said in refusalWords' words with their ref; a JSON null body is none, never a throw out of the try.
            throw ownRefusal(res.status, refused) ? refuse(refusalWords(res, refused)) : unsure(`The quotas may have been saved — reload the page to see whether they were: ${refusalWords(res, refused)}`);
        }
        landedDrafts.current.add(quotaDrafts);
        const answer = await res.json().catch(() => null);
        if (!stillOrg(askedOrg)) return;
        // Saved, with an answer that cannot be read: the plans are in, but not the rows the server gave back — said, the
        // board's drafts cleared (sent), never the copy sent shown as stored.
        if (!Array.isArray(answer?.users)) { setQuotaDrafts({}); tell('quotas', { status: 'error', msg: 'Saved — Its answer could not be read. Reload the page to see the quotas as stored.' }); return; }
        const rows = new Map(answer.users.map(u => [u.id, u]));
        const removed = new Set(answer.removed || []);
        // Its rows' forecast calls are left: a call that landed while the quotas were out is newer than they are (state §0.371).
        const withCallsHeld = ({ forecastCalls: _older, ...row }, held) => ({ ...row, ...(held.forecastCalls ? { forecastCalls: held.forecastCalls } : {}) });
        setSettings(prev => ({ ...prev, users: (prev.users || []).filter(u => !removed.has(u.id)).map(u => (rows.has(u.id) ? withCallsHeld(rows.get(u.id), u) : u)) }));
        // The viewer's own row (an Admin who sells, state §0.359): Home's quota card reads their profile, not the team.
        const mine = rows.get(myIdHere);
        if (mine) setMyProfile(prev => (prev && prev.id === mine.id ? { ...prev, ...withCallsHeld(mine, prev) } : prev));
        setQuotaDrafts({});
        const lost = removed.size + gone.length;
        const but = [notHere && `${notHere}, so their quota was not saved`, lost ? `${lost === 1 ? 'a rep was' : `${lost} reps were`} removed since the page loaded; reload it` : ''].filter(Boolean).join('; ');
        tell('quotas', but ? { status: 'error', msg: `Saved — but ${but}.` } : { status: 'saved', msg: '' });
        // A typed figure left out of a save that landed: thrown, so the leave guard stays once with the banner behind it —
        // resolved, it left the page and the banner with it. The card's own button swallows it.
        if (notHere) throw Object.assign(new Error(`${notHere}.`), { tookLatest: true, partial: true });
        return lost ? 'partial' : undefined;   // a figure typed for a rep since removed (state §0.411)
    };
    // A second save while one is out waits for that one and shares its outcome (state §0.203) —
    // the leave guard's "Save and continue" during a save: refused, it unlocked the board
    // mid-save and reported a failure for a save that landed, and what was typed in the
    // meantime was dropped unsent when the first answered.
    // Locked while it is out, whatever another save does to the banner (a SPIFF claim's
    // Approve set it, unlocking the board mid-save; what was typed then was dropped unsent).
    const saveQuotas = () => {
        if (!quotaSaving.current) {
            setQuotaSending(true);
            quotaSaving.current = sendQuotas().finally(() => { quotaSaving.current = null; setQuotaSending(false); });
        }
        return quotaSaving.current;
    };
    const cancelQuotas = () => setQuotaDrafts({});
    // The commission plan and the SPIFF board share one flight each, as the quotas do (state §0.228): the leave
    // guard's "Save and continue" pressed while a card's own Save is out sent the same draft again with the same
    // draft-start token, and whichever the server took second was refused as stale — the guard then said the
    // change was not saved, or the card's banner said the list had changed, when it had landed. A second save
    // while one is out returns the first one's promise and shares its outcome, a refusal included; cleared once
    // it settles.
    const commissionSaving = React.useRef(null);
    const spiffsSaving = React.useRef(null);
    // Each card locked while its own save is out (state §0.228), whatever another save does to the banner.
    const [commissionSending, setCommissionSending] = useState(false);
    const [spiffsSending, setSpiffsSending] = useState(false);
    const sendCommission = async () => {
        if (tiersDraft === null || landedDrafts.current.has(tiersDraft)) return;
        const quotaData = { ...(settings.quotaData || {}), commissionTiers: tiersDraft };
        // Asked here as the server asks it (state §0.409), so nothing is sent.
        const badTier = commissionTiersRefused(quotaData, settings.quotaData);
        if (badTier) throw refuseCard('tiers', badTier.error);
        const askedOrg = requestOrg();
        const how = await saveExtra({ quotaData }, 'commission tiers');
        if (how !== true) throw notSaved('Commission plan not saved.', how);
        landedDrafts.current.add(tiersDraft);
        if (!stillOrg(askedOrg)) return;
        setSettings(prev => ({ ...prev, quotaData }));
        setTiersDraft(null);
    };
    const saveCommission = () => {
        if (!commissionSaving.current) {
            setCommissionSending(true);
            commissionSaving.current = sendCommission().finally(() => { commissionSaving.current = null; });
            // Unlocked once it settles, unless another save of the card has started since (state §0.228).
            commissionSaving.current.catch(() => {}).then(() => { if (!commissionSaving.current) setCommissionSending(false); });
        }
        return commissionSaving.current;
    };
    const cancelCommission = () => setTiersDraft(null);
    const sendSpiffBoard = async () => {
        if (spiffsDraft === null || landedDrafts.current.has(spiffsDraft)) return;
        // A SPIFF goes live only with a name: a nameless one reached reps' claim
        // screens as "Unnamed SPIFF".
        if (spiffsDraft.some(sp => !String(sp.name || '').trim())) throw refuseCard('spiffs', 'give every SPIFF a name.');
        // Its type and amount as the server asks them (state §0.409).
        const badSpiff = spiffsRefused(spiffsDraft, settings.spiffs);
        if (badSpiff) throw refuseCard('spiffs', badSpiff.error);
        const askedOrg = requestOrg();
        const how = await saveExtra({ spiffs: spiffsDraft }, 'SPIFFs');
        if (how !== true) throw notSaved('SPIFFs not saved.', how);
        landedDrafts.current.add(spiffsDraft);
        if (!stillOrg(askedOrg)) return;
        setSettings(prev => ({ ...prev, spiffs: spiffsDraft }));
        setSpiffsDraft(null);
    };
    const saveSpiffBoard = () => {
        if (!spiffsSaving.current) {
            setSpiffsSending(true);
            spiffsSaving.current = sendSpiffBoard().finally(() => { spiffsSaving.current = null; });
            // Unlocked once it settles, unless another save of the card has started since (state §0.228).
            spiffsSaving.current.catch(() => {}).then(() => { if (!spiffsSaving.current) setSpiffsSending(false); });
        }
        return spiffsSaving.current;
    };
    const cancelSpiffBoard = () => setSpiffsDraft(null);
    // A part refused as stale after an earlier part landed is `partial` (state §0.228 — JB3-5): App's guard says
    // LEAVE_STALE_PART — that change was not saved, the ones saved before it stay saved.
    // Each part after the first checks the org (state §0.283): putSettings reads the org as it is sent, so a part sent
    // after a switch would carry the new org's token with this org's draft.
    const saveAdminDrafts = async () => {
        const askedOrg = requestOrg();
        let landedOne = false;
        try {
            if (Object.keys(quotaDrafts).length) { await saveQuotas(); landedOne = true; }
            if (!stillOrg(askedOrg)) return;   // the commission plan would go with the new org's token
            if (tiersDraft !== null) { await saveCommission(); landedOne = true; }
            if (!stillOrg(askedOrg)) return;   // the SPIFF board would go with the new org's token
            if (spiffsDraft !== null) await saveSpiffBoard();
        } catch (e) { if (landedOne) e.partial = true; throw e; }
    };
    // A card's own Save tells the leave guard standing over it how it ended (state §0.411, guide §18b225): a draft dropped, its
    // list changed since, read "Your changes were saved". The guard's own save says its own.
    const noteToGuard = useGuardNote();
    const noted = (save) => () => save().then((left) => noteToGuard(left || 'landed'), (e) => { noteToGuard(guardFailureOf(e)); throw e; });
    // The page's unsaved state and its save, for the leave guard (App).
    const adminDirty = Object.keys(quotaDrafts).length > 0 || tiersDraft !== null || spiffsDraft !== null;
    useEffect(() => { if (setSettingsDirty) setSettingsDirty(adminDirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [adminDirty]);   // eslint-disable-line react-hooks/exhaustive-deps
    useRegisterSave(settingsSaveRef, adminDirty, saveAdminDrafts);

    // "Schedule 1:1" on the Today tab (state §0.84): a new task in the rail,
    // assigned to the caller, typed Meeting when the org's task types include it.
    const scheduleOneOnOne = (rep) => {
        const types = settings.taskTypes || ['Call', 'Meeting', 'Email', 'Demo', 'Follow-up'];
        setEditingTask({ title: `1:1 with ${rep.name}`, type: types.includes('Meeting') ? 'Meeting' : '', priority: 'High' });   // the rail opens on the viewer, by id (§0.366): no name seeded
        setTaskRailId('new');
        setTaskRailMode('new');
    };

    // Team totals
    const teamQuota   = repStats.reduce((s,r) => s+r.quota, 0);
    const teamClosed  = repStats.reduce((s,r) => s+r.closedArr, 0);
    const teamCommit  = repStats.reduce((s,r) => s+r.commit, 0);
    const commitHasEstimates = repStats.some(r => r.commitEstimated);   // said wherever the team's Commit is drawn
    const teamBest    = repStats.reduce((s,r) => s+r.bestCase, 0);
    const teamPipe    = repStats.reduce((s,r) => s+r.pipelineArr, 0);
    const teamAttain  = teamQuota > 0 ? Math.round((teamClosed/teamQuota)*100) : null;
    const earlyNote   = earlyWords(curQ, todayLocal());   // '' once the quarter's early days are over
    const teamPace    = { pacePct: pacePctOf(teamClosed, repStats.reduce((s,r) => s+r.pace.due, 0)), early: !!earlyNote };

    // Card style
    const card = { background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, overflow:'hidden', marginBottom:16 };
    const cardHdr = { padding:'12px 16px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'space-between' };
    const eyebrow = { fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans };

    // Each sub-tab draws its own lines; over it, the ones of a sub-tab that is closed.
    const linesOn = (tab) => said.filter(l => l.tab === tab);
    const elsewhere = [...(saveState.status === 'error' && subTab !== 'admin' ? [{ key: 'page', msg: saveState.msg }] : []), ...said.filter(l => l.tab !== subTab)];

    return (
        <div className="tab-page" style={{ fontFamily:T.sans }}>
            {/* Header */}
            <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:12 }}>
                <div>
                    <div style={{ fontSize:28, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, letterSpacing:-0.8, color:T.ink, lineHeight:1, marginBottom:5 }}>Sales Manager</div>
                    <div style={{ fontSize:12, color:T.inkMuted }}>Team forecast · {qLabel} · {weeksLeft} weeks remaining</div>
                </div>
            </div>

            <SubTabs subTab={subTab} setSubTab={setSubTabPersist} />
            <RefusalLines lines={elsewhere} say={(tab, key, msg) => (key === 'page' ? closeWords(saveState.msg) : say(tab, key, msg))} />

            {subTab === 'forecast' && <ForecastTab commitHasEstimates={commitHasEstimates} lines={linesOn('forecast')} say={say}
                card={card} cardHdr={cardHdr} eyebrow={eyebrow} repStats={repStats} saveForecastCall={saveForecastCall} callUnproven={callUnproven}
                period={curQ} exportToCSV={exportToCSV} exportingCSV={exportingCSV} showCoachingNote={showCoachingNote} myIdHere={myIdHere}
                teamQuota={teamQuota} teamClosed={teamClosed} teamCommit={teamCommit}
                teamBest={teamBest} teamPipe={teamPipe} teamAttain={teamAttain} teamPace={teamPace} earlyNote={earlyNote} />}
            {subTab === 'team'     && <TeamTab
                card={card} cardHdr={cardHdr} repStats={repStats} settings={settings} qLabel={qLabel}
                teamClosed={teamClosed} teamQuota={teamQuota} teamAttain={teamAttain} teamPace={teamPace} teamCommit={teamCommit} commitHasEstimates={commitHasEstimates}
                coachingNotes={coachingNotes} coachingNotesError={coachingNotesError} showCoachingNote={showCoachingNote} deleteCoachingNote={deleteCoachingNote}
                currentUserId={currentUserId} myIdHere={myIdHere} isAdmin={isAdmin} setActiveTab={setActiveTab} showConfirm={showConfirm}
                lines={linesOn('team')} say={say} />}
            {subTab === 'audit'    && <AuditTab
                card={card} cardHdr={cardHdr} eyebrow={eyebrow} currentUser={currentUser} repStats={repStats} visibleReps={visibleReps}
                opportunities={opportunities} settings={settings} activeOrgId={activeOrgId} qLabel={qLabel} weeksLeft={weeksLeft}
                teamQuota={teamQuota} teamCommit={teamCommit} commitHasEstimates={commitHasEstimates}
                showCoachingNote={showCoachingNote} scheduleOneOnOne={scheduleOneOnOne} setActiveTab={setActiveTab} myIdHere={myIdHere} />}
            {subTab === 'admin'    && <AdminTab
                card={card} cardHdr={cardHdr} eyebrow={eyebrow}
                settings={settings} setSettings={setSettings}
                opportunities={opportunities} currentUser={currentUser} isAdmin={isAdmin}
                visibleReps={visibleReps} fyRange={fyRange}
                activeOrgId={activeOrgId}
                planYear={planYear} setQuotaYear={setQuotaYear} thisYear={curQ.fiscalYear} breakdown={quotaBreakdown} fiscalStart={fiscalStart} settingsLoaded={settingsLoaded}
                quotaDrafts={quotaDrafts} onQuotaChange={onQuotaChange}
                tiersDraft={tiersDraft} setTiersDraft={draftTiers} spiffsDraft={spiffsDraft} setSpiffsDraft={draftSpiffs}
                saveQuotas={noted(saveQuotas)} quotaSending={quotaSending} cancelQuotas={cancelQuotas} saveCommission={noted(saveCommission)} cancelCommission={cancelCommission}
                saveSpiffBoard={noted(saveSpiffBoard)} cancelSpiffBoard={cancelSpiffBoard} commissionSending={commissionSending} spiffsSending={spiffsSending}
                saveState={saveState} cardWords={cardWords} closeWords={closeWords} claimLines={linesOn('admin')} say={say} claimFilter={claimFilter} setClaimFilter={setClaimFilter}
                setActiveTab={setActiveTab}
                showConfirm={showConfirm} spiffClaims={spiffClaims} setSpiffClaims={setSpiffClaims} />}
        </div>
    );
}
