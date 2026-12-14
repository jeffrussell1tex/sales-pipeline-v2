import React, { useState } from 'react';
import { useLocalLayer } from '../hooks/useLocalLayer';
import { useApp } from '../AppContext';
import { parseLocalDate, isoLocal, todayLocal, daysSince, calendarDays, timelineBucket } from '../utils/dateLocal';
// Every read of a lost deal's reason or exit stage goes through here (0.66):
// the reports used to read the free-text notes instead of the picked category,
// and the closing history entry's own stage instead of the stage it came from.
import { lossBucketOf, exitStageOf, previousStageOf, lostByStageRowsOf } from '../utils/lossAnalysis';
import { sliceActivities, sliceLeads, visibleReps, repsInScopeOf, activityRepOf } from '../utils/reportScope';
import { periodRange, priorRange, inRange, dayOf, currentFiscalYear, fiscalRange } from '../utils/reportPeriod';
import { withOwnPlans } from '../utils/quotaPlan.js';
import { fiscalStartOf } from '../utils/quarters';
import { escapeHtml as esc, taskDay, linkedToContact, contactTouch, monthsSpanned } from '../utils/historyFeed';
import { accountLinks, belongsToAccount } from '../utils/accountRecords.js';
import { mailtoHref, webHref } from '../utils/linkHrefs.js';
import { printPage, openPrint } from '../utils/printWindow.js';
import { productsListOf, contactNamesText } from '../utils/oppText';
import { userQuotaFor, teamQuotaFor, pipelineMovement, closedWonByQuarter, openPipelineByRep, closeDayOf, cycleDaysOf, medianOf, closeDayInRange, lastQuarters } from '../utils/pipelineReport';
import { probabilityText, countedProbability } from '../utils/dealProbability.js';
import { openStagesOf, stagePalette } from '../utils/stageOrder';
import { laneReader, categoryLabel } from '../utils/stages.js';
import { repDeals } from '../utils/repDeals';
import { isDispatcher, NON_REP_ROLES } from '../utils/roles.js';
import TimeDropdown from '../components/ui/TimeDropdown';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../utils/storage';
import { readRefusal, refusalWords, failureWords, heardRefusal, landedBefore, maybeSaid } from '../utils/refusalWords.js';
import { T } from '../tokens.js';
import { matchSearch } from '../utils/searchMatch.js';
import { unarchived, standsFor, accountOfDeal } from '../utils/pickLink.js';
// The report builder's query engine and its chart (state §0.133): the preview
// and an opened saved report are the same runReport() over the tab's scoped
// sets, drawn by the same component.
import { REPORT_SOURCES, REPORT_PERIODS, REPORT_CHARTS, fieldsFor, filtersFor, whereLabel, runReport, groupsOf } from '../utils/reportQuery.js';
import { interpretPrompt, understoodFor, PROMPT_STARTERS } from '../utils/reportPrompt.js';
import { mayUseAi, aiAccessWords, AI_KEY_WORDS } from '../utils/aiModels.js';
import ReportChart from '../components/ReportChart.jsx';
import { useAuth } from '@clerk/clerk-react';
// A saved report's delivery schedule — the shape the endpoint stores and the
// hourly job reads (state §0.135) — and the words for it on the card.
import { DELIVERY_CADENCES, WEEKDAYS, DELIVERY_RUN_EVERY_MIN, cleanDelivery, deliverySummary, deliveryHasChannel, isTimezone, timeLabel } from '../utils/reportDelivery.js';
// A copy's name fits its column (state §0.335): a 255-character name and " (copy)" was refused whole.
import { fitWithTail, COLUMN_MAX } from '../utils/columnFit.js';

// The print pages' own CSS (state §0.334): constants, handed to printPage — nothing a member typed is ever in them.
const REPORT_PRINT_STYLE = `@page{margin:0.625in;size:letter}*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,sans-serif;font-size:12px;color:#2a2622}.hdr{display:flex;justify-content:space-between;padding-bottom:12px;border-bottom:3px solid #3a5a7a;margin-bottom:20px}.hdr h1{font-size:18px;font-weight:800}.meta{font-size:9px;color:#8a8378}button,select{display:none!important}table{width:100%;border-collapse:collapse;font-size:11px}th{background:#fbf8f3;padding:6px 10px;font-size:10px;font-weight:700;text-transform:uppercase;color:#8a8378;border-bottom:2px solid #e6ddd0}td{padding:6px 10px;border-bottom:1px solid #f5efe3}`;
const HISTORY_PRINT_STYLE = `@page{margin:0.625in;size:letter}*{box-sizing:border-box;margin:0;padding:0}body{font-family:-apple-system,sans-serif;font-size:12px;color:#2a2622}.hdr{display:flex;justify-content:space-between;padding-bottom:12px;border-bottom:3px solid #7a6a48;margin-bottom:20px}.hdr h1{font-size:18px;font-weight:800}.meta{font-size:9px;color:#8a8378}table{width:100%;border-collapse:collapse;font-size:11px}th{background:#fbf8f3;padding:6px 10px;font-size:10px;font-weight:700;text-transform:uppercase;color:#8a8378;border-bottom:2px solid #e6ddd0;text-align:left}td{padding:6px 10px;border-bottom:1px solid #f5efe3}.footer{margin-top:20px;font-size:9px;color:#8a8378;border-top:1px solid #e6ddd0;padding-top:8px;display:flex;justify-content:space-between}`;
const DEAL_HISTORY_PRINT_STYLE = `
@page { margin: 0.625in; size: landscape; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { font-family: -apple-system, sans-serif; font-size: 12px; color: #2a2622; }
.hdr { display: flex; justify-content: space-between; padding-bottom: 12px; border-bottom: 3px solid #7a6a48; margin-bottom: 16px; }
.hdr h1 { font-size: 16px; font-weight: 800; }
.meta { font-size: 9px; color: #8a8378; text-align: right; }
.kpi { display: flex; gap: 16px; margin-bottom: 16px; }
.kpi-tile { flex: 1; background: #f5efe3; border: 1px solid #e6ddd0; border-radius: 3px; padding: 10px 12px; }
.kpi-label { font-size: 8px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; color: #8a8378; margin-bottom: 4px; }
.kpi-val { font-size: 18px; font-weight: 700; color: #2a2622; }
table { width: 100%; border-collapse: collapse; font-size: 11px; }
th { background: #fbf8f3; padding: 6px 10px; font-size: 9px; font-weight: 700; text-transform: uppercase; color: #8a8378; border-bottom: 2px solid #e6ddd0; text-align: left; }
td { padding: 6px 10px; border-bottom: 1px solid #f5efe3; }
.footer { margin-top: 16px; font-size: 9px; color: #8a8378; border-top: 1px solid #e6ddd0; padding-top: 8px; display: flex; justify-content: space-between; }
`;

// How many rows Reports' panels draw (state §0.353): a figure beside them reads the whole list, the cut only drawing
// rows — Deals at risk's header counted its five rows, the Coaching flag looked only at the eight busiest reps. A panel of
// shares (each row a % of the whole) that holds more than it draws says so (CutNote): its shares no longer add to 100.
export const RISK_SHOWN = 5;
export const RHYTHM_SHOWN = 8;
export const ACT_TYPES_SHOWN = 6;
export const LOSS_REASONS_SHOWN = 6;
export const INDUSTRIES_SHOWN = 7;
// The words under a panel that draws `shown` of `all` rows; nothing when it draws them all.
export const CutNote = ({ shown, all, words }) => (all > shown
    ? <div style={{ fontSize:11, color:T.inkMuted, paddingTop:8, fontFamily:T.sans }}>{`The ${shown} ${words} of ${all} shown`}</div>
    : null);

// A saved report read again by id (state §0.261, Part 6): a create an earlier press had landed, as stored — null when the
// read fails or the report is not in the caller's list.
async function storedReportOf(id) {
    const res = await dbFetch('/.netlify/functions/saved-reports').catch(() => null);
    if (!res || !res.ok) return null;
    const data = await res.json().catch(() => null);
    return (Array.isArray(data?.reports) ? data.reports : []).find(r => r && r.id === id) || null;
}

export default function ReportsTab({ leadsEnabled = true }) {
    const {
        settings,
        opportunities,
        accounts,
        contacts,
        tasks,
        activities,
        leads,
        currentUser,
        userRole,
        getQuarter,
        getQuarterLabel,
        getStageColor,
        exportToCSV,
        isRepVisible,
        viewingRep, setViewingRep,
        viewingTeam, setViewingTeam,
        viewingTerritory, setViewingTerritory,
        visibleAllPipelines,   // every pipeline: a quota has none in it (state §0.328)
        visibleAccounts,
        visibleContacts,
        visibleTasks,
        isMobile,
        setViewingAccount,
        showConfirm,
        myProfileHere,
    } = useApp();

    const isAdmin = userRole === 'Admin';
    // The member list with the signed-in member's own plans on their own row (state §0.203):
    // a rep's list is the directory, names only, so their own quota read $0 here too.
    const quotaUsers = withOwnPlans(settings.users, myProfileHere);
    const isManager = userRole === 'Manager';
    // A Dispatcher reads the whole org's CRM (§0.151): their reports cover every
    // rep, like an Admin's, and the rep / team / territory slices — read-only
    // filters — are theirs too. Nothing in this tab writes on that basis.
    const readsWholeOrg = isAdmin || isDispatcher(userRole);
    const canSeeAll = readsWholeOrg || isManager;

    // Local report filter state — persisted so navigation away and back restores last view
    const [reportSubTab, setReportSubTab] = useState(
        () => localStorage.getItem('tab:reports:subTab') || 'pipeline'
    );
    const setReportSubTabPersisted = (tab) => {
        setReportSubTab(tab);
        localStorage.setItem('tab:reports:subTab', tab);
    };
    const [reportTimePeriod, setReportTimePeriod] = useState('all');
    const [reportCompareTo, setReportCompareTo] = useState('previous_quarter');
    const [reportDateFrom, setReportDateFrom] = useState('');
    const [reportDateTo, setReportDateTo] = useState('');
    const [reportsRep, setReportsRep] = useState(null);
    const [reportsTeam, setReportsTeam] = useState(null);
    const [reportsTerritory, setReportsTerritory] = useState(null);
    const [savedReportsList, setSavedReportsList] = useState([]);
    // The words of a read of the list that failed ('' once one landed): a read that failed is never "No saved reports
    // yet" (state §0.266, §0.247's rule) — it read a refused answer as `{ reports: [] }`. Try again reads it once more.
    const [savedReportsUnread, setSavedReportsUnread] = useState('');
    const [savedReportsReads, setSavedReportsReads] = useState(0);

    // Load saved reports once at ReportsTab level so ActivityHistory saves are visible in Saved tab
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                // The ok check before the body (§0.247): the server's words, else its status; an answer with no list
                // could not be read.
                const r = await dbFetch('/.netlify/functions/saved-reports');
                if (!r.ok) throw new Error(await readRefusal(r));
                const data = await r.json();
                if (!Array.isArray(data?.reports)) throw new Error('Its answer could not be read.');
                if (!cancelled) { setSavedReportsList(data.reports); setSavedReportsUnread(''); }
            } catch (e) {
                if (!cancelled) setSavedReportsUnread(failureWords(e));
            }
        })();
        return () => { cancelled = true; };
    }, [savedReportsReads]);


                // ── Role-based data visibility ─────────────────────────────────────────
                // Admin  → sees all data across all reps
                // Manager → sees their own data + their direct team's data
                // User   → sees only their own data
                //
                // This gate is applied once here and flows through to every tab below
                // via roleFilteredOpps, roleFilteredActivities, roleFilteredLeads, and
                // roleFilteredTasks. The Rep/Team/Territory slice dropdowns let admins
                // and managers drill further — they are additive on top of this gate.
                const currentUserName = currentUser?.name || currentUser || '';
                const myTeamName = (() => {
                    const me = (settings.users || []).find(u => u.name === currentUserName);
                    return me?.team || null;
                })();
                const myTeamMembers = (() => {
                    if (readsWholeOrg) return null; // null = no filter: an Admin or a Dispatcher sees all
                    if (isManager && myTeamName) {
                        return new Set(
                            (settings.users || [])
                                .filter(u => u.team === myTeamName)
                                .map(u => u.name)
                        );
                    }
                    // Regular user — only themselves
                    return new Set([currentUserName]);
                })();

                // The rep names this viewer may see, for every rep list below and in
                // the sub-tabs: null = the whole org (Admin), else the team (Manager) or
                // themselves (User). Derived from the same gate the data goes through,
                // so a list and its data can never disagree (0.68 batch 3).
                const scopedRepNames = myTeamMembers ? [...myTeamMembers] : null;

                // Returns true if an opportunity belongs to the current user's visible scope
                const oppInScope = (o) => {
                    if (!myTeamMembers) return true; // admin
                    const rep = o.salesRep || o.assignedTo || o.accountOwner || '';
                    return myTeamMembers.has(rep);
                };

                // Returns true if an activity belongs to the current user's visible scope
                const actInScope = (a) => {
                    if (!myTeamMembers) return true; // admin
                    const rep = a.rep || a.salesRep || a.assignedTo || a.author || '';
                    return myTeamMembers.has(rep);
                };

                // Returns true if a lead belongs to the current user's visible scope
                const leadInScope = (l) => {
                    if (!myTeamMembers) return true; // admin
                    const rep = l.assignedTo || l.salesRep || '';
                    return myTeamMembers.has(rep);
                };

                // Returns true if a task belongs to the current user's visible scope
                const taskInScope = (t) => {
                    if (!myTeamMembers) return true; // admin
                    const rep = t.assignedTo || t.salesRep || t.owner || '';
                    return myTeamMembers.has(rep);
                };

                // Role-gated base arrays — everything downstream uses these
                const roleFilteredOpps       = visibleAllPipelines.filter(oppInScope);
                const roleFilteredActivities = (activities || []).filter(actInScope);
                const roleFilteredLeads      = (leads || []).filter(leadInScope);
                const roleFilteredTasks      = (tasks || []).filter(taskInScope);

                // Build slice options (only for managers/admins)
                const excludedRoles = new Set(NON_REP_ROLES);
                const rAllReps = canSeeAll ? [...new Set([
                    ...(settings.users || []).filter(u => u.name && !excludedRoles.has(u.userType)).map(u => u.name),
                    ...roleFilteredOpps.filter(o => o.salesRep).map(o => o.salesRep)
                ])].sort() : [];
                const rAllTeams = readsWholeOrg
                    ? [...new Set((settings.users || []).filter(u => u.team).map(u => u.team))].sort()
                    : (myTeamName ? [myTeamName] : []);
                const rAllTerritories = readsWholeOrg
                    ? [...new Set((settings.users || []).filter(u => u.territory).map(u => u.territory))].sort()
                    : [];
                const hasReportsSlicing = canSeeAll && (rAllReps.length > 1 || rAllTeams.length > 0 || rAllTerritories.length > 0);

                // Filter opportunities based on reports slice selectors (applied on top of role gate)
                const reportsOpps = (() => {
                    if (reportsRep) return roleFilteredOpps.filter(o => o.salesRep === reportsRep || o.assignedTo === reportsRep);
                    if (reportsTeam) {
                        const teamUsers = new Set((settings.users || []).filter(u => u.team === reportsTeam).map(u => u.name));
                        return roleFilteredOpps.filter(o => teamUsers.has(o.salesRep) || teamUsers.has(o.assignedTo));
                    }
                    if (reportsTerritory) {
                        const terrUsers = new Set((settings.users || []).filter(u => u.territory === reportsTerritory).map(u => u.name));
                        return roleFilteredOpps.filter(o => terrUsers.has(o.salesRep) || terrUsers.has(o.assignedTo));
                    }
                    return roleFilteredOpps;
                })();

                // ── Period and comparison windows ──────────────────────────────
                // One module, built on src/utils/quarters.js (fiscal year = the
                // calendar year it ENDS in). Four hand-rolled copies used to live
                // here; the three period ones put every quarter a year back under
                // a January start and the comparison one used the opposite
                // convention (0.68). Days are read as days and instants on the
                // local clock (dayOf); the comparison baseline starts from the
                // SLICED set so a rep's period is compared with that rep's prior
                // period, and "All time" has no previous period.
                const fiscalStart = fiscalStartOf(settings.fiscalYearStart);
                const reportRange = periodRange(reportTimePeriod, fiscalStart, { from: reportDateFrom, to: reportDateTo });
                const reportsTimedOpps = reportRange
                    ? reportsOpps.filter(o => inRange(dayOf(o.forecastedCloseDate || o.createdDate), reportRange))
                    : reportsOpps;

                // The Rep / Team / Territory slice, applied to activities the way
                // reportsOpps applies it to deals. It never was: the Activity tab's
                // "Total activities" read the same number for every rep a manager
                // selected (0.67). Team and territory resolve to names through
                // settings.users, as the Performance leaderboard already does.
                const reportsActivities = sliceActivities(roleFilteredActivities, { rep: reportsRep, team: reportsTeam, territory: reportsTerritory }, settings.users);

                // Apply period filter to activities (by date field)
                const reportsTimedActivities = reportRange
                    ? reportsActivities.filter(a => inRange(dayOf(a.date || a.createdAt), reportRange))
                    : reportsActivities;

                // The slice, applied to leads — it never was (the §0.67 symptom for
                // the Leads tab: every KPI frozen as a manager stepped through reps).
                const reportsLeads = sliceLeads(roleFilteredLeads, { rep: reportsRep, team: reportsTeam, territory: reportsTerritory }, settings.users);

                // Apply period filter to leads (by createdAt)
                const reportsTimedLeads = reportRange
                    ? reportsLeads.filter(l => inRange(dayOf(l.createdAt), reportRange))
                    : reportsLeads;

                // ── Comparison period data ─────────────────────────────────────
                // The prior window for the selected period (see reportPeriod.js),
                // applied to the same sliced set the current figures come from.
                // reportCompareTo: 'previous_quarter' | 'previous_year' | 'none'
                const priorRangeR = priorRange(reportTimePeriod, reportCompareTo, fiscalStart, { from: reportDateFrom, to: reportDateTo });
                const comparedOpps = priorRangeR ? reportsOpps.filter(o => inRange(dayOf(o.forecastedCloseDate || o.createdDate), priorRangeR)) : null;
                const comparedActivities = priorRangeR ? reportsActivities.filter(a => inRange(dayOf(a.date || a.createdAt), priorRangeR)) : null;

                // Helper: compute a delta label vs comparison period, or null if no comparison
                const cmpDelta = (currentVal, cmpOppsFilter) => {
                    if (!comparedOpps || reportCompareTo === 'none') return null;
                    const priorVal = comparedOpps.filter(cmpOppsFilter).reduce((s,o) => s + (parseFloat(o.arr)||0) + (o.implementationCost||0), 0);
                    if (priorVal === 0) return null;
                    const pct = ((currentVal - priorVal) / priorVal) * 100;
                    return { pct, label: (pct >= 0 ? '+' : '') + pct.toFixed(1) + '%', good: pct >= 0 };
                };

                const wonOpps = reportsTimedOpps.filter(o => o.stage === 'Closed Won');
                const lostOpps = reportsTimedOpps.filter(o => o.stage === 'Closed Lost');
                const openOpps = reportsTimedOpps.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');

                const totalWonRevenue = wonOpps.reduce((s, o) => s + (parseFloat(o.arr)||0) + (o.implementationCost||0), 0);
                const totalPipelineValue = openOpps.reduce((s, o) => s + (parseFloat(o.arr)||0) + (o.implementationCost||0), 0);
                const avgDealSize = wonOpps.length > 0 ? totalWonRevenue / wonOpps.length : 0;
                const winRate = (wonOpps.length + lostOpps.length) > 0 ? (wonOpps.length / (wonOpps.length + lostOpps.length) * 100) : 0;

                return (
                    <div className="tab-page" style={{ gap: 0, display: 'flex', flexDirection: 'column', height: '100%', boxSizing: 'border-box' }}>
                        {/* `.tab-page` gives this page the same gutter as every other tab at every
                            width (Jeff, 14 Sep: the title sat against the header band and left of
                            the other tabs'); its column gap is zeroed — the sub-tab nav and the
                            panels space themselves. */}

                        {/* ── Page header — the title block every tab uses ── */}
                        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:14, fontFamily:T.sans }}>
                            <div>
                                <div style={{ fontSize:28, fontFamily:T.serif, fontStyle:'italic', fontWeight:300, letterSpacing:-0.8, color:T.ink, lineHeight:1, marginBottom:5 }}>Reports</div>
                                <div style={{ fontSize:12, color:T.inkMuted }}>Pipeline performance and revenue insights</div>
                            </div>
                        </div>

                        {/* ── Sub-tab nav — Pipeline / Performance / Revenue / etc. ── */}
                        <div style={{ display:'flex', borderBottom:'1px solid #e6ddd0', overflowX:'auto', marginBottom:'0' }}>
                            {[
                              { key:'pipeline',    label:'Pipeline & Forecast', sub:'Is the quarter on track?' },
                              { key:'performance', label:'Performance',          sub:'Quota, win rate, velocity' },
                              { key:'activity',    label:'Activity',             sub:'What are reps doing?' },
                              { key:'history',     label:'Activity History',      sub:'Account & contact timelines' },
                              ...(leadsEnabled ? [{ key:'leads', label:'Leads', sub:'Top of funnel' }] : []),
                              { key:'actions',     label:'Actions',              sub:'Recommendation follow-through' },
                              { key:'custom',      label:'Saved reports',        sub:'Your custom views' },
                            ].map(({ key, label, sub }) => (
                              <button key={key} onClick={() => setReportSubTabPersisted(key)} style={{
                                padding: '8px 16px 10px',
                                border: 'none',
                                borderBottom: reportSubTab === key ? '2px solid #2a2622' : '2px solid transparent',
                                background: 'transparent',
                                cursor: 'pointer',
                                fontFamily: 'inherit',
                                textAlign: 'left',
                                transition: 'color 120ms, border-color 120ms',
                                whiteSpace: 'nowrap',
                                marginBottom: -1,
                              }}
                              onMouseEnter={e => { if (reportSubTab !== key) { e.currentTarget.querySelector('.tab-label').style.color = '#5a544c'; } }}
                              onMouseLeave={e => { if (reportSubTab !== key) { e.currentTarget.querySelector('.tab-label').style.color = '#8a8378'; } }}
                              >
                                <div className="tab-label" style={{
                                  fontSize: '0.8125rem',
                                  fontWeight: reportSubTab === key ? '700' : '500',
                                  color: reportSubTab === key ? '#2a2622' : '#8a8378',
                                  letterSpacing: -0.1,
                                }}>{label}</div>
                                <div style={{
                                  fontSize: '0.6875rem',
                                  fontWeight: '500',
                                  color: reportSubTab === key ? '#8a8378' : T.inkMuted,
                                  marginTop: 2,
                                  letterSpacing: 0.1,
                                }}>{sub}</div>
                              </button>
                            ))}
                        </div>

                        {/* ── Role scope banner — shown to non-admins so they understand what data they're seeing ── */}
                        {!readsWholeOrg && (
                            <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', padding:'0.375rem 0.875rem', marginTop:'0.5rem', background: isManager ? 'rgba(58,90,122,0.07)' : 'rgba(77,107,61,0.07)', border: `1px solid ${isManager ? 'rgba(58,90,122,0.25)' : 'rgba(77,107,61,0.25)'}`, borderRadius:'6px', fontSize:'0.75rem', color: isManager ? '#3a5a7a' : '#4d6b3d', fontWeight:'500' }}>
                                <span style={{ fontSize:'0.875rem' }}>{isManager ? '👥' : '👤'}</span>
                                {isManager
                                    ? `Showing your data${myTeamName ? ` and your team (${myTeamName})` : ''}`
                                    : `Showing your data only`}
                            </div>
                        )}

                        {/* ── Filter bar: Grouped By segmented control + Period dropdown + Compare to + Export ── */}
                        {(() => {
                          // The FY label names the fiscal year by the house convention
                          // (the calendar year it ends in), not the calendar year.
                          const fy = currentFiscalYear(fiscalStart);
                          const periodOptions = [
                            { value:'all',    label:'All Time' },
                            { value:'FY',     label:`FY ${fy}` },
                            { value:'Q1',     label:'Q1' },
                            { value:'Q2',     label:'Q2' },
                            { value:'Q3',     label:'Q3' },
                            { value:'Q4',     label:'Q4' },
                            { value:'custom', label:'Custom…' },
                          ];
                          const compareOptions = [
                            { value:'previous_quarter', label:'Previous quarter' },
                            { value:'previous_year',    label:'Previous year' },
                            { value:'none',             label:'No comparison' },
                          ];
                          const selectStyle = {
                            fontSize:'0.75rem', padding:'4px 28px 4px 10px',
                            border:'1px solid #e6ddd0', borderRadius:'6px',
                            background:'#fbf8f3', color:'#2a2622',
                            fontFamily:'inherit', cursor:'pointer', appearance:'none',
                            backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%238a8378' stroke-width='2'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
                            backgroundRepeat:'no-repeat', backgroundPosition:'right 8px center',
                          };
                          const labelStyle2 = { fontSize:'0.6875rem', fontWeight:'700', color:'#8a8378', textTransform:'uppercase', letterSpacing:'0.05em', whiteSpace:'nowrap' };
                          return (
                          <div style={{ display:'flex', alignItems:'center', gap:'0.875rem', padding:'0.625rem 0', flexWrap:'wrap', borderBottom:'1px solid #e6ddd0', marginBottom:'0' }}>

                            {/* Grouped by — segmented control (admins/managers only) */}
                            {hasReportsSlicing && (
                              <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                <span style={labelStyle2}>Grouped by</span>
                                <div style={{ display:'flex', border:'1px solid #e6ddd0', borderRadius:'6px', overflow:'hidden', background:'#fbf8f3' }}>
                                  {[
                                    ...(rAllReps.length > 1        ? [{ value:'rep',       label:'Rep' }]       : []),
                                    ...(rAllTeams.length > 0       ? [{ value:'team',      label:'Team' }]      : []),
                                    ...(rAllTerritories.length > 0 ? [{ value:'territory', label:'Territory' }] : []),
                                  ].map((opt, idx, arr) => {
                                    const isActive = (
                                      (opt.value === 'rep'       && reportsRep) ||
                                      (opt.value === 'team'      && reportsTeam) ||
                                      (opt.value === 'territory' && reportsTerritory)
                                    );
                                    return (
                                      <button key={opt.value} onClick={() => {
                                        if (opt.value === 'rep')       { setReportsRep(rAllReps[0]||null); setReportsTeam(null); setReportsTerritory(null); }
                                        if (opt.value === 'team')      { setReportsTeam(rAllTeams[0]||null); setReportsRep(null); setReportsTerritory(null); }
                                        if (opt.value === 'territory') { setReportsTerritory(rAllTerritories[0]||null); setReportsRep(null); setReportsTeam(null); }
                                      }} style={{
                                        padding:'4px 12px', background: isActive ? '#2a2622' : 'transparent',
                                        color: isActive ? '#fbf8f3' : '#5a544c',
                                        border:'none', borderRight: idx < arr.length - 1 ? '1px solid #e6ddd0' : 'none',
                                        fontSize:'0.75rem', fontWeight: isActive ? '600' : '500',
                                        cursor:'pointer', fontFamily:'inherit', transition:'all 120ms',
                                      }}>{opt.label}</button>
                                    );
                                  })}
                                </div>
                                {reportsRep && (
                                  <select value={reportsRep} onChange={e => setReportsRep(e.target.value||null)} style={selectStyle}>
                                    {rAllReps.map(r => <option key={r} value={r}>{r}</option>)}
                                  </select>
                                )}
                                {reportsTeam && (
                                  <select value={reportsTeam} onChange={e => setReportsTeam(e.target.value||null)} style={selectStyle}>
                                    {rAllTeams.map(t => <option key={t} value={t}>{t}</option>)}
                                  </select>
                                )}
                                {reportsTerritory && (
                                  <select value={reportsTerritory} onChange={e => setReportsTerritory(e.target.value||null)} style={selectStyle}>
                                    {rAllTerritories.map(t => <option key={t} value={t}>{t}</option>)}
                                  </select>
                                )}
                                {(reportsRep || reportsTeam || reportsTerritory) && (
                                  <button onClick={() => { setReportsRep(null); setReportsTeam(null); setReportsTerritory(null); }}
                                    style={{ padding:'3px 8px', border:'1px solid #e6ddd0', borderRadius:'4px', background:'#fbf8f3', color:'#8a8378', fontSize:'0.625rem', fontWeight:'600', cursor:'pointer', fontFamily:'inherit' }}>✕</button>
                                )}
                                <div style={{ width:'1px', height:'18px', background:'#e6ddd0', flexShrink:0 }} />
                              </div>
                            )}

                            {/* Period — dropdown */}
                            <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                              <span style={labelStyle2}>Period</span>
                              <select value={reportTimePeriod} onChange={e => setReportTimePeriod(e.target.value)} style={selectStyle}>
                                {periodOptions.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                              </select>
                              {reportTimePeriod === 'custom' && (
                                <div style={{ display:'flex', alignItems:'center', gap:'0.375rem' }}>
                                  <input type="date" value={reportDateFrom} onChange={e => setReportDateFrom(e.target.value)}
                                    style={{ padding:'3px 8px', border:'1px solid #e6ddd0', borderRadius:'6px', fontSize:'0.6875rem', fontFamily:'inherit', color:'#2a2622', background:'#fbf8f3' }} />
                                  <span style={{ fontSize:'0.6875rem', color:'#8a8378' }}>to</span>
                                  <input type="date" value={reportDateTo} onChange={e => setReportDateTo(e.target.value)}
                                    style={{ padding:'3px 8px', border:'1px solid #e6ddd0', borderRadius:'6px', fontSize:'0.6875rem', fontFamily:'inherit', color:'#2a2622', background:'#fbf8f3' }} />
                                </div>
                              )}
                            </div>

                            {/* Compare to — dropdown */}
                            <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                              <span style={labelStyle2}>Compare to</span>
                              <select value={reportCompareTo} onChange={e => setReportCompareTo(e.target.value)} style={selectStyle}>
                                {compareOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                              </select>
                            </div>

                            <div style={{ flex:1 }} />

                            {/* Right: Export */}
                            <button className=""
                              style={{ display:'inline-flex', alignItems:'center', gap:'0.3rem', background:'#fbf8f3', border:'1px solid #e6ddd0', borderRadius:'6px', padding:'0.3rem 0.875rem', fontSize:'0.75rem', fontWeight:'500', color:'#2a2622', cursor:'pointer', fontFamily:'inherit', whiteSpace:'nowrap' }}
                              onClick={()=>{
                                const lbl={pipeline:'Pipeline & Forecast',performance:'Performance',activity:'Activity',history:'Activity History',leads:'Leads',actions:'Actions',custom:'Saved reports'}[reportSubTab]||'Report';
                                // The report as the screen drew it (React's own text, escaped) on a print page built and opened by printWindow.js
                                // (state §0.334): no script of its own, a policy that runs none, the window cut off from the app.
                                const el=document.querySelector('[data-rpt]');
                                const body=el?el.innerHTML:'<p>Could not capture report.</p>';
                                const d=new Date().toLocaleDateString('en-US',{year:'numeric',month:'long',day:'numeric'});
                                const page=printPage({ title:'Accelerep — '+lbl, style:REPORT_PRINT_STYLE, body:'<div class="hdr"><h1>Accelerep — '+esc(lbl)+'</h1><div class="meta">'+esc(d)+'</div></div>'+body });
                                if(!openPrint(page,'width=900,height=700')) alert('Allow popups to export PDF');
                              }}>
                              ↗ Export PDF
                            </button>

                          </div>
                          );
                        })()}

                        <div data-rpt="1">
                        {reportSubTab === 'pipeline' && (
                        <div style={{ display:'flex', flexDirection:'column', gap:'1rem', padding:'1rem 1.25rem 1.5rem' }}>

                          {/* ── Shared primitives (scoped to this block) ── */}
                          {(() => {
                            const fmt = (v) => { const n=parseFloat(v)||0; if(n>=1e6)return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3)return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n).toLocaleString(); };
                            const eb  = (c) => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });
                            const HBar = ({ value, max, color, h=6 }) => { const p=Math.min(100,Math.max(0,(value/Math.max(max,1))*100)); return <div style={{ height:h, background:T.surface2, borderRadius:h/2, overflow:'hidden', flex:1 }}><div style={{ width:p+'%', height:'100%', background:color, borderRadius:h/2 }}/></div>; };
                            const Panel = ({ children, p='20px 22px 22px' }) => <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:p }}>{children}</div>;
                            const SecHdr = ({ title, sub, right }) => (
                              <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                <div style={{ flex:1 }}>
                                  <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1, letterSpacing:-0.2 }}>{title}</div>
                                  {sub && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{sub}</div>}
                                </div>
                                {right}
                              </div>
                            );

                            // ── Computed pipeline values
                            // The reps' configured quotas for the selected period and slice —
                            // this was a hardcoded dollar figure behind two fallbacks that read
                            // fields nothing writes (0.68 item 3). 0 means no quota is set, and the
                            // ring says so instead of measuring against an invented number.
                            // This fiscal year's plans (state §0.203); All time and custom dates have none.
                            const quota = teamQuotaFor(quotaUsers, reportTimePeriod, { rep: reportsRep, team: reportsTeam, territory: reportsTerritory }, currentFiscalYear(fiscalStart));
                            // The org's open stages, in order (settings.funnelStages, else the app
                            // defaults). Every stage list on this tab derives from it: six hardcoded
                            // lists named stages no deal can be in and omitted real ones (0.68 item 5).
                            const openStageOrder = openStagesOf(settings);
                            // Commit = won + deals the rep marked commit (with no forecast category, the last two stages count)
                            const laneOf      = laneReader(settings);   // the Pipeline tab's rule (state §0.301)
                            const commitOpps  = openOpps.filter(o=> laneOf(o) === 'commit');
                            // Best case = commit + deals marked best case (with no forecast category, the stage before those)
                            const bestCaseOpps= openOpps.filter(o=> laneOf(o) === 'best');
                            // Omitted deals are in neither
                            const commitVal   = wonOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0),0) + commitOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
                            const bestCaseVal = commitVal + bestCaseOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
                            const attainPct   = quota > 0 ? Math.round((totalWonRevenue / quota) * 100) : 0;
                            const gapToQuota  = Math.max(0, quota - totalWonRevenue);
                            const coverage    = gapToQuota > 0 ? (totalPipelineValue / gapToQuota) : null;

                            // Pipeline movement, last 7 days — real flows from the sliced set
                            // (pipelineReport.js). "Lost" was the literal 0, "Slipped" was every
                            // past-due deal ever, and "Won" / "Carried over" used all-time
                            // revenue (0.68 item 7).
                            const mv = pipelineMovement(reportsOpps, { today: todayLocal() });
                            const startPipe = mv.start$;
                            const endPipe   = mv.openNow$;
                            const added2    = mv.added$;
                            const netDelta  = mv.net$;

                            // Stage conversion funnel — cohort-based calculation
                            // Logic: for each stage N, "entered" = all opps that have ever
                            // been at stage N or beyond (using stageHistory if available, else
                            // current stage as proxy). "Advanced" = opps that reached stage N+1
                            // or beyond. Conversion = advanced / entered.
                            // Example: 100 in Discovery, 80 reached Proposal = 80% conv rate.
                            // Then 80 in Proposal, 40 reached Negotiation = 50% conv rate.
                            const stageOrder = [...openStageOrder, 'Closed Won'];
                            const stageColors2 = stagePalette(openStageOrder);
                            // All opps in scope (open + closed, so the funnel includes terminal outcomes)
                            const allScopeOpps = reportsOpps;
                            const stageRank = (stage) => stageOrder.indexOf(stage);

                            // For each opp, determine the highest stage it has reached.
                            // Use stageHistory if present, otherwise fall back to current stage.
                            // A deal's farthest stage: the highest-ranked stage in its history
                            // (each entry records the move INTO a stage), its current stage, or —
                            // for a lost deal — the stage it LEFT (exitStageOf). A stage outside the
                            // order is skipped, not counted as the first stage.
                            const oppMaxStage = allScopeOpps.map(o => {
                              const ranks = (o.stageHistory || []).map(h => stageRank(h.stage)).filter(r => r >= 0);
                              const cur = o.stage === 'Closed Lost' ? stageRank(exitStageOf(o)) : stageRank(o.stage);
                              const all = cur >= 0 ? [...ranks, cur] : ranks;
                              return all.length ? Math.max(...all) : null;
                            }).filter(r => r !== null);

                            // Build funnel — exclude Closed Won from the displayed rows
                            // (it appears as the denominator for Closing's conversion)
                            const funnelStages = stageOrder.slice(0, -1); // exclude Closed Won display row
                            const stageFunnelData = funnelStages.map((st, i) => {
                              const myRank = stageRank(st);
                              // Entered = opps that reached at least this stage
                              const entered = oppMaxStage.filter(r => r >= myRank).length;
                              // Advanced = opps that reached the next stage (rank myRank+1 or beyond)
                              const advanced = i < funnelStages.length - 1
                                ? oppMaxStage.filter(r => r >= myRank + 1).length
                                : null; // Closing → Closed Won
                              // For the last visible stage (Closing), advanced = Closed Won count
                              const advancedFinal = st === openStageOrder[openStageOrder.length - 1]
                                ? oppMaxStage.filter(r => r >= stageRank('Closed Won')).length
                                : advanced;
                              return {
                                stage: st,
                                entered,
                                advanced: advancedFinal,
                                color: stageColors2[st] || '#8a8378',
                              };
                            }).filter(s => s.entered > 0);
                            const maxEntered = Math.max(...stageFunnelData.map(s => s.entered), 1);

                            // Deals at risk — every open deal with a flag, most at risk first; the panel draws RISK_SHOWN and its
                            // header counts them all (state §0.353).
                            const today2iso = todayLocal();
                            const riskDealsAll = openOpps.map(o=>{
                              const flags=[];
                              const lastAct=reportsActivities.filter(a=>a.opportunityId===o.id).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0];
                              const daysStale=lastAct?.date ? daysSince(lastAct.date, today2iso) : null;
                              const cd=o.forecastedCloseDate||o.closeDate;
                              if(daysStale!==null&&daysStale>=14) flags.push({l:`No activity in ${daysStale}d`,s:'high'});
                              if(cd&&cd<today2iso) flags.push({l:`Close date passed ${daysSince(cd, today2iso)}d ago`,s:'high'});
                              if(!o.nextSteps) flags.push({l:'No next step',s:'low'});
                              return {...o,flags};
                            }).filter(o=>o.flags.length>0).sort((a,b)=>(b.flags.filter(f=>f.s==='high').length-a.flags.filter(f=>f.s==='high').length)||((parseFloat(b.arr)||0)-(parseFloat(a.arr)||0)));
                            const riskDeals = riskDealsAll.slice(0, RISK_SHOWN);
                            // Closed-won by fiscal quarter — the last six COMPLETED quarters, from
                            // the sliced set. This panel was "Forecast accuracy" with forecast ===
                            // actual and an accuracy hardcoded to 100%, so every point read 100%
                            // (0.68 item 4). There is no forecast snapshot to compare against; this shows
                            // what closed, by the house fiscal convention.
                            const fxHistory = closedWonByQuarter(reportsOpps, fiscalStart, { count: 6 });
                            const fxHasData = fxHistory.some(h => h.count > 0);
                            const fxMax = fxHasData ? Math.max(...fxHistory.map(h=>h.actual))*1.1 : 1;
                            const fxW=500,fxH=130,fxPL=16,fxPR=16,fxIW=fxW-fxPL-fxPR;
                            const fxX=(i)=>fxPL+(i/Math.max(fxHistory.length-1,1))*fxIW;
                            const fxY=(v)=>fxH-(v/Math.max(fxMax,1))*fxH;
                            const acPath=fxHasData?fxHistory.map((h,i)=>`${i===0?'M':'L'}${fxX(i)},${fxY(h.actual)}`).join(' '):'M0,0';

                            // Comparison deltas for pipeline tab
                            const pipelineDelta  = cmpDelta(totalPipelineValue, o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
                            const wonRevDelta     = cmpDelta(totalWonRevenue,   o => o.stage === 'Closed Won');
                            const compareLabel    = reportCompareTo === 'previous_quarter' ? 'vs prev. quarter'
                                                  : reportCompareTo === 'previous_year'    ? 'vs prev. year'
                                                  : null;

                            return (
                              <>
                                {/* Comparison context chip — only when a comparison is active */}
                                {compareLabel && comparedOpps !== null && (
                                  <div style={{ display:'flex', alignItems:'center', gap:'0.75rem', padding:'6px 12px', background:T.surface2, borderRadius:T.r, fontSize:11.5, color:T.inkMid, fontFamily:T.sans, flexWrap:'wrap' }}>
                                    <span style={{ fontWeight:600, color:T.inkMuted, letterSpacing:0.3, textTransform:'uppercase', fontSize:10 }}>{compareLabel}</span>
                                    {pipelineDelta && (
                                      <span>Pipeline: <strong style={{ color: pipelineDelta.good ? T.ok : T.danger }}>{pipelineDelta.label}</strong></span>
                                    )}
                                    {wonRevDelta && (
                                      <span>Won revenue: <strong style={{ color: wonRevDelta.good ? T.ok : T.danger }}>{wonRevDelta.label}</strong></span>
                                    )}
                                    {!pipelineDelta && !wonRevDelta && (
                                      <span style={{ fontStyle:'italic' }}>No prior period data to compare</span>
                                    )}
                                  </div>
                                )}

                                {/* Pipeline movement — horizontal flow ribbon (Alt B) */}
                                <Panel>
                                  {/* ── Header row ───────────────────────────────────── */}
                                  <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                    <div style={{ flex:1, minWidth:0 }}>
                                      <div style={{ fontFamily:'Georgia,"Tiempos",serif', fontStyle:'italic', fontSize:16, fontWeight:400, letterSpacing:-0.2, color:T.ink, lineHeight:1.2 }}>Pipeline movement</div>
                                      <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>Last 7 days — composition of week-over-week movement</div>
                                    </div>
                                    <div style={{ display:'flex', alignItems:'baseline', gap:6, flexShrink:0 }}>
                                      <span style={{ fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>Net change</span>
                                      <span style={{ fontSize:15, fontWeight:700, fontFamily:T.sans, fontFeatureSettings:'"tnum"', color:netDelta>=0?T.ok:T.danger }}>{netDelta>=0?'+':'−'}{fmt(Math.abs(netDelta))}</span>
                                    </div>
                                  </div>

                                  {/* ── Anchor totals row ─────────────────────────────── */}
                                  {(() => {
                                    // Ribbon: carried-over | won | lost | added — the flows of the
                                    // week, start + added wide. "Slipped" is listed but not a ribbon
                                    // segment: a slipped deal is still in the pipeline.
                                    const ribbonTotal = Math.max(startPipe + added2, 1);
                                    const segments = [
                                      { key:'carried', label:'Carried over',        value:mv.carried$, kind:'carried', count:mv.carried.length },
                                      { key:'won',     label:'Won',                 value:mv.won$,     kind:'won',     count:mv.won.length },
                                      { key:'lost',    label:'Lost',                value:mv.lost$,    kind:'neg',     count:mv.lost.length },
                                      { key:'added',   label:'Added',               value:mv.added$,   kind:'added',   count:mv.added.length },
                                      { key:'slipped', label:'Slipped, still open', value:mv.slipped$, kind:'slipped', count:mv.slipped.length, ribbon:false },
                                    ];
                                    const segColor = (kind) => {
                                      if (kind==='carried') return T.ink;
                                      if (kind==='won')     return '#3a5530';
                                      if (kind==='added')   return T.ok;
                                      if (kind==='slipped') return T.warn;
                                      return T.danger;
                                    };
                                    const segBg = (kind) => {
                                      if (kind==='added') return `repeating-linear-gradient(135deg,${T.ok},${T.ok} 4px,${T.ok}99 4px,${T.ok}99 8px)`;
                                      return segColor(kind);
                                    };
                                    const legendBg = (kind) => {
                                      if (kind==='added') return `repeating-linear-gradient(135deg,${T.ok},${T.ok} 2px,${T.ok}88 2px,${T.ok}88 4px)`;
                                      return segColor(kind);
                                    };
                                    const fmtLegendVal = (seg) => {
                                      if (seg.kind==='carried') return fmt(seg.value);
                                      if (seg.kind==='added')   return '+' + fmt(seg.value);
                                      if (seg.kind==='slipped') return fmt(seg.value);
                                      return '−' + fmt(seg.value);
                                    };
                                    const subLabel = (seg) => (seg.count != null && seg.count > 0) ? seg.count + ' deal' + (seg.count!==1?'s':'') : null;

                                    return (
                                      <>
                                        <div style={{ display:'flex', alignItems:'baseline', gap:14, marginTop:10, marginBottom:8 }}>
                                          <div>
                                            <div style={{ fontSize:10, fontWeight:600, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans }}>Start of week</div>
                                            <div style={{ fontSize:22, fontWeight:600, color:T.ink, fontFeatureSettings:'"tnum"', letterSpacing:-0.5, fontFamily:T.sans }}>{fmt(startPipe)}</div>
                                          </div>
                                          <div style={{ flex:1 }}/>
                                          <div style={{ textAlign:'right' }}>
                                            <div style={{ fontSize:10, fontWeight:600, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, fontFamily:T.sans }}>End of week</div>
                                            <div style={{ fontSize:22, fontWeight:600, color:T.ink, fontFeatureSettings:'"tnum"', letterSpacing:-0.5, fontFamily:T.sans }}>{fmt(endPipe)}</div>
                                          </div>
                                        </div>

                                        {/* ── Ribbon ──────────────────────────────────── */}
                                        <div style={{ display:'flex', height:34, width:'100%', borderRadius:3, overflow:'hidden' }}>
                                          {segments.filter(s=>s.ribbon!==false && s.value>0).map((seg, i, arr) => {
                                            const pct = (seg.value / ribbonTotal) * 100;
                                            const isFirst = i === 0;
                                            const isLast  = i === arr.length - 1;
                                            return (
                                              <div key={seg.key}
                                                title={seg.label + ' ' + fmt(seg.value)}
                                                style={{
                                                  width: pct + '%',
                                                  height: '100%',
                                                  background: segBg(seg.kind),
                                                  borderRight: isLast ? 'none' : '1px solid ' + T.surface,
                                                  borderRadius: isFirst ? '3px 0 0 3px' : isLast ? '0 3px 3px 0' : 0,
                                                  flexShrink: 0,
                                                }}
                                              />
                                            );
                                          })}
                                        </div>

                                        {/* ── Legend / breakdown row ──────────────────── */}
                                        <div style={{ display:'flex', gap:24, marginTop:12, flexWrap:'wrap' }}>
                                          {segments.map(seg => (
                                            <div key={seg.key} style={{ display:'flex', gap:7, alignItems:'flex-start', flex:1, minWidth:90 }}>
                                              <div style={{ width:10, height:10, borderRadius:2, background:legendBg(seg.kind), flexShrink:0, marginTop:4 }}/>
                                              <div>
                                                <div style={{ fontSize:11, fontWeight:500, color:T.inkMid, fontFamily:T.sans }}>{seg.label}</div>
                                                <div style={{ fontSize:14, fontWeight:600, color:T.ink, fontFeatureSettings:'"tnum"', letterSpacing:-0.2, fontFamily:T.sans }}>{fmtLegendVal(seg)}</div>
                                                {subLabel(seg) && <div style={{ fontSize:10, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{subLabel(seg)}</div>}
                                              </div>
                                            </div>
                                          ))}
                                        </div>
                                      </>
                                    );
                                  })()}
                                </Panel>

                                {/* Forecast + Forecast accuracy */}
                                <div style={{ display:'grid', gridTemplateColumns:'1.3fr 1fr', gap:14 }}>
                                  <Panel>
                                    <SecHdr title="Quarter forecast vs quota" sub={`Commit / best-case / pipeline against quota`}/>
                                    <div style={{ display:'flex', gap:20, alignItems:'center' }}>
                                      {/* Ring */}
                                      <div style={{ position:'relative', width:110, height:110, flexShrink:0 }}>
                                        <svg width={110} height={110}>
                                          {[T.surface2,null].map((_,j)=>{
                                            const r2=47, stroke=10, c2=2*Math.PI*r2;
                                            const pct=Math.min(1,attainPct/100);
                                            const col=attainPct>=100?T.ok:attainPct>=70?T.warn:T.danger;
                                            return j===0
                                              ? <circle key="t" cx={55} cy={55} r={r2} stroke={T.surface2} strokeWidth={stroke} fill="none"/>
                                              : <circle key="v" cx={55} cy={55} r={r2} stroke={col} strokeWidth={stroke} fill="none" strokeDasharray={c2} strokeDashoffset={c2*(1-pct)} strokeLinecap="round" transform="rotate(-90 55 55)"/>;
                                          })}
                                        </svg>
                                        <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column' }}>
                                          <div style={{ fontSize:22, fontWeight:700, color:T.ink, lineHeight:1, fontFamily:T.sans }}>{quota > 0 ? attainPct + '%' : '—'}</div>
                                          <div style={{ fontSize:9, color:T.inkMuted, fontFamily:T.sans, textTransform:'uppercase', letterSpacing:0.4 }}>{quota > 0 ? 'won of quota' : 'no quota'}</div>
                                        </div>
                                      </div>
                                      <div style={{ flex:1 }}>
                                        {[
                                          { label:'Closed won',    value:totalWonRevenue,   color:T.ok },
                                          { label:'Commit',        value:commitVal,         color:'#3a5530' },
                                          { label:'Best case',     value:bestCaseVal,       color:T.warn },
                                          { label:'Total pipeline',value:totalPipelineValue,color:T.inkMuted },
                                        ].map(r=>(
                                          <div key={r.label} style={{ display:'flex', alignItems:'center', gap:10, marginBottom:8 }}>
                                            <div style={{ width:110, fontSize:12, color:T.inkMid, fontWeight:500, fontFamily:T.sans }}>{r.label}</div>
                                            <HBar value={r.value} max={Math.max(quota,totalPipelineValue)*1.1} color={r.color}/>
                                            <div style={{ width:56, textAlign:'right', fontSize:12, fontWeight:600, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmt(r.value)}</div>
                                          </div>
                                        ))}
                                        <div style={{ marginTop:4, padding:'8px 12px', background:T.surface2, borderRadius:T.r, display:'flex', gap:12, fontSize:12, color:T.inkMid, fontFamily:T.sans, flexWrap:'wrap' }}>
                                          {quota > 0
                                            ? <span><strong style={{ color:T.ink }}>{fmt(gapToQuota)}</strong> gap to quota</span>
                                            : <span>{reportTimePeriod === 'all' || reportTimePeriod === 'custom' ? 'All time and custom dates have no quota — choose a quarter or the fiscal year' : 'No quota set for this scope and period — quotas are set on the Sales Manager tab'}</span>}
                                          {coverage && <><span style={{ opacity:0.4 }}>·</span><span><strong style={{ color:T.ink }}>{coverage.toFixed(1)}×</strong> coverage</span></>}
                                        </div>
                                      </div>
                                    </div>
                                  </Panel>
                                  <Panel>
                                    <SecHdr title="Closed-won by quarter" sub={`Last ${fxHistory.length} completed fiscal quarters`}
                                      right={fxHasData ? <div style={{ textAlign:'right' }}><div style={eb(T.inkMuted)}>Total</div><div style={{ fontSize:18, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{fmt(fxHistory.reduce((s,h)=>s+h.actual,0))}</div></div> : null}/>
                                    {!fxHasData ? (
                                      <div style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', minHeight:130, gap:8, border:`1px dashed ${T.borderStrong}`, borderRadius:T.r, background:T.surface2, padding:'20px 24px', textAlign:'center' }}>
                                        <svg width="36" height="24" viewBox="0 0 36 24" fill="none"><path d="M2 20 L8 14 L14 17 L22 7 L34 10" stroke={T.borderStrong} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="3 3"/><circle cx="34" cy="10" r="2" fill={T.borderStrong}/></svg>
                                        <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>No closed deal history yet</div>
                                        <div style={{ fontSize:11.5, color:T.inkMuted, lineHeight:1.55, maxWidth:280, fontFamily:T.sans }}>Nothing closed-won in the last six completed fiscal quarters for this scope. The chart fills in as deals close.</div>
                                      </div>
                                    ) : (
                                    <>
                                    <svg width="100%" viewBox={`0 0 ${fxW} ${fxH+30}`} style={{ display:'block' }}>
                                      {[0.5,1].map(f=><line key={f} x1={fxPL} x2={fxW-fxPR} y1={fxH-fxH*f} y2={fxH-fxH*f} stroke={T.border} strokeWidth={0.5} strokeDasharray="2 4"/>)}
                                      <path d={acPath} fill="none" stroke={T.ink} strokeWidth={2}/>
                                      {fxHistory.map((h,i)=>(
                                        <g key={i}>
                                          <circle cx={fxX(i)} cy={fxY(h.actual)} r={3.5} fill={T.ink}/>
                                          <text x={fxX(i)} y={fxH+18} fontSize="10" textAnchor="middle" fill={T.inkMuted} fontFamily={T.sans}>{h.label}</text>
                                          <text x={fxX(i)} y={fxY(h.actual)-7} fontSize="9" textAnchor="middle" fill={T.ink} fontWeight="600" fontFamily={T.sans}>{h.count>0?fmt(h.actual):''}</text>
                                        </g>
                                      ))}
                                    </svg>
                                    <div style={{ display:'flex', gap:14, marginTop:4, fontSize:11, color:T.inkMid, fontFamily:T.sans }}>
                                      <span style={{ display:'inline-flex', alignItems:'center', gap:6 }}><svg width="18" height="2"><line x1="0" y1="1" x2="18" y2="1" stroke={T.ink} strokeWidth="2"/></svg>Closed-won, by the quarter the deal closed</span>
                                    </div>
                                    </>
                                    )}
                                  </Panel>
                                </div>

                                {/* Stage funnel + Deals at risk */}
                                <div style={{ display:'grid', gridTemplateColumns:'1fr 1.1fr', gap:14 }}>
                                  <Panel>
                                    <SecHdr title="Stage conversion" sub="How deals flow through stages"/>
                                    <div style={{ display:'grid', gridTemplateColumns:'110px 1fr 55px 65px', gap:10, alignItems:'center', padding:'0 0 8px', borderBottom:`1px solid ${T.border}`, marginBottom:8 }}>
                                      {['Stage','Entered → Next','Conv.',''].map((h,i)=><div key={i} style={{ ...eb(T.inkMuted), textAlign:i>=2?'right':'left' }}>{h}</div>)}
                                    </div>
                                    {stageFunnelData.map((s,i)=>{
                                      // Correct cohort conversion: advanced / entered
                                      // This cannot exceed 100% because advanced is always a
                                      // subset of entered (both counted from the same opp pool)
                                      const conv = s.advanced != null && s.entered > 0
                                        ? s.advanced / s.entered
                                        : null;
                                      const weak = conv != null && conv < 0.55;
                                      return (
                                        <div key={s.stage} style={{ display:'grid', gridTemplateColumns:'110px 1fr 55px 65px', gap:10, alignItems:'center', padding:'8px 0', borderBottom:i<stageFunnelData.length-1?`1px solid ${T.border}`:'none' }}>
                                          <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, fontWeight:500, color:T.ink, fontFamily:T.sans }}>
                                            <span style={{ width:3, height:14, background:s.color, borderRadius:1.5 }}/>
                                            {s.stage}
                                          </div>
                                          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                            <div style={{ fontSize:12, fontWeight:600, color:T.ink, width:24, textAlign:'right', fontFamily:'ui-monospace,Menlo,monospace' }}>{s.entered}</div>
                                            <HBar value={s.entered} max={maxEntered} color={s.color}/>
                                            {s.advanced!=null&&<div style={{ fontSize:12, fontWeight:600, color:T.inkMid, width:24, textAlign:'right', fontFamily:'ui-monospace,Menlo,monospace' }}>{s.advanced}</div>}
                                          </div>
                                          <div style={{ textAlign:'right', fontSize:12, fontWeight:600, color:weak?T.danger:T.ink, fontFamily:T.sans }}>{conv!=null?Math.round(conv*100)+'%':'—'}</div>
                                          <div style={{ textAlign:'right', fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>—</div>
                                        </div>
                                      );
                                    })}
                                    {stageFunnelData.length===0&&<div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No open opportunities in this period.</div>}
                                    <div style={{ marginTop:10, padding:'7px 10px', background:T.surface2, borderRadius:T.r, fontSize:11, color:T.inkMuted, lineHeight:1.5, fontFamily:T.sans }}>
                                      <strong style={{ color:T.inkMid }}>How this is calculated:</strong> "Entered" = all opps that reached each stage. "Advanced" = those that continued to the next stage. Conversion = advanced ÷ entered — e.g. 100 in Discovery, 80 reach Proposal = 80%.
                                    </div>
                                  </Panel>

                                  <Panel p="20px 22px 6px">
                                    <SecHdr title="Deals at risk" sub={`${riskDealsAll.length} open deal${riskDealsAll.length===1?' has':'s have'} risk flags${riskDealsAll.length > riskDeals.length ? ` · the ${riskDeals.length} most at risk shown` : ''}`}/>
                                    {riskDeals.length===0?(
                                      <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No at-risk deals — great work! 🎉</div>
                                    ):riskDeals.map((o,i)=>(
                                      <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:12, alignItems:'center', padding:'10px 0', borderTop:`1px solid ${T.border}` }}>
                                        <div style={{ minWidth:0 }}>
                                          <div style={{ fontSize:13, fontWeight:600, color:T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontFamily:T.sans }}>{o.opportunityName||o.account}</div>
                                          <div style={{ fontSize:11, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{o.account} · {o.stage}</div>
                                          <div style={{ display:'flex', flexWrap:'wrap', gap:4, marginTop:5 }}>
                                            {o.flags.map((f,fi)=>(
                                              <span key={fi} style={{ fontSize:10, fontWeight:500, padding:'2px 7px', borderRadius:10, background:f.s==='high'?'rgba(156,58,46,0.12)':'rgba(184,115,51,0.12)', color:f.s==='high'?T.danger:T.warn, fontFamily:T.sans }}>{f.l}</span>
                                            ))}
                                          </div>
                                        </div>
                                        <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', flexShrink:0 }}>{fmt(o.arr)}</div>
                                      </div>
                                    ))}
                                  </Panel>
                                </div>
                              </>
                            );
                          })()}
                        </div>
                        )}


                        {/* ════════════════════════════════════════════
                             TAB: PERFORMANCE
                            ════════════════════════════════════════════ */}
                        {reportSubTab === 'performance' && (
                        <div style={{ display:'flex', flexDirection:'column', gap:'1rem', padding:'1rem 1.25rem 1.5rem' }}>

                          {/* ── V2 Quota Attainment Leaderboard ── */}
                          {(() => {
                            const eb2 = (c) => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });
                            const fmt2 = (v) => { const n=parseFloat(v)||0; if(n>=1e6)return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3)return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n).toLocaleString(); };

                            // Build per-rep stats
                            const visibleRepNames2 = (() => {
                              if (reportsRep) return new Set([reportsRep]);
                              if (reportsTeam) return new Set((settings.users||[]).filter(u=>u.team===reportsTeam).map(u=>u.name));
                              if (reportsTerritory) return new Set((settings.users||[]).filter(u=>u.territory===reportsTerritory).map(u=>u.name));
                              return new Set(reportsOpps.map(o=>o.salesRep||o.assignedTo).filter(Boolean));
                            })();
                            const hasSlice2 = reportsRep||reportsTeam||reportsTerritory;
                            const visibleUsers2 = quotaUsers.filter(u=>{
                              if(u.userType==='ReadOnly'||!u.name)return false;
                              if(hasSlice2)return visibleRepNames2.has(u.name);
                              const hq=userQuotaFor(u,'FY',currentFiscalYear(fiscalStart))>0;
                              return hq||visibleRepNames2.has(u.name);
                            });
                            // Period-scoped: a quarter's revenue against a quarter's quota. This
                            // divided the selected period's revenue by the FULL year's quota, so a
                            // quarter read ~¼ attainment (0.68 item 8).
                            const getUserQuota = (u) => userQuotaFor(u, reportTimePeriod, currentFiscalYear(fiscalStart));
                            const totalQuota2 = visibleUsers2.reduce((s,u)=>s+getUserQuota(u),0);
                            const closedWonValue2 = wonOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0)+(parseFloat(o.implementationCost)||0),0);
                            const attainPct2 = totalQuota2>0?(closedWonValue2/totalQuota2*100):0;

                            // Per-rep data
                            const repNames = [...visibleRepNames2].sort();
                            const maxWidth = 1.2;
                            const laneOf = laneReader(settings);
                            const repRows = repNames.map(rep=>{
                              const rUser = quotaUsers.find(u=>u.name===rep);
                              const quota = rUser ? getUserQuota(rUser) : 0;
                              const rWon  = wonOpps.filter(o=>(o.salesRep||o.assignedTo)===rep);
                              const rLost = lostOpps.filter(o=>(o.salesRep||o.assignedTo)===rep);
                              const rOpen = openOpps.filter(o=>(o.salesRep||o.assignedTo)===rep);
                              const closed = rWon.reduce((s,o)=>s+(parseFloat(o.arr)||0)+(parseFloat(o.implementationCost)||0),0);
                              const commit = rOpen.filter(o=> laneOf(o) === 'commit').reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
                              const attain = quota>0?closed/quota:0;
                              const commitPct = quota>0?commit/quota:0;
                              const winRate2 = (rWon.length+rLost.length)>0?rWon.length/(rWon.length+rLost.length):0;
                              const vCycles = rWon.map(cycleDaysOf).filter(v=>v!=null);
                              const cycle = vCycles.length>0?Math.round(vCycles.reduce((s,v)=>s+v,0)/vCycles.length):null;
                              const avgDeal = rWon.length>0?closed/rWon.length:0;
                              return { rep, quota, closed, commit, attain, commitPct, winRate:winRate2, cycle, avgDeal, wonCount:rWon.length, openCount:rOpen.length, role:rUser?.userType||'Rep' };
                            }).sort((a,b)=>b.attain-a.attain);

                            if(repRows.length===0&&totalQuota2===0){
                              return <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'1.25rem', color:T.inkMuted, fontSize:'0.8125rem', fontFamily:T.sans }}>No quota data. Quotas are set on the Sales Manager tab → Administration.</div>;
                            }

                            // Sparkline (simplified — trend from monthly won revenue)
                            const Spark2 = ({ rep }) => {
                              const pts = Array.from({length:6},(_,i)=>{
                                const d = new Date(new Date().getFullYear(), new Date().getMonth()-(5-i),1);
                                const nxt = new Date(d.getFullYear(),d.getMonth()+1,1);
                                return wonOpps.filter(o=>(o.salesRep||o.assignedTo)===rep&&(() => { const cd=closeDayOf(o); return !!cd&&cd>=isoLocal(d)&&cd<isoLocal(nxt); })()).reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
                              });
                              const max=Math.max(...pts,1);
                              const w=80,h=20;
                              const path=pts.map((v,i)=>`${i===0?'M':'L'}${Math.round((i/(pts.length-1))*w)},${Math.round(h-(v/max)*h)}`).join(' ');
                              const trendColor=pts[pts.length-1]>=pts[0]?T.ok:T.danger;
                              return <svg width={w} height={h+4} style={{ display:'block' }}><path d={path} fill="none" stroke={trendColor} strokeWidth={1.4} strokeLinejoin="round" strokeLinecap="round"/><circle cx={Math.round((pts.length-1)/(pts.length-1)*w)} cy={Math.round(h-(pts[pts.length-1]/max)*h)} r={2} fill={trendColor}/></svg>;
                            };

                            return (
                              <>
                                {/* Team KPI strip — 4 cards with delta trend colour coding */}
                                {(() => {
                                  // Compute avg sales cycle from won opps
                                  const cycleValues = wonOpps.map(cycleDaysOf).filter(v=>v!=null);
                                  const avgCycleDays = cycleValues.length>0
                                    ? Math.round(cycleValues.reduce((s,v)=>s+v,0)/cycleValues.length)
                                    : null;

                                  // Comparison deltas for KPIs
                                  const cmpWonRev   = comparedOpps ? comparedOpps.filter(o=>o.stage==='Closed Won').reduce((s,o)=>s+(parseFloat(o.arr)||0)+(o.implementationCost||0),0) : null;
                                  const cmpWinRate  = comparedOpps ? (() => { const cWon=comparedOpps.filter(o=>o.stage==='Closed Won').length; const cLost=comparedOpps.filter(o=>o.stage==='Closed Lost').length; return (cWon+cLost)>0?cWon/(cWon+cLost)*100:null; })() : null;
                                  const cmpAvgDeal  = comparedOpps ? (() => { const cw=comparedOpps.filter(o=>o.stage==='Closed Won'); return cw.length>0?cw.reduce((s,o)=>s+(parseFloat(o.arr)||0)+(o.implementationCost||0),0)/cw.length:null; })() : null;

                                  const fmtDeltaKpi = (cur, prior, inverted=false) => {
                                    if(prior===null||prior===undefined||prior===0) return null;
                                    const pct = ((cur-prior)/prior)*100;
                                    const good = inverted ? pct<0 : pct>0;
                                    return { rawPct: pct, good, neutral: Math.abs(pct)<1 };
                                  };
                                  const kpis = [
                                    {
                                      // No quota reads a dash, never "0% of $0" (state §0.203): All time and
                                      // custom dates have none, and a year may have no plan yet.
                                      label:'Team attainment', value:totalQuota2>0 ? attainPct2.toFixed(0)+'%' : '—',
                                      sub:totalQuota2>0 ? `${fmt2(closedWonValue2)} of ${fmt2(totalQuota2)}` : `${fmt2(closedWonValue2)} won · ${reportTimePeriod==='all'||reportTimePeriod==='custom' ? 'these dates have no quota' : 'no quota set'}`,
                                      delta: fmtDeltaKpi(closedWonValue2, cmpWonRev),
                                      accent:'#4d6b3d',
                                    },
                                    {
                                      label:'Win rate', value:winRate.toFixed(0)+'%',
                                      sub:`${wonOpps.length} won / ${lostOpps.length} lost`,
                                      delta: fmtDeltaKpi(winRate, cmpWinRate),
                                      accent:'#3a5a7a',
                                    },
                                    {
                                      label:'Avg deal size', value:fmt2(avgDealSize),
                                      sub:'closed won',
                                      delta: fmtDeltaKpi(avgDealSize, cmpAvgDeal),
                                      accent:'#5a4a7a',
                                    },
                                    {
                                      label:'Sales cycle', value:avgCycleDays!=null?avgCycleDays+'d':'—',
                                      sub:'avg days to close',
                                      delta: null, // no comparison for cycle without prior period data
                                      accent:'#b87333',
                                    },
                                  ];
                                  const compareLabel2 = reportCompareTo==='previous_quarter'?'vs prev. quarter':reportCompareTo==='previous_year'?'vs prev. year':null;
                                  const hasComparison = compareLabel2 && comparedOpps && comparedOpps.length > 0;
                                  return (
                                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:10, margin:'0 8px' }}>
                                      {kpis.map(k=>(
                                        <div key={k.label} style={{
                                          background:T.surface,
                                          border:`1px solid ${T.border}`,
                                          borderRadius:T.r,
                                          padding:'14px 18px',
                                        }}>
                                          <div style={eb2(T.inkMuted)}>{k.label}</div>
                                          <div style={{ fontSize:26, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginTop:4, fontFamily:T.sans }}>{k.value}</div>
                                          <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:5 }}>
                                            {hasComparison && k.delta ? (
                                              <>
                                                <span style={{
                                                  fontSize:11, fontWeight:700,
                                                  color: k.delta.neutral ? T.inkMuted : k.delta.good ? T.ok : T.danger,
                                                  fontFamily:T.sans,
                                                  display:'inline-flex', alignItems:'center', gap:2,
                                                }}>
                                                  {!k.delta.neutral && (
                                                    <svg width="7" height="7" viewBox="0 0 8 8" style={{ display:'inline-block', marginRight:1 }}>
                                                      <polygon points={k.delta.good ? '4,1 7,7 1,7' : '4,7 7,1 1,1'}
                                                        fill={k.delta.good ? T.ok : T.danger}/>
                                                    </svg>
                                                  )}
                                                  {k.delta.neutral ? '' : (k.delta.good ? '+' : '')}{Math.abs(k.delta.rawPct).toFixed(1)}%
                                                </span>
                                                <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{compareLabel2}</span>
                                              </>
                                            ) : (
                                              <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{k.sub}</span>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  );
                                })()}

                                {/* Leaderboard — segmented bars */}
                                {repRows.length > 0 && (
                                  <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'20px 22px' }}>
                                    {/* Header */}
                                    <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                      <div style={{ flex:1 }}>
                                        <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1 }}>Quota attainment — leaderboard</div>
                                        <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>Closed + commit vs quota, this period</div>
                                      </div>
                                      <div style={{ display:'flex', gap:14, fontSize:11, color:T.inkMid, fontFamily:T.sans }}>
                                        {[{c:'#3a5530',l:'Closed'},{c:T.gold,l:'Commit'},{c:'dashed',l:'100% quota'}].map(({c,l})=>(
                                          <span key={l} style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                            {c==='dashed'
                                              ? <svg width="14" height="8"><line x1="7" y1="0" x2="7" y2="8" stroke={T.ink} strokeWidth="1.5" strokeDasharray="2 2"/></svg>
                                              : <span style={{ width:10,height:10,background:c,borderRadius:2 }}/>}
                                            {l}
                                          </span>
                                        ))}
                                      </div>
                                    </div>
                                    {/* Column headers */}
                                    <div style={{ display:'grid', gridTemplateColumns:'180px 1fr 60px 84px 65px', gap:12, alignItems:'center', padding:'0 0 8px', borderBottom:`1px solid ${T.border}`, marginBottom:6 }}>
                                      {['Rep','Progress','Attain','Trend (6mo)','Quota'].map((h,i)=><div key={i} style={{ ...eb2(T.inkMuted), textAlign:i>=2?'right':'left' }}>{h}</div>)}
                                    </div>
                                    {/* Rep rows */}
                                    {repRows.map((r,i)=>{
                                      const attainColor=r.attain>=1?T.ok:r.attain>=0.8?T.ink:r.attain>=0.6?T.warn:T.danger;
                                      const totalPct=r.attain+r.commitPct;
                                      return (
                                        <div key={r.rep} style={{ display:'grid', gridTemplateColumns:'180px 1fr 60px 84px 65px', gap:12, alignItems:'center', padding:'9px 0', borderBottom:i<repRows.length-1?`1px solid ${T.border}`:'none' }}>
                                          {/* Name */}
                                          <div style={{ display:'flex', alignItems:'center', gap:9 }}>
                                            <div style={{ width:28, height:28, borderRadius:'50%', background:'#9c6b4a', color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:10, fontWeight:700, flexShrink:0, textTransform:'uppercase' }}>
                                              {r.rep.split(' ').map(w=>w[0]).join('').slice(0,2)}
                                            </div>
                                            <div style={{ minWidth:0 }}>
                                              <div style={{ fontSize:13, fontWeight:600, color:T.ink, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', fontFamily:T.sans }}>{r.rep}</div>
                                              <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{r.role}</div>
                                            </div>
                                          </div>
                                          {/* Segmented bar */}
                                          <div style={{ position:'relative' }}>
                                            <div style={{ height:14, background:T.surface2, borderRadius:2, overflow:'hidden', display:'flex' }}>
                                              <div style={{ width:`${Math.min((r.attain/maxWidth)*100,100)}%`, background:'#3a5530', height:'100%' }}/>
                                              <div style={{ width:`${Math.min((r.commitPct/maxWidth)*100,100-(r.attain/maxWidth)*100)}%`, background:T.gold, height:'100%' }}/>
                                            </div>
                                            <div style={{ position:'absolute', top:-2, bottom:-2, left:`${(1/maxWidth)*100}%`, borderLeft:`1.5px dashed ${T.ink}` }}/>
                                          </div>
                                          {/* Attainment % */}
                                          <div style={{ textAlign:'right', fontSize:14, fontWeight:700, color:r.quota>0?attainColor:T.inkMuted, fontFamily:T.sans }}>{r.quota>0 ? Math.round(r.attain*100)+'%' : '—'}</div>
                                          {/* Sparkline */}
                                          <div style={{ display:'flex', justifyContent:'flex-end' }}><Spark2 rep={r.rep}/></div>
                                          {/* Quota */}
                                          <div style={{ textAlign:'right', fontSize:12, color:T.inkMid, fontFamily:'ui-monospace,Menlo,monospace' }}>{r.quota>0 ? fmt2(r.quota) : '—'}</div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Rep metrics table */}
                                {repRows.length > 1 && (
                                  <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'20px 22px 8px' }}>
                                    <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                      <div style={{ flex:1 }}>
                                        <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1 }}>Rep metrics</div>
                                        <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>How each rep compares to team average on the fundamentals</div>
                                      </div>
                                    </div>
                                    <div style={{ display:'grid', gridTemplateColumns:'160px 56px 90px 90px 80px 100px', gap:10, alignItems:'center', padding:'0 0 8px', borderBottom:`1px solid ${T.border}` }}>
                                      {['Rep','Deals','Win rate','Avg deal','Cycle','Activity ratio'].map((h,i)=>(
                                        <div key={i} style={{ ...eb2(T.inkMuted), textAlign:i===0?'left':'right' }}>{h}</div>
                                      ))}
                                    </div>
                                    {(() => {
                                      // Team averages — computed across all reps with data
                                      const teamAvgWR  = repRows.filter(r=>r.winRate>0).reduce((s,r)=>s+r.winRate,0) / (repRows.filter(r=>r.winRate>0).length||1);
                                      const teamAvgAD  = repRows.filter(r=>r.avgDeal>0).reduce((s,r)=>s+r.avgDeal,0) / (repRows.filter(r=>r.avgDeal>0).length||1);
                                      const teamAvgCy  = repRows.filter(r=>r.cycle).reduce((s,r)=>s+(r.cycle||0),0) / (repRows.filter(r=>r.cycle).length||1);

                                      // Activity ratio = activities logged / open deals (per rep)
                                      const repActCounts = repRows.reduce((acc,r)=>{
                                        const cnt = roleFilteredActivities.filter(a=>(a.rep||a.salesRep||a.assignedTo||a.author)===r.rep).length;
                                        const openCnt = openOpps.filter(o=>(o.salesRep||o.assignedTo)===r.rep).length;
                                        acc[r.rep] = openCnt > 0 ? cnt / openCnt : cnt > 0 ? cnt : 0;
                                        return acc;
                                      },{});
                                      const teamAvgAR = repRows.length > 0
                                        ? Object.values(repActCounts).reduce((s,v)=>s+v,0) / repRows.length
                                        : 0;

                                      // DiffCell: shows value + "X% vs team" or "avg" beneath
                                      const DiffCell = ({ value, avg, fmt3, inverted=false }) => {
                                        if(value===null||value===undefined) return <div style={{ textAlign:'right', fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>—</div>;
                                        const p = avg>0 ? ((value-avg)/avg*100) : 0;
                                        const good = inverted ? p<0 : p>0;
                                        const isAvg = Math.abs(p) < 5;
                                        const col = isAvg ? T.inkMuted : good ? T.ok : T.danger;
                                        return (
                                          <div style={{ textAlign:'right' }}>
                                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{fmt3(value)}</div>
                                            <div style={{ fontSize:10, color:col, fontWeight:600, marginTop:1, fontFamily:T.sans }}>
                                              {isAvg ? 'avg' : `${p>0?'+':''}${p.toFixed(0)}% vs team`}
                                            </div>
                                          </div>
                                        );
                                      };

                                      return (
                                        <>
                                          {repRows.map((r,i)=>(
                                            <div key={r.rep} style={{ display:'grid', gridTemplateColumns:'160px 56px 90px 90px 80px 100px', gap:10, alignItems:'center', padding:'10px 0', borderBottom:`1px solid ${T.border}` }}>
                                              {/* Rep avatar + name */}
                                              <div style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
                                                <div style={{ width:26, height:26, borderRadius:'50%', background:'#9c6b4a', color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:9, fontWeight:700, flexShrink:0, textTransform:'uppercase' }}>
                                                  {r.rep.split(' ').map(w=>w[0]).join('').slice(0,2)}
                                                </div>
                                                <div style={{ fontSize:13, fontWeight:600, color:T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontFamily:T.sans }}>{r.rep}</div>
                                              </div>
                                              {/* Deals */}
                                              <div style={{ textAlign:'right', fontSize:13, fontWeight:500, color:T.ink, fontFamily:T.sans }}>{r.wonCount}</div>
                                              {/* Win rate */}
                                              <DiffCell value={r.winRate} avg={teamAvgWR} fmt3={v=>Math.round(v*100)+'%'}/>
                                              {/* Avg deal */}
                                              <DiffCell value={r.avgDeal} avg={teamAvgAD} fmt3={fmt2}/>
                                              {/* Cycle */}
                                              <DiffCell value={r.cycle} avg={teamAvgCy} fmt3={v=>v+'d'} inverted/>
                                              {/* Activity ratio */}
                                              <DiffCell value={repActCounts[r.rep]} avg={teamAvgAR} fmt3={v=>v.toFixed(2)+'×'}/>
                                            </div>
                                          ))}

                                          {/* Team avg footer row */}
                                          <div style={{ display:'grid', gridTemplateColumns:'160px 56px 90px 90px 80px 100px', gap:10, alignItems:'center', padding:'10px 0', borderTop:`1px dashed ${T.border}` }}>
                                            <div style={{ fontSize:11, fontWeight:700, color:T.inkMuted, letterSpacing:0.4, textTransform:'uppercase', fontFamily:T.sans }}>Team avg</div>
                                            <div/>
                                            <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.inkMuted, fontFamily:T.sans }}>{Math.round(teamAvgWR*100)}%</div>
                                            <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.inkMuted, fontFamily:T.sans }}>{fmt2(Math.round(teamAvgAD))}</div>
                                            <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.inkMuted, fontFamily:T.sans }}>{Math.round(teamAvgCy)}d</div>
                                            <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.inkMuted, fontFamily:T.sans }}>{teamAvgAR.toFixed(2)}×</div>
                                          </div>
                                        </>
                                      );
                                    })()}
                                  </div>
                                )}
                              </>
                            );
                          })()}


                          {/* ── Won and lost deals — the ONE rep the slicer names (state §0.85, handoff item 20).
                               With the Rep slicer set the leaderboard is one row and the Rep metrics
                               table hides itself below two reps, so a manager saw an attainment bar and
                               no deals behind it. The lists come from the SAME period-filtered sets the
                               leaderboard sums, so the total here is the leaderboard's number. ── */}
                          {reportsRep && (() => {
                            const eb2c = (c) => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });
                            const fmt2c = (v) => { const n=parseFloat(v)||0; if(n>=1e6)return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3)return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n).toLocaleString(); };
                            const fmtDay2c = (s) => s ? new Date(s+'T12:00:00').toLocaleDateString('en-US',{ month:'short', day:'numeric', year:'numeric' }) : 'no close day';
                            const d = repDeals(wonOpps, lostOpps, reportsRep);
                            const periodLabel2c = reportTimePeriod === 'all' ? 'all time'
                              : reportTimePeriod === 'custom' ? `${reportDateFrom || '…'} to ${reportDateTo || '…'}`
                              : reportTimePeriod === 'FY' ? `FY ${currentFiscalYear(fiscalStart)}`
                              : `${reportTimePeriod} FY${currentFiscalYear(fiscalStart)}`;
                            const panel2c = { background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'20px 22px 14px' };
                            const hdr2c = { display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 };
                            const title2c = { fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1, letterSpacing:-0.2 };
                            const sub2c = { fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans };
                            const cell2c = { fontSize:12, color:T.inkMid, fontFamily:T.sans, whiteSpace:'nowrap' };
                            const total2c = { display:'flex', justifyContent:'space-between', alignItems:'baseline', padding:'10px 0 4px', borderTop:`2px solid ${T.ink}`, marginTop:4, fontSize:12.5, fontWeight:700, color:T.ink, fontFamily:T.sans };
                            return (
                              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                                {/* Won */}
                                <div style={panel2c}>
                                  <div style={hdr2c}>
                                    <div style={{ flex:1 }}>
                                      <div style={title2c}>Won deals — {reportsRep}</div>
                                      <div style={sub2c}>Closed Won, {periodLabel2c} · newest close first</div>
                                    </div>
                                    <span style={{ fontSize:12, color:T.inkMid, fontFamily:T.sans }}>
                                      {d.totals.winRate != null ? `${Math.round(d.totals.winRate*100)}% win rate` : 'no closed deals'}
                                    </span>
                                  </div>
                                  {d.won.length === 0 ? (
                                    <div style={{ padding:'1.5rem 0', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No won deals in this period.</div>
                                  ) : (
                                    <>
                                      <div style={{ display:'grid', gridTemplateColumns:'1fr 96px 56px 84px', gap:10, padding:'0 0 6px', borderBottom:`1px solid ${T.border}` }}>
                                        {['Deal','Closed','Cycle','ARR'].map((h,i)=><div key={h} style={{ ...eb2c(), textAlign:i===0?'left':'right' }}>{h}</div>)}
                                      </div>
                                      {d.won.map((r,i)=>(
                                        <div key={r.id||i} style={{ display:'grid', gridTemplateColumns:'1fr 96px 56px 84px', gap:10, alignItems:'center', padding:'8px 0', borderBottom:`1px solid ${T.border}` }}>
                                          <div style={{ minWidth:0 }}>
                                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.name}</div>
                                            {r.account && r.account !== r.name && <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{r.account}</div>}
                                          </div>
                                          <div style={{ ...cell2c, textAlign:'right' }}>{fmtDay2c(r.closeDay)}</div>
                                          <div style={{ ...cell2c, textAlign:'right' }}>{r.cycleDays != null ? r.cycleDays+'d' : '—'}</div>
                                          <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.ok, fontFamily:'ui-monospace,Menlo,monospace' }}>{fmt2c(r.arr)}</div>
                                        </div>
                                      ))}
                                      <div style={total2c}>
                                        <span>Total</span>
                                        <span>{d.totals.wonCount} won · {fmt2c(d.totals.wonArr)} ARR{d.totals.wonImpl > 0 && <span style={{ fontWeight:500, color:T.inkMid }}> · +{fmt2c(d.totals.wonImpl)} implementation</span>}</span>
                                      </div>
                                    </>
                                  )}
                                </div>
                                {/* Lost */}
                                <div style={panel2c}>
                                  <div style={hdr2c}>
                                    <div style={{ flex:1 }}>
                                      <div style={title2c}>Lost deals — {reportsRep}</div>
                                      <div style={sub2c}>Closed Lost, {periodLabel2c} · the stage each left and why</div>
                                    </div>
                                  </div>
                                  {d.lost.length === 0 ? (
                                    <div style={{ padding:'1.5rem 0', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No lost deals in this period.</div>
                                  ) : (
                                    <>
                                      <div style={{ display:'grid', gridTemplateColumns:'1fr 96px 84px', gap:10, padding:'0 0 6px', borderBottom:`1px solid ${T.border}` }}>
                                        {['Deal','Closed','ARR'].map((h,i)=><div key={h} style={{ ...eb2c(), textAlign:i===0?'left':'right' }}>{h}</div>)}
                                      </div>
                                      {d.lost.map((r,i)=>(
                                        <div key={r.id||i} style={{ display:'grid', gridTemplateColumns:'1fr 96px 84px', gap:10, alignItems:'center', padding:'8px 0', borderBottom:`1px solid ${T.border}` }}>
                                          <div style={{ minWidth:0 }}>
                                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.name}</div>
                                            <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                                              {r.account && r.account !== r.name ? r.account + ' · ' : ''}left {r.exitStage || 'an unrecorded stage'} · {r.lossReason || 'no reason recorded'}
                                            </div>
                                          </div>
                                          <div style={{ ...cell2c, textAlign:'right' }}>{fmtDay2c(r.closeDay)}</div>
                                          <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.danger, fontFamily:'ui-monospace,Menlo,monospace' }}>−{fmt2c(r.arr)}</div>
                                        </div>
                                      ))}
                                      <div style={total2c}>
                                        <span>Total</span>
                                        <span>{d.totals.lostCount} lost · {fmt2c(d.totals.lostArr)} ARR</span>
                                      </div>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          })()}


                          {/* Why deals are lost + Activity mix */}
                          {(() => {
                            const eb2b = (c) => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });

                            // Why deals are lost
                            const totalClosed = wonOpps.length + lostOpps.length;
                            const lostTotal = lostOpps.length;
                            const lostCats = lostOpps.reduce((acc,o)=>{
                              const cat = lossBucketOf(o, 'Unknown');
                              acc[cat]=(acc[cat]||0)+1; return acc;
                            },{});
                            const lostRows = Object.entries(lostCats).sort((a,b)=>b[1]-a[1]);
                            const maxLost = Math.max(...lostRows.map(([,c])=>c),1);

                            // Activity mix from filtered activities
                            const actMix = reportsActivities.reduce((acc,a)=>{
                              const t=a.type||'Other'; acc[t]=(acc[t]||0)+1; return acc;
                            },{});
                            const actTotal = reportsActivities.length;
                            // Each bar scaled to the largest of every type, never of the six drawn (state §0.353).
                            const actRowsAll = Object.entries(actMix).sort((a,b)=>b[1]-a[1]);
                            const actRows = actRowsAll.slice(0, ACT_TYPES_SHOWN);
                            const actColors = { 'Call':'#3a5a7a','Email':'#c8b99a','Meeting':'#4d6b3d','Demo':'#b87333','Note':'#8a8378','Other':'#5a4a7a' };
                            const maxAct = Math.max(...actRowsAll.map(([,c])=>c),1);

                            const PanelB = ({children,style}) => <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'20px 22px 22px', ...style }}>{children}</div>;
                            const SecHdrB = ({title,sub,right}) => (
                              <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                <div style={{ flex:1 }}>
                                  <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1, letterSpacing:-0.2 }}>{title}</div>
                                  {sub&&<div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{sub}</div>}
                                </div>
                                {right}
                              </div>
                            );

                            return (
                              <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>

                                {/* Why deals are lost */}
                                <PanelB>
                                  <SecHdrB title="Why deals are lost" sub={`${lostTotal} closed-lost deals, trailing 90 days`}/>
                                  {lostTotal === 0 ? (
                                    <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No lost deals in this period.</div>
                                  ) : (
                                    <>
                                      {lostRows.map(([cat,cnt],i)=>(
                                        <div key={cat} style={{ display:'grid', gridTemplateColumns:'1fr 36px 46px', gap:10, alignItems:'center', padding:'9px 0', borderTop: i===0?'none':`1px solid ${T.border}` }}>
                                          <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                            <span style={{ width:3, height:18, background:i===0?T.danger:i===1?T.warn:T.inkMuted, borderRadius:1.5, flexShrink:0 }}/>
                                            <span style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{cat}</span>
                                          </div>
                                          <div style={{ textAlign:'right', fontSize:12, color:T.inkMuted, fontWeight:600, fontFamily:'ui-monospace,Menlo,monospace' }}>{cnt}</div>
                                          <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{Math.round(cnt/lostTotal*100)}%</div>
                                        </div>
                                      ))}
                                      <div style={{ marginTop:12, padding:'8px 12px', background:T.surface2, borderRadius:T.r, fontSize:12, color:T.inkMid, lineHeight:1.5, fontFamily:T.sans }}>
                                        <strong style={{ color:T.ink, fontWeight:700 }}>Biggest leak:</strong>{' '}
                                        {lostRows[0] ? `${Math.round(lostRows[0][1]/lostTotal*100)}% of losses are "${lostRows[0][0]}"` : 'No loss reason data'}.
                                        {lostRows[0]?.[0]==='Unknown'||lostRows[0]?.[0]==='No decision'?' Indicates qualification / urgency problem more than feature gap.':''}
                                      </div>
                                    </>
                                  )}
                                </PanelB>

                                {/* Activity mix */}
                                <PanelB>
                                  <SecHdrB title="Activity mix" sub="How reps are spending time this quarter"/>
                                  {actTotal === 0 ? (
                                    <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No activities logged this period.</div>
                                  ) : (
                                    <>
                                      {/* Stacked bar */}
                                      <div style={{ height:10, display:'flex', borderRadius:2, overflow:'hidden', border:`1px solid ${T.border}`, marginBottom:14 }}>
                                        {actRows.map(([type,cnt])=>(
                                          <div key={type} style={{ width:`${(cnt/actTotal)*100}%`, background:actColors[type]||T.inkMuted, height:'100%' }} title={`${type}: ${cnt}`}/>
                                        ))}
                                      </div>
                                      {/* Rows */}
                                      {actRows.map(([type,cnt],i)=>(
                                        <div key={type} style={{ display:'grid', gridTemplateColumns:'1fr 1fr 48px', gap:10, alignItems:'center', padding:'8px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                          <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                            <span style={{ width:10, height:10, background:actColors[type]||T.inkMuted, borderRadius:2, flexShrink:0 }}/>
                                            <span style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{type}</span>
                                          </div>
                                          <div style={{ height:6, background:T.surface2, borderRadius:3, overflow:'hidden' }}>
                                            <div style={{ width:`${(cnt/maxAct)*100}%`, height:'100%', background:actColors[type]||T.inkMuted, borderRadius:3 }}/>
                                          </div>
                                          <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', gap:4 }}>
                                            <span style={{ fontSize:12, fontWeight:600, color:T.inkMuted, fontFamily:'ui-monospace,Menlo,monospace' }}>{cnt}</span>
                                            <span style={{ fontSize:12, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{Math.round(cnt/actTotal*100)}%</span>
                                          </div>
                                        </div>
                                      ))}
                                      <CutNote shown={actRows.length} all={actRowsAll.length} words="most logged types"/>
                                    </>
                                  )}
                                </PanelB>

                              </div>
                            );
                          })()}


                        </div>
                        )}

                        {/* ════════════════════════════════════════════
                             TAB: ACTIVITY
                            ════════════════════════════════════════════ */}
                        {reportSubTab === 'activity' && (
                        <div style={{ display:'flex', flexDirection:'column', gap:'1rem', padding:'1rem 1.25rem 1.5rem' }}>
                          {(() => {
                            const now = new Date();
                            const fmt3 = (v) => { const n=parseFloat(v)||0; if(n>=1e6)return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3)return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n).toLocaleString(); };
                            const eb3 = (c) => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });
                            const HBar3 = ({ value, max, color, h=6 }) => { const p=Math.min(100,Math.max(0,(value/Math.max(max,1))*100)); return <div style={{ height:h, background:T.surface2, borderRadius:h/2, overflow:'hidden', flex:1 }}><div style={{ width:p+'%', height:'100%', background:color, borderRadius:h/2 }}/></div>; };
                            const Panel3 = ({ children, p='20px 22px 22px' }) => <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:p }}>{children}</div>;
                            const SecHdr3 = ({ title, sub, right }) => (
                              <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                <div style={{ flex:1 }}>
                                  <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1, letterSpacing:-0.2 }}>{title}</div>
                                  {sub && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{sub}</div>}
                                </div>
                                {right}
                              </div>
                            );

                            // ── Computed activity data from real activities array
                            const allActs = reportsTimedActivities;
                            // Reps in scope come from the roster (slice + role scope), not from
                            // whoever happened to log something: "Per rep" divides by all of
                            // them, and the rhythm grid lists all of them, so a rep with no
                            // activity is a row that can be flagged, not an absence (0.68 item 9).
                            const repsInScope3 = repsInScopeOf(settings.users, { rep: reportsRep, team: reportsTeam, territory: reportsTerritory }, scopedRepNames);
                            const repNames3 = repsInScope3.length > 0 ? repsInScope3 : [...new Set(allActs.map(activityRepOf).filter(Boolean))].sort();
                            const totalActs = allActs.length;
                            const perRep = repNames3.length > 0 ? Math.round(totalActs / repNames3.length) : 0;
                            const perOpp = openOpps.length > 0 ? (totalActs / openOpps.length).toFixed(1) : '0';

                            // ── 14-day heatmap — build real per-rep × per-day grid
                            const heatDays = Array.from({length:14},(_,i)=>{
                              const d = new Date(now); d.setDate(d.getDate()-(13-i));
                              return { date:isoLocal(d), dow:d.getDay(), short:d.toLocaleDateString('en-US',{weekday:'narrow'}), label:d.toLocaleDateString('en-US',{month:'short',day:'numeric'}) };
                            });
                            const heatColorFor = (v) => {
                              if(v===0)return T.surface2;
                              if(v===1)return '#e6dcc9';
                              if(v===2)return '#d4c094';
                              if(v===3)return '#b89e68';
                              if(v===4)return '#8a6d3a';
                              return '#5a4420';
                            };
                            // The grid is the last 14 calendar days whatever the period selector
                            // says, so it reads the unclipped (sliced) activities, on the local
                            // clock. Every rep in scope is a row of heatRowsAll, busiest first; the grid draws the RHYTHM_SHOWN busiest
                            // and says so, and the Coaching flag reads every rep — the quietest are the ones it is for (state §0.353).
                            const heatRowsAll = repNames3.map(rep=>{
                              const cells = heatDays.map(d=>{
                                const count = reportsActivities.filter(a=>activityRepOf(a)===rep&&dayOf(a.date||a.createdAt)===d.date).length;
                                const v = count===0?0:count<=2?1:count<=4?2:count<=6?3:count<=9?4:5;
                                return {...d,v,count};
                              });
                              const total14 = cells.reduce((s,c)=>s+c.count,0);
                              return {rep,cells,total14};
                            }).sort((a,b)=>b.total14-a.total14);
                            const heatRows = heatRowsAll.slice(0, RHYTHM_SHOWN);

                            // ── Activity → outcome funnel from real data
                            const funnelSteps = [
                              { step:'Activities logged', count:totalActs },
                              { step:'Opps active (90d)', count:openOpps.length },
                              { step:'Closed won', count:wonOpps.length },
                            ];
                            const funnelColors = ['#b0a088','#c8a978','#b07a55','#7a5a3c','#3a5530'];

                            // ── Type mix from real activities
                            const typeMap = allActs.reduce((acc,a)=>{ const t=a.type||'Other'; acc[t]=(acc[t]||0)+1; return acc; },{});
                            const typeRows3 = Object.entries(typeMap).sort((a,b)=>b[1]-a[1]);
                            const maxType3 = Math.max(...typeRows3.map(([,c])=>c),1);
                            const typeColors3 = { 'Call':T.info, 'Email':T.gold, 'Meeting':T.ok, 'Demo':T.warn, 'Note':T.inkMuted, 'Other':T.inkMuted };

                            // ── Account coverage matrix — top open opps by Revenue vs activity count
                            const topOpenByARR = [...openOpps].sort((a,b)=>(parseFloat(b.arr)||0)-(parseFloat(a.arr)||0)).slice(0,9);
                            const maxArr3 = Math.max(...topOpenByARR.map(o=>parseFloat(o.arr)||0),1);
                            const oppActs = topOpenByARR.map(o=>{
                              const cnt = allActs.filter(a=>a.opportunityId===o.id).length;
                              return {...o,actCount:cnt};
                            });
                            const maxAct3 = Math.max(...oppActs.map(o=>o.actCount),1);

                            // ── Task completion (existing)
                            const allTasks3 = roleFilteredTasks;
                            const getStatus3 = t => t.status || (t.completed?'Completed':'Open');
                            const today3 = new Date(); today3.setHours(0,0,0,0);
                            const completed3 = allTasks3.filter(t=>getStatus3(t)==='Completed');
                            const open3 = allTasks3.filter(t=>getStatus3(t)==='Open'||getStatus3(t)==='In-Process');
                            const overdue3 = allTasks3.filter(t=>(getStatus3(t)==='Open'||getStatus3(t)==='In-Process')&&t.dueDate&&new Date(t.dueDate+'T12:00:00')<today3);
                            const compRate3 = allTasks3.length > 0 ? (completed3.length/allTasks3.length*100) : 0;

                            return (
                              <>
                                {/* Activity KPI strip — same pattern as performance tab */}
                                {(() => {
                                  // Comparison deltas for activity KPIs
                                  // The prior period's activities are real (comparedActivities: the
                                  // window comparedOpps uses, applied to the sliced activities). This
                                  // was totalActs times a placeholder ratio, so every delta read about
                                  // +10% for every org (0.68 item 9). "Per open opp" has no honest
                                  // prior denominator and shows no delta.
                                  const cmpTotalActs  = comparedActivities ? comparedActivities.length : null;
                                  const cmpReps       = comparedActivities ? new Set(comparedActivities.map(activityRepOf).filter(Boolean)).size : 0;
                                  const cmpPerRep     = comparedActivities && cmpReps > 0 ? Math.round(cmpTotalActs / cmpReps) : null;
                                  const cmpPerOpp     = null;

                                  const fmtDeltaAct = (cur, prior, inverted=false) => {
                                    if(prior===null||prior===undefined||prior===0) return null;
                                    const pct = ((cur - prior) / prior) * 100;
                                    const good = inverted ? pct < 0 : pct > 0;
                                    return { rawPct: pct, good, neutral: Math.abs(pct) < 1 };
                                  };

                                  const compareLabel3 = reportCompareTo==='previous_quarter' ? 'vs previous period'
                                    : reportCompareTo==='previous_year' ? 'vs previous period' : null;
                                  const hasComparison3 = compareLabel3 && comparedActivities !== null;

                                  const kpis3 = [
                                    { label:'Total activities', value:totalActs.toLocaleString(),  sub:'this period',                    delta: fmtDeltaAct(totalActs, cmpTotalActs) },
                                    { label:'Per rep',          value:perRep.toLocaleString(),      sub:'avg per rep',                    delta: fmtDeltaAct(perRep, cmpPerRep) },
                                    { label:'Per open opp',     value:perOpp+'×',                   sub:`${openOpps.length} open opps`,   delta: fmtDeltaAct(parseFloat(perOpp), cmpPerOpp) },
                                  ];

                                  return (
                                    <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10, margin:'0 8px' }}>
                                      {kpis3.map(k=>(
                                        <div key={k.label} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'14px 18px' }}>
                                          <div style={eb3(T.inkMuted)}>{k.label}</div>
                                          <div style={{ fontSize:26, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginTop:4, fontFamily:T.sans }}>{k.value}</div>
                                          <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:5 }}>
                                            {hasComparison3 && k.delta ? (
                                              <>
                                                <span style={{ fontSize:11, fontWeight:700, color: k.delta.neutral?T.inkMuted:k.delta.good?T.ok:T.danger, fontFamily:T.sans, display:'inline-flex', alignItems:'center', gap:2 }}>
                                                  {!k.delta.neutral && (
                                                    <svg width="7" height="7" viewBox="0 0 8 8" style={{ display:'inline-block', marginRight:1 }}>
                                                      <polygon points={k.delta.good ? '4,1 7,7 1,7' : '4,7 7,1 1,1'} fill={k.delta.good ? T.ok : T.danger}/>
                                                    </svg>
                                                  )}
                                                  {k.delta.neutral ? '' : (k.delta.good ? '+' : '')}{Math.abs(k.delta.rawPct).toFixed(1)}%
                                                </span>
                                                <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{compareLabel3}</span>
                                              </>
                                            ) : (
                                              <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{k.sub}</span>
                                            )}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  );
                                })()}

                                {/* 14-day heatmap */}
                                <Panel3>
                                  <SecHdr3 title="Team activity rhythm" sub={`Daily activity density by rep, last 14 days${heatRowsAll.length > heatRows.length ? ` · the ${heatRows.length} busiest of ${heatRowsAll.length} reps shown` : ''}`}
                                    right={
                                      <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:11, color:T.inkMid, fontFamily:T.sans }}>
                                        <span>Less</span>
                                        {[0,1,2,3,4,5].map(v=><span key={v} style={{ width:11, height:11, background:heatColorFor(v), borderRadius:2, border:v===0?`1px solid ${T.border}`:'none' }}/>)}
                                        <span>More</span>
                                      </div>
                                    }/>
                                  {heatRows.length === 0 ? (
                                    <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No activity data for this period.</div>
                                  ) : (
                                    <>
                                      {/* Day header row */}
                                      <div style={{ display:'grid', gridTemplateColumns:`140px repeat(14,1fr) 70px`, gap:3, marginBottom:6, alignItems:'center' }}>
                                        <div/>
                                        {heatDays.map(d=>(
                                          <div key={d.date} style={{ textAlign:'center', fontSize:9.5, color:T.inkMuted, fontWeight:600, opacity:d.dow===0||d.dow===6?0.45:1, letterSpacing:0.3 }}>{d.short}</div>
                                        ))}
                                        <div style={{ textAlign:'right', ...eb3(T.inkMuted), fontSize:9 }}>14d</div>
                                      </div>
                                      {/* Rep rows */}
                                      {heatRows.map(row=>(
                                        <div key={row.rep} style={{ display:'grid', gridTemplateColumns:`140px repeat(14,1fr) 70px`, gap:3, marginBottom:3, alignItems:'center' }}>
                                          <div style={{ fontSize:12, fontWeight:500, color:T.ink, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', paddingRight:8, fontFamily:T.sans }}>{row.rep}</div>
                                          {row.cells.map((c,j)=>(
                                            <div key={j} style={{ height:22, background:heatColorFor(c.v), borderRadius:2, opacity:c.dow===0||c.dow===6?0.65:1 }}
                                              title={`${row.rep} — ${c.label} — ${c.count} activities`}/>
                                          ))}
                                          <div style={{ textAlign:'right', fontSize:12, fontWeight:600, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', paddingLeft:8 }}>{row.total14}</div>
                                        </div>
                                      ))}
                                      {/* Coaching callout if any rep has many zero-days */}
                                      {(() => {
                                        const lowReps = heatRowsAll.filter(r=>r.cells.filter(c=>c.dow!==0&&c.dow!==6&&c.v===0).length>=5).map(r=>r.rep);
                                        if(lowReps.length===0)return null;
                                        return (
                                          <div style={{ marginTop:12, padding:'8px 12px', background:`rgba(156,58,46,0.08)`, border:`1px solid rgba(156,58,46,0.2)`, borderRadius:T.r, fontSize:12, color:T.ink, fontFamily:T.sans }}>
                                            <strong style={{ fontWeight:700, color:T.danger }}>Coaching flag:</strong>{' '}
                                            {lowReps.join(', ')} {lowReps.length===1?'has':'have'} 5 or more zero-activity weekdays out of the last 10.
                                          </div>
                                        );
                                      })()}
                                    </>
                                  )}
                                </Panel3>

                                {/* Funnel + Type mix — 2 col */}
                                <div style={{ display:'grid', gridTemplateColumns:'1fr 1.1fr', gap:14 }}>
                                  {/* Activity → outcome funnel */}
                                  <Panel3>
                                    <SecHdr3 title="Activity → outcome" sub="How raw activity converts to won deals"/>
                                    {funnelSteps[0].count === 0 ? (
                                      <div style={{ padding:'1.5rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No activity data for this period.</div>
                                    ) : funnelSteps.map((s,i)=>{
                                      const maxC=funnelSteps[0].count||1;
                                      // Cap at 100% — never let a bar overflow the panel
                                      const widthPct=Math.min(100,(s.count/maxC)*100);
                                      const prevCount=i>0?funnelSteps[i-1].count:null;
                                      const stepConv=prevCount&&prevCount>0?(s.count/prevCount):null;
                                      const stepLabel=stepConv!=null?Math.round(stepConv*100)+'% step':null;
                                      const showLabelInside=widthPct>40; // enough room to fit label inside bar
                                      return (
                                        <div key={s.step} style={{ marginBottom:12 }}>
                                          <div style={{ display:'flex', alignItems:'baseline', gap:8, marginBottom:4 }}>
                                            <div style={{ fontSize:12.5, fontWeight:500, color:T.ink, flex:1, fontFamily:T.sans }}>{s.step}</div>
                                            <div style={{ fontSize:14, fontWeight:700, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', flexShrink:0 }}>{s.count.toLocaleString()}</div>
                                          </div>
                                          {/* Bar row — overflow:hidden prevents any child from escaping */}
                                          <div style={{ position:'relative', height:20, overflow:'hidden', borderRadius:2 }}>
                                            <div style={{ width:widthPct+'%', height:'100%', background:funnelColors[i], borderRadius:2, display:'flex', alignItems:'center', justifyContent:'flex-end', paddingRight:6, boxSizing:'border-box', minWidth:stepLabel&&!showLabelInside?0:undefined }}>
                                              {stepLabel && showLabelInside && (
                                                <span style={{ fontSize:10.5, fontWeight:600, color:'rgba(255,255,255,0.85)', whiteSpace:'nowrap', fontFamily:T.sans }}>{stepLabel}</span>
                                              )}
                                            </div>
                                            {stepLabel && !showLabelInside && (
                                              <span style={{ position:'absolute', left:widthPct+'%', top:'50%', transform:'translateY(-50%)', paddingLeft:6, fontSize:10.5, fontWeight:600, color:stepConv>=0.5?T.ok:stepConv>=0.3?T.inkMid:T.danger, whiteSpace:'nowrap', fontFamily:T.sans, maxWidth:`${100-widthPct}%`, overflow:'hidden', textOverflow:'ellipsis' }}>{stepLabel}</span>
                                            )}
                                          </div>
                                        </div>
                                      );
                                    })}
                                    {funnelSteps[0].count>0&&(
                                      <div style={{ marginTop:8, padding:'10px 12px', background:T.surface2, borderRadius:T.r, fontSize:12, color:T.inkMid, lineHeight:1.5, fontFamily:T.sans }}>
                                        <strong style={{ color:T.ink, fontWeight:700 }}>Overall:</strong>{' '}
                                        {wonOpps.length>0?`~${Math.round(totalActs/Math.max(wonOpps.length,1))} activities per closed-won deal.`:'No closed-won deals this period yet.'}
                                      </div>
                                    )}
                                  </Panel3>

                                  {/* Activity type mix */}
                                  <Panel3>
                                    <SecHdr3 title="Activity mix & effectiveness" sub="Volume by type, this period"/>
                                    {typeRows3.length===0?(
                                      <div style={{ padding:'1.5rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No activities logged this period.</div>
                                    ):(
                                      <>
                                        <div style={{ display:'grid', gridTemplateColumns:'100px 1fr 55px', gap:10, alignItems:'center', padding:'0 0 8px', borderBottom:`1px solid ${T.border}`, marginBottom:2 }}>
                                          {['Type','Volume','Count'].map((h,i)=><div key={i} style={{ ...eb3(T.inkMuted), textAlign:i>=2?'right':'left' }}>{h}</div>)}
                                        </div>
                                        {typeRows3.map(([type,cnt],i)=>{
                                          const color=typeColors3[type]||T.inkMuted;
                                          return (
                                            <div key={type} style={{ display:'grid', gridTemplateColumns:'100px 1fr 55px', gap:10, alignItems:'center', padding:'9px 0', borderBottom:i<typeRows3.length-1?`1px solid ${T.border}`:'none' }}>
                                              <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                                <span style={{ width:10, height:10, background:color, borderRadius:2 }}/>
                                                <span style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{type}</span>
                                              </div>
                                              <HBar3 value={cnt} max={maxType3} color={color}/>
                                              <div style={{ textAlign:'right', fontSize:13, fontWeight:600, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{cnt}</div>
                                            </div>
                                          );
                                        })}
                                      </>
                                    )}
                                  </Panel3>
                                </div>

                                {/* Account coverage matrix */}
                                <Panel3 p="20px 22px 10px">
                                  <SecHdr3 title="Account coverage" sub="Top open deals — is activity matching deal size?"/>
                                  {oppActs.length===0?(
                                    <div style={{ padding:'1.5rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No open opportunities to show.</div>
                                  ):(
                                    <>
                                      <div style={{ display:'grid', gridTemplateColumns:'1fr 100px 90px 60px', gap:10, alignItems:'center', padding:'0 0 8px', borderBottom:`1px solid ${T.border}` }}>
                                        {['Account','Revenue','Activity','Count'].map((h,i)=><div key={i} style={{ ...eb3(T.inkMuted), textAlign:i>=3?'right':'left' }}>{h}</div>)}
                                      </div>
                                      {oppActs.map((o,i)=>{
                                        const cold = o.actCount===0||(o.actCount<3&&(parseFloat(o.arr)||0)>20000);
                                        return (
                                          <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr 100px 90px 60px', gap:10, alignItems:'center', padding:'9px 0', borderBottom:i<oppActs.length-1?`1px solid ${T.border}`:'none' }}>
                                            <div style={{ minWidth:0 }}>
                                              <div style={{ fontSize:13, fontWeight:600, color:T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', display:'flex', alignItems:'center', gap:6, fontFamily:T.sans }}>
                                                {o.opportunityName||o.account||'—'}
                                                {cold&&<span style={{ fontSize:10, fontWeight:700, color:T.danger, background:'rgba(156,58,46,0.12)', padding:'1px 6px', borderRadius:10, letterSpacing:0.3, fontFamily:T.sans }}>UNDER-COVERED</span>}
                                              </div>
                                              <div style={{ fontSize:11, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{o.stage} · {fmt3(o.arr)}</div>
                                            </div>
                                            <HBar3 value={parseFloat(o.arr)||0} max={maxArr3} color={T.ink}/>
                                            <HBar3 value={o.actCount} max={maxAct3} color={cold?T.danger:T.gold}/>
                                            <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:cold?T.danger:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{o.actCount}</div>
                                          </div>
                                        );
                                      })}
                                    </>
                                  )}
                                </Panel3>


                              </>
                            );
                          })()}
                        </div>
                        )}


{/* ════════════════════════════════════════════
                             TAB: LEADS  (V4 redesign)
                            ════════════════════════════════════════════ */}
                        {reportSubTab === 'leads' && leadsEnabled && (() => {
                            // ── Design tokens (warm-stone, matches Pipeline / Performance / Activity)
                            // Warm ramp for sources — darkest = top source
                            const SOURCE_RAMP4 = ['#7a5a3c','#8a6d4a','#a08358','#b49875','#c5aa89','#d4bfa2','#e0cfb8'];
                            const SCORE_BAND_COLORS4 = { Hot:'#8a4f1c', Warm:'#b87333', Cool:'#b0a088', Cold:'#c9c0b0' };
                            const STATUS_STYLES4 = {
                                'New':       { dot:'#b0a088', bg:'rgba(176,160,136,0.12)', ink:'#5a544c' },
                                'Contacted': { dot:'#c8a978', bg:'rgba(200,169,120,0.15)', ink:'#7a5a3c' },
                                'Working':   { dot:'#b87333', bg:'rgba(184,115,51,0.14)',  ink:'#8a4f1c' },
                                'Qualified': { dot:'#7a5a3c', bg:'rgba(122,90,60,0.14)',   ink:'#5a3e24' },
                                'Converted': { dot:'#4d6b3d', bg:'rgba(77,107,61,0.14)',   ink:'#3a5530' },
                                'Dead':      { dot:'#9c3a2e', bg:'rgba(156,58,46,0.10)',   ink:'#7a2a22' },
                            };
                            const FUNNEL_ORDER4 = ['New','Contacted','Working','Qualified','Converted'];

                            // ── Primitives
                            const fmtM4 = v => { const n=parseFloat(v)||0; return n>=1e6?'$'+(n/1e6).toFixed(1)+'M':n>=1e3?'$'+Math.round(n/1e3)+'K':'$'+Math.round(n); };
                            const eb4 = c => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });
                            const HBar4 = ({ value, max, color, height=6 }) => {
                                const pct = Math.min(100, Math.max(0, (value/Math.max(max,1))*100));
                                return <div style={{ flex:1, height, background:T.surface2, borderRadius:height/2, overflow:'hidden' }}><div style={{ width:pct+'%', height:'100%', background:color, borderRadius:height/2 }}/></div>;
                            };
                            const Panel4 = ({ children, p='20px 22px 22px' }) => (
                                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:p }}>{children}</div>
                            );
                            const SecHdr4 = ({ title, sub, right }) => (
                                <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                                    <div style={{ flex:1 }}>
                                        <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1, letterSpacing:-0.2 }}>{title}</div>
                                        {sub && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{sub}</div>}
                                    </div>
                                    {right}
                                </div>
                            );

                            // ── Real data from reportsTimedLeads (respects period filter + role scoping)
                            const allLeads = reportsTimedLeads;
                            const total4  = allLeads.length;

                            // leadsAgg() — real DB field names: assignedTo, estimatedARR, firstTouchDate, convertedAt
                            const agg4 = (() => {
                                const open      = allLeads.filter(l => l.status !== 'Converted' && l.status !== 'Dead');
                                const hot       = allLeads.filter(l => (l.score||0) >= 70).length;
                                const warm      = allLeads.filter(l => (l.score||0) >= 50 && (l.score||0) < 70).length;
                                const cool      = allLeads.filter(l => (l.score||0) >= 30 && (l.score||0) < 50).length;
                                const cold      = allLeads.filter(l => (l.score||0) < 30).length;
                                const converted = allLeads.filter(l => l.status === 'Converted').length;
                                const dead      = allLeads.filter(l => l.status === 'Dead').length;
                                const convRate  = total4 ? converted / total4 : 0;
                                const estPipeline = open.reduce((s,l) => s+(parseFloat(l.estimatedARR)||0), 0);
                                const avgScore  = total4 ? Math.round(allLeads.reduce((s,l) => s+(l.score||0), 0) / total4) : 0;
                                const unassigned = allLeads.filter(l => !l.assignedTo).length;

                                // Stale: never touched (no firstTouchDate) or not updated in 7+ days
                                const isStaleL = l => {
                                    if (l.status === 'Converted' || l.status === 'Dead') return false;
                                    if (!l.firstTouchDate) return true;
                                    const daysSince = l.updatedAt
                                        ? Math.floor((Date.now() - new Date(l.updatedAt).getTime()) / 86400000)
                                        : 999;
                                    return daysSince >= 7;
                                };
                                const stale = open.filter(isStaleL).length;

                                // Avg speed-to-lead: median days createdAt → firstTouchDate
                                // firstTouchDate/convertedAt are varchar(30): the server writes a
                                // bare day, but nothing validates a client value, so read them
                                // through parseLocalDate and drop what does not parse (0.60).
                                const daysFromCreated = (later, l) => {
                                    // Calendar days (state §0.240): an instant to a day's noon ran one low.
                                    const a = parseLocalDate(later), b = parseLocalDate(l.createdAt);
                                    return (a && b) ? daysSince(b, a) : null;
                                };
                                const speedSamples = allLeads
                                    .filter(l => l.firstTouchDate && l.createdAt)
                                    .map(l => daysFromCreated(l.firstTouchDate, l))
                                    .filter(d => d !== null);
                                const avgSpeedToLead = speedSamples.length > 0
                                    ? speedSamples.sort((a,b)=>a-b)[Math.floor(speedSamples.length/2)]
                                    : null;

                                // Lead → opp velocity: median days createdAt → convertedAt
                                const velocitySamples = allLeads
                                    .filter(l => l.status === 'Converted' && l.convertedAt && l.createdAt)
                                    .map(l => daysFromCreated(l.convertedAt, l))
                                    .filter(d => d !== null);
                                const avgVelocity = velocitySamples.length > 0
                                    ? velocitySamples.sort((a,b)=>a-b)[Math.floor(velocitySamples.length/2)]
                                    : null;

                                // funnel: per-status counts
                                const funnel = FUNNEL_ORDER4.map(st => ({
                                    status: st,
                                    count:  allLeads.filter(l => l.status === st).length,
                                }));
                                // sources
                                const srcMap = {};
                                allLeads.forEach(l => {
                                    const s = l.source || 'Unknown';
                                    if (!srcMap[s]) srcMap[s] = { name:s, count:0, converted:0, rev:0, scoreSum:0 };
                                    srcMap[s].count++;
                                    if (l.status === 'Converted') srcMap[s].converted++;
                                    srcMap[s].rev += parseFloat(l.estimatedARR)||0;
                                    srcMap[s].scoreSum += l.score||0;
                                });
                                const sources = Object.values(srcMap).map(s => ({
                                    ...s,
                                    convRate: s.count ? s.converted/s.count : 0,
                                    avgScore: s.count ? Math.round(s.scoreSum/s.count) : 0,
                                    avgRev:   s.count ? Math.round(s.rev/s.count) : 0,
                                })).sort((a,b) => b.count - a.count);
                                // reps — keyed by assignedTo
                                const repMap = {};
                                allLeads.forEach(l => {
                                    const key = l.assignedTo || 'Unassigned';
                                    if (!repMap[key]) repMap[key] = { rep:key, assigned:0, converted:0, rev:0, working:0, stale:0 };
                                    repMap[key].assigned++;
                                    if (l.status === 'Converted') repMap[key].converted++;
                                    repMap[key].rev += parseFloat(l.estimatedARR)||0;
                                    if (['Working','Qualified','Contacted'].includes(l.status)) repMap[key].working++;
                                    if (isStaleL(l)) repMap[key].stale++;
                                });
                                const reps = Object.values(repMap)
                                    .map(r => ({ ...r, rate: r.assigned ? r.converted/r.assigned : 0 }))
                                    .sort((a,b) => (b.assigned-a.assigned)||(b.rev-a.rev));
                                return { open:open.length, hot, warm, cool, cold, converted, dead, convRate,
                                    estPipeline, avgScore, unassigned, stale, funnel, sources, reps,
                                    avgSpeedToLead, avgVelocity };
                            })();

                            if (total4 === 0) return (
                                <div style={{ display:'flex', flexDirection:'column', gap:'1rem', padding:'1rem 1.25rem 1.5rem' }}>
                                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'3rem', textAlign:'center', color:T.inkMuted, fontSize:14, fontFamily:T.sans, fontStyle:'italic' }}>
                                        No leads in this period. Leads will appear here once created.
                                    </div>
                                </div>
                            );

                            return (
                            <div style={{ display:'flex', flexDirection:'column', gap:14, padding:'1rem 1.25rem 1.5rem' }}>

                                {/* ──── KPI ROW ──── */}
                                <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10, margin:'0 8px' }}>
                                    {[
                                        { label:'Total leads',  value:total4,                     sub:`${agg4.open} open` },
                                        { label:'Hot leads',    value:agg4.hot,                   sub:'score ≥ 70' },
                                        { label:'Converted',    value:agg4.converted,             sub:`${(agg4.convRate*100).toFixed(1)}% rate` },
                                        { label:'Est. pipeline',value:fmtM4(agg4.estPipeline),    sub:'from open leads' },
                                        { label:'Avg score',    value:agg4.avgScore,              sub:`${agg4.hot} hot · ${agg4.warm} warm` },
                                    ].map(k => (
                                        <div key={k.label} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'14px 18px' }}>
                                            <div style={eb4(T.inkMuted)}>{k.label}</div>
                                            <div style={{ fontSize:26, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginTop:4, fontFamily:T.sans, fontFeatureSettings:'"tnum"' }}>{k.value}</div>
                                            <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>{k.sub}</div>
                                        </div>
                                    ))}
                                </div>

                                {/* ──── V2 BIG FUNNEL ──── */}
                                {(() => {
                                    // Cumulative reach: how many leads reached >= this stage
                                    const cum = FUNNEL_ORDER4.map((_, i) =>
                                        FUNNEL_ORDER4.slice(i).reduce((s, st) =>
                                            s + allLeads.filter(l => l.status === st).length, 0)
                                    );
                                    const maxN = cum[0] || 1;
                                    const rows = FUNNEL_ORDER4.map((st, i) => {
                                        const thisN = cum[i];
                                        const pctOfTotal = total4 ? Math.round((thisN/total4)*100) : 0;
                                        const pctFromPrev = i === 0 ? null : (cum[i-1] ? Math.round((thisN/cum[i-1])*100) : 0);
                                        const drop = i === 0 ? 0 : cum[i-1] - thisN;
                                        return { status:st, count:thisN, drop, pctOfTotal, pctFromPrev };
                                    });
                                    return (
                                        <Panel4 p="22px 24px 24px">
                                            <SecHdr4
                                                title="Lead → conversion funnel"
                                                sub="Every lead’s farthest stage reached — and where they drop out"
                                                right={
                                                    <div style={{ display:'flex', alignItems:'center', gap:16 }}>
                                                        {[{c:T.gold,l:'reached stage'},{c:T.danger,o:0.6,l:'dropped at step'}].map(x=>(
                                                            <div key={x.l} style={{ display:'flex', alignItems:'center', gap:8 }}>
                                                                <span style={{ width:10, height:10, background:x.c, borderRadius:2, opacity:x.o||1 }}/>
                                                                <span style={{ fontSize:11.5, color:T.inkMid, fontFamily:T.sans }}>{x.l}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                }
                                            />
                                            <div style={{ display:'flex', flexDirection:'column', gap:2, marginTop:14 }}>
                                                {rows.map((row, i) => {
                                                    const st4 = STATUS_STYLES4[row.status] || {};
                                                    const fill = i === rows.length-1 ? T.ok : st4.dot || T.gold;
                                                    const barPct = maxN ? (row.count/maxN)*100 : 0;
                                                    return (
                                                        <div key={row.status} style={{ display:'flex', alignItems:'center', gap:18 }}>
                                                            <div style={{ width:150, textAlign:'right', paddingRight:4, flexShrink:0 }}>
                                                                <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{row.status}</div>
                                                                <div style={{ fontSize:10.5, color:T.inkMuted, letterSpacing:0.3, textTransform:'uppercase', marginTop:1, fontFamily:T.sans }}>
                                                                    {row.pctFromPrev != null ? `${row.pctFromPrev}% of prior` : 'Top of funnel'}
                                                                </div>
                                                            </div>
                                                            <div style={{ flex:1, position:'relative', height:56, display:'flex', alignItems:'center' }}>
                                                                <div style={{ height:46, width:`${Math.max(barPct,5)}%`, background:fill, borderRadius:3, display:'flex', alignItems:'center', paddingLeft:14, boxSizing:'border-box', overflow:'hidden' }}>
                                                                    <span style={{ fontSize:20, fontWeight:700, color:'#fbf8f3', fontFeatureSettings:'"tnum"', letterSpacing:-0.5, fontFamily:T.sans }}>{row.count}</span>
                                                                    <span style={{ fontSize:11, color:'rgba(251,248,243,0.75)', marginLeft:8, fontWeight:500, fontFamily:T.sans }}>{row.pctOfTotal}% of total</span>
                                                                </div>
                                                                {row.drop > 0 && (
                                                                    <div style={{ marginLeft:10, padding:'3px 9px', borderRadius:3, background:'rgba(156,58,46,0.10)', border:'1px solid rgba(156,58,46,0.25)', fontSize:11, fontWeight:600, color:T.danger, fontFeatureSettings:'"tnum"', fontFamily:T.sans, whiteSpace:'nowrap' }}>
                                                                        −{row.drop} dropped
                                                                    </div>
                                                                )}
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                            {/* Footer strip */}
                                            <div style={{ marginTop:18, padding:'12px 16px', background:T.surface2, borderRadius:T.r, display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:20 }}>
                                                {[
                                                    { k:'Overall conversion',  v:`${(agg4.convRate*100).toFixed(1)}%`,                       sub:`${agg4.converted} of ${total4} leads` },
                                                    { k:'Marked dead',         v:agg4.dead,                                                   sub:agg4.dead===0?'no losses recorded':`${Math.round((agg4.dead/total4)*100)}% leak` },
                                                    { k:'Avg speed-to-lead',   v:agg4.avgSpeedToLead!=null?agg4.avgSpeedToLead+'d':'—',  sub:agg4.avgSpeedToLead!=null?'create → first touch':'no touch data yet' },
                                                    { k:'Lead → opp velocity', v:agg4.avgVelocity!=null?agg4.avgVelocity+'d':'—',        sub:agg4.avgVelocity!=null?'median days to convert':'no conversions yet' },
                                                ].map(s => (
                                                    <div key={s.k}>
                                                        <div style={eb4(T.inkMuted)}>{s.k}</div>
                                                        <div style={{ fontSize:18, fontWeight:700, color:T.ink, fontFeatureSettings:'"tnum"', lineHeight:1.1, marginTop:2, fontFamily:T.sans }}>{s.v}</div>
                                                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>{s.sub}</div>
                                                    </div>
                                                ))}
                                            </div>
                                        </Panel4>
                                    );
                                })()}

                                {/* ──── BY SOURCE | SCORE DISTRIBUTION ──── */}
                                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>

                                    {/* V1BySource */}
                                    <Panel4 p="18px 20px 20px">
                                        <SecHdr4 title="By source" sub={`${agg4.sources.length} channels, ${total4} leads`}/>
                                        {agg4.sources.length === 0
                                            ? <div style={{ color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No source data.</div>
                                            : (() => {
                                                const maxSrc = Math.max(...agg4.sources.map(s=>s.count), 1);
                                                return (
                                                    <div style={{ display:'flex', flexDirection:'column', gap:7, marginTop:6 }}>
                                                        {agg4.sources.map((s, i) => (
                                                            <div key={s.name} style={{ display:'grid', gridTemplateColumns:'120px 1fr 28px', alignItems:'center', gap:12 }}>
                                                                <span style={{ fontSize:12, color:T.ink, fontFamily:T.sans }}>{s.name}</span>
                                                                <HBar4 value={s.count} max={maxSrc} color={SOURCE_RAMP4[i]||SOURCE_RAMP4[SOURCE_RAMP4.length-1]} height={8}/>
                                                                <span style={{ fontSize:12, color:T.inkMid, textAlign:'right', fontFeatureSettings:'"tnum"', fontWeight:600, fontFamily:T.sans }}>{s.count}</span>
                                                            </div>
                                                        ))}
                                                    </div>
                                                );
                                            })()
                                        }
                                    </Panel4>

                                    {/* V1ScoreDist */}
                                    <Panel4 p="18px 20px 20px">
                                        <SecHdr4 title="Score distribution" sub="Intent bands across all leads"/>
                                        <div style={{ display:'flex', flexDirection:'column', gap:12, marginTop:10 }}>
                                            {[
                                                { label:'Cold (0–39)',   count:agg4.cold,  color:SCORE_BAND_COLORS4.Cold },
                                                { label:'Cool (40–49)',  count:agg4.cool,  color:SCORE_BAND_COLORS4.Cool },
                                                { label:'Warm (50–69)',  count:agg4.warm,  color:SCORE_BAND_COLORS4.Warm },
                                                { label:'Hot (70–100)',  count:agg4.hot,   color:SCORE_BAND_COLORS4.Hot  },
                                            ].map(b => {
                                                const maxB = Math.max(agg4.cold, agg4.cool, agg4.warm, agg4.hot, 1);
                                                return (
                                                    <div key={b.label}>
                                                        <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                                                            <span style={{ fontSize:12, color:T.ink, fontFamily:T.sans }}>{b.label}</span>
                                                            <span style={{ fontSize:12, color:T.inkMid, fontFeatureSettings:'"tnum"', fontWeight:600, fontFamily:T.sans }}>{b.count} leads</span>
                                                        </div>
                                                        <HBar4 value={b.count} max={maxB} color={b.color} height={6}/>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    </Panel4>
                                </div>

                                {/* ──── V3 SOURCE ROI ──── */}
                                <Panel4 p="20px 22px 22px">
                                    <SecHdr4
                                        title="Source ROI"
                                        sub="Volume · average lead score · conversion rate · est. pipeline"
                                        right={<span style={{ fontSize:11, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>Sorted by pipeline value</span>}
                                    />
                                    {agg4.sources.length === 0
                                        ? <div style={{ color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans, marginTop:8 }}>No source data.</div>
                                        : (() => {
                                            const sortedSrc = [...agg4.sources].sort((a,b) => b.rev - a.rev);
                                            const maxCnt = Math.max(...sortedSrc.map(s=>s.count), 1);
                                            const maxRev = Math.max(...sortedSrc.map(s=>s.rev), 1);
                                            return (
                                                <div style={{ marginTop:8 }}>
                                                    <div style={{ display:'grid', gridTemplateColumns:'1.2fr 1.1fr 0.7fr 0.6fr 1.1fr', padding:'8px 0', borderBottom:`1px solid ${T.border}` }}>
                                                        {['Source','Volume','Avg score','Conv','Est. pipeline'].map((h,i)=>(
                                                            <div key={h} style={{ ...eb4(T.inkMuted), textAlign:i>=2?'right':'left' }}>{h}</div>
                                                        ))}
                                                    </div>
                                                    {sortedSrc.map((s, i, arr) => {
                                                        // Look up benchmark for this source from settings
                                                        // Falls back to _default row if source not found
                                                        const benchmarks = settings.leadConvBenchmarks || null;
                                                        const getBench = (srcName) => {
                                                            if (!benchmarks) return { good:20, avg:10, poor:10 };
                                                            const match = benchmarks.find(b =>
                                                                b.source !== '_default' &&
                                                                b.source.toLowerCase() === srcName.toLowerCase()
                                                            );
                                                            if (match) return match;
                                                            return benchmarks.find(b => b.source === '_default') || { good:20, avg:10, poor:10 };
                                                        };
                                                        const bench = getBench(s.name);
                                                        const convPct = Math.round(s.convRate * 100);
                                                        const convColor = s.convRate === 0
                                                            ? T.inkMuted
                                                            : convPct >= bench.good ? T.ok
                                                            : convPct >= bench.avg  ? T.warn
                                                            : T.danger;
                                                        return (
                                                        <div key={s.name} style={{ display:'grid', gridTemplateColumns:'1.2fr 1.1fr 0.7fr 0.6fr 1.1fr', padding:'11px 0', borderBottom:i===arr.length-1?'none':`1px solid ${T.surface2}`, alignItems:'center' }}>
                                                            <div style={{ fontSize:12.5, color:T.ink, fontWeight:600, fontFamily:T.sans }}>{s.name}</div>
                                                            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                                                <HBar4 value={s.count} max={maxCnt} color={SOURCE_RAMP4[i]||SOURCE_RAMP4[SOURCE_RAMP4.length-1]} height={6}/>
                                                                <span style={{ fontSize:11.5, color:T.inkMid, fontFeatureSettings:'"tnum"', minWidth:16, textAlign:'right', fontWeight:600, fontFamily:T.sans }}>{s.count}</span>
                                                            </div>
                                                            <div style={{ textAlign:'right', fontFeatureSettings:'"tnum"' }}>
                                                                <span style={{ display:'inline-block', padding:'2px 8px', borderRadius:2, background:`rgba(122,90,60,${Math.min(0.22,s.avgScore/300)})`, color:T.ink, fontWeight:600, fontSize:12, fontFamily:T.sans }}>{s.avgScore}</span>
                                                            </div>
                                                            <div style={{ textAlign:'right', fontFeatureSettings:'"tnum"', fontWeight:700, color:convColor, fontFamily:T.sans }}>
                                                                {s.convRate > 0 ? convPct + '%' : '—'}
                                                            </div>
                                                            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                                                <HBar4 value={s.rev} max={maxRev} color={T.goldInk} height={4}/>
                                                                <span style={{ fontSize:12.5, color:T.ink, fontWeight:700, fontFeatureSettings:'"tnum"', minWidth:44, textAlign:'right', fontFamily:T.sans }}>{fmtM4(s.rev)}</span>
                                                            </div>
                                                        </div>
                                                        );
                                                    })}
                                                </div>
                                            );
                                        })()
                                    }
                                </Panel4>

                                {/* ──── V1 REP TABLE ──── */}
                                <Panel4 p="18px 20px 20px">
                                    <SecHdr4 title="Rep lead performance" sub="Assigned · converted · rate · est. Revenue"/>
                                    <div style={{ marginTop:4 }}>
                                        <div style={{ display:'grid', gridTemplateColumns:'1.2fr 0.6fr 0.7fr 0.6fr 0.8fr', padding:'8px 0', borderBottom:`1px solid ${T.border}` }}>
                                            {['Rep','Assigned','Converted','Rate','Est. Revenue'].map((h,i)=>(
                                                <div key={h} style={{ ...eb4(T.inkMuted), textAlign:i===0?'left':'right' }}>{h}</div>
                                            ))}
                                        </div>
                                        {agg4.reps.slice(0,10).map((r, i, arr) => {
                                            const isUnassigned = r.rep === 'Unassigned';
                                            return (
                                                <div key={r.rep} style={{ display:'grid', gridTemplateColumns:'1.2fr 0.6fr 0.7fr 0.6fr 0.8fr', padding:'9px 0', borderBottom:i===arr.length-1?'none':`1px solid ${T.surface2}`, alignItems:'center' }}>
                                                    <div style={{ display:'flex', alignItems:'center', gap:7 }}>
                                                        {isUnassigned && <span style={{ width:6, height:6, background:T.danger, borderRadius:'50%', flexShrink:0 }}/>}
                                                        <span style={{ fontSize:12.5, color:isUnassigned?T.danger:T.ink, fontWeight:isUnassigned?700:600, fontFamily:T.sans }}>{r.rep}</span>
                                                    </div>
                                                    <div style={{ textAlign:'right', fontSize:12.5, fontFeatureSettings:'"tnum"', color:T.ink, fontFamily:T.sans }}>{r.assigned}</div>
                                                    <div style={{ textAlign:'right', fontSize:12.5, fontFeatureSettings:'"tnum"', color:r.converted?T.ok:T.inkMuted, fontFamily:T.sans }}>{r.converted}</div>
                                                    <div style={{ textAlign:'right', fontSize:12.5, fontFeatureSettings:'"tnum"', color:T.inkMid, fontFamily:T.sans }}>
                                                        {r.assigned && !isUnassigned ? (r.rate ? Math.round(r.rate*100)+'%' : '—') : '—'}
                                                    </div>
                                                    <div style={{ textAlign:'right', fontSize:12.5, fontFeatureSettings:'"tnum"', color:T.ink, fontWeight:600, fontFamily:T.sans }}>{fmtM4(r.rev)}</div>
                                                </div>
                                            );
                                        })}
                                    </div>
                                </Panel4>

                            </div>
                            );
                        })()}

                        {/* ── ACTIONS SUBTAB ── */}
                        {reportSubTab === 'actions' && (
                            <RecommendationReport
                                currentUser={currentUser}
                                canSeeAll={canSeeAll}
                                scopedRepNames={scopedRepNames}
                                settings={settings}
                            />
                        )}

                        {/* ════════════════════════════════════════════
                             TAB: ACTIVITY HISTORY
                            ════════════════════════════════════════════ */}
                        {reportSubTab === 'history' && (
                            <ActivityHistoryTab
                                accounts={accounts}
                                contacts={contacts}
                                activities={reportsActivities}
                                opportunities={roleFilteredOpps}
                                tasks={roleFilteredTasks}
                                currentUser={currentUser}
                                userRole={userRole}
                                settings={settings}
                                canSeeAll={canSeeAll}
                                onSaveReport={(report) => setSavedReportsList(prev => [report, ...prev.filter(r => r.id !== report.id)])}
                            />
                        )}

                        {/* ════════════════════════════════════════════
                             TAB: SAVED REPORTS
                            ════════════════════════════════════════════ */}
                        {reportSubTab === 'custom' && (
                            <SavedReportsTab
                                showConfirm={showConfirm}
                                accounts={accounts}
                                reportsOpps={reportsOpps}
                                reportsTimedActivities={reportsTimedActivities}
                                activities={reportsActivities}
                                scopedRepNames={scopedRepNames}
                                settings={settings}
                                currentUser={currentUser}
                                savedReportsList={savedReportsList}
                                setSavedReportsList={setSavedReportsList}
                                savedReportsUnread={savedReportsUnread}
                                onReadSavedAgain={() => setSavedReportsReads(n => n + 1)}
                                leads={reportsLeads}
                            />
                        )}
                        </div>

                    </div>
                );
}

// ─────────────────────────────────────────────────────────────
//  Saved Reports Tab — proper React component (hooks-safe)
// ─────────────────────────────────────────────────────────────
// ── A library card (state §0.135) ────────────────────────────────────────────
// Module scope, data as props (guide §16). The footer holds the owner, a Shared
// mark and the controls this viewer may use: Pin / Pinned (mine to choose — it
// puts the report on my Home), Share / Unshare and Deliver (the owner's or an
// Admin's), and delete (the same). A template report has no query to deliver.
// A refused report save (state §0.246, docs/design/refusal-sweep 5a; Jeff's Q9): said beside the control pressed — by
// each template's Save and above the Duplicate list — in the house words, kept until its Close, never on a timer.
// Module scope (guide §16): drawn inside SavedReportsTab's templates, never declared there.
function SaveRefusalNote({ words, onClose }) {
    return (
        <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:10, maxWidth:380, padding:'6px 10px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.danger, fontFamily:T.sans }}>
            <span style={{ flex:1, minWidth:0 }}>✕ {words}</span>
            <button onClick={onClose} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Close</button>
        </div>
    );
}

const LibraryCard = ({ r, mayTouch, pinned, onOpen, onPin, onShare, onDeliver, onDelete }) => {
    const small = (active) => ({ background: 'transparent', border: `1px solid ${active ? T.goldInk : T.border}`, borderRadius: 999, color: active ? T.goldInk : T.inkMid, cursor: 'pointer', fontSize: 10, fontWeight: 600, padding: '2px 7px', lineHeight: 1.4, fontFamily: T.sans });
    const stop = (fn) => (e) => { e.stopPropagation(); fn(r); };
    const delivery = r.config?.delivery;
    return (
        <div onClick={() => onOpen(r)} title="Open this report" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 6, cursor: 'pointer', minHeight: 118 }}
            onMouseEnter={e => e.currentTarget.style.borderColor = T.borderStrong}
            onMouseLeave={e => e.currentTarget.style.borderColor = T.border}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                <div style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: T.inkMuted, fontFamily: T.sans }}>{r.source || 'Opportunities'}</div>
                {r.isShared && <span style={{ fontSize: 9.5, fontWeight: 700, letterSpacing: 0.4, textTransform: 'uppercase', color: T.ok, fontFamily: T.sans }}>Shared</span>}
            </div>
            <div style={{ fontSize: 13.5, fontWeight: 600, color: T.ink, letterSpacing: -0.1, fontFamily: T.sans, lineHeight: 1.25 }}>{r.name}</div>
            {r.description && <div style={{ fontSize: 11.5, color: T.inkMuted, lineHeight: 1.4, fontFamily: T.sans }}>{r.description}</div>}
            {delivery?.enabled && (
                <div style={{ fontSize: 10.5, color: delivery.lastError ? T.danger : T.inkMid, fontFamily: T.sans }} title={delivery.lastError || ''}>
                    ⏱ {deliverySummary(delivery)}{delivery.lastError ? ' · last send failed' : ''}
                </div>
            )}
            <div style={{ marginTop: 'auto', paddingTop: 6, borderTop: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>
                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{r.ownerName || '—'}</span>
                <span style={{ display: 'flex', gap: 4, flexShrink: 0 }}>
                    <button onClick={stop(onPin)} title={pinned ? 'Remove from your Home' : 'Pin to your Home'} style={small(pinned)}>{pinned ? 'Pinned' : 'Pin'}</button>
                    {mayTouch && <button onClick={stop(onShare)} title={r.isShared ? 'Stop sharing with the team' : 'Share with the team'} style={small(!!r.isShared)}>{r.isShared ? 'Unshare' : 'Share'}</button>}
                    {mayTouch && !r.config?.templateId && <button onClick={stop(onDeliver)} title="Schedule an email or Slack delivery" style={small(!!delivery?.enabled)}>Deliver</button>}
                    {mayTouch && <button onClick={stop(onDelete)} title="Delete this report" style={{ background: 'transparent', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: 13, padding: 0, lineHeight: 1 }}>×</button>}
                </span>
            </div>
        </div>
    );
};

// §0.141 — the words under a reading the built-in interpreter did while Claude
// is off for the workspace. Module scope: the picker and the banner share them.
const PROMPT_AI_AVAILABLE_NOTE = 'Read by the built-in interpreter. AI assistance is available: an Admin can turn "Claude reads report prompts" on in Settings → Features & AI, with the workspace\'s own AI key.';

// ── The prompt's reading (state §0.139) ──────────────────────────────────────
// Module scope, data as props. What interpretPrompt() understood, as chips, and
// what it could not do, in words — above a builder whose every part is the
// interpretation and editable. Before this the "AI-generated" view drew one
// hard-coded picture for every prompt and said so in small print.
const PromptBanner = ({ interpretation, onEdit, onDismiss }) => {
    if (!interpretation) return null;
    const { prompt, understood, notes, readBy } = interpretation;
    const eb = { fontSize: 9.5, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', color: T.goldInk, fontFamily: T.sans };
    // §0.141 — which reader: Claude (the workspace's switch is on and it answered) or the built-in one.
    const chips = [{ kind: 'read by', text: readBy === 'claude' ? 'Claude' : 'Built-in interpreter' }, ...understood];
    return (
        <div style={{ background: `${T.gold}22`, border: `1px solid ${T.gold}`, borderRadius: T.r + 1, padding: '14px 16px', marginBottom: 12, fontFamily: T.sans }}>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 12 }}>
                <div style={{ width: 26, height: 26, background: T.gold, borderRadius: 13, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, fontSize: 13 }}>✦</div>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
                        <span style={eb}>Your prompt</span>
                        <span style={{ fontSize: 12, color: T.ink, fontStyle: 'italic' }}>"{prompt}"</span>
                        <button onClick={onEdit} style={{ background: 'transparent', border: 'none', padding: 0, fontSize: 11, color: T.goldInk, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, textDecoration: 'underline' }}>Edit prompt</button>
                    </div>
                    <div style={{ fontSize: 12, color: T.ink, marginBottom: 8 }}>Read as the report below — every part is a chip on the right; change any of them and click Update preview.</div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                        {chips.map((u, i) => (
                            <div key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px', background: u.kind === 'read by' ? `${T.gold}33` : T.surface, border: `1px solid ${T.gold}`, borderRadius: 10, fontSize: 11 }}>
                                <span style={{ color: T.inkMuted, fontSize: 9.5, fontWeight: 600, letterSpacing: 0.5 }}>{u.kind.toUpperCase()}</span>
                                <span style={{ color: T.ink, fontWeight: 500 }}>{u.text}</span>
                            </div>
                        ))}
                    </div>
                    {notes.length > 0 && (
                        <ul style={{ margin: '8px 0 0', paddingLeft: 18, fontSize: 11.5, color: T.inkMid, lineHeight: 1.5 }}>
                            {notes.map((n, i) => <li key={i}>{n}</li>)}
                        </ul>
                    )}
                </div>
                <button onClick={onDismiss} title="Keep the report, hide this note" style={{ background: 'transparent', border: `1px solid ${T.borderStrong}`, color: T.ink, padding: '6px 12px', fontSize: 11, fontWeight: 500, borderRadius: 2, cursor: 'pointer', fontFamily: T.sans, flexShrink: 0 }}>✓ Looks right</button>
            </div>
        </div>
    );
};

// ── The row filters (state §0.139) ───────────────────────────────────────────
// Module scope, data as props — a form control inside a component declared
// inline remounts on every keystroke (guide §16). The chips are the report's
// `where` in words (whereLabel); the add row offers only filtersFor(source).
const WhereEditor = ({ source, where, onChange }) => {
    const filters = filtersFor(source);
    const [fieldId, setFieldId] = React.useState(filters[0]?.id || '');
    const [op, setOp] = React.useState(filters[0]?.ops[0] || 'eq');
    const [value, setValue] = React.useState('');
    const f = filters.find(x => x.id === fieldId) || filters[0];
    React.useEffect(() => { setFieldId(filters[0]?.id || ''); setOp(filters[0]?.ops[0] || 'eq'); setValue(''); }, [source]);   // eslint-disable-line react-hooks/exhaustive-deps
    const pick = (id) => { const nf = filters.find(x => x.id === id); setFieldId(id); setOp(nf?.ops[0] || 'eq'); setValue(nf?.kind === 'choice' ? (nf.options[0]?.value || '') : ''); };
    const ready = f && (f.kind === 'number' ? Number.isFinite(Number(value)) && value !== '' : f.kind === 'choice' ? !!(value || f.options[0]?.value) : !!value.trim());
    const add = () => {
        if (!ready) return;
        const v = f.kind === 'number' ? Number(value) : f.kind === 'choice' ? (value || f.options[0].value) : value.trim();
        onChange([...(where || []).filter(w => !(w.id === f.id && w.op === op)), { id: f.id, op, value: v }]);
        setValue('');
    };
    const field = { padding: '5px 8px', border: `1px solid ${T.border}`, borderRadius: 2, fontSize: 11.5, fontFamily: T.sans, color: T.ink, background: T.surface };
    const OPS = { gte: '≥', lte: '≤', eq: 'is', ne: 'is not', in: 'is one of' };
    return (
        <div>
            <div style={{ fontSize: 10, fontWeight: 700, letterSpacing: 0.8, textTransform: 'uppercase', color: T.inkMid, fontFamily: T.sans, marginBottom: 6 }}>Only rows where</div>
            <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: 8, display: 'flex', flexWrap: 'wrap', gap: 5, minHeight: 38, marginBottom: 8 }}>
                {(where || []).map((w, i) => (
                    <div key={i} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 8px 3px 6px', background: T.surface, border: `1px solid ${T.border}`, borderLeft: `3px solid ${T.warn}`, borderRadius: 2, fontSize: 12, color: T.ink, fontFamily: T.sans }}>
                        {whereLabel(source, w)}
                        <button onClick={() => onChange(where.filter((_, j) => j !== i))} title="Remove this filter" style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: 0, display: 'flex', color: T.inkMuted, fontSize: 11, lineHeight: 1 }}>×</button>
                    </div>
                ))}
                {(where || []).length === 0 && <span style={{ fontSize: 11, color: T.inkMuted, padding: '3px 4px', fontFamily: T.sans }}>No row filters — every row in the period counts.</span>}
            </div>
            <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', alignItems: 'center' }}>
                <select value={fieldId} onChange={e => pick(e.target.value)} style={{ ...field, flex: '1 1 120px' }} aria-label="Filter field">
                    {filters.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
                </select>
                {f && f.kind !== 'choice' && (
                    <select value={op} onChange={e => setOp(e.target.value)} style={{ ...field, width: 90 }} aria-label="Filter operator">
                        {f.ops.filter(o => o !== 'in').map(o => <option key={o} value={o}>{OPS[o]}</option>)}
                    </select>
                )}
                {f && f.kind === 'choice' && (
                    <select value={value || f.options[0]?.value || ''} onChange={e => setValue(e.target.value)} style={{ ...field, flex: '1 1 120px' }} aria-label="Filter value">
                        {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                )}
                {f && f.kind === 'number' && <input type="number" value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} placeholder={f.unit === 'money' ? 'dollars' : f.unit === 'days' ? 'days' : 'number'} style={{ ...field, width: 90 }} aria-label="Filter value"/>}
                {f && f.kind === 'text' && <input value={value} onChange={e => setValue(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') add(); }} placeholder={`a ${f.label.toLowerCase()}`} style={{ ...field, flex: '1 1 120px' }} aria-label="Filter value"/>}
                <button onClick={add} disabled={!ready} style={{ padding: '5px 10px', background: ready ? T.ink : T.surface2, color: ready ? T.surface : T.inkMuted, border: 'none', borderRadius: 2, fontSize: 11, fontWeight: 600, cursor: ready ? 'pointer' : 'not-allowed', fontFamily: T.sans }}>+ Add</button>
            </div>
        </div>
    );
};

// ── The delivery dialog (state §0.135) ───────────────────────────────────────
// Module scope, data as props. The draft is the stored schedule or a first one
// (weekly, Monday 8:00 in the browser's zone, to me); Save PUTs `delivery` —
// the endpoint validates it and keeps the job's stamps; Save & send now saves,
// then runs the report through the same path the scheduled job takes and
// prints what went where. Slack is offered only when the workspace has it
// connected. The time is a time input, any minute (§0.140 — the job runs every
// five minutes); it was a select of 24 hours.
// What a schedule says, to tell typed work from what is stored (state §0.230).
const deliveryKey = (d) => JSON.stringify(d ? [d.enabled, d.cadence, d.hour, d.minute, d.weekday, d.dayOfMonth, d.timezone, [...(d.emailTo || [])].sort(), !!d.slack] : null);

const DeliveryDialog = ({ report, users, slackConfigured, currentUserId, busy, note, onSave, onSendNow, onClose }) => {
    const browserTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
    const [draft, setDraft] = React.useState(() => cleanDelivery(report?.config?.delivery)
        || { enabled: true, cadence: 'weekly', hour: 8, minute: 0, weekday: 1, dayOfMonth: 1, timezone: browserTz, emailTo: currentUserId ? [currentUserId] : [], slack: false, lastDeliveredAt: null, lastSentAt: null, lastError: null });
    const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));
    // One close for Escape, the backdrop and Close (state §0.230; Jeff, 4 Nov: "All four ask"): a
    // schedule changed and not saved asks "Discard changes?" first; nothing while a save is out.
    // What it is measured against: the stored schedule once the report holds one — a save
    // answers with it — else the draft it opened with.
    const baseRef = React.useRef(null);
    if (baseRef.current === null) baseRef.current = deliveryKey(draft);
    React.useEffect(() => { const stored = cleanDelivery(report?.config?.delivery); if (stored) baseRef.current = deliveryKey(stored); }, [report]);
    const requestClose = useLocalLayer(true, { onClose, dirty: deliveryKey(draft) !== baseRef.current, busy });
    // "HH:MM" from the input → hour and minute together (one state move, never a half-set time)
    const setTime = (hhmm) => { const [h, m] = String(hhmm || '').split(':').map(Number); if (Number.isInteger(h) && h >= 0 && h <= 23 && Number.isInteger(m) && m >= 0 && m <= 59) setDraft(d => ({ ...d, hour: h, minute: m })); };
    const members = (users || []).filter(u => u.active !== false && u.id).sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const toggleTo = (id) => set('emailTo', draft.emailTo.includes(id) ? draft.emailTo.filter(x => x !== id) : [...draft.emailTo, id]);
    const tzOk = isTimezone(draft.timezone);
    const canSend = tzOk && deliveryHasChannel(draft);
    const field = { padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontFamily: T.sans, color: T.ink, background: T.surface };
    const label = { fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, fontFamily: T.sans, marginBottom: 4 };
    const btn = (primary, off = false) => ({ padding: '7px 14px', borderRadius: T.r, fontSize: 12.5, fontWeight: 600, fontFamily: T.sans, cursor: busy || off ? 'default' : 'pointer', border: primary ? 'none' : `1px solid ${T.border}`, background: primary ? T.ink : 'transparent', color: primary ? T.surface : T.inkMid, opacity: busy || off ? 0.55 : 1 });
    return (
        <div onClick={requestClose} style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.5)', zIndex: 99999, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div onClick={e => e.stopPropagation()} style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, padding: 20, width: 540, maxWidth: '92vw', maxHeight: '90vh', overflowY: 'auto', boxShadow: '0 12px 40px rgba(0,0,0,0.22)', display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div>
                    <div style={{ fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>Schedule delivery</div>
                    <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans, lineHeight: 1.5 }}>{report?.name} — run on the server at the time you pick, over what you can see, and sent as a table.</div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontFamily: T.sans, color: T.ink }}>
                    <input type="checkbox" checked={draft.enabled} onChange={e => set('enabled', e.target.checked)}/> Delivery on
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                    <div><div style={label}>How often</div>
                        <select value={draft.cadence} onChange={e => set('cadence', e.target.value)} style={{ ...field, width: '100%' }}>
                            {DELIVERY_CADENCES.map(c => <option key={c.id} value={c.id}>{c.label}</option>)}
                        </select></div>
                    {draft.cadence === 'weekly' && (<div><div style={label}>On</div>
                        <select value={draft.weekday} onChange={e => set('weekday', Number(e.target.value))} style={{ ...field, width: '100%' }}>
                            {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
                        </select></div>)}
                    {draft.cadence === 'monthly' && (<div><div style={label}>On day</div>
                        <select value={draft.dayOfMonth} onChange={e => set('dayOfMonth', Number(e.target.value))} style={{ ...field, width: '100%' }}>
                            {Array.from({ length: 28 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d}</option>)}
                        </select></div>)}
                    <div><div style={label}>At</div>
                        {/* The house time control (guide: it replaces the native input everywhere a
                            time of day is picked — Jeff: "the old time picker I hate"). Five-minute
                            steps, the job's own cadence; type "837" to jump; a stored off-grid
                            minute stays visible and selectable. Its × clears to '' — the time keeps. */}
                        <TimeDropdown value={timeLabel(draft.hour, draft.minute)} onChange={v => { if (v) setTime(v); }} stepMinutes={DELIVERY_RUN_EVERY_MIN} ariaLabel="Delivery time"/>
                        <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans, marginTop: 3 }}>Any time, in {DELIVERY_RUN_EVERY_MIN}-minute steps — it goes out within about {DELIVERY_RUN_EVERY_MIN} minutes of it.</div></div>
                    <div><div style={label}>Time zone</div>
                        <input value={draft.timezone} onChange={e => set('timezone', e.target.value)} placeholder="America/Chicago" style={{ ...field, width: '100%', boxSizing: 'border-box', borderColor: tzOk ? T.border : T.danger }}/>
                        {!tzOk && <div style={{ fontSize: 11, color: T.danger, fontFamily: T.sans, marginTop: 3 }}>Not a time zone name (like America/Chicago, or UTC).</div>}</div>
                </div>
                <div>
                    <div style={label}>Email to</div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, maxHeight: 160, overflowY: 'auto', border: `1px solid ${T.border}`, borderRadius: T.r, padding: 8 }}>
                        {members.length === 0 && <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>No members loaded yet.</div>}
                        {members.map(u => (
                            <label key={u.id} style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, fontFamily: T.sans, color: u.email ? T.ink : T.inkMuted, minWidth: 0 }}>
                                <input type="checkbox" checked={draft.emailTo.includes(u.id)} onChange={() => toggleTo(u.id)}/>
                                <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }} title={u.email || 'no email on the roster'}>{u.name}{u.email ? '' : ' (no email)'}</span>
                            </label>
                        ))}
                    </div>
                </div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, fontFamily: T.sans, color: slackConfigured ? T.ink : T.inkMuted }}>
                    <input type="checkbox" checked={draft.slack} disabled={!slackConfigured} onChange={e => set('slack', e.target.checked)}/>
                    {slackConfigured ? 'Post to the workspace’s Slack channel' : 'Post to Slack — no Slack webhook is connected (Settings → Integrations → Connected apps)'}
                </label>
                {(draft.lastSentAt || draft.lastDeliveredAt || draft.lastError) && (
                    <div style={{ fontSize: 11.5, color: draft.lastError ? T.danger : T.inkMuted, fontFamily: T.sans }}>
                        {/* Any send (a Send now included) reads as "Last sent"; the scheduled one is named when it differs. */}
                        {(draft.lastSentAt || draft.lastDeliveredAt) ? `Last sent ${new Date(draft.lastSentAt || draft.lastDeliveredAt).toLocaleString()}` : 'Never sent'}{draft.lastDeliveredAt && draft.lastSentAt && draft.lastDeliveredAt !== draft.lastSentAt ? ` · last scheduled send ${new Date(draft.lastDeliveredAt).toLocaleString()}` : ''}{draft.lastError ? ` · ${draft.lastError}` : ''}
                    </div>
                )}
                {note && (
                    <div role={note.ok ? 'status' : 'alert'} style={{ fontSize: 12.5, fontWeight: 600, color: note.ok ? T.ok : T.danger, fontFamily: T.sans, padding: '6px 10px', background: note.ok ? `${T.ok}12` : `${T.danger}12`, borderLeft: `3px solid ${note.ok ? T.ok : T.danger}`, borderRadius: T.r, lineHeight: 1.5 }}>{note.text}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, flexWrap: 'wrap' }}>
                    <button onClick={requestClose} disabled={busy} style={btn(false)}>Close</button>
                    <button onClick={() => onSendNow(draft)} disabled={busy || !canSend} title={canSend ? 'Save this schedule and send the report now' : 'Pick a recipient, or turn Slack on, first'} style={btn(false, !canSend)}>{busy ? 'Working…' : 'Save & send now'}</button>
                    <button onClick={() => onSave(draft)} disabled={busy || !tzOk} style={btn(true, !tzOk)}>{busy ? 'Working…' : 'Save schedule'}</button>
                </div>
            </div>
        </div>
    );
};

function SavedReportsTab({ showConfirm, accounts = [], reportsOpps, reportsTimedActivities, activities, scopedRepNames = null, settings, currentUser, savedReportsList: savedReportsListProp, setSavedReportsList: setSavedReportsListProp, savedReportsUnread = '', onReadSavedAgain, leads = [] }) {
    const [srchQ, setSrchQ] = React.useState('');
    const [activeTemplate, setActiveTemplate] = React.useState(null);
    const [selectedRepSC, setSelectedRepSC] = React.useState(currentUser||'');
    const [showCreateReport, setShowCreateReport] = React.useState(false);
    const [createMode, setCreateMode] = React.useState('picker');
    const [aiPrompt, setAiPrompt] = React.useState('');
    // Whether this member's role may send a prompt to Claude ("Available to", state §0.238).
    const { userRole: aiRole } = useApp();
    // §0.139 — what the last prompt was read as ({ prompt, understood, notes }),
    // shown above the builder it seeded; null when the builder was not seeded by a prompt.
    const [aiInterpretation, setAiInterpretation] = React.useState(null);
    const [builderTab, setBuilderTab] = React.useState('Data');
    const [builderDirty, setBuilderDirty] = React.useState(true);
    const [builderRendered, setBuilderRendered] = React.useState(false);
    const [builderSource, setBuilderSource] = React.useState('Opportunities');
    const [builderDims, setBuilderDims] = React.useState([{id:'owner',label:'Owner',kind:'dim'},{id:'stage',label:'Stage',kind:'dim'}]);
    const [builderMetrics, setBuilderMetrics] = React.useState([{id:'arr',label:'Revenue',kind:'metric'}]);
    const [builderChart, setBuilderChart] = React.useState('stacked');
    const [builderAdvanced, setBuilderAdvanced] = React.useState(false);
    // §0.133 — the builder runs a real query. The period is the builder's own
    // (the tab's selector scopes the SETS; this scopes the report), the name is
    // what a save stores, editingReportId is set when a saved report was opened
    // (Save then PUTs it in place), and builderResult is runReport()'s answer.
    const [builderPeriod, setBuilderPeriod] = React.useState('all');
    const [builderName, setBuilderName] = React.useState('Untitled report');
    const [editingReportId, setEditingReportId] = React.useState(null);
    const [builderResult, setBuilderResult] = React.useState(null);
    // §0.139 — the row filters and a custom range are part of the definition
    // (saved at filters.where / .from / .to, run by the engine everywhere the report runs).
    const [builderWhere, setBuilderWhere] = React.useState([]);
    const [builderFrom, setBuilderFrom] = React.useState('');
    const [builderTo, setBuilderTo] = React.useState('');
    const builderDefinition = () => ({ source: builderSource, dims: builderDims, metrics: builderMetrics, period: builderPeriod, from: builderFrom, to: builderTo, where: builderWhere, limit: builderChart === 'table' ? 200 : 12 });
    const builderData = () => ({ opportunities: reportsOpps || [], accounts: accounts || [], leads: leads || [], activities: activities || [], settings: settings || {} });
    const runBuilder = () => runReport(builderDefinition(), builderData(), { fiscalStart: fiscalStartOf(settings?.fiscalYearStart) });
    // §0.139 — a prompt is READ into the same definition a hand-built report is,
    // the builder seeded with it, the real engine run: every part editable. The
    // org's own stage names and roster let "in Proposal" / "Karen's deals" become
    // filters; nothing else is guessed (reportPrompt.js).
    // §0.141 — when an Admin has turned "Claude reads report prompts" on, the
    // sentence goes to /report-prompt first (the same definition shape back,
    // validated there); the built-in reader is the fallback for every other
    // answer — off, no key, refused, unreachable — and the banner says which
    // reader read it and, when off, that AI assistance is available.
    const [promptBusy, setPromptBusy] = React.useState(false);
    const applyPrompt = async (text) => {
        const prompt = String(text || '').trim();
        if (!prompt || promptBusy) return;
        const fiscalStart = fiscalStartOf(settings?.fiscalYearStart);
        let reading = null, readBy = 'local';
        const extraNotes = [];
        // "Available to" covers Ask AI (state §0.238 — Jeff, 9 Nov, Q1): a role it leaves out sends nothing to
        // Claude, and the built-in reader reads the prompt; the server refuses it the same way (reason 'role').
        const aiOpen = mayUseAi(aiRole, settings?.aiSettings);
        if (settings?.aiReportPromptsEnabled === true && !aiOpen) {
            extraNotes.push(`${aiAccessWords(settings?.aiSettings)} Read by the built-in interpreter.`);
        } else if (settings?.aiReportPromptsEnabled === true) {
            setPromptBusy(true);
            try {
                const res = await dbFetch('/.netlify/functions/report-prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt, today: isoLocal(new Date()) }) });
                // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a refusal says why in the server's
                // words with their ref, else "The server returned N." — the built-in reader reads the prompt either way.
                if (!res.ok) extraNotes.push(`Claude could not read this one (${await readRefusal(res)}) — read by the built-in interpreter instead.`);
                else {
                    const data = await res.json().catch(() => ({}));
                    if (data.readBy === 'claude' && data.definition) { reading = { name: data.name || prompt, definition: data.definition, notes: Array.isArray(data.notes) ? data.notes : [] }; readBy = 'claude'; }
                    else if (data.unavailable && (data.reason === 'no_key' || data.reason === 'key_unreadable')) extraNotes.push(`${AI_KEY_WORDS[data.reason]} Read by the built-in interpreter instead.`);
                    else if (data.unavailable && data.reason === 'off') extraNotes.push(PROMPT_AI_AVAILABLE_NOTE);
                    else if (data.unavailable && data.reason === 'role') extraNotes.push(`${aiAccessWords(settings?.aiSettings)} Read by the built-in interpreter.`);
                    else if (data.unavailable && data.reason === 'error' && (data.status === 401 || data.status === 403)) extraNotes.push('Claude rejected the Anthropic key this workspace uses (invalid or expired) — an Admin can replace it in Settings → Features & AI. Read by the built-in interpreter instead.');
                    else extraNotes.push('Claude could not read this one — read by the built-in interpreter instead.');
                }
            } catch { extraNotes.push('Claude could not be reached — read by the built-in interpreter instead.'); }
            finally { setPromptBusy(false); }
        } else {
            // Off: an Admin can turn it on — for a role "Available to" names; a role it leaves out is told nothing it could not use.
            extraNotes.push(aiOpen ? PROMPT_AI_AVAILABLE_NOTE : 'Read by the built-in interpreter.');
        }
        if (!reading) {
            const r = interpretPrompt(prompt, { fiscalStart, stages: openStagesOf(settings), people: (settings?.users || []).map(u => u?.name).filter(Boolean) });
            reading = { name: r.name, definition: r.definition, notes: r.notes };
        }
        const r = { ...reading, understood: understoodFor(reading.definition), notes: [...reading.notes, ...extraNotes] };
        const d = r.definition;
        setEditingReportId(null);
        setBuilderSource(d.source);
        setBuilderDims(d.dims);
        setBuilderMetrics(d.metrics);
        setBuilderPeriod(d.period);
        setBuilderFrom(d.from);
        setBuilderTo(d.to);
        setBuilderWhere(d.where);
        setBuilderChart(d.chartType);
        setBuilderName(r.name);
        setBuilderAdvanced(true);
        setAiInterpretation({ prompt, readBy, understood: r.understood, notes: r.notes });
        setAiPrompt('');   // the rail's Ask AI box starts empty — observed: a second prompt typed into the old sentence; Edit prompt restores it
        setBuilderResult(runReport({ ...d, limit: d.chartType === 'table' ? 200 : 12 }, builderData(), { fiscalStart }));
        setBuilderDirty(false);
        setBuilderRendered(true);
        setBuilderTab('Data');
        setCreateMode('blank');
        setShowCreateReport(true);
    };
    // A saved report opens INTO the builder: its definition seeds the state, the
    // query runs, and Save updates that row.
    const openSavedReport = (r) => {
        const src = REPORT_SOURCES.includes(r.source) ? r.source : 'Opportunities';
        const f = fieldsFor(src);
        const dims = (Array.isArray(r.dims) ? r.dims : []).map(d => ({ id: d.id, label: d.label, kind: 'dim' }));
        const metrics = (Array.isArray(r.metrics) ? r.metrics : []).map(m => ({ id: m.id, label: m.label, kind: 'metric' }));
        const period = r.filters?.period === 'custom' ? 'custom' : (r.filters?.period && REPORT_PERIODS.some(p => p.value === r.filters.period) ? r.filters.period : 'all');
        const from = period === 'custom' && typeof r.filters?.from === 'string' ? r.filters.from : '';
        const to = period === 'custom' && typeof r.filters?.to === 'string' ? r.filters.to : '';
        const where = Array.isArray(r.filters?.where) ? r.filters.where : [];
        const chart = REPORT_CHARTS.some(c => c.id === r.chartType) ? r.chartType : 'table';
        setBuilderSource(src);
        setBuilderDims(dims.length ? dims : f.defaults.dims.map(id => { const d = f.dims.find(x => x.id === id); return { id: d.id, label: d.label, kind: 'dim' }; }));
        setBuilderMetrics(metrics.length ? metrics : f.defaults.metrics.map(id => { const m = f.metrics.find(x => x.id === id); return { id: m.id, label: m.label, kind: 'metric' }; }));
        setBuilderPeriod(period);
        setBuilderFrom(from);
        setBuilderTo(to);
        setBuilderWhere(where);
        setBuilderChart(chart);
        setBuilderName(r.name || 'Untitled report');
        setEditingReportId(r.id);
        setAiInterpretation(null);
        setBuilderAdvanced(true);
        setBuilderTab('Data');
        setBuilderResult(runReport({ source: src, dims, metrics, period, from, to, where, limit: chart === 'table' ? 200 : 12 }, builderData(), { fiscalStart: fiscalStartOf(settings?.fiscalYearStart) }));
        setBuilderDirty(false);
        setBuilderRendered(true);
        setCreateMode('blank');
        setShowCreateReport(true);
    };
    // Saved reports library state
    // Use shared state from ReportsTab so ActivityHistory saves appear here immediately
    const savedReportsList = savedReportsListProp ?? [];
    const setSavedReportsList = setSavedReportsListProp ?? (() => {});
    const [saveState, setSaveState] = React.useState('idle'); // 'idle'|'saving'|'saved'|'error'
    const [saveError, setSaveError] = React.useState(null);

    // ── Sharing, pins and delivery (state §0.135) ────────────────────────────
    const { userId: clerkUserId } = useAuth();
    const { myProfile, myProfileHere, setMyProfile, currentUserId, userRole } = useApp();
    const quotaUsersS = withOwnPlans(settings?.users, myProfileHere);   // the member's own plans (state §0.203)
    const mayTouch = (r) => userRole === 'Admin' || r.ownerId === clerkUserId;
    const [libError, setLibError] = React.useState('');
    const [deliveryFor, setDeliveryFor] = React.useState(null);     // the report whose schedule dialog is open
    const [deliveryBusy, setDeliveryBusy] = React.useState(false);
    const [deliveryNote, setDeliveryNote] = React.useState(null);   // { ok, text }
    // A PARTIAL PUT: the endpoint merges it over the stored row and answers
    // with the row, which the list adopts — never the body. The ok check first (state §0.249, docs/design/refusal-sweep
    // Part 12): a 403 the owner's sentence, any other refusal the server's words with their ref, else "The server
    // returned N."; a landed answer that cannot be read is null — the change landed, the stored row not known.
    // Since §0.261 (the unknown-save rule, Part 3 — Jeff's Q1): a refusal thrown carries `unknown: false` only for the
    // server's own (a 4xx in its words — nothing written); any other answer, or none (a thrown fetch carries no flag),
    // may have written it, and its caller says so (`unknownOf`).
    const patchReport = async (id, patch) => {
        setLibError('');
        const res = await dbFetch('/.netlify/functions/saved-reports', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, ...patch }) });
        if (!res.ok) {
            const refused = await res.json().catch(() => null);
            throw Object.assign(new Error(res.status === 403 ? 'Only the report’s owner or an Admin can change it.' : refusalWords(res, refused)), { unknown: !heardRefusal(res.status, refused) });
        }
        const data = await res.json().catch(() => ({}));
        if (data.report) setSavedReportsList(prev => prev.map(r => r.id === data.report.id ? data.report : r));
        return data.report || null;
    };
    const unknownOf = (e) => e?.unknown !== false;
    // A schedule save that failed (state §0.261, the unknown-save rule): the server's own refusal "not saved", any other
    // answer or none that it may have been.
    const scheduleRefused = (e) => (unknownOf(e) ? maybeSaid('The schedule', 'saved', failureWords(e)) : `Schedule not saved — ${failureWords(e)}`);
    const toggleShare = async (r) => {
        try {
            const saved = await patchReport(r.id, { isShared: !r.isShared });
            if (!saved) setLibError(`${r.isShared ? 'Unshared' : 'Shared'} — Its answer could not be read. Reload the page to see the report as stored.`);
        } catch (e) { setLibError(unknownOf(e) ? maybeSaid('Sharing', 'changed', failureWords(e)) : `Sharing not changed — ${failureWords(e)}`); }
    };
    const pinnedIds = Array.isArray(myProfile?.pinnedReports) ? myProfile.pinnedReports : [];
    const isPinned = (r) => pinnedIds.includes(r.id);
    // The pin list is MINE: it rides my own profile row through the self-service
    // allowlist (§18b34), written before the state moves (the persistent-data rule).
    const togglePin = async (r) => {
        if (!myProfile?.id) { setLibError('You are not on this organization\'s team, so nothing can be pinned — ask an Admin to add you.'); return; }   // read, and no row here (state §0.296)
        // After an org switch the answer changes nothing (state §0.175): it is the
        // caller's row in the org that asked — its role and id merged into the new
        // org's profile made the client's role the last org's.
        const askedOrg = requestOrg();
        const unpin = isPinned(r);   // what the member asked, as this window shows it
        const toggled = (ids) => (unpin ? ids.filter(id => id !== r.id) : ids.includes(r.id) ? ids : [...ids, r.id]);
        let next = toggled(pinnedIds);
        // No answer to a PUT — a network failure — is not "not pinned": the PUT may have landed (state §0.205; the quota
        // board's rule, §0.203), so the window says to reload and see; after an org switch, nothing (§0.175).
        const unanswered = `No answer from the server — reload the page to see whether the report was ${unpin ? 'unpinned' : 'pinned'}.`;
        setLibError('');
        let res = await dbFetch('/.netlify/functions/users?me=true', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: myProfile.id, pinnedReports: next }) }).catch(() => null);
        if (!res) { if (stillOrg(askedOrg)) setLibError(unanswered); return; }
        let data = await res.json().catch(() => ({}));
        // A pin list this window holds stale is refused (state §0.205): a pin of a report deleted since — one another
        // window unpinned — is a pin named anew, and it names no saved report. The member's own row is read again, as
        // the app reads it, its pins adopted, and the list rebuilt from them with this report added or removed is sent
        // once more; refused again, the server's words show.
        if (!res.ok && data.field === 'pinnedReports' && stillOrg(askedOrg)) {
            const me = await dbFetch('/.netlify/functions/users?me=true').then(x => (x.ok ? x.json() : null)).catch(() => null);
            if (!stillOrg(askedOrg)) return;
            if (me?.user) {
                const held = Array.isArray(me.user.pinnedReports) ? me.user.pinnedReports : [];
                if (setMyProfile) setMyProfile(prev => ({ ...(prev || {}), pinnedReports: held }));
                next = toggled(held);
                res = await dbFetch('/.netlify/functions/users?me=true', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: myProfile.id, pinnedReports: next }) }).catch(() => null);
                if (!res) { if (stillOrg(askedOrg)) setLibError(unanswered); return; }
                data = await res.json().catch(() => ({}));
            }
        }
        if (!stillOrg(askedOrg)) return;
        // The server's words with their ref, else "The server returned N." (state §0.249); only its own refusal is "not
        // saved" (state §0.261, the unknown-save rule) — a 5xx, a page or a wordless 4xx may have pinned it.
        if (!res.ok) { setLibError(heardRefusal(res.status, data) ? `Pin not saved — ${refusalWords(res, data)}` : maybeSaid('The report', unpin ? 'unpinned' : 'pinned', refusalWords(res, data))); return; }
        const stored = Array.isArray(data.user?.pinnedReports) ? data.user.pinnedReports : next;
        if (setMyProfile) setMyProfile(prev => ({ ...(prev || {}), ...(data.user || {}), pinnedReports: stored }));
    };
    const openDelivery = (r) => { setDeliveryNote(null); setDeliveryFor(r); };
    const saveDelivery = async (delivery) => {
        setDeliveryBusy(true); setDeliveryNote(null);
        try { const saved = await patchReport(deliveryFor.id, { delivery }); if (saved) setDeliveryFor(saved); setDeliveryNote({ ok: true, text: (delivery.enabled ? `Schedule saved — ${deliverySummary(saved?.config?.delivery || delivery)}.` : 'Schedule saved, delivery off.') + (saved ? '' : ' Its answer could not be read — reload the page to see the schedule as stored.') }); return saved; }
        catch (e) { setDeliveryNote({ ok: false, text: scheduleRefused(e) }); return null; }
        finally { setDeliveryBusy(false); }
    };
    // Save, then the same path the hourly job takes — and say what went where.
    const sendNow = async (delivery) => {
        setDeliveryBusy(true); setDeliveryNote(null);
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        // A send whose answer proves nothing may have gone (state §0.261, the unknown-save rule — Jeff's Q1): said so, and
        // to check before sending again — a second press sends it again. Reloading would not show where it went.
        const maybeSent = (words) => `The report may have been sent — check with its recipients before sending it again: ${words}`;
        let sending = false;
        try {
            // The schedule saved first (census-B finding (e)): a failure there is the schedule's, said so — it said "Not
            // sent" over a schedule save the server refused — and nothing is sent.
            let saved;
            try { saved = await patchReport(deliveryFor.id, { delivery }); }
            catch (e) { if (stillOrg(askedOrg)) setDeliveryNote({ ok: false, text: `${scheduleRefused(e)} Nothing was sent.` }); return; }
            if (!stillOrg(askedOrg)) return;   // the send would be asked with the new org's token
            sending = true;
            const res = await dbFetch('/.netlify/functions/saved-reports?action=deliver&id=' + encodeURIComponent(deliveryFor.id), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            // The ok check first (state §0.249, docs/design/refusal-sweep Part 12). A run that did not reach every channel
            // answers 400 with its own result (deliverReport: what went, its errors) — said as before; any other refusal (a
            // 403, a 404, a 500, a 502's page) in the server's words with their ref, else "The server returned N.".
            let data;
            if (!res.ok) {
                data = await res.json().catch(() => null);
                if (!stillOrg(askedOrg)) return;
                if (!Array.isArray(data?.errors)) { setDeliveryNote({ ok: false, text: heardRefusal(res.status, data) ? `Not sent — ${refusalWords(res, data)}` : maybeSent(refusalWords(res, data)) }); return; }
            } else {
                data = await res.json().catch(() => null);
                if (!stillOrg(askedOrg)) return;
                // Sent, with an answer that cannot be read: where it went is not known — said, never "Nothing was sent.".
                if (!data) { setDeliveryNote({ ok: true, text: 'Sent — Its answer could not be read, so where it went is not shown.' }); return; }
            }
            const went = [...(data.sent?.email || []), ...(data.sent?.slack ? ['Slack'] : [])];
            const text = (went.length ? `Sent to ${went.join(', ')} — ${data.rows ?? 0} row${data.rows === 1 ? '' : 's'} in the period.` : 'Nothing was sent.') + (Array.isArray(data.errors) && data.errors.length ? ` ${data.errors.join(' ')}` : '');
            setDeliveryNote({ ok: res.ok, text });
            if (data.delivery && saved) {
                const stamped = { ...saved, config: { ...(saved.config || {}), delivery: data.delivery } };
                setDeliveryFor(stamped);
                setSavedReportsList(prev => prev.map(r => r.id === stamped.id ? stamped : r));
            }
        } catch (e) { if (stillOrg(askedOrg)) setDeliveryNote({ ok: false, text: sending ? maybeSent(failureWords(e)) : `Not sent — ${failureWords(e)}` }); }
        finally { setDeliveryBusy(false); }
    };
    const openCard = (r) => { if (r.config?.templateId) setActiveTemplate(r.config.templateId); else openSavedReport(r); };
    const confirmDelete = (r) => showConfirm(`Delete the saved report "${r.name}"?`, async () => {
        const rd = await dbWrite('/.netlify/functions/saved-reports', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: r.id }) });
        // Only the server's own refusal is "not deleted" (state §0.261, the unknown-save rule); any other may have deleted it.
        if (!rd.ok) { setLibError(rd.unknown ? maybeSaid('The report', 'deleted', rd.error) : `Report not deleted — ${rd.error}`); return; }
        setSavedReportsList(prev => prev.filter(x => x.id !== r.id));
    });
    // Home's "Open →" on a pinned report: the id waits in localStorage until
    // the library has loaded, then that report opens once.
    React.useEffect(() => {
        let pending = null;
        try { pending = localStorage.getItem('tab:reports:openReport'); } catch { pending = null; }
        if (!pending || !savedReportsList.length) return;
        const r = savedReportsList.find(x => x.id === pending);
        if (!r) return;
        try { localStorage.removeItem('tab:reports:openReport'); } catch { /* storage unavailable */ }
        openCard(r);
    }, [savedReportsList]); // eslint-disable-line react-hooks/exhaustive-deps

    // Where a save was pressed (state §0.246, Q9): the six templates, the Duplicate list and the builder share one save
    // state, so a refusal is said only on the screen whose Save was pressed — kept there until its Close, never shown
    // beside a Save on another screen, and one answered after the member moved on waits on the screen it came from.
    const [saveErrorAt, setSaveErrorAt] = React.useState(null);
    const savePlace = showCreateReport ? `create:${createMode}` : (activeTemplate || 'library');
    const savePlaceRef = React.useRef(savePlace);
    savePlaceRef.current = savePlace;
    const refusalHere = saveState === 'error' && saveErrorAt === savePlace;

    // Save report handler — used by both blank and AI builder Save to library buttons
    // Since §0.261 (the unknown-save rule, Part 3 — Jeff's Q1, Q2; Part 6): a new report keeps its id once an answer
    // proved nothing — the same report pressed again, its body as sent but for the id, sends that id, and the server's
    // "already in use" is the earlier press landed: the list read again, the report taken as saved. Only the server's own
    // refusal is "not saved"; any other failure says it may have been. A landed answer that cannot be read is saved —
    // it said "not saved — Its answer could not be read." over a report that landed (census-B finding (a)).
    const heldReportIds = React.useRef({});
    const handleSaveReport = React.useCallback(async ({ id: existingId = null, name, source, dims, metrics, chartType, description, config = null, filters = null }) => {
        const at = savePlaceRef.current;   // the screen pressed from — read now, not when the answer lands
        setSaveState('saving');
        setSaveError(null);
        // Who made it is the server's (state §0.250, guide §18b125 rule 2): the body names no maker, neither id nor name.
        const body = { name: name||'Untitled report', source, dims, metrics, chartType, description, config, filters };
        const key = existingId ? null : JSON.stringify(body);
        const held = key ? heldReportIds.current[key] : null;
        // §0.133: a report opened from the library saves back to ITS row (PUT);
        // a new one is a POST. The endpoint's PUT is an owner-or-Admin upsert.
        const id = existingId || held || ('rpt_' + crypto.randomUUID());
        const payload = { id, ...body };
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        try {
            // dbFetch returns a Response — check ok, then parse. This used to
            // read `data?.report` off the Response AND never checked ok, so a
            // rejected save showed "Saved" while the report never persisted.
            const res = await dbFetch('/.netlify/functions/saved-reports', {
                method: existingId ? 'PUT' : 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            // The server's words (state §0.246, Q9): a teammate's shared report saved back is a 403 with its reason.
            let data;
            if (!res.ok) {
                const refused = await res.json().catch(() => null);
                if (!(held && landedBefore(res.status, refused))) throw Object.assign(new Error(refusalWords(res, refused)), { unknown: !heardRefusal(res.status, refused) });
                const stored = await storedReportOf(id);
                if (!stored) throw new Error('It could not be read again.');
                data = { report: stored };
            } else data = await res.json().catch(() => null);
            if (key) delete heldReportIds.current[key];
            if (!stillOrg(askedOrg)) return;
            const saved = data?.report || payload;
            // A 2xx whose answer names no row (state §0.250): a save in place merges over the row in the list — its maker
            // the stored one — and a create is the viewer's own, named here only: the body never names a maker.
            const listed = data?.report || (existingId ? null : { ...payload, ownerId: clerkUserId, ownerName: currentUser });
            // A save in place merges its config as the server does (saved-reports.mjs configFor): the body's keys over the
            // stored ones, the stored schedule (config.delivery) kept — a builder save sends config null, and the row's
            // schedule and template id stand.
            const keptInPlace = (r) => {
                const config = { ...(r.config || {}), ...(payload.config && typeof payload.config === 'object' && !Array.isArray(payload.config) ? payload.config : {}) };
                delete config.delivery;
                if (r.config?.delivery) config.delivery = r.config.delivery;
                return { ...r, ...payload, config: Object.keys(config).length ? config : null };
            };
            setSavedReportsList(prev => prev.some(r => r.id === saved.id) ? prev.map(r => r.id === saved.id ? (listed || keptInPlace(r)) : r) : [listed || saved, ...prev]);
            setSaveState('saved');
            // The success's timer clears only a success, never a later refusal (Q10).
            setTimeout(() => setSaveState(s => (s === 'saved' ? 'idle' : s)), 3000);
            setShowCreateReport(false);
            setCreateMode('picker');
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            const unknown = err?.unknown !== false;
            if (key) { if (unknown) heldReportIds.current[key] = id; else delete heldReportIds.current[key]; }
            // Kept until its Close (SaveRefusalNote, BuilderHeader's line) — never on a timer.
            setSaveState('error');
            setSaveError(unknown ? maybeSaid('The report', 'saved', failureWords(err)) : `The report was not saved — ${failureWords(err)}`);
            setSaveErrorAt(at);
        }
    }, [currentUser, clerkUserId]);
    // A refusal's Close: its words go, and the button reads as before (only while it still says the refusal).
    const closeSaveRefusal = () => { setSaveError(null); setSaveState(s => (s === 'error' ? 'idle' : s)); };

    // ── Design tokens
    const ebS = c => ({ fontSize:10, fontWeight:700, color:c||T.inkMuted, letterSpacing:0.8, textTransform:'uppercase', fontFamily:T.sans });
    const avBgS = name => { const p=['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a']; let h=0; for(const c of(name||''))h=(h*31+c.charCodeAt(0))|0; return p[Math.abs(h)%p.length]; };
    const AvatarS = ({ name, size=20 }) => { const init=(name||'').split(' ').filter(Boolean).slice(0,2).map(w=>w[0]).join('').toUpperCase(); return <div style={{ width:size,height:size,borderRadius:'50%',background:avBgS(name),color:'#fef4e6',display:'flex',alignItems:'center',justifyContent:'center',fontSize:Math.round(size*0.38),fontWeight:700,flexShrink:0 }}>{init}</div>; };

    // ── Mini preview primitives
    const MiniBar = ({ data, colors, h=38 }) => {
        const max = Math.max(...data.map(Math.abs), 1);
        return <div style={{ display:'flex', alignItems:'flex-end', gap:2, height:h }}>{data.map((v,i) => <div key={i} style={{ flex:1, height:`${(Math.abs(v)/max)*100}%`, background:(colors&&colors[i])||(v<0?T.danger:T.ink), borderRadius:1, minHeight:2 }}/>)}</div>;
    };
    const MiniBarH = ({ data, colors, h=38 }) => {
        const max = Math.max(...data.map(Math.abs), 1);
        return <div style={{ display:'flex', flexDirection:'column', gap:2, height:h, justifyContent:'center' }}>{data.map((v,i) => <div key={i} style={{ height:Math.max(3,h/data.length-3), width:`${(v/max)*100}%`, background:(colors&&colors[i])||T.ink, borderRadius:1 }}/>)}</div>;
    };
    const MiniLineS = ({ data, h=38 }) => {
        const w=120, valid=data.filter(v=>v!=null);
        const max=Math.max(...valid,1), min=Math.min(...valid,0), range=Math.max(max-min,0.01);
        const xF=i=>(i/(data.length-1))*w, yF=v=>h-((v-min)/range)*h;
        const path=data.map((v,i)=>`${i===0?'M':'L'}${xF(i)},${yF(v)}`).join(' ');
        return <svg width="100%" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" style={{ display:'block', height:h }}><path d={path+` L${w},${h} L0,${h} Z`} fill={T.ink} opacity={0.1}/><path d={path} fill="none" stroke={T.ink} strokeWidth={1.5} strokeLinejoin="round"/><circle cx={xF(data.length-1)} cy={yF(data[data.length-1])} r={2.5} fill={T.ink}/></svg>;
    };
    const MiniStackedS = ({ segments, h=38 }) => {
        const total = segments.reduce((s,g)=>s+g.v,0)||1;
        return <div style={{ height:h, display:'flex', alignItems:'center' }}><div style={{ height:14, width:'100%', display:'flex', borderRadius:2, overflow:'hidden' }}>{segments.map((g,i)=><div key={i} style={{ width:`${(g.v/total)*100}%`, background:g.c }}/>)}</div></div>;
    };
    const MiniFunnelS = ({ steps, h=38 }) => (
        <div style={{ height:h, display:'flex', flexDirection:'column', gap:2, justifyContent:'center' }}>
            {steps.map((s,i)=><div key={i} style={{ height:7, width:`${s*100}%`, background:['#b0a088','#b07a55','#3a5530'][i]||T.ink, borderRadius:1 }}/>)}
        </div>
    );
    const PreviewS = ({ preview, h=38 }) => {
        if(!preview) return null;
        if(preview.kind==='bars') return preview.horizontal ? <MiniBarH data={preview.data} colors={preview.colors} h={h}/> : <MiniBar data={preview.data} colors={preview.colors} h={h}/>;
        if(preview.kind==='line')    return <MiniLineS data={preview.data} h={h}/>;
        if(preview.kind==='stacked') return <MiniStackedS segments={preview.segments} h={h}/>;
        if(preview.kind==='funnel')  return <MiniFunnelS steps={preview.steps} h={h}/>;
        if(preview.kind==='number')  return <div style={{ height:h, display:'flex', alignItems:'center', gap:6 }}><div style={{ fontSize:24, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"' }}>{preview.big}</div><div style={{ fontSize:10.5, color:T.inkMuted, lineHeight:1.2 }}>{preview.sub}</div></div>;
        return null;
    };

    // ── Compute real pinned headline metrics from live data
    const fmtS = v => { const n=parseFloat(v)||0; return n>=1e6?'$'+(n/1e6).toFixed(1)+'M':n>=1e3?'$'+Math.round(n/1e3)+'K':'$'+Math.round(n); };
    const allWon  = (reportsOpps||[]).filter(o=>o.stage==='Closed Won');
    const allOpen = (reportsOpps||[]).filter(o=>o.stage!=='Closed Won'&&o.stage!=='Closed Lost');
    // Quota pacing: this fiscal year's wins (by close day) against this fiscal year's
    // plans (state §0.203) — one year's quota against every win ever meant nothing.
    const fiscalStartP = fiscalStartOf(settings?.fiscalYearStart);
    const paceFY  = currentFiscalYear(fiscalStartP);
    const paceRange = fiscalRange(paceFY, 'FY', fiscalStartP);
    const totalQ  = quotaUsersS.reduce((s,u)=>s+userQuotaFor(u,'FY',paceFY), 0);
    const closedWonRev = allWon.filter(o=>closeDayInRange(o, paceRange.from, paceRange.to)).reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
    const attainPctS   = totalQ>0 ? Math.round(closedWonRev/totalQ*100) : null;
    const sevenDaysAgo = new Date(); sevenDaysAgo.setDate(sevenDaysAgo.getDate()-7);
    const sevenISO = isoLocal(sevenDaysAgo);
    const addedRecent = allOpen.filter(o=>o.createdDate&&o.createdDate>=sevenISO).reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
    const stuckDeals = allOpen.filter(o=>{
        const lastAct = (activities||[]).filter(a=>a.opportunityId===o.id).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0];
        const ds = lastAct?.date ? daysSince(lastAct.date) : 999;
        return ds >= 14;
    });
    const stuckARR = stuckDeals.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
    const now30 = new Date(); now30.setDate(now30.getDate()+30);
    const closingMonth = allOpen.filter(o=>{ const cd=o.forecastedCloseDate||o.closeDate||''; return cd&&cd>=todayLocal()&&cd<=isoLocal(now30); });
    const closingARR = closingMonth.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);

    const pinnedCards = [
        { id:'p1', name:'Quota pacing', basedOn:'Performance', headline:attainPctS===null?'—':attainPctS+'%', subhead:attainPctS===null?`no quota set for FY${paceFY}`:`${fmtS(closedWonRev)} of ${fmtS(totalQ)} FY${paceFY} quota`, preview:{ kind:'number', big:attainPctS===null?'—':attainPctS+'%', sub:attainPctS===null?`no FY${paceFY} quota`:`of FY${paceFY} quota, closed-won` } },
        { id:'p2', name:'Pipeline added this week', basedOn:'Pipeline & Forecast', headline:fmtS(addedRecent), subhead:`${allOpen.filter(o=>o.createdDate&&o.createdDate>=sevenISO).length} new deals · 7d`, preview:{ kind:'number', big:fmtS(addedRecent), sub:'added, last 7 days' } },
        { id:'p3', name:'Stuck deals (14d+ no activity)', basedOn:'Pipeline & Forecast', headline:stuckDeals.length+' deals', subhead:fmtS(stuckARR)+' at risk', preview:{ kind:'number', big:String(stuckDeals.length), sub:fmtS(stuckARR)+' pipeline' } },
        { id:'p4', name:'Closing next 30 days', basedOn:'Pipeline & Forecast', headline:fmtS(closingARR), subhead:`${closingMonth.length} deals open`, preview:{ kind:'number', big:fmtS(closingARR), sub:`${closingMonth.length} deals` } },
    ];
    const templates = [
        { id:'t1', name:'Deal review — weekly', basedOn:'Pipeline & Forecast', icon:'📅', description:'1:1-ready view: commits, at-risk, and new deals since last review' },
        { id:'t2', name:'Win / loss analysis',  basedOn:'Performance',          icon:'🎯', description:'Closed deals with reason breakdown, competitor, and cycle length' },
        { id:'t3', name:'Rep scorecard',        basedOn:'Performance',          icon:'👤', description:'Single-rep view of all fundamentals — attainment, win rate, cycle' },
        { id:'t4', name:'Territory coverage',   basedOn:'Activity',             icon:'🗺️', description:'Activity density by territory / industry / deal size tier' },
        { id:'t5', name:'Stage conversion deep-dive', basedOn:'Pipeline & Forecast', icon:'🔽', description:'Funnel with avg days, entered/advanced, drop-off reasons' },
        { id:'t6', name:'Forecast vs actual',  basedOn:'Pipeline & Forecast',  icon:'📈', description:'Quarterly forecast accuracy trend with team roll-up' },
    ];

    const matchSrch = name => !srchQ.trim() || name.toLowerCase().includes(srchQ.toLowerCase());
    const filteredPinned   = pinnedCards.filter(r=>matchSrch(r.name));
    const filteredTemplates= templates.filter(t=>matchSrch(t.name));
    const filteredSaved    = savedReportsList.filter(r=>matchSrch(r.name));

    // ── Card sub-components (defined inside component so they close over TS)
    const PinnedCardS = ({ r }) => {
        const [hov, setHov] = React.useState(false);
        return (
            <div onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
                style={{ background:T.surface, border:`1px solid ${hov?T.borderStrong:T.border}`, borderRadius:T.r, padding:'14px 16px 12px', display:'flex', flexDirection:'column', gap:8, cursor:'pointer', minHeight:168, transition:'border-color 120ms' }}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                    <div style={{ ...ebS(T.inkMuted), fontSize:9.5 }}>{r.basedOn}</div>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke={T.goldInk} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 17v4M8 2h8l-1 7 3 3v2H6v-2l3-3-1-7z"/></svg>
                </div>
                <div style={{ fontSize:14.5, fontWeight:600, color:T.ink, letterSpacing:-0.1, lineHeight:1.25 }}>{r.name}</div>
                <div style={{ display:'flex', alignItems:'baseline', gap:8 }}>
                    <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"' }}>{r.headline}</div>
                    <div style={{ fontSize:11, color:T.inkMuted }}>{r.subhead}</div>
                </div>
                <div style={{ marginTop:'auto' }}><PreviewS preview={r.preview} h={42}/></div>
                <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:10.5, color:T.inkMuted, paddingTop:8, borderTop:`1px solid ${T.border}` }}>
                    <span style={{ background:'rgba(77,107,61,0.1)', color:T.ok, fontSize:10, fontWeight:700, padding:'1px 6px', borderRadius:2 }}>LIVE</span>
                    <span>{r.subhead}</span>
                </div>
            </div>
        );
    };
    const TemplateCardS = ({ t }) => {
        const [hov, setHov] = React.useState(false);
        return (
            <div onMouseEnter={()=>setHov(true)} onMouseLeave={()=>setHov(false)}
                onClick={() => setActiveTemplate(t.id)}
                style={{ background:hov?T.surface2:T.surface, border:`${hov?'1px solid':'1px dashed'} ${T.borderStrong}`, borderRadius:T.r, padding:'14px 16px', display:'flex', gap:12, alignItems:'flex-start', cursor:'pointer', transition:'background 120ms' }}>
                <div style={{ width:36, height:36, borderRadius:T.r, background:T.surface2, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0, fontSize:18 }}>{t.icon}</div>
                <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ ...ebS(T.inkMuted), fontSize:9.5, marginBottom:3 }}>{t.basedOn}</div>
                    <div style={{ fontSize:13.5, fontWeight:600, color:T.ink, letterSpacing:-0.1 }}>{t.name}</div>
                    <div style={{ fontSize:11.5, color:T.inkMuted, lineHeight:1.45, marginTop:3 }}>{t.description}</div>
                </div>
                <div style={{ fontSize:11, fontWeight:600, color:T.goldInk, letterSpacing:0.3, textTransform:'uppercase', whiteSpace:'nowrap', paddingTop:2 }}>Start →</div>
            </div>
        );
    };
    const SectionS = ({ title, subtitle, count, children }) => (
        <div style={{ marginBottom:28 }}>
            <div style={{ display:'flex', alignItems:'flex-end', gap:10, marginBottom:12 }}>
                <div style={{ flex:1 }}>
                    <div style={{ fontSize:16, fontFamily:T.serif, fontStyle:'italic', fontWeight:400, color:T.ink, lineHeight:1.1, letterSpacing:-0.2, display:'flex', alignItems:'baseline', gap:10 }}>
                        {title}
                        <span style={{ fontSize:12, color:T.inkMuted, fontFamily:T.sans, fontStyle:'normal', fontWeight:500 }}>{count}</span>
                    </div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
            </div>
            {children}
        </div>
    );


    // ── Deal Review template — live data computed here ──
    if (activeTemplate === 't1') {
        const serif = T.serif;
        const fmtShort = v => { const n=parseFloat(v)||0; if(n>=1e6) return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3) return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n); };
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const stageColors = stagePalette(openStagesOf(settings));

        const PanelD = ({ children, padding='18px 20px', style:s }) => (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding, ...s }}>{children}</div>
        );
        const SecHdrD = ({ title, subtitle, right }) => (
            <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:10 }}>
                <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:15, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.2, lineHeight:1.1 }}>{title}</div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
                {right}
            </div>
        );
        const KpiD = ({ label, value, sub, danger }) => (
            <div style={{ border:`1px solid ${danger?'rgba(156,58,46,0.35)':T.border}`, borderRadius:T.r+1, padding:'14px 18px', background:danger?'rgba(156,58,46,0.04)':T.surface }}>
                <div style={{ ...ebD(danger?T.danger:T.inkMuted), marginBottom:4 }}>{label}</div>
                <div style={{ fontSize:28, fontWeight:700, color:danger?T.danger:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{value}</div>
                {sub && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>{sub}</div>}
            </div>
        );
        const StageChipD = ({ stage }) => (
            <span style={{ display:'inline-flex', alignItems:'center', gap:5, fontSize:11, color:T.inkMid, fontWeight:500, fontFamily:T.sans }}>
                <span style={{ width:6, height:6, background:stageColors[stage]||T.inkMuted, borderRadius:'50%', flexShrink:0 }}/>
                {stage}
            </span>
        );

        const now7 = new Date(); now7.setDate(now7.getDate()-7);
        const iso7 = isoLocal(now7);

        const laneOf = laneReader(settings);
        const commitOpps = allOpen.filter(o => laneOf(o) === 'commit');
        const atRiskOpps = allOpen.filter(o => {
            const lastAct = (activities||[]).filter(a=>a.opportunityId===o.id).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0];
            const days = lastAct?.date ? daysSince(lastAct.date) : 999;
            return days >= 14;
        });
        const newSinceOpps = allOpen.filter(o => o.createdDate && o.createdDate >= iso7);
        const changedOpps  = (reportsOpps||[]).filter(o => o.stageChangedDate && o.stageChangedDate >= iso7);

        const commitTotal = commitOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
        const riskTotal   = atRiskOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
        const newTotal    = newSinceOpps.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);

        const lastActLabel = opp => {
            const a = (activities||[]).filter(a=>a.opportunityId===opp.id).sort((a,b)=>(b.date||'').localeCompare(a.date||''))[0];
            if (!a?.date) return 'No activity';
            // Calendar days (state §0.240): from the day's noon it read -1d before noon.
            const n = daysSince(a.date);
            return n == null ? '—' : n+'d ago';
        };
        const closeLabelFn = opp => {
            const cd = opp.forecastedCloseDate||opp.closeDate;
            if (!cd) return null;
            // Signed calendar days: today is 0 and closes today; OVERDUE from the next morning.
            // Math.ceil against now read today OVERDUE from noon, and one high before it.
            const diff = calendarDays(todayLocal(), cd);
            if (diff == null) return null;
            if (diff<0) return 'OVERDUE';
            if (diff<=7) return 'CLOSE '+new Date(cd+'T12:00:00').toLocaleDateString('en-US',{weekday:'short'}).toUpperCase();
            return Math.ceil(diff/7)+'wk';
        };

        return (
            <div style={{ fontFamily:T.sans, color:T.ink }}>
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:14, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ flex:1 }}>
                        <div style={{ ...ebD(T.goldInk), display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>✦ Template · Pipeline &amp; Forecast</div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:6 }}>Deal review — weekly</div>
                        <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>Your 1:1-ready view. Commits you promised, deals slipping, and what's entered the pipe since last review.</div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center', flexShrink:0, marginLeft:24 }}>
                        {refusalHere && <SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/>}
                        <button onClick={()=>setActiveTemplate(null)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>← Back to library</button>
                        <button onClick={()=>handleSaveReport({ name:'Deal review — weekly', source:'Pipeline & Forecast', dims:[], metrics:[], chartType:'template', description:'Saved from the Deal review — weekly template', config:{ templateId:'t1' } })} disabled={saveState==='saving'} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans, opacity:saveState==='saving'?0.6:1 }}>{saveState==='saving'?'Saving…':saveState==='saved'?'✓ Saved':refusalHere?'Error — retry':'+ Save as my report'}</button>
                    </div>
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:12, marginBottom:14 }}>
                    <KpiD label="Your commits this month"    value={fmtShort(commitTotal)} sub={`${commitOpps.length} deal${commitOpps.length!==1?'s':''} · must close`}/>
                    <KpiD label="At risk — no activity >14d" value={fmtShort(riskTotal)}   sub={`${atRiskOpps.length} deal${atRiskOpps.length!==1?'s':''} · needs action`} danger={true}/>
                    <KpiD label="New since last review"      value={fmtShort(newTotal)}    sub={`${newSinceOpps.length} opp${newSinceOpps.length!==1?'s':''} · added this week`}/>
                </div>

                <div style={{ display:'grid', gridTemplateColumns:'1.35fr 1fr', gap:14 }}>
                    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                        <PanelD padding="18px 20px 14px">
                            <SecHdrD title="Commits" subtitle={`${commitOpps.length} deal${commitOpps.length!==1?'s':''} · marked commit, or with no forecast category in the last two stages`} right={<span style={{ fontSize:12, color:T.inkMid, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{fmtShort(commitTotal)}</span>}/>
                            {commitOpps.length === 0
                                ? <div style={{ padding:'16px 0', fontSize:12.5, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No deals marked as commit. Set Forecast Category on an opportunity to see them here.</div>
                                : commitOpps.map((o,i) => (
                                    <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:10, alignItems:'center', padding:'10px 0', borderTop:i>0?`1px solid ${T.border}`:'none' }}>
                                        <div>
                                            <div style={{ fontSize:13.5, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{o.opportunityName||o.account}</div>
                                            <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, display:'flex', alignItems:'center', gap:10, fontFamily:T.sans }}>
                                                <StageChipD stage={o.stage}/>
                                                {o.nextSteps && <><span style={{ opacity:0.5 }}>·</span><span>Next: {String(o.nextSteps).slice(0,60)}</span></>}
                                            </div>
                                        </div>
                                        <div style={{ textAlign:'right' }}>
                                            <div style={{ fontSize:13.5, fontWeight:700, color:T.ink, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{fmtShort(o.arr)}</div>
                                            {closeLabelFn(o) && <div style={{ fontSize:10.5, color:T.goldInk, fontWeight:600, marginTop:2, letterSpacing:0.3, textTransform:'uppercase', fontFamily:T.sans }}>{closeLabelFn(o)}</div>}
                                        </div>
                                    </div>
                                ))
                            }
                        </PanelD>

                        <PanelD padding="18px 20px 14px">
                            <SecHdrD title="At risk" subtitle={`${atRiskOpps.length} open deal${atRiskOpps.length!==1?'s':''}, no activity in 14+ days`} right={atRiskOpps.length>0?<span style={{ fontSize:12, color:T.danger, fontFeatureSettings:'"tnum"', fontWeight:600, fontFamily:T.sans }}>{fmtShort(riskTotal)} exposed</span>:null}/>
                            {atRiskOpps.length === 0
                                ? <div style={{ padding:'16px 0', fontSize:12.5, color:T.ok, fontStyle:'italic', fontFamily:T.sans }}>✓ No at-risk deals — all open opportunities have recent activity.</div>
                                : atRiskOpps.slice(0,6).map((o,i) => (
                                    <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:10, alignItems:'center', padding:'11px 0', borderTop:i>0?`1px solid ${T.border}`:'none' }}>
                                        <div style={{ display:'flex', gap:10 }}>
                                            <span style={{ width:3, background:T.danger, borderRadius:1.5, flexShrink:0, alignSelf:'stretch' }}/>
                                            <div>
                                                <div style={{ fontSize:13.5, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{o.opportunityName||o.account}</div>
                                                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, display:'flex', alignItems:'center', gap:10, fontFamily:T.sans }}>
                                                    <StageChipD stage={o.stage}/><span style={{ opacity:0.5 }}>·</span>
                                                    <span style={{ color:T.danger, fontWeight:500 }}>Last activity {lastActLabel(o)}</span>
                                                </div>
                                                {o.notes && <div style={{ fontSize:11.5, color:T.inkMid, marginTop:4, fontStyle:'italic', fontFamily:T.sans }}>"{String(o.notes).slice(0,80)}{o.notes.length>80?'…':''}"</div>}
                                            </div>
                                        </div>
                                        <div style={{ textAlign:'right', fontSize:13.5, fontWeight:700, color:T.ink, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{fmtShort(o.arr)}</div>
                                    </div>
                                ))
                            }
                        </PanelD>
                    </div>

                    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                        <PanelD padding="18px 20px 14px">
                            <SecHdrD title="New since last review" subtitle={`${newSinceOpps.length} opp${newSinceOpps.length!==1?'s':''} added since last week`} right={newTotal>0?<span style={{ fontSize:12, color:T.ok, fontFeatureSettings:'"tnum"', fontWeight:600, fontFamily:T.sans }}>+{fmtShort(newTotal)}</span>:null}/>
                            {newSinceOpps.length === 0
                                ? <div style={{ padding:'16px 0', fontSize:12.5, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No new opportunities created in the last 7 days.</div>
                                : newSinceOpps.slice(0,5).map((o,i) => (
                                    <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:10, alignItems:'center', padding:'10px 0', borderTop:i>0?`1px solid ${T.border}`:'none' }}>
                                        <div>
                                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{o.opportunityName||o.account}</div>
                                            <div style={{ fontSize:11, color:T.inkMuted, marginTop:3, display:'flex', alignItems:'center', gap:8, fontFamily:T.sans }}>
                                                <StageChipD stage={o.stage}/>
                                                {o.account && <><span style={{ opacity:0.5 }}>·</span><span>{o.account}</span></>}
                                            </div>
                                        </div>
                                        <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.ink, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{fmtShort(o.arr)}</div>
                                    </div>
                                ))
                            }
                        </PanelD>

                        <PanelD padding="18px 20px 14px">
                            <SecHdrD title="Stage changes this week" subtitle="Deals that moved forward or back"/>
                            {changedOpps.length === 0
                                ? <div style={{ padding:'16px 0', fontSize:12.5, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No stage changes in the last 7 days.</div>
                                : changedOpps.slice(0,6).map((o,i) => {
                                    const isLoss = o.stage==='Closed Lost';
                                    const isWin  = o.stage==='Closed Won';
                                    const prevStage = previousStageOf(o);
                                    return (
                                        <div key={o.id} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:10, alignItems:'center', padding:'10px 0', borderTop:i>0?`1px solid ${T.border}`:'none' }}>
                                            <div>
                                                <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{o.opportunityName||o.account}</div>
                                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:4, display:'flex', alignItems:'center', gap:6, fontFamily:T.sans }}>
                                                    {prevStage && <><StageChipD stage={prevStage}/><span style={{ fontSize:9, color:T.inkMuted }}>→</span></>}
                                                    <StageChipD stage={o.stage}/>
                                                </div>
                                            </div>
                                            <div style={{ textAlign:'right', fontSize:12, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans, color:isLoss?T.danger:isWin?T.ok:T.inkMuted }}>
                                                {isLoss?'−'+fmtShort(o.arr):isWin?'+'+fmtShort(o.arr):'—'}
                                            </div>
                                        </div>
                                    );
                                })
                            }
                        </PanelD>
                    </div>
                </div>
            </div>
        );
    }


    // ── Stage Conversion Deep-Dive template ──
    if (activeTemplate === 't5') {
        const serif = T.serif;
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const stageColorMap = stagePalette(openStagesOf(settings));
        const fmtShort = v => { const n=parseFloat(v)||0; if(n>=1e6) return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3) return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n); };

        const PanelD = ({ children, padding='18px 20px', style:s }) => (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding, ...s }}>{children}</div>
        );
        const SecHdrD = ({ title, subtitle, right }) => (
            <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:12 }}>
                <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:15, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.2, lineHeight:1.1 }}>{title}</div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
                {right}
            </div>
        );

        // ── Build funnel from real data (same cohort logic as Pipeline tab)
        // The org's open stages (settings.funnelStages, else the app defaults) —
        // the fallback here named "Prospecting" and "Closing" (0.68 item 5).
        const stageSeq = openStagesOf(settings);

        const stageRankD = s => stageSeq.indexOf(s);
        const allScopeD  = reportsOpps || [];

        // Max stage reached per opp (using stageHistory if available)
        // Farthest stage per deal: history ranks, the current stage, or for a lost
        // deal the stage it LEFT (exitStageOf); a stage outside the order is skipped,
        // not counted as the first stage (the §0.66 defect, one panel over).
        const oppMaxD = allScopeD.map(o => {
            const wonRank = stageSeq.length; // Closed Won = beyond last visible stage
            if (o.stage === 'Closed Won') return wonRank;
            const ranks = (o.stageHistory || []).map(h => stageRankD(h.stage)).filter(r => r >= 0);
            const cur = o.stage === 'Closed Lost' ? stageRankD(exitStageOf(o)) : stageRankD(o.stage);
            const all = cur >= 0 ? [...ranks, cur] : ranks;
            return all.length ? Math.max(...all) : null;
        }).filter(r => r !== null);

        // Avg days per stage from stageHistory consecutive timestamps
        const avgDaysForStage = stageName => {
            const samples = [];
            allScopeD.forEach(o => {
                if (!o.stageHistory || o.stageHistory.length < 2) return;
                o.stageHistory.forEach((h, i) => {
                    if (h.stage === stageName && i + 1 < o.stageHistory.length) {
                        // Entries carry `date` (yyyy-mm-dd); `changedAt` was a fallback
                        // nothing has ever written. An entry without a date contributes
                        // no sample rather than a NaN one (0.60).
                        const enter = parseLocalDate(h.date);
                        const exit  = parseLocalDate(o.stageHistory[i+1].date);
                        if (!enter || !exit) return;
                        const d = calendarDays(enter, exit);   // a DST change made a 23-hour week read 6 (§0.240)
                        if (d >= 0 && d < 365) samples.push(d);
                    }
                });
            });
            if (samples.length === 0) return null;
            samples.sort((a,b)=>a-b);
            return samples[Math.floor(samples.length/2)];
        };

        // Build stage rows
        const funnelDataD = stageSeq.map((st, i) => {
            const myRank = stageRankD(st);
            const entered  = oppMaxD.filter(r => r >= myRank).length;
            const advanced = i < stageSeq.length - 1
                ? oppMaxD.filter(r => r >= myRank + 1).length
                : oppMaxD.filter(r => r >= stageSeq.length).length; // Closed Won
            const conv = entered > 0 ? advanced / entered : 0;
            const dropped = entered - advanced;
            const avgDays = avgDaysForStage(st);
            return { stage:st, entered, advanced, conv, dropped, avgDays, color:stageColorMap[st]||T.inkMuted };
        }).filter(s => s.entered > 0);

        const maxEnteredD = Math.max(...funnelDataD.map(s=>s.entered), 1);
        const overallConv = funnelDataD.length > 0 && funnelDataD[0].entered > 0
            ? funnelDataD[funnelDataD.length-1].advanced / funnelDataD[0].entered : 0;
        const totalCycleDays = funnelDataD.reduce((s,st)=>s+(st.avgDays||0),0);

        // Drop-off reasons (the picked category, else the notes) on closed-lost opps, grouped by stage exited
        const lostOppsD = allScopeD.filter(o=>o.stage==='Closed Lost');
        const dropoffMap = {};
        lostOppsD.forEach(o => {
            const bucket = lossBucketOf(o, '');
            if (!bucket) return;
            const key = (exitStageOf(o)||'Unknown')+'||'+bucket;
            dropoffMap[key] = (dropoffMap[key]||0) + 1;
        });
        const dropoffReasons = Object.entries(dropoffMap)
            .map(([k,count]) => { const [stage,reason]=k.split('||'); return {stage,reason,count}; })
            .sort((a,b)=>b.count-a.count)
            .slice(0,5);

        // Auto-flag: worst conversion stage + slowest stage
        const worstConv = [...funnelDataD].sort((a,b)=>a.conv-b.conv)[0];
        const slowest   = [...funnelDataD].filter(s=>s.avgDays!=null).sort((a,b)=>b.avgDays-a.avgDays)[0];

        return (
            <div style={{ fontFamily:T.sans, color:T.ink }}>
                {/* Header */}
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:14, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ flex:1 }}>
                        <div style={{ ...ebD(T.goldInk), display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>✦ Template · Pipeline &amp; Forecast</div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:6 }}>Stage conversion deep-dive</div>
                        <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>Funnel with average days in stage, entered vs advanced, and the real reasons for each drop-off.</div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center', flexShrink:0, marginLeft:24 }}>
                        {refusalHere && <SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/>}
                        <button onClick={()=>setActiveTemplate(null)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>← Back to library</button>
                        <button onClick={()=>handleSaveReport({ name:'Stage conversion deep-dive', source:'Pipeline & Forecast', dims:[], metrics:[], chartType:'template', description:'Saved from the Stage conversion deep-dive template', config:{ templateId:'t5' } })} disabled={saveState==='saving'} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans, opacity:saveState==='saving'?0.6:1 }}>{saveState==='saving'?'Saving…':saveState==='saved'?'✓ Saved':refusalHere?'Error — retry':'+ Save as my report'}</button>
                    </div>
                </div>

                {/* KPI strip */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginBottom:14 }}>
                    {[
                        { label:'TOP-OF-FUNNEL',      value: funnelDataD[0]?.entered ?? '—' },
                        { label:'CLOSED WON',          value: funnelDataD.length>0 ? funnelDataD[funnelDataD.length-1].advanced : '—' },
                        { label:'OVERALL CONVERSION',  value: funnelDataD.length>0 ? Math.round(overallConv*100)+'%' : '—' },
                        { label:'FULL-CYCLE AVG',      value: totalCycleDays > 0 ? totalCycleDays+'d' : '—' },
                    ].map(k => (
                        <div key={k.label} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                            <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>{k.label}</div>
                            <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{k.value}</div>
                        </div>
                    ))}
                </div>

                {/* Two-column body */}
                <div style={{ display:'grid', gridTemplateColumns:'1.3fr 1fr', gap:14 }}>
                    {/* Left — funnel */}
                    <PanelD padding="18px 20px 18px">
                        <SecHdrD title="Conversion funnel" subtitle="Entered → advanced, by stage"
                            right={
                                <div style={{ display:'flex', alignItems:'center', gap:14, fontSize:11, color:T.inkMid, fontFamily:T.sans }}>
                                    <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                        <span style={{ width:10, height:10, background:T.goldInk, borderRadius:2 }}/>Advanced
                                    </span>
                                    <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                        <span style={{ width:10, height:10, background:T.surface2, border:`1px solid ${T.border}`, borderRadius:2 }}/>Dropped
                                    </span>
                                </div>
                            }
                        />
                        {funnelDataD.length === 0 ? (
                            <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                                No stage data available. Opportunities need stage history to populate this funnel.
                            </div>
                        ) : funnelDataD.map((s, i) => {
                            const enterW = (s.entered / maxEnteredD) * 100;
                            const advW   = s.entered > 0 ? (s.advanced / maxEnteredD) * 100 : 0;
                            const dropW  = enterW - advW;
                            return (
                                <div key={s.stage} style={{ display:'grid', gridTemplateColumns:'120px 1fr', gap:12, alignItems:'center', padding:'10px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                    {/* Label */}
                                    <div>
                                        <div style={{ fontSize:13, fontWeight:600, color:T.ink, display:'flex', alignItems:'center', gap:6, fontFamily:T.sans }}>
                                            <span style={{ width:3, height:14, background:s.color, borderRadius:1.5, flexShrink:0 }}/>
                                            {s.stage}
                                        </div>
                                        <div style={{ fontSize:10, color:T.inkMuted, marginTop:3, letterSpacing:0.4, textTransform:'uppercase', fontWeight:600, fontFamily:T.sans }}>
                                            {s.avgDays != null ? `Avg ${s.avgDays}d in stage` : 'No timing data'}
                                        </div>
                                    </div>
                                    {/* Bar */}
                                    <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                        <div style={{ height:26, flex:1, display:'flex', background:T.surface2, borderRadius:2, overflow:'hidden' }}>
                                            {/* Advanced segment */}
                                            <div style={{ width:`${advW}%`, height:'100%', background:T.goldInk, display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0 8px', minWidth: advW > 0 ? 60 : 0 }}>
                                                {advW > 15 && <>
                                                    <span style={{ fontSize:11, color:T.surface, fontWeight:700, fontFeatureSettings:'"tnum"' }}>{s.advanced}</span>
                                                    <span style={{ fontSize:10, color:'#e6ddc0', fontWeight:600, fontFeatureSettings:'"tnum"' }}>{Math.round(s.conv*100)}%</span>
                                                </>}
                                            </div>
                                            {/* Dropped segment */}
                                            <div style={{ width:`${dropW}%`, height:'100%', display:'flex', alignItems:'center', paddingLeft:8 }}>
                                                {s.dropped > 0 && dropW > 8 && (
                                                    <span style={{ fontSize:11, color:T.danger, fontWeight:600, fontFeatureSettings:'"tnum"' }}>−{s.dropped}</span>
                                                )}
                                            </div>
                                        </div>
                                        <div style={{ width:54, textAlign:'right', fontSize:12, color:T.ink, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans, flexShrink:0 }}>
                                            {s.entered} in
                                        </div>
                                    </div>
                                </div>
                            );
                        })}
                    </PanelD>

                    {/* Right — leaks + focus */}
                    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                        <PanelD padding="18px 20px 16px">
                            <SecHdrD title="Biggest leaks" subtitle="Drop-off reasons by stage"/>
                            {dropoffReasons.length === 0 ? (
                                <div style={{ padding:'12px 0', fontSize:12.5, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>
                                    No loss reasons recorded yet. Set a lost reason when closing deals to see drop-off analysis here.
                                </div>
                            ) : dropoffReasons.map((r, i) => (
                                <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr auto', gap:10, alignItems:'center', padding:'10px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                    <div>
                                        <div style={{ ...ebD(T.inkMuted), fontSize:9, marginBottom:2 }}>{r.stage}</div>
                                        <div style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{r.reason}</div>
                                    </div>
                                    <div style={{ fontSize:20, color:T.danger, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>−{r.count}</div>
                                </div>
                            ))}
                        </PanelD>

                        <PanelD padding="18px 20px 14px">
                            <SecHdrD title="Where to focus" subtitle="Auto-flagged stage-level actions"/>
                            <div style={{ display:'flex', flexDirection:'column', gap:0 }}>
                                {worstConv && (
                                    <div style={{ display:'flex', gap:10, alignItems:'flex-start', padding:'10px 0', borderTop:'none' }}>
                                        <span style={{ fontSize:16, flexShrink:0, marginTop:1 }}>⚠</span>
                                        <div>
                                            <div style={{ fontSize:12.5, fontWeight:700, color:T.ink, fontFamily:T.sans }}>
                                                {worstConv.stage} — lowest conversion
                                            </div>
                                            <div style={{ fontSize:11.5, color:T.inkMid, marginTop:3, lineHeight:1.45, fontFamily:T.sans }}>
                                                {Math.round(worstConv.conv*100)}% pass rate — {worstConv.dropped} deal{worstConv.dropped!==1?'s':''} dropped here.
                                                {worstConv.dropped > 5 ? ' High volume loss. Check exit criteria and champion engagement.' : ' Review call recordings and deal notes for patterns.'}
                                            </div>
                                        </div>
                                    </div>
                                )}
                                {slowest && slowest.stage !== worstConv?.stage && (
                                    <div style={{ display:'flex', gap:10, alignItems:'flex-start', padding:'10px 0', borderTop:`1px solid ${T.border}` }}>
                                        <span style={{ fontSize:16, flexShrink:0, marginTop:1 }}>⏱</span>
                                        <div>
                                            <div style={{ fontSize:12.5, fontWeight:700, color:T.ink, fontFamily:T.sans }}>
                                                {slowest.stage} takes {slowest.avgDays}d
                                            </div>
                                            <div style={{ fontSize:11.5, color:T.inkMid, marginTop:3, lineHeight:1.45, fontFamily:T.sans }}>
                                                Longest stage by average time. Reps may be over-investing here — review if stage exit criteria are well-defined.
                                            </div>
                                        </div>
                                    </div>
                                )}
                                {!worstConv && !slowest && (
                                    <div style={{ padding:'12px 0', fontSize:12.5, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>
                                        Stage history data needed to auto-flag focus areas.
                                    </div>
                                )}
                            </div>
                        </PanelD>
                    </div>
                </div>
            </div>
        );
    }


    // ── Forecast vs Actual template ──
    if (activeTemplate === 't6') {
        const serif = T.serif;
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const fmtShort = v => { const n=parseFloat(v)||0; if(n>=1e6) return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3) return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n); };

        const PanelD = ({ children, padding='18px 20px', style:s }) => (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding, ...s }}>{children}</div>
        );
        const SecHdrD = ({ title, subtitle, right }) => (
            <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:12 }}>
                <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ fontSize:15, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.2, lineHeight:1.1 }}>{title}</div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
                {right}
            </div>
        );

        // ── Fiscal quarter helper
        const fiscalStart = fiscalStartOf(settings.fiscalYearStart);

        // Visible reps
        const repsD = quotaUsersS.filter(u=>u.name&&u.userType!=='Admin'&&u.userType!=='Manager');

        // All won opps with a close date
        const wonWithDate = (reportsOpps||[]).filter(o=>o.stage==='Closed Won'&&closeDayOf(o));

        // The last six fiscal quarters, current last, from quarters.js. The loop
        // this replaces rebuilt them by hand and ended each at 00:00 on its last
        // day, so a quarter-end close fell in no quarter (0.68 tier 2, F19).
        const quarters = lastQuarters(fiscalStart, { count: 6 }).map(q => ({ ...q, isCurrentQ: q.isCurrent }));

        // For each quarter, compute actual (Closed Won) and forecast (team quota)
        const qData = quarters.map(qt => {
            const won = wonWithDate.filter(o => closeDayInRange(o, qt.from, qt.to));
            const actual   = won.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
            // The team's quota for THAT quarter of THAT quarter's fiscal year (state §0.203) —
            // never this year's plan for last year's quarter. It was one flattened average for all six.
            const forecast = repsD.reduce((s,u)=>s+userQuotaFor(u, `Q${qt.q}`, qt.fiscalYear),0);
            const accuracy = forecast > 0 ? actual/forecast : null;
            return { ...qt, actual, forecast, accuracy, wonCount:won.length };
        });

        const completedQs = qData.filter(q=>!q.isCurrentQ&&q.accuracy!=null);
        const avgAccuracy = completedQs.length>0 ? completedQs.reduce((s,q)=>s+q.accuracy,0)/completedQs.length : null;
        const currentQ    = qData[qData.length-1];
        const maxBarVal   = Math.max(...qData.map(q=>Math.max(q.forecast,q.actual)),1);

        // Accuracy color
        const accColor = v => v==null?T.inkMuted:v>=0.95&&v<=1.05?T.ok:v<0.9||v>1.1?T.danger:T.warn;
        const accBg    = v => v==null?'transparent':v>=0.95&&v<=1.05?'rgba(77,107,61,0.10)':v<0.9||v>1.1?'rgba(156,58,46,0.10)':'rgba(184,115,51,0.10)';

        // Per-rep accuracy table
        const repRows = repsD.map(u => {
            const repWon = wonWithDate.filter(o=>(o.salesRep||o.assignedTo)===u.name);
            const qCells = quarters.map(qt => {
                const won = repWon.filter(o=>closeDayInRange(o, qt.from, qt.to));
                const actual   = won.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
                const forecast = userQuotaFor(u, `Q${qt.q}`, qt.fiscalYear);
                return forecast>0 ? actual/forecast : null;
            });
            const completedCells = qCells.slice(0,-1).filter(v=>v!=null);
            const avg = completedCells.length>0 ? completedCells.reduce((s,v)=>s+v,0)/completedCells.length : null;
            return { name:u.name, cells:qCells, avg };
        }).filter(r=>r.cells.some(v=>v!=null));

        return (
            <div style={{ fontFamily:T.sans, color:T.ink }}>
                {/* Header */}
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:14, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ flex:1 }}>
                        <div style={{ ...ebD(T.goldInk), display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>✦ Template · Pipeline &amp; Forecast</div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:6 }}>Forecast vs actual</div>
                        <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>Closed-won against quota, by quarter, with a per-rep roll-up. The "forecast" line is each quarter's quota.</div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center', flexShrink:0, marginLeft:24 }}>
                        {refusalHere && <SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/>}
                        <button onClick={()=>setActiveTemplate(null)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>← Back to library</button>
                        <button onClick={()=>handleSaveReport({ name:'Forecast vs actual', source:'Pipeline & Forecast', dims:[], metrics:[], chartType:'template', description:'Saved from the Forecast vs actual template', config:{ templateId:'t6' } })} disabled={saveState==='saving'} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans, opacity:saveState==='saving'?0.6:1 }}>{saveState==='saving'?'Saving…':saveState==='saved'?'✓ Saved':refusalHere?'Error — retry':'+ Save as my report'}</button>
                    </div>
                </div>

                {/* KPI strip */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginBottom:14 }}>
                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                        <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Avg accuracy (5Q)</div>
                        <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{avgAccuracy!=null?Math.round(avgAccuracy*100)+'%':'—'}</div>
                    </div>
                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                        <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Current quarter quota</div>
                        <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{currentQ.forecast>0 ? fmtShort(currentQ.forecast) : '—'}</div>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>{currentQ.forecast>0 ? `${currentQ.label} team quota` : `no quota set for ${currentQ.label}`}</div>
                    </div>
                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                        <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Booked so far</div>
                        <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{fmtShort(currentQ.actual)}</div>
                        {currentQ.forecast>0&&<div style={{ fontSize:11, color:T.ok, marginTop:5, fontFamily:T.sans }}>{Math.round(currentQ.actual/currentQ.forecast*100)}% of quota · {currentQ.wonCount} deals</div>}
                    </div>
                    <div style={{ background:'rgba(156,58,46,0.04)', border:'1px solid rgba(156,58,46,0.2)', borderRadius:T.r+1, padding:'14px 18px' }}>
                        <div style={{ ...ebD(T.danger), marginBottom:4 }}>At-risk gap</div>
                        <div style={{ fontSize:28, fontWeight:700, color:currentQ.forecast>0 ? T.danger : T.inkMuted, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{currentQ.forecast>0 ? fmtShort(Math.max(0,currentQ.forecast-currentQ.actual)) : '—'}</div>
                        <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>{currentQ.forecast>0 ? `to hit quota · ${currentQ.label}` : `no quota set for ${currentQ.label}`}</div>
                    </div>
                </div>

                {/* Bar chart — forecast vs actual by quarter */}
                <PanelD padding="20px 24px 18px" style={{ marginBottom:14 }}>
                    <SecHdrD
                        title="Forecast vs actual — by quarter"
                        subtitle="Side-by-side bars · dashed outline = in-progress quarter"
                        right={
                            <div style={{ display:'flex', alignItems:'center', gap:14, fontSize:11, color:T.inkMid, fontFamily:T.sans }}>
                                <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                    <span style={{ width:10, height:10, background:T.gold, borderRadius:2 }}/>Forecast
                                </span>
                                <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                    <span style={{ width:10, height:10, background:T.ok, borderRadius:2 }}/>Actual
                                </span>
                            </div>
                        }
                    />
                    <div style={{ display:'flex', alignItems:'flex-end', gap:20, height:200, paddingBottom:8, borderBottom:`1px solid ${T.border}`, position:'relative' }}>
                        {qData.map((q,i) => {
                            const fH = Math.max(4,(q.forecast/maxBarVal)*160);
                            const aH = Math.max(4,(q.actual/maxBarVal)*160);
                            const ac = q.accuracy;
                            const color = accColor(ac);
                            return (
                                <div key={i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:6, height:'100%', justifyContent:'flex-end' }}>
                                    <div style={{ display:'flex', gap:5, alignItems:'flex-end' }}>
                                        {/* Forecast bar */}
                                        <div style={{ width:22, height:fH, background:q.isCurrentQ?'transparent':T.gold, border:q.isCurrentQ?`2px dashed ${T.gold}`:'none', borderRadius:'2px 2px 0 0', boxSizing:'border-box' }}/>
                                        {/* Actual bar */}
                                        <div style={{ width:22, height:aH, background:q.isCurrentQ?'rgba(77,107,61,0.4)':T.ok, borderRadius:'2px 2px 0 0', position:'relative' }}>
                                            {q.isCurrentQ&&<div style={{ position:'absolute', top:-18, left:'50%', transform:'translateX(-50%)', fontSize:9, color:T.inkMuted, fontWeight:600, letterSpacing:0.3, textTransform:'uppercase', whiteSpace:'nowrap' }}>so far</div>}
                                        </div>
                                    </div>
                                    <div style={{ fontSize:11, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{q.label}</div>
                                    <div style={{ fontSize:11, fontWeight:700, color:q.isCurrentQ?T.inkMuted:color, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>
                                        {q.isCurrentQ?'—':ac!=null?Math.round(ac*100)+'%':'—'}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                    <div style={{ display:'flex', gap:20, paddingTop:10, fontSize:11, color:T.inkMid, flexWrap:'wrap', fontFamily:T.sans }}>
                        <span style={{ ...ebD(T.inkMuted), textTransform:'none', letterSpacing:0 }}>Accuracy target: 95–105%</span>
                        <span style={{ color:T.ok,     fontWeight:600 }}>● On target</span>
                        <span style={{ color:T.warn,   fontWeight:600 }}>● Within tolerance</span>
                        <span style={{ color:T.danger, fontWeight:600 }}>● Miss</span>
                    </div>
                </PanelD>

                {/* Per-rep accuracy table */}
                {repRows.length > 0 && (
                    <PanelD padding="16px 20px 8px">
                        <SecHdrD
                            title="Accuracy by rep"
                            subtitle="Per-quarter · lower = under-called, higher = over-called"
                            right={null}
                        />
                        {/* Column headers */}
                        <div style={{ display:'grid', gridTemplateColumns:`160px repeat(${quarters.length},1fr) 70px`, gap:8, alignItems:'center', padding:'0 0 8px', borderBottom:`1px solid ${T.border}` }}>
                            <div style={ebD(T.inkMuted)}>Rep</div>
                            {quarters.map(q=><div key={q.label} style={{ ...ebD(T.inkMuted), textAlign:'center' }}>{q.label}</div>)}
                            <div style={{ ...ebD(T.inkMuted), textAlign:'right' }}>Avg</div>
                        </div>
                        {repRows.map((r,ri) => (
                            <div key={ri} style={{ display:'grid', gridTemplateColumns:`160px repeat(${quarters.length},1fr) 70px`, gap:8, alignItems:'center', padding:'8px 0', borderBottom:ri<repRows.length-1?`1px solid ${T.border}`:'none' }}>
                                <div style={{ display:'flex', alignItems:'center', gap:8, minWidth:0 }}>
                                    <div style={{ width:20, height:20, borderRadius:'50%', background:'#9c6b4a', color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:8, fontWeight:700, flexShrink:0 }}>
                                        {(r.name||'').split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}
                                    </div>
                                    <span style={{ fontSize:13, color:T.ink, fontWeight:500, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontFamily:T.sans }}>{r.name}</span>
                                </div>
                                {r.cells.map((v,ci) => (
                                    <div key={ci} style={{ textAlign:'center', fontSize:12.5, fontWeight:600, color:accColor(v), fontFeatureSettings:'"tnum"', fontFamily:T.sans, padding:'4px 2px', background:accBg(v), borderRadius:2 }}>
                                        {v==null?'—':Math.round(v*100)+'%'}
                                    </div>
                                ))}
                                <div style={{ textAlign:'right', fontSize:14, fontWeight:700, color:accColor(r.avg), fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>
                                    {r.avg!=null?Math.round(r.avg*100)+'%':'—'}
                                </div>
                            </div>
                        ))}
                    </PanelD>
                )}
                {repRows.length === 0 && (
                    <PanelD padding="24px">
                        <div style={{ textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                            No per-rep data yet. Set quotas for reps in Sales Manager to see accuracy by rep.
                        </div>
                    </PanelD>
                )}
            </div>
        );
    }


    // ── Win / Loss Analysis template ──
    if (activeTemplate === 't2') {
        const serif = T.serif;
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const fmtShort = v => { const n=parseFloat(v)||0; if(n>=1e6) return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3) return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n); };
        const PanelD = ({ children, padding='18px 20px', style:s }) => (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding, ...s }}>{children}</div>
        );
        const SecHdrD = ({ title, subtitle, right }) => (
            <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:12 }}>
                <div style={{ flex:1 }}>
                    <div style={{ fontSize:15, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.2 }}>{title}</div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
                {right}
            </div>
        );
        const HBarD = ({ value, max, color, height=7 }) => {
            const pct = max>0 ? Math.min(100,Math.max(0,(value/max)*100)) : 0;
            return <div style={{ height, background:T.surface2, borderRadius:height/2, overflow:'hidden', flex:1 }}><div style={{ height:'100%', width:pct+'%', background:color, borderRadius:height/2 }}/></div>;
        };
        const stageColorMap = stagePalette(openStagesOf(settings));

        // ── Compute from real data
        const wonOppsD  = (reportsOpps||[]).filter(o=>o.stage==='Closed Won');
        const lostOppsD = (reportsOpps||[]).filter(o=>o.stage==='Closed Lost');
        const totalD    = wonOppsD.length + lostOppsD.length;
        const winRate   = totalD > 0 ? wonOppsD.length/totalD : 0;
        const wonVal    = wonOppsD.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
        const lostVal   = lostOppsD.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);

        // Avg cycle: forecastedCloseDate - createdDate in days
        const cycleD = (opps) => {
            const samples = opps.map(cycleDaysOf).filter(v=>v!=null);
            if (!samples.length) return null;
            return medianOf(samples);
        };
        const avgCycleWon  = cycleD(wonOppsD);
        const avgCycleLost = cycleD(lostOppsD);

        // Loss reasons grouped + counted
        const lossReasonMap = {};
        lostOppsD.forEach(o => {
            const r = lossBucketOf(o, 'Other');
            lossReasonMap[r] = (lossReasonMap[r]||0)+1;
        });
        // Each bar scaled to the largest of every reason, never of the six drawn (state §0.353).
        const lossReasonsAll = Object.entries(lossReasonMap)
            .map(([reason,count])=>({ reason, count, pct:lostOppsD.length>0?count/lostOppsD.length:0 }))
            .sort((a,b)=>b.count-a.count);
        const lossReasons = lossReasonsAll.slice(0, LOSS_REASONS_SHOWN);
        const maxLossCount = Math.max(...lossReasonsAll.map(r=>r.count),1);
        const lossBarColors = [T.danger, T.warn, T.inkMid, T.inkMuted, T.inkMuted, T.inkMuted];

        // Losses by stage exited: the stage the deal LEFT, from the closing
        // history entry's prevStage. Ordered by the org's funnel; a stage not in
        // it still shows (the old hardcoded list had no "Evaluation (Demo)").
        const lostByStageRows = lostByStageRowsOf(lostOppsD, openStagesOf(settings));
        const maxLostStage = Math.max(...lostByStageRows.map(r=>r.count),1);

        // Competitor table: lostCategory field or parse "Lost to X" from lostReason
        const compMap = {};
        lostOppsD.forEach(o => {
            const comp = o.competitor || (o.lostReason&&o.lostReason.toLowerCase().includes('lost to')?o.lostReason.replace(/lost to /i,'').trim():null);
            if (comp && comp.length < 40) compMap[comp] = (compMap[comp]||{losses:0,wins:0});
            if (comp) compMap[comp].losses++;
        });
        wonOppsD.forEach(o => {
            const comp = o.competitor;
            if (comp) { compMap[comp] = compMap[comp]||{losses:0,wins:0}; compMap[comp].wins++; }
        });
        const competitors = Object.entries(compMap)
            .map(([name,d])=>({ name, wins:d.wins, losses:d.losses, rate:d.wins+d.losses>0?d.wins/(d.wins+d.losses):0 }))
            .sort((a,b)=>(b.wins+b.losses)-(a.wins+a.losses)).slice(0,5);

        // Biggest leak insight
        const biggestLeak = lossReasons[0];
        const worstStage = lostByStageRows.reduce((a, r) => (!a || r.count > a.count ? r : a), null);   // the stage most losses left, by the org's own names (state §0.299)

        return (
            <div style={{ fontFamily:T.sans, color:T.ink }}>
                {/* Header */}
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:14, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ flex:1 }}>
                        <div style={{ ...ebD(T.goldInk), display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>✦ Template · Performance</div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:6 }}>Win / loss analysis</div>
                        <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>Closed deals with reason breakdown, competitor comparison, and cycle length — who we beat, who beat us, and why.</div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center', flexShrink:0, marginLeft:24 }}>
                        {refusalHere && <SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/>}
                        <button onClick={()=>setActiveTemplate(null)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>← Back to library</button>
                        <button onClick={()=>handleSaveReport({ name:'Win / loss analysis', source:'Performance', dims:[], metrics:[], chartType:'template', description:'Saved from the Win / loss analysis template', config:{ templateId:'t2' } })} disabled={saveState==='saving'} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans, opacity:saveState==='saving'?0.6:1 }}>{saveState==='saving'?'Saving…':saveState==='saved'?'✓ Saved':refusalHere?'Error — retry':'+ Save as my report'}</button>
                    </div>
                </div>

                {/* KPI strip — 5 cards */}
                <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10, marginBottom:14 }}>
                    {[
                        { label:'WIN RATE',    value:Math.round(winRate*100)+'%',       sub:`${wonOppsD.length} won of ${wonOppsD.length+lostOppsD.length} closed`, subColor:T.inkMuted },
                        { label:'DEALS WON',   value:wonOppsD.length,                   sub:fmtShort(wonVal)+' total value', subColor:T.ok },
                        { label:'DEALS LOST',  value:lostOppsD.length,                  sub:fmtShort(lostVal)+' total value', subColor:T.inkMuted },
                        { label:'CYCLE · WON',  value:avgCycleWon!=null?avgCycleWon+'d':'—', sub:'median days to close', subColor:T.inkMuted },
                        { label:'CYCLE · LOST', value:avgCycleLost!=null?avgCycleLost+'d':'—', sub:'median days to lose', subColor:T.inkMuted },
                    ].map(k=>(
                        <div key={k.label} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                            <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>{k.label}</div>
                            <div style={{ fontSize:24, fontWeight:700, color:T.ink, letterSpacing:-0.4, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{k.value}</div>
                            <div style={{ fontSize:11, color:k.subColor, marginTop:5, fontFamily:T.sans }}>{k.sub}</div>
                        </div>
                    ))}
                </div>

                {/* Two-column body */}
                <div style={{ display:'grid', gridTemplateColumns:'1.3fr 1fr', gap:14 }}>
                    {/* Left — why we lost */}
                    <PanelD padding="18px 20px 18px">
                        <SecHdrD title="Why we lost" subtitle={`${lostOppsD.length} closed-lost deals · ${fmtShort(lostVal)} total`}/>
                        {lossReasons.length === 0 ? (
                            <div style={{ padding:'16px 0', fontSize:12.5, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No loss reasons recorded. Set a lost reason when marking deals as Closed Lost to see breakdown here.</div>
                        ) : lossReasons.map((r,i)=>(
                            <div key={i} style={{ display:'grid', gridTemplateColumns:'180px 1fr 44px 56px', gap:12, alignItems:'center', padding:'11px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                    <span style={{ width:3, height:18, background:lossBarColors[i]||T.inkMuted, borderRadius:1.5, flexShrink:0 }}/>
                                    <span style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{r.reason}</span>
                                </div>
                                <HBarD value={r.count} max={maxLossCount} color={lossBarColors[i]||T.inkMuted}/>
                                <div style={{ textAlign:'right', fontSize:12, color:T.inkMuted, fontFeatureSettings:'"tnum"', fontWeight:600 }}>{r.count}</div>
                                <div style={{ textAlign:'right', fontSize:13, fontWeight:700, color:T.ink, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{Math.round(r.pct*100)}%</div>
                            </div>
                        ))}
                        <CutNote shown={lossReasons.length} all={lossReasonsAll.length} words="most common reasons"/>
                        {biggestLeak && (
                            <div style={{ marginTop:14, padding:'11px 12px', background:T.surface2, borderRadius:T.r, fontSize:12, color:T.inkMid, lineHeight:1.55, fontFamily:T.sans }}>
                                <strong style={{ color:T.ink }}>Biggest leak:</strong> {Math.round(biggestLeak.pct*100)}% of losses ({biggestLeak.reason.toLowerCase()}).
                                {worstStage&&<> Pair that with <strong style={{ color:T.ink }}>{worstStage.count} loss{worstStage.count === 1 ? '' : 'es'} at {worstStage.stage} stage</strong> to isolate where the drop happens.</>}
                            </div>
                        )}
                    </PanelD>

                    {/* Right — head-to-head + by stage */}
                    <PanelD padding="18px 20px 18px">
                        <SecHdrD title="Head-to-head" subtitle="Win rate vs named competitors"/>
                        {competitors.length === 0 ? (
                            <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans, marginBottom:16 }}>No competitor data. Add a competitor field to opportunities to track head-to-head win rates.</div>
                        ) : (
                            <>
                                {/* Column headers */}
                                <div style={{ display:'grid', gridTemplateColumns:'100px 1fr 44px 44px 50px', gap:10, padding:'0 0 8px', borderBottom:`1px solid ${T.border}` }}>
                                    {['Competitor','Win rate','Won','Lost','Rate'].map((h,i)=>(
                                        <div key={h} style={{ ...ebD(T.inkMuted), textAlign:i>1?'right':'left' }}>{h}</div>
                                    ))}
                                </div>
                                {competitors.map((c,i)=>(
                                    <div key={i} style={{ display:'grid', gridTemplateColumns:'100px 1fr 44px 44px 50px', gap:10, alignItems:'center', padding:'10px 0', borderBottom:i<competitors.length-1?`1px solid ${T.border}`:'none' }}>
                                        <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{c.name}</div>
                                        <div style={{ height:14, background:T.surface2, borderRadius:2, overflow:'hidden', display:'flex' }}>
                                            <div style={{ width:`${c.wins+c.losses>0?(c.wins/(c.wins+c.losses))*100:0}%`, background:T.ok }}/>
                                            <div style={{ flex:1, background:T.danger, opacity:0.8 }}/>
                                        </div>
                                        <div style={{ textAlign:'right', fontSize:12, color:T.ok, fontFeatureSettings:'"tnum"', fontWeight:600 }}>{c.wins}</div>
                                        <div style={{ textAlign:'right', fontSize:12, color:T.danger, fontFeatureSettings:'"tnum"', fontWeight:600 }}>{c.losses}</div>
                                        <div style={{ textAlign:'right', fontSize:13, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans,
                                            color:c.rate>=0.5?T.ok:c.rate>=0.4?T.warn:T.danger }}>{Math.round(c.rate*100)}%</div>
                                    </div>
                                ))}
                            </>
                        )}

                        {/* Losses by stage exited */}
                        <div style={{ marginTop:16 }}>
                            <div style={{ ...ebD(T.inkMuted), marginBottom:10 }}>Losses by stage exited</div>
                            {lostByStageRows.length === 0 ? (
                                <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No stage history data on lost deals.</div>
                            ) : lostByStageRows.map((s,i)=>(
                                <div key={i} style={{ display:'grid', gridTemplateColumns:'120px 1fr 28px', gap:10, alignItems:'center', marginBottom:6 }}>
                                    <span style={{ fontSize:11.5, color:T.inkMid, fontFamily:T.sans }}>{s.stage}</span>
                                    <HBarD value={s.count} max={maxLostStage} color={stageColorMap[s.stage]||T.inkMuted} height={6}/>
                                    <span style={{ textAlign:'right', fontSize:12, color:T.ink, fontFeatureSettings:'"tnum"', fontWeight:600, fontFamily:T.sans }}>{s.count}</span>
                                </div>
                            ))}
                        </div>
                    </PanelD>
                </div>
            </div>
        );
    }

    // ── Rep Scorecard template ──
    if (activeTemplate === 't3') {
        const serif = T.serif;
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const fmtShort = v => { const n=parseFloat(v)||0; if(n>=1e6) return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3) return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n); };
        const PanelD = ({ children, padding='18px 20px', style:s }) => (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding, ...s }}>{children}</div>
        );
        const SecHdrD = ({ title, subtitle, right }) => (
            <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:12 }}>
                <div style={{ flex:1 }}>
                    <div style={{ fontSize:15, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.2 }}>{title}</div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
                {right}
            </div>
        );

        // ── Rep selector state (declared at component top level)
        const repsListSC = visibleReps((settings.users||[]).filter(u=>u.name&&u.userType!=='Admin'&&u.userType!=='Manager').map(u=>u.name), scopedRepNames);
        // Fall back to currentUser if repsListSC is empty
        const repNameSC = repsListSC.includes(selectedRepSC) ? selectedRepSC : (repsListSC[0]||currentUser||'');
        const repUserSC = quotaUsersS.find(u=>u.name===repNameSC);
        const fiscalStartSC = fiscalStartOf(settings.fiscalYearStart);
        const fyNowSC = currentFiscalYear(fiscalStartSC);
        const fyRangeSC = fiscalRange(fyNowSC, 'FY', fiscalStartSC);

        // ── Rep data
        const repOpps = (reportsOpps||[]).filter(o=>(o.salesRep||o.assignedTo)===repNameSC);
        const repWon  = repOpps.filter(o=>o.stage==='Closed Won');
        const repLost = repOpps.filter(o=>o.stage==='Closed Lost');
        const repOpen = repOpps.filter(o=>o.stage!=='Closed Won'&&o.stage!=='Closed Lost');
        const repActs = (activities||[]).filter(a=>a.author===repNameSC||a.assignedTo===repNameSC);

        // Quota
        // This fiscal year's plan against this fiscal year's wins (state §0.203); every win
        // ever (repClosed) stays for the average deal size.
        const repQuota = userQuotaFor(repUserSC, 'FY', fyNowSC);
        const repClosed = repWon.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
        const repClosedFY = repWon.filter(o=>closeDayInRange(o, fyRangeSC.from, fyRangeSC.to)).reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
        const attainPct = repQuota>0 ? repClosedFY/repQuota : 0;
        const attainColor = attainPct>=1?T.ok:attainPct>=0.8?T.ink:T.warn;

        // Team metrics for comparison
        const allRepsData = (settings.users||[]).filter(u=>u.name&&u.userType!=='Admin'&&u.userType!=='Manager'&&(!scopedRepNames||scopedRepNames.includes(u.name))).map(u=>{
            const rw = (reportsOpps||[]).filter(o=>(o.salesRep||o.assignedTo)===u.name&&o.stage==='Closed Won');
            const rl = (reportsOpps||[]).filter(o=>(o.salesRep||o.assignedTo)===u.name&&o.stage==='Closed Lost');
            const total = rw.length+rl.length;
            const wr = total>0?rw.length/total:null;
            const avgD = rw.length>0?rw.reduce((s,o)=>s+(parseFloat(o.arr)||0),0)/rw.length:null;
            const cycles = rw.map(cycleDaysOf).filter(v=>v!=null);
            const cyc = cycles.length>0?cycles.sort((a,b)=>a-b)[Math.floor(cycles.length/2)]:null;
            const acts = (activities||[]).filter(a=>a.author===u.name||a.assignedTo===u.name);
            const actRatio = repOpen.length>0?(acts.length/Math.max(repOpen.length,1)):null;
            return { wr, avgD, cyc, actRatio };
        });
        const teamAvg = f => { const vals=allRepsData.map(f).filter(v=>v!=null); return vals.length>0?vals.reduce((s,v)=>s+v,0)/vals.length:null; };
        const teamWR  = teamAvg(d=>d.wr);
        const teamAvgD = teamAvg(d=>d.avgD);
        const teamCyc  = teamAvg(d=>d.cyc);

        // Rep-specific metrics
        const repWR   = repWon.length+repLost.length>0 ? repWon.length/(repWon.length+repLost.length) : null;
        const repAvgD = repWon.length>0 ? repClosed/repWon.length : null;
        const repCycles = repWon.map(cycleDaysOf).filter(v=>v!=null);
        const repCyc  = repCycles.length>0?repCycles.sort((a,b)=>a-b)[Math.floor(repCycles.length/2)]:null;
        const repActRatio = repOpen.length>0?(repActs.length/Math.max(repOpen.length,1)).toFixed(2):null;
        const teamActRatio= teamAvg(d=>d.actRatio);

        const diffPct = (v,t,inv) => { if(v==null||t==null||t===0) return null; const p=((v-t)/t)*100; const good=inv?p<0:p>0; return { p, color:Math.abs(p)<5?T.inkMuted:good?T.ok:T.danger }; };

        // Activity mix
        const actTypeMap = {};
        repActs.forEach(a=>{ const t=a.type||'Other'; actTypeMap[t]=(actTypeMap[t]||0)+1; });
        const actTotal = Object.values(actTypeMap).reduce((s,v)=>s+v,0)||1;
        const actTypes = Object.entries(actTypeMap).sort((a,b)=>b[1]-a[1]);
        const actColors = { 'Call':T.info,'Email':T.gold,'Meeting':T.ok,'Demo':T.warn,'Note':T.inkMuted,'Other':T.inkMuted };

        // Attainment history — last 6 quarters (fiscalStartSC, above)
        // The last six fiscal quarters (current last) from quarters.js, won deals
        // by their close day, and the rep's quota for THAT quarter (a quarterly
        // plan's own figure; the loop this replaces flattened it to annual/4 and
        // labelled the bars Q1..Q4 with no year).
        const qtrsH = lastQuarters(fiscalStartSC, { count: 6 }).map(qt => {
            const wonInQ = repWon.filter(o => closeDayInRange(o, qt.from, qt.to));
            const actualV = wonInQ.reduce((s,o)=>s+(parseFloat(o.arr)||0),0);
            const qQuota = userQuotaFor(repUserSC, `Q${qt.q}`, qt.fiscalYear);
            return { label: qt.label, acc: qQuota>0?actualV/qQuota:null, actual: actualV, isCurrentQ: qt.isCurrent };
        });
        const completedH=qtrsH.filter(q=>!q.isCurrentQ&&q.acc!=null);
        const avgAttain=completedH.length>0?completedH.reduce((s,q)=>s+q.acc,0)/completedH.length:null;

        // Recent wins/losses (30 days)
        const cutoff30=new Date(); cutoff30.setDate(cutoff30.getDate()-30);
        const iso30=isoLocal(cutoff30);
        const recentWins  = repWon.filter(o=>closeDayInRange(o, iso30, todayLocal())).sort((a,b)=>closeDayOf(b).localeCompare(closeDayOf(a))).slice(0,4);
        const recentLosses= repLost.filter(o=>closeDayInRange(o, iso30, todayLocal())).sort((a,b)=>closeDayOf(b).localeCompare(closeDayOf(a))).slice(0,3);

        const fmtDate = s => s ? new Date(s+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}) : '';
        const attainBarColor = a => a==null?T.inkMuted:a>=1?T.ok:a>=0.8?T.ink:T.warn;

        // Avatar bg
        const avBg = name => { const p=['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a']; let h=0; for(const c of(name||'')) h=(h*31+c.charCodeAt(0))|0; return p[Math.abs(h)%p.length]; };

        return (
            <div style={{ fontFamily:T.sans, color:T.ink }}>
                {/* Header */}
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:14, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ flex:1 }}>
                        <div style={{ ...ebD(T.goldInk), display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>✦ Template · Performance</div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:6 }}>Rep scorecard</div>
                        <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>Single-rep view of all the fundamentals — attainment, win rate, cycle, activity, recent deals.</div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center', flexShrink:0, marginLeft:24 }}>
                        {refusalHere && <SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/>}
                        <button onClick={()=>setActiveTemplate(null)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>← Back to library</button>
                        <button onClick={()=>handleSaveReport({ name:'Rep scorecard', source:'Performance', dims:[], metrics:[], chartType:'template', description:'Saved from the Rep scorecard template', config:{ templateId:'t3' } })} disabled={saveState==='saving'} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans, opacity:saveState==='saving'?0.6:1 }}>{saveState==='saving'?'Saving…':saveState==='saved'?'✓ Saved':refusalHere?'Error — retry':'+ Save as my report'}</button>
                    </div>
                </div>

                {/* Rep selector */}
                <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14 }}>
                    <div style={{ ...ebD(T.inkMuted) }}>Rep</div>
                    <select value={repNameSC} onChange={e=>setSelectedRepSC(e.target.value)}
                        style={{ padding:'5px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, background:T.surface, color:T.ink, fontSize:12.5, fontFamily:T.sans, cursor:'pointer', outline:'none' }}>
                        {repsListSC.map(n=><option key={n} value={n}>{n}</option>)}
                    </select>
                </div>

                {/* Hero panel — quota ring + metrics */}
                <PanelD padding="20px 24px 22px" style={{ marginBottom:14 }}>
                    <div style={{ display:'grid', gridTemplateColumns:'260px 1fr', gap:28, alignItems:'center' }}>
                        {/* Identity + ring */}
                        <div style={{ display:'flex', alignItems:'center', gap:18 }}>
                            {/* Quota ring */}
                            <div style={{ position:'relative', width:80, height:80, flexShrink:0 }}>
                                <svg width="80" height="80">
                                    <circle cx="40" cy="40" r="34" stroke={T.border} strokeWidth="7" fill="none"/>
                                    <circle cx="40" cy="40" r="34" stroke={attainColor} strokeWidth="7" fill="none"
                                        strokeDasharray={2*Math.PI*34} strokeDashoffset={2*Math.PI*34*(1-Math.min(1,attainPct))}
                                        strokeLinecap="round" transform="rotate(-90 40 40)"/>
                                </svg>
                                <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column' }}>
                                    <div style={{ fontSize:16, fontWeight:700, color:repQuota>0?attainColor:T.inkMuted, lineHeight:1, fontFeatureSettings:'"tnum"' }}>{repQuota>0 ? Math.round(attainPct*100)+'%' : '—'}</div>
                                    <div style={{ fontSize:8, color:T.inkMuted, letterSpacing:0.4, textTransform:'uppercase', fontWeight:600 }}>{repQuota>0 ? 'Quota' : 'No quota'}</div>
                                </div>
                            </div>
                            {/* Name + role */}
                            <div>
                                <div style={{ width:32, height:32, borderRadius:'50%', background:avBg(repNameSC), color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:11, fontWeight:700, marginBottom:6 }}>
                                    {repNameSC.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase()}
                                </div>
                                <div style={{ fontSize:16, fontWeight:700, color:T.ink, letterSpacing:-0.1, fontFamily:T.sans }}>{repNameSC}</div>
                                {repUserSC?.title && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>{repUserSC.title}</div>}
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:1, fontFamily:T.sans }}>{repWon.length} won · {repLost.length} lost · {repOpen.length} open</div>
                            </div>
                        </div>
                        {/* 4 metrics with team diff */}
                        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:20 }}>
                            {[
                                { label:'Win rate',      v:repWR!=null?Math.round(repWR*100)+'%':'—',     d:diffPct(repWR,teamWR),        note:teamWR!=null?`team ${Math.round(teamWR*100)}%`:null },
                                { label:'Avg deal',      v:repAvgD!=null?fmtShort(repAvgD):'—',           d:diffPct(repAvgD,teamAvgD),    note:teamAvgD!=null?`team ${fmtShort(teamAvgD)}`:null },
                                { label:'Cycle',         v:repCyc!=null?repCyc+'d':'—',                  d:diffPct(repCyc,teamCyc,true), note:teamCyc!=null?`team ${Math.round(teamCyc)}d`:null },
                                { label:'Activity ratio',v:repActRatio!=null?repActRatio+'×':'—',         d:diffPct(parseFloat(repActRatio),teamActRatio), note:teamActRatio!=null?`team ${teamActRatio.toFixed(2)}×`:null },
                            ].map((m,i)=>(
                                <div key={i}>
                                    <div style={{ ...ebD(T.inkMuted) }}>{m.label}</div>
                                    <div style={{ fontSize:22, fontWeight:700, color:T.ink, marginTop:4, letterSpacing:-0.4, fontFeatureSettings:'"tnum"', lineHeight:1.1, fontFamily:T.sans }}>{m.v}</div>
                                    {m.d && <div style={{ fontSize:11, color:m.d.color, fontWeight:600, marginTop:3, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>
                                        {m.d.p>0?'+':''}{m.d.p.toFixed(0)}%{m.note&&<span style={{ color:T.inkMuted, fontWeight:500 }}> · {m.note}</span>}
                                    </div>}
                                </div>
                            ))}
                        </div>
                    </div>
                </PanelD>

                {/* Row 2 — attainment history + activity mix */}
                <div style={{ display:'grid', gridTemplateColumns:'1.4fr 1fr', gap:14, marginBottom:14 }}>
                    <PanelD padding="18px 20px 18px">
                        <SecHdrD title="Attainment history" subtitle="Last 6 quarters"
                            right={avgAttain!=null?<span style={{ fontSize:12, color:T.inkMid, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>Avg {Math.round(avgAttain*100)}%</span>:null}
                        />
                        <div style={{ display:'flex', alignItems:'flex-end', gap:10, height:120, padding:'6px 0' }}>
                            {qtrsH.map((q,i)=>{
                                const pct = q.acc!=null ? Math.min(1.2,q.acc) : 0;
                                const barH = (pct/1.2)*88;
                                const c = attainBarColor(q.acc);
                                return (
                                    <div key={i} style={{ flex:1, display:'flex', flexDirection:'column', alignItems:'center', gap:5 }}>
                                        <div style={{ fontSize:11, fontWeight:700, color:c, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>
                                            {q.acc!=null?Math.round(q.acc*100)+'%':q.isCurrentQ?'…':'—'}
                                        </div>
                                        <div style={{ width:'100%', height:88, background:T.surface2, borderRadius:2, position:'relative', overflow:'hidden' }}>
                                            <div style={{ position:'absolute', left:0, right:0, bottom:`${(1/1.2)*100}%`, borderTop:`1px dashed ${T.borderStrong}` }}/>
                                            <div style={{ position:'absolute', bottom:0, left:0, right:0, height:Math.max(2,barH), background:q.isCurrentQ?'rgba(77,107,61,0.4)':c }}/>
                                        </div>
                                        <div style={{ fontSize:10, color:T.inkMuted, letterSpacing:0.3, textTransform:'uppercase', fontWeight:600, fontFamily:T.sans }}>{q.label}</div>
                                    </div>
                                );
                            })}
                        </div>
                    </PanelD>

                    <PanelD padding="18px 20px 18px">
                        <SecHdrD title="Activity mix" subtitle="Where the hours went this quarter"/>
                        {actTypes.length === 0 ? (
                            <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No activities logged for this rep yet.</div>
                        ) : (
                            <>
                                {/* Stacked bar */}
                                <div style={{ height:14, display:'flex', borderRadius:2, overflow:'hidden', border:`1px solid ${T.border}`, marginBottom:12 }}>
                                    {actTypes.map(([type,count])=>(
                                        <div key={type} style={{ width:`${(count/actTotal)*100}%`, background:actColors[type]||T.inkMuted }}/>
                                    ))}
                                </div>
                                {actTypes.map(([type,count],i)=>(
                                    <div key={i} style={{ display:'grid', gridTemplateColumns:'16px 1fr 40px 40px', gap:8, alignItems:'center', padding:'6px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                        <span style={{ width:10, height:10, background:actColors[type]||T.inkMuted, borderRadius:2, display:'block' }}/>
                                        <span style={{ fontSize:12, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{type}</span>
                                        <span style={{ textAlign:'right', fontSize:11.5, color:T.inkMuted, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{count}</span>
                                        <span style={{ textAlign:'right', fontSize:12, color:T.ink, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{Math.round((count/actTotal)*100)}%</span>
                                    </div>
                                ))}
                            </>
                        )}
                    </PanelD>
                </div>

                {/* Row 3 — recent wins + losses */}
                <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                    <PanelD padding="16px 20px 14px">
                        <SecHdrD title="Recent wins" subtitle="Last 30 days"/>
                        {recentWins.length===0
                            ? <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No wins in the last 30 days.</div>
                            : recentWins.map((o,i)=>(
                                <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr auto auto', gap:12, alignItems:'center', padding:'9px 0', borderTop:i>0?`1px solid ${T.border}`:'none' }}>
                                    <span style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{o.opportunityName||o.account}</span>
                                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{fmtDate(closeDayOf(o))}</span>
                                    <span style={{ fontSize:13, color:T.ok, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{fmtShort(o.arr)}</span>
                                </div>
                            ))
                        }
                    </PanelD>
                    <PanelD padding="16px 20px 14px">
                        <SecHdrD title="Recent losses" subtitle="Last 30 days"/>
                        {recentLosses.length===0
                            ? <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No losses in the last 30 days.</div>
                            : recentLosses.map((o,i)=>(
                                <div key={i} style={{ display:'grid', gridTemplateColumns:'1fr auto auto', gap:12, alignItems:'center', padding:'9px 0', borderTop:i>0?`1px solid ${T.border}`:'none' }}>
                                    <div>
                                        <div style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{o.opportunityName||o.account}</div>
                                        {lossBucketOf(o,'')&&<div style={{ fontSize:11, color:T.inkMuted, marginTop:2, fontStyle:'italic', fontFamily:T.sans }}>{lossBucketOf(o,'')}</div>}
                                    </div>
                                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{fmtDate(closeDayOf(o))}</span>
                                    <span style={{ fontSize:13, color:T.danger, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>−{fmtShort(o.arr)}</span>
                                </div>
                            ))
                        }
                    </PanelD>
                </div>
            </div>
        );
    }


    // ── Territory Coverage template ──
    if (activeTemplate === 't4') {
        const serif = T.serif;
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const fmtShort = v => { const n=parseFloat(v)||0; if(n>=1e6) return '$'+(n/1e6).toFixed(1)+'M'; if(n>=1e3) return '$'+Math.round(n/1e3)+'K'; return '$'+Math.round(n); };
        const PanelD = ({ children, padding='18px 20px', style:s }) => (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding, ...s }}>{children}</div>
        );
        const SecHdrD = ({ title, subtitle, right }) => (
            <div style={{ display:'flex', alignItems:'flex-end', gap:14, marginBottom:12 }}>
                <div style={{ flex:1 }}>
                    <div style={{ fontSize:15, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.2 }}>{title}</div>
                    {subtitle && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{subtitle}</div>}
                </div>
                {right}
            </div>
        );
        const HBarD = ({ value, max, color=T.gold, height=5 }) => {
            const pct = max>0 ? Math.min(100,(value/max)*100) : 0;
            return <div style={{ height, background:T.surface2, borderRadius:height/2, overflow:'hidden', flex:1 }}><div style={{ height:'100%', width:pct+'%', background:color }}/></div>;
        };

        // ── Build territory → rep map from settings.users
        const terrMap = {}; // territory → [repName]
        (settings.users||[]).forEach(u => {
            if (u.territory && u.name) {
                terrMap[u.territory] = terrMap[u.territory]||[];
                terrMap[u.territory].push(u.name);
            }
        });
        const territories = Object.keys(terrMap).sort();

        // ── Rep → territory lookup
        const repToTerr = {};
        Object.entries(terrMap).forEach(([terr,reps]) => reps.forEach(r => repToTerr[r]=terr));

        // ── Open opps
        const openOppsT = (reportsOpps||[]).filter(o=>o.stage!=='Closed Won'&&o.stage!=='Closed Lost');

        // Assign each opp to a territory via its salesRep
        const oppWithTerr = openOppsT.map(o => ({
            ...o,
            territory: o.territory || repToTerr[o.salesRep||o.assignedTo] || null,
            arr: parseFloat(o.arr)||0,
        })).filter(o => o.territory);

        // Deal-size tiers
        const TIERS = [
            { label:'< $25K',    min:0,      max:25000  },
            { label:'$25–75K',   min:25000,  max:75000  },
            { label:'$75–150K',  min:75000,  max:150000 },
            { label:'$150K+',    min:150000, max:Infinity },
        ];
        const getTier = arr => TIERS.findIndex(t => arr >= t.min && arr < t.max);

        // Build grid: territory × tier → count
        const grid = {}; // { [territory]: [count, count, count, count] }
        const pipelineByTerr = {}; // { [territory]: totalArr }
        territories.forEach(t => { grid[t]=[0,0,0,0]; pipelineByTerr[t]=0; });
        oppWithTerr.forEach(o => {
            const ti = getTier(o.arr);
            if (ti>=0 && grid[o.territory]) {
                grid[o.territory][ti]++;
                pipelineByTerr[o.territory] = (pipelineByTerr[o.territory]||0) + o.arr;
            }
        });

        const maxCell = Math.max(...territories.flatMap(t=>grid[t]),1);
        const heatColor = v => {
            const pct = v/maxCell;
            if (pct>0.75) return '#3a5530';
            if (pct>0.5)  return '#4d6b3d';
            if (pct>0.3)  return '#7a8a5a';
            if (pct>0.15) return '#c8b99a';
            if (pct>0.05) return '#e6ddc0';
            return T.surface2;
        };
        const cellTextColor = v => v/maxCell > 0.4 ? '#fbf8f3' : T.ink;

        // ── KPIs
        const totalOpenOpps = openOppsT.length;
        const coveredTerrs  = territories.filter(t=>(grid[t]||[]).reduce((s,v)=>s+v,0)>0).length;
        const avgPerTerr    = territories.length>0 ? Math.round(totalOpenOpps/territories.length) : 0;
        const oppsByTerr    = territories.map(t=>({ t, n:(grid[t]||[]).reduce((s,v)=>s+v,0) })).sort((a,b)=>a.n-b.n);
        const gapTerritory  = oppsByTerr[0];

        // ── Industry mix from open opps via account lookup
        const industryMap = {};
        // The deal's own vertical, else its account's. The old lookup read a
        // settings key no writer set, so every deal was "Other". Its account by its link — one merged
        // into another as the account it was merged into — and, for a deal with no link, the later
        // live account of its name (state §0.210; pickLink.js accountOfDeal).
        openOppsT.forEach(o => {
            const ind = o.vertical || accountOfDeal(o, accounts)?.verticalMarket || 'Other';
            industryMap[ind] = (industryMap[ind]||0)+1;
        });
        // Each bar scaled to the largest of every industry, never of the seven drawn (state §0.353).
        const industryRowsAll = Object.entries(industryMap)
            .map(([industry,opps])=>({ industry, opps, pct:totalOpenOpps>0?opps/totalOpenOpps:0 }))
            .sort((a,b)=>b.opps-a.opps);
        const industryRows = industryRowsAll.slice(0, INDUSTRIES_SHOWN);
        const maxIndustry = Math.max(...industryRowsAll.map(r=>r.opps),1);

        // ── Auto coverage gaps
        const gaps = [];
        if (gapTerritory && gapTerritory.n < avgPerTerr * 0.6) {
            gaps.push({ territory:gapTerritory.t, issue:`Only ${gapTerritory.n} open opp${gapTerritory.n!==1?'s':''} — lowest coverage across all territories.` });
        }
        territories.forEach(t => {
            const largeDealCount = (grid[t]||[])[3]; // $150K+ tier
            const totalT = (grid[t]||[]).reduce((s,v)=>s+v,0);
            if (totalT>5 && largeDealCount===0) {
                gaps.push({ territory:t, issue:`${totalT} open deals but no $150K+ opportunities — consider moving upmarket.` });
            }
        });
        const avgPipeline = territories.length>0 ? Object.values(pipelineByTerr).reduce((s,v)=>s+v,0)/territories.length : 0;
        territories.forEach(t => {
            if (pipelineByTerr[t]>0 && pipelineByTerr[t] < avgPipeline*0.4 && !gaps.find(g=>g.territory===t)) {
                gaps.push({ territory:t, issue:`Pipeline (${fmtShort(pipelineByTerr[t])}) is well below team average — prioritize prospecting here.` });
            }
        });

        // No territory data state
        const noTerritories = territories.length === 0;

        return (
            <div style={{ fontFamily:T.sans, color:T.ink }}>
                {/* Header */}
                <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:14, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ flex:1 }}>
                        <div style={{ ...ebD(T.goldInk), display:'flex', alignItems:'center', gap:6, marginBottom:6 }}>✦ Template · Activity</div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:6 }}>Territory coverage</div>
                        <div style={{ fontSize:13, color:T.inkMid, fontFamily:T.sans }}>Activity density by territory, industry, and deal-size tier — find the under-covered pockets before they show up as a missed quarter.</div>
                    </div>
                    <div style={{ display:'flex', gap:8, alignItems:'center', flexShrink:0, marginLeft:24 }}>
                        {refusalHere && <SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/>}
                        <button onClick={()=>setActiveTemplate(null)} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 12px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>← Back to library</button>
                        <button onClick={()=>handleSaveReport({ name:'Territory coverage', source:'Activity', dims:[], metrics:[], chartType:'template', description:'Saved from the Territory coverage template', config:{ templateId:'t4' } })} disabled={saveState==='saving'} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans, opacity:saveState==='saving'?0.6:1 }}>{saveState==='saving'?'Saving…':saveState==='saved'?'✓ Saved':refusalHere?'Error — retry':'+ Save as my report'}</button>
                    </div>
                </div>

                {noTerritories ? (
                    <PanelD padding="3rem">
                        <div style={{ textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                            No territories configured. Assign territories to reps in Settings → People &amp; Teams → Territories, then this report will populate automatically.
                        </div>
                    </PanelD>
                ) : (
                    <>
                        {/* KPI strip */}
                        <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12, marginBottom:14 }}>
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                                <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Territories covered</div>
                                <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{coveredTerrs} / {territories.length}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>with open pipeline</div>
                            </div>
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                                <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Open opportunities</div>
                                <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{oppWithTerr.length}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>across {territories.length} territories</div>
                            </div>
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                                <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Avg per territory</div>
                                <div style={{ fontSize:28, fontWeight:700, color:T.ink, letterSpacing:-0.5, lineHeight:1, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{avgPerTerr}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>open opps per territory</div>
                            </div>
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 18px' }}>
                                <div style={{ ...ebD(T.inkMuted), marginBottom:4 }}>Coverage gap</div>
                                <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.3, lineHeight:1.1, fontFamily:T.sans }}>{gapTerritory?.t||'—'}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, marginTop:5, fontFamily:T.sans }}>{gapTerritory?gapTerritory.n+' opps · lowest':'all territories covered'}</div>
                            </div>
                        </div>

                        {/* Two-column body */}
                        <div style={{ display:'grid', gridTemplateColumns:'1.5fr 1fr', gap:14 }}>
                            {/* Left — heatmap */}
                            <PanelD padding="18px 20px 16px">
                                <SecHdrD title="Coverage heatmap" subtitle="# of open opps by territory × deal size"
                                    right={
                                        <span style={{ fontSize:11, color:T.inkMuted, display:'inline-flex', alignItems:'center', gap:5, fontFamily:T.sans }}>
                                            <span>Low</span>
                                            {[T.surface2,'#e6ddc0','#c8b99a','#7a8a5a','#4d6b3d','#3a5530'].map(c=>(
                                                <span key={c} style={{ width:14, height:10, background:c, border:`1px solid ${T.border}`, display:'inline-block' }}/>
                                            ))}
                                            <span>High</span>
                                        </span>
                                    }
                                />
                                {/* Column headers */}
                                <div style={{ display:'grid', gridTemplateColumns:`110px repeat(${TIERS.length},1fr) 80px`, gap:6, padding:'0 0 8px', alignItems:'center' }}>
                                    <div/>
                                    {TIERS.map(t=><div key={t.label} style={{ ...ebD(T.inkMuted), fontSize:10, textAlign:'center' }}>{t.label}</div>)}
                                    <div style={{ ...ebD(T.inkMuted), fontSize:10, textAlign:'right' }}>Pipeline</div>
                                </div>
                                {territories.map(terr => (
                                    <div key={terr} style={{ display:'grid', gridTemplateColumns:`110px repeat(${TIERS.length},1fr) 80px`, gap:6, alignItems:'center', padding:'4px 0' }}>
                                        <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:T.sans }}>{terr}</div>
                                        {(grid[terr]||[0,0,0,0]).map((v,ci)=>(
                                            <div key={ci} style={{ height:44, background:heatColor(v), color:cellTextColor(v), border:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'center', fontSize:15, fontWeight:700, fontFeatureSettings:'"tnum"', borderRadius:2, fontFamily:T.sans }}>
                                                {v}
                                            </div>
                                        ))}
                                        <div style={{ textAlign:'right', fontSize:13, color:T.ink, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>
                                            {fmtShort(pipelineByTerr[terr]||0)}
                                        </div>
                                    </div>
                                ))}
                            </PanelD>

                            {/* Right — industry mix + gaps */}
                            <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                                <PanelD padding="16px 20px 16px">
                                    <SecHdrD title="Industry mix" subtitle="All open opps, by industry"/>
                                    {industryRows.length === 0 ? (
                                        <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No industry data. Set vertical market on accounts to see industry breakdown.</div>
                                    ) : industryRows.map((ind,i)=>(
                                        <div key={i} style={{ display:'grid', gridTemplateColumns:'110px 1fr 38px 42px', gap:8, alignItems:'center', padding:'5px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                            <span style={{ fontSize:12, color:T.ink, fontFamily:T.sans, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{ind.industry}</span>
                                            <HBarD value={ind.opps} max={maxIndustry} color={T.gold}/>
                                            <span style={{ textAlign:'right', fontSize:11.5, color:T.inkMuted, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{ind.opps}</span>
                                            <span style={{ textAlign:'right', fontSize:12, color:T.ink, fontWeight:700, fontFeatureSettings:'"tnum"', fontFamily:T.sans }}>{Math.round(ind.pct*100)}%</span>
                                        </div>
                                    ))}
                                    <CutNote shown={industryRows.length} all={industryRowsAll.length} words="largest industries"/>
                                </PanelD>

                                <PanelD padding="16px 20px 14px">
                                    <SecHdrD title="Coverage gaps" subtitle="Where the pipeline is thin"/>
                                    {gaps.length === 0 ? (
                                        <div style={{ fontSize:12, color:T.ok, fontFamily:T.sans }}>✓ All territories have healthy coverage.</div>
                                    ) : gaps.slice(0,4).map((g,i)=>(
                                        <div key={i} style={{ display:'flex', gap:10, alignItems:'flex-start', padding:'9px 0', borderTop:i===0?'none':`1px solid ${T.border}` }}>
                                            <span style={{ fontSize:16, flexShrink:0, marginTop:1 }}>⚠</span>
                                            <div>
                                                <div style={{ fontSize:12.5, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{g.territory}</div>
                                                <div style={{ fontSize:11.5, color:T.inkMid, marginTop:2, lineHeight:1.45, fontFamily:T.sans }}>{g.issue}</div>
                                            </div>
                                        </div>
                                    ))}
                                </PanelD>
                            </div>
                        </div>
                    </>
                )}
            </div>
        );
    }


    // ── Create Report flow ──────────────────────────────────────────
    if (showCreateReport) {
        const serif = T.serif;
        const ebD = c => ({ fontSize:10, fontWeight:700, letterSpacing:0.8, textTransform:'uppercase', color:c||T.inkMuted, fontFamily:T.sans });
        const closeCreate = () => { setShowCreateReport(false); setCreateMode('picker'); };

        // The starters are the interpreter's own (§0.139): each one is a prompt
        // it reads in full, so a click never lands on a "cannot do" note.
        const AI_STARTERS = PROMPT_STARTERS;

        // Sources
        // The sources, the charts: the query engine's lists (§0.133). Quotes are
        // not held by this tab, so they are not offered; heatmap and scatter were
        // never drawn, so they are not offered either.
        const SOURCES = REPORT_SOURCES;
        const CHART_TYPES = REPORT_CHARTS;

        // Shared sub-components (all inline, no hooks at top level here since we're not conditionally calling any)
        const GhostBtnD = ({onClick, children}) => (
            <button onClick={onClick} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'6px 11px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontWeight:500, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>{children}</button>
        );
        const FieldChip = ({label, kind, onRemove}) => (
            <div style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'3px 8px 3px 6px', background:T.surface2, border:`1px solid ${T.border}`, borderLeft:`3px solid ${kind==='metric'?T.info:T.goldInk}`, borderRadius:2, fontSize:12, color:T.ink, fontFamily:T.sans }}>
                <span style={{ fontSize:9.5, color:T.inkMuted, fontWeight:600 }}>{kind==='metric'?'#':'A'}</span>
                {label}
                {onRemove && <button onClick={onRemove} style={{ border:'none', background:'transparent', cursor:'pointer', padding:0, display:'flex', color:T.inkMuted, fontSize:11, lineHeight:1 }}>×</button>}
            </div>
        );
        const TabStrip = ({tabs, active, onChange}) => (
            <div style={{ display:'flex', borderBottom:`1px solid ${T.border}` }}>
                {tabs.map(t => {
                    const a = active===t;
                    const n = t==='Data' ? builderDims.length+builderMetrics.length : t==='Filters' ? builderWhere.length+(builderPeriod!=='all'?1:0) : 0;
                    return <button key={t} onClick={()=>onChange(t)} style={{ background:'transparent', border:'none', padding:'9px 14px', fontSize:12, fontWeight:a?600:500, color:a?T.ink:T.inkMuted, borderBottom:a?`2px solid ${T.ink}`:'2px solid transparent', marginBottom:-1, cursor:'pointer', fontFamily:T.sans }}>{t}{n>0?<span style={{ marginLeft:5, background:a?T.ink:T.surface2, color:a?T.surface:T.inkMid, fontSize:10, padding:'1px 5px', borderRadius:8, fontWeight:600 }}>{n}</span>:null}</button>;
                })}
            </div>
        );
        const UpdateBtn = () => (
            <button onClick={()=>{setBuilderResult(runBuilder());setBuilderDirty(false);setBuilderRendered(true);}} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'6px 12px', background:builderDirty?T.ink:T.surface, color:builderDirty?T.surface:T.inkMid, border:`1px solid ${builderDirty?T.ink:T.border}`, borderRadius:T.r, fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:T.sans, position:'relative' }}>
                ↺ Update preview
                {builderDirty && <span style={{ position:'absolute', top:-3, right:-3, width:6, height:6, borderRadius:'50%', background:T.warn, border:`1.5px solid ${T.surface}` }}/>}
            </button>
        );

        // Page header shared by all non-picker modes
        const BuilderHeader = ({title, breadcrumb, onSave}) => (
            <div style={{ display:'flex', alignItems:'flex-start', justifyContent:'space-between', marginBottom:12, paddingBottom:12, borderBottom:`1px solid ${T.border}` }}>
                <div style={{ flex:1 }}>
                    <div style={{ ...ebD(T.inkMuted), marginBottom:6, display:'flex', gap:6 }}>
                        <span>Reports</span><span style={{ opacity:0.4 }}>/</span><span>{editingReportId ? 'Saved' : 'New'}</span><span style={{ opacity:0.4 }}>/</span>
                        <span style={{ color:T.ink }}>{breadcrumb}</span>
                    </div>
                    <div style={{ fontSize:22, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.4, lineHeight:1.1 }}>{title}</div>
                    <div style={{ fontSize:12, color:T.inkMuted, marginTop:4, fontFamily:T.sans }}>Changes are drafted — click Update preview to render.</div>
                </div>
                <div style={{ display:'flex', alignItems:'center', gap:8, flexShrink:0, marginLeft:20 }}>
                    <GhostBtnD onClick={()=>setCreateMode('picker')}>← Back to picker</GhostBtnD>
                    <GhostBtnD onClick={closeCreate}>✕ Cancel</GhostBtnD>
                    {refusalHere && <span role="alert" style={{ display:'inline-flex', alignItems:'center', gap:8, fontSize:11, color:T.danger, fontWeight:600, fontFamily:T.sans }}>✕ {saveError}<button onClick={closeSaveRefusal} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Close</button></span>}
                    {saveState==='saved' && <span style={{ fontSize:11, color:T.ok, fontWeight:600, fontFamily:T.sans }}>✓ Saved to library</span>}
                    <button onClick={onSave} disabled={saveState==='saving'}
                        style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'7px 14px', background:saveState==='saving'?T.borderStrong:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:saveState==='saving'?'default':'pointer', fontFamily:T.sans }}>
                        {saveState==='saving'?'Saving…':'✓ Save to library'}
                    </button>
                </div>
            </div>
        );

        // ── PICKER ──────────────────────────────────────────────────
        if (createMode === 'picker') {
            // §0.139 — the prompt is read into a definition and the builder opens on it.
            const handleGenerate = () => applyPrompt(aiPrompt);
            return (
                <div style={{ fontFamily:T.sans, color:T.ink }}>
                    {/* Page header */}
                    <div style={{ marginBottom:20, paddingBottom:14, borderBottom:`1px solid ${T.border}` }}>
                        <div style={{ ...ebD(T.inkMuted), marginBottom:6, display:'flex', gap:6 }}>
                            <span>Reports</span><span style={{ opacity:0.4 }}>/</span><span style={{ color:T.ink }}>New report</span>
                        </div>
                        <div style={{ fontSize:26, fontFamily:serif, fontStyle:'italic', fontWeight:400, color:T.ink, letterSpacing:-0.5, lineHeight:1.1, marginBottom:4 }}>Create a report</div>
                        <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                            <div style={{ fontSize:13, color:T.inkMuted, fontFamily:T.sans }}>Pick how you want to start — you can always change everything later.</div>
                            <GhostBtnD onClick={closeCreate}>✕ Cancel</GhostBtnD>
                        </div>
                    </div>

                    {/* AI composer */}
                    <div style={{ background:'#fdf6e8', border:`1px solid ${T.gold}`, borderRadius:T.r+1, padding:'18px 20px', marginBottom:20, maxWidth:860, marginLeft:'auto', marginRight:'auto' }}>
                        <div style={{ display:'flex', alignItems:'center', gap:8, marginBottom:10 }}>
                            <span style={{ fontSize:13 }}>✦</span>
                            <span style={{ ...ebD(T.goldInk) }}>Ask AI</span>
                            <span style={{ fontSize:11, color:T.inkMuted }}>· describe what you want to see</span>
                        </div>
                        <div style={{ display:'flex', alignItems:'center', gap:8, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'8px 10px' }}>
                            <input value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)}
                                onKeyDown={e=>{ if(e.key==='Enter'&&aiPrompt.trim()) handleGenerate(); }}
                                placeholder="e.g. Deals stuck more than 14 days, by rep"
                                style={{ flex:1, border:'none', outline:'none', background:'transparent', fontFamily:T.sans, fontSize:13, color:T.ink }}/>
                            <button onClick={handleGenerate} disabled={!aiPrompt.trim() || promptBusy}
                                style={{ background:aiPrompt.trim()&&!promptBusy?T.ink:T.surface2, color:aiPrompt.trim()&&!promptBusy?T.surface:T.inkMuted, border:'none', padding:'5px 12px', fontSize:11, fontWeight:700, borderRadius:2, cursor:aiPrompt.trim()&&!promptBusy?'pointer':'not-allowed', fontFamily:T.sans, letterSpacing:0.5 }}>
                                {promptBusy ? 'ASKING CLAUDE…' : 'GENERATE'}
                            </button>
                        </div>
                        <div style={{ display:'flex', gap:6, flexWrap:'wrap', marginTop:10, alignItems:'center' }}>
                            <span style={{ fontSize:10.5, color:T.inkMuted, marginRight:2 }}>TRY:</span>
                            {AI_STARTERS.map(s=>(
                                <button key={s} onClick={()=>{ setAiPrompt(s); }} style={{ background:'transparent', border:`1px solid ${T.gold}`, color:T.goldInk, padding:'3px 8px', fontSize:11, borderRadius:10, cursor:'pointer', fontFamily:T.sans }}>{s}</button>
                            ))}
                        </div>
                    </div>

                    {/* OR divider */}
                    <div style={{ display:'flex', alignItems:'center', gap:12, maxWidth:860, margin:'0 auto 20px' }}>
                        <div style={{ flex:1, height:1, background:T.border }}/>
                        <span style={{ ...ebD(T.inkMuted), fontSize:10 }}>or start from</span>
                        <div style={{ flex:1, height:1, background:T.border }}/>
                    </div>

                    {/* 3 start cards */}
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:14, maxWidth:860, margin:'0 auto 28px' }}>
                        {[
                            { eyebrow:'Blank', title:'A blank canvas', desc:'Pick a data source, add fields, pick a chart. Full control.', badge:null, mode:'blank',
                              glyph:<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke={T.inkMid} strokeWidth="1.2"><rect x="8" y="6" width="20" height="26" rx="1"/><path d="M12 14h12M12 19h12M12 24h8" strokeDasharray="2 2"/></svg> },
                            { eyebrow:'Template', title:'A starter template', desc:'6 pre-built layouts: deal review, win/loss, rep scorecard, and more.', badge:'6 available', mode:'template',
                              glyph:<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke={T.inkMid} strokeWidth="1.2"><rect x="5" y="8" width="12" height="8" rx="1"/><rect x="20" y="8" width="12" height="8" rx="1"/><rect x="5" y="20" width="12" height="8" rx="1"/><rect x="20" y="20" width="12" height="8" rx="1" fillOpacity="0.15" fill={T.inkMid}/></svg> },
                            { eyebrow:'Duplicate', title:'An existing report', desc:'Copy one you already have and tweak it. Yours or shared.', badge:'from library', mode:'duplicate',
                              glyph:<svg width="40" height="40" viewBox="0 0 40 40" fill="none" stroke={T.inkMid} strokeWidth="1.2"><rect x="6" y="6" width="18" height="22" rx="1"/><rect x="14" y="12" width="18" height="22" rx="1" fill={T.surface}/></svg> },
                        ].map(card => (
                            <button key={card.mode} onClick={()=>{ setBuilderTab('Data'); if (card.mode==='blank') { setEditingReportId(null); setAiInterpretation(null); setBuilderWhere([]); setBuilderFrom(''); setBuilderTo(''); setBuilderName('Untitled report'); setBuilderResult(null); setBuilderRendered(false); setBuilderDirty(true); } setCreateMode(card.mode); }}
                                style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'18px 18px 16px', textAlign:'left', cursor:'pointer', fontFamily:T.sans, display:'flex', flexDirection:'column', gap:6, transition:'border-color 120ms' }}
                                onMouseEnter={e=>e.currentTarget.style.borderColor=T.ink}
                                onMouseLeave={e=>e.currentTarget.style.borderColor=T.border}>
                                {card.glyph}
                                <div style={{ display:'flex', alignItems:'center', gap:8, marginTop:10 }}>
                                    <span style={{ ...ebD(T.goldInk), fontSize:10 }}>{card.eyebrow}</span>
                                    {card.badge && <span style={{ fontSize:10, color:T.inkMuted }}>· {card.badge}</span>}
                                </div>
                                <div style={{ fontSize:16, fontFamily:serif, fontStyle:'italic', color:T.ink, marginTop:2 }}>{card.title}</div>
                                <div style={{ fontSize:12, color:T.inkMuted, lineHeight:1.45 }}>{card.desc}</div>
                                <div style={{ display:'flex', alignItems:'center', gap:5, marginTop:8, color:T.ink, fontSize:11.5, fontWeight:600 }}>Start here →</div>
                            </button>
                        ))}
                    </div>

                </div>
            );
        }

        // ── TEMPLATE grid ────────────────────────────────────────────
        if (createMode === 'template') {
            const TMPLS = [
                {id:'t1',cat:'Pipeline & Forecast',name:'Deal review — weekly',    desc:'1:1-ready: commits, at-risk, new deals since last review'},
                {id:'t2',cat:'Performance',         name:'Win / loss analysis',    desc:'Closed deals with reason breakdown, competitor, cycle length'},
                {id:'t3',cat:'Performance',         name:'Rep scorecard',          desc:'Single-rep view of fundamentals — attainment, win rate, cycle'},
                {id:'t4',cat:'Activity',            name:'Territory coverage',     desc:'Activity density by territory, industry, deal-size tier'},
                {id:'t5',cat:'Pipeline & Forecast', name:'Stage conversion deep-dive', desc:'Funnel with avg days, entered/advanced, drop-off reasons'},
                {id:'t6',cat:'Pipeline & Forecast', name:'Forecast vs actual',     desc:'Quarterly forecast accuracy trend with team roll-up'},
            ];
            return (
                <div style={{ fontFamily:T.sans, color:T.ink }}>
                    <div style={{ marginBottom:16, paddingBottom:12, borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'flex-end', justifyContent:'space-between' }}>
                        <div>
                            <div style={{ ...ebD(T.inkMuted), marginBottom:4, display:'flex', gap:6 }}><span>Reports</span><span style={{ opacity:0.4 }}>/</span><span style={{ color:T.ink }}>New · Templates</span></div>
                            <div style={{ fontSize:22, fontFamily:serif, fontStyle:'italic', color:T.ink, letterSpacing:-0.4 }}>Start from a template</div>
                            <div style={{ fontSize:12, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>Pre-built layouts you can customise. Click Start to load with default filters.</div>
                        </div>
                        <div style={{ display:'flex', gap:8 }}>
                            <GhostBtnD onClick={()=>setCreateMode('picker')}>← Back</GhostBtnD>
                            <GhostBtnD onClick={closeCreate}>✕ Cancel</GhostBtnD>
                        </div>
                    </div>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10 }}>
                        {TMPLS.map(t=>(
                            <div key={t.id} style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'14px 16px', cursor:'pointer', display:'flex', flexDirection:'column', gap:6 }}
                                onMouseEnter={e=>e.currentTarget.style.borderColor=T.borderStrong}
                                onMouseLeave={e=>e.currentTarget.style.borderColor=T.border}>
                                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start' }}>
                                    <div style={{ ...ebD(T.inkMuted), fontSize:9 }}>{t.cat}</div>
                                    <button onClick={()=>{ setShowCreateReport(false); setActiveTemplate(t.id); }}
                                        style={{ border:'none', background:'transparent', padding:0, fontSize:10.5, fontWeight:700, letterSpacing:0.6, color:T.ink, cursor:'pointer', fontFamily:T.sans }}>
                                        START →
                                    </button>
                                </div>
                                <div style={{ fontSize:13.5, color:T.ink, fontWeight:600, fontFamily:T.sans }}>{t.name}</div>
                                <div style={{ fontSize:11.5, color:T.inkMuted, lineHeight:1.4, fontFamily:T.sans }}>{t.desc}</div>
                            </div>
                        ))}
                    </div>
                </div>
            );
        }

        // ── DUPLICATE list ───────────────────────────────────────────
        if (createMode === 'duplicate') {
            // The real saved reports (this listed the four pinned cards as "by you ·
            // updated Today" and Duplicate opened an empty canvas — 0.68 tier 2 E1).
            const DUPES = (savedReportsList||[]).map(r=>({ id:r.id, name:r.name, owner:r.ownerName||'—', updated:dayOf(r.updatedAt||r.createdAt)||'—', src:r }));
            return (
                <div style={{ fontFamily:T.sans, color:T.ink }}>
                    <div style={{ marginBottom:16, paddingBottom:12, borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'flex-end', justifyContent:'space-between' }}>
                        <div>
                            <div style={{ ...ebD(T.inkMuted), marginBottom:4, display:'flex', gap:6 }}><span>Reports</span><span style={{ opacity:0.4 }}>/</span><span style={{ color:T.ink }}>New · Duplicate</span></div>
                            <div style={{ fontSize:22, fontFamily:serif, fontStyle:'italic', color:T.ink, letterSpacing:-0.4 }}>Duplicate an existing report</div>
                            <div style={{ fontSize:12, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>Copy any report you can see into a new draft.</div>
                        </div>
                        <div style={{ display:'flex', gap:8 }}>
                            <GhostBtnD onClick={()=>setCreateMode('picker')}>← Back</GhostBtnD>
                            <GhostBtnD onClick={closeCreate}>✕ Cancel</GhostBtnD>
                        </div>
                    </div>
                    {refusalHere && <div style={{ marginBottom:10 }}><SaveRefusalNote words={saveError} onClose={closeSaveRefusal}/></div>}
                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1 }}>
                        {DUPES.map((r,i)=>(
                            <div key={r.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'10px 14px', borderBottom:i<DUPES.length-1?`1px solid ${T.border}`:'none' }}>
                                <span style={{ fontSize:15, color:T.inkMuted }}>📄</span>
                                <div style={{ flex:1 }}>
                                    <div style={{ fontSize:12.5, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{r.name}</div>
                                    <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>by {r.owner} · updated {r.updated}</div>
                                </div>
                                <button onClick={()=>handleSaveReport({ name: fitWithTail(r.src.name, ' (copy)', COLUMN_MAX['saved_reports.name']), source:r.src.source, dims:r.src.dims||[], metrics:r.src.metrics||[], chartType:r.src.chartType, description:r.src.description, config:r.src.config||null })}
                                    disabled={saveState==='saving'}
                                    style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'5px 10px', background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11.5, fontWeight:600, color:T.inkMid, cursor:saveState==='saving'?'default':'pointer', opacity:saveState==='saving'?0.6:1, fontFamily:T.sans }}>
                                    Duplicate →
                                </button>
                            </div>
                        ))}
                        {DUPES.length===0 && <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>{savedReportsUnread ? `The saved reports could not be loaded — ${savedReportsUnread}` : 'No saved reports yet.'}</div>}
                    </div>
                </div>
            );
        }

        // ── BLANK builder ────────────────────────────────────────────
        if (createMode === 'blank') {
            // The fields the query engine backs for this source (§0.133) — basic
            // shown always, advanced behind the toggle. Nothing here is offered
            // without a column behind it.
            const fields = fieldsFor(builderSource);
            const allAvailDims    = fields.dims.filter(d => (builderAdvanced || !d.advanced) && !builderDims.some(x => x.id === d.id));
            const allAvailMetrics = fields.metrics.filter(m => (builderAdvanced || !m.advanced) && !builderMetrics.some(x => x.id === m.id));
            const chooseSource = (s) => {
                const f = fieldsFor(s);
                setBuilderSource(s);
                setBuilderDims(f.defaults.dims.map(id => { const d = f.dims.find(x => x.id === id); return { id: d.id, label: d.label, kind: 'dim' }; }));
                setBuilderMetrics(f.defaults.metrics.map(id => { const m = f.metrics.find(x => x.id === id); return { id: m.id, label: m.label, kind: 'metric' }; }));
                setBuilderWhere([]);   // filters are the source's own
                setBuilderDirty(true);
            };
            const filterCount = builderWhere.length + (builderPeriod !== 'all' ? 1 : 0);
            return (
                <div style={{ fontFamily:T.sans, color:T.ink }}>
                    <PromptBanner interpretation={aiInterpretation} onEdit={()=>{ setAiPrompt(aiInterpretation.prompt); setCreateMode('picker'); }} onDismiss={()=>setAiInterpretation(null)}/>
                    <BuilderHeader title={builderName.trim() || 'Untitled report'} breadcrumb={editingReportId ? 'Saved report' : aiInterpretation ? 'AI-generated' : 'Blank canvas'}
                        onSave={()=>handleSaveReport({ id: editingReportId, name: builderName.trim() || 'Untitled report', source:builderSource, dims:builderDims, metrics:builderMetrics, chartType:builderChart, filters:{ period: builderPeriod, from: builderPeriod==='custom' ? builderFrom : '', to: builderPeriod==='custom' ? builderTo : '', where: builderWhere }, description:`${builderSource} · ${builderDims.map(d=>d.label).join(', ') || 'totals'} · ${builderMetrics.map(m=>m.label).join(', ')}${builderWhere.length ? ' · ' + builderWhere.map(w=>whereLabel(builderSource, w)).join(', ') : ''}` })}/>

                    {/* Body */}
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 360px', gap:14 }}>
                        {/* Left — preview */}
                        <div style={{ display:'flex', flexDirection:'column', gap:10 }}>
                            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                <UpdateBtn/>
                                <span style={{ fontSize:11, color:builderDirty?T.warn:T.inkMuted, fontFamily:T.sans }}>
                                    {builderDirty?'· Unsaved changes — click to render':'· Up to date'}
                                </span>
                                <div style={{ flex:1 }}/>
                            </div>
                            {/* The name lives HERE, not in BuilderHeader: that header is a component
                                declared inline, and a form control inside it would remount and lose
                                focus on every keystroke (guide §16, the inline rule). */}
                            <input value={builderName} onChange={e=>setBuilderName(e.target.value)} placeholder="Name this report" aria-label="Report name"
                                style={{ fontSize:14, fontWeight:600, fontFamily:T.sans, color:T.ink, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'7px 10px', width:'100%', maxWidth:520, boxSizing:'border-box' }}/>
                            {builderRendered ? (
                                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, padding:'20px 24px', minHeight:320, display:'flex', flexDirection:'column', gap:14 }}>
                                    {/* The real query (§0.133): runReport over the tab's scoped sets, drawn
                                        by ReportChart — the same pair an opened saved report renders through. */}
                                    <div style={{ fontFamily:serif, fontStyle:'italic', fontSize:18, color:T.ink, letterSpacing:-0.3 }}>{builderName.trim() || 'Untitled report'} <span style={{ fontSize:12, color:T.inkMuted, fontStyle:'normal', fontFamily:T.sans }}>· {builderSource} · {REPORT_PERIODS.find(p=>p.value===builderPeriod)?.label || 'All time'}</span></div>
                                    <div style={{ flex:1 }}>
                                        <ReportChart result={builderResult} chartType={builderChart}/>
                                    </div>
                                    <div style={{ fontSize:11, color:T.inkMuted, paddingTop:10, borderTop:`1px solid ${T.border}`, fontFamily:T.sans }}>
                                        Chart: <strong style={{ color:T.ink }}>{CHART_TYPES.find(c=>c.id===builderChart)?.label||'Bar'}</strong> · {builderResult ? `${builderResult.count} of ${builderResult.scanned} ${builderSource.toLowerCase()} in the period${builderResult.where?.length ? ' and the filters' : ''} · ${groupsOf(builderResult)} group${groupsOf(builderResult)===1?'':'s'}` : 'not run'} · grouped by {builderDims.map(d=>d.label).join(', ') || 'nothing'} · measuring {builderMetrics.map(m=>m.label).join(', ')}{builderWhere.length ? ` · only ${builderWhere.map(w=>whereLabel(builderSource, w).toLowerCase()).join(', ')}` : ''}
                                    </div>
                                </div>
                            ) : (
                                <div style={{ background:T.surface2, border:`1px dashed ${T.borderStrong}`, borderRadius:T.r+1, minHeight:320, display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', gap:10, padding:40, textAlign:'center' }}>
                                    <span style={{ fontSize:28, color:T.inkMuted }}>📊</span>
                                    <div style={{ fontSize:14, color:T.inkMid, fontWeight:500, fontFamily:T.sans }}>Preview not run yet</div>
                                    <div style={{ fontSize:12, color:T.inkMuted, maxWidth:280, fontFamily:T.sans }}>Configure fields and filters on the right, then click Update preview.</div>
                                </div>
                            )}
                        </div>

                        {/* Right — config rail */}
                        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+1, display:'flex', flexDirection:'column', overflow:'hidden' }}>
                            {/* AI in rail */}
                            <div style={{ padding:12, borderBottom:`1px solid ${T.border}`, background:'#fdf6e8' }}>
                                <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:8 }}>
                                    <span style={{ fontSize:11 }}>✦</span>
                                    <span style={{ ...ebD(T.goldInk), fontSize:9.5 }}>Ask AI</span>
                                    <span style={{ fontSize:10.5, color:T.inkMuted }}>· describe what you want</span>
                                </div>
                                <div style={{ display:'flex', gap:6, background:T.surface, border:`1px solid ${T.border}`, borderRadius:2, padding:'6px 8px' }}>
                                    <input value={aiPrompt} onChange={e=>setAiPrompt(e.target.value)}
                                        onKeyDown={e=>{ if(e.key==='Enter') applyPrompt(aiPrompt); }}
                                        placeholder="Describe what you want to see…"
                                        style={{ flex:1, border:'none', outline:'none', background:'transparent', fontFamily:T.sans, fontSize:12, color:T.ink }}/>
                                    <button onClick={()=>applyPrompt(aiPrompt)} disabled={promptBusy}
                                        style={{ background:promptBusy?T.surface2:T.ink, color:promptBusy?T.inkMuted:T.surface, border:'none', padding:'3px 8px', fontSize:10, fontWeight:700, borderRadius:2, cursor:promptBusy?'default':'pointer', fontFamily:T.sans, letterSpacing:0.4 }}>{promptBusy ? '…' : 'GO'}</button>
                                </div>
                            </div>

                            <TabStrip tabs={['Data','Filters','Chart']} active={builderTab} onChange={setBuilderTab}/>
                            <div style={{ flex:1, overflow:'auto', padding:'14px' }}>
                                {builderTab==='Data' && (
                                    <div style={{ display:'flex', flexDirection:'column', gap:14 }}>
                                        <div><div style={{ ...ebD(T.inkMid), marginBottom:6 }}>Data source</div>
                                            <div style={{ display:'flex', flexWrap:'wrap', gap:5 }}>
                                                {SOURCES.map(s=>(
                                                    <button key={s} onClick={()=>chooseSource(s)}
                                                        style={{ padding:'4px 10px', fontSize:11.5, fontFamily:T.sans, background:builderSource===s?T.ink:T.surface, color:builderSource===s?T.surface:T.ink, border:`1px solid ${builderSource===s?T.ink:T.border}`, borderRadius:2, cursor:'pointer' }}>{s}</button>
                                                ))}
                                            </div>
                                        </div>
                                        <div>
                                            <div style={{ ...ebD(T.inkMid), marginBottom:6 }}>Group by <span style={{ color:T.inkMuted, fontWeight:400, letterSpacing:0, textTransform:'none', fontSize:10 }}>(break your data into slices)</span></div>
                                            <div style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, padding:8, display:'flex', flexWrap:'wrap', gap:5, minHeight:38 }}>
                                                {builderDims.map(d=><FieldChip key={d.id} label={d.label} kind="dim" onRemove={()=>{ setBuilderDims(builderDims.filter(x=>x.id!==d.id)); setBuilderDirty(true); }}/>)}
                                                {allAvailDims.map(d=>(
                                                    <button key={d.id} onClick={()=>{ setBuilderDims([...builderDims,{id:d.id,label:d.label,kind:'dim'}]); setBuilderDirty(true); }}
                                                        style={{ display:'inline-flex', alignItems:'center', gap:3, padding:'3px 8px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:2, fontSize:11, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>
                                                        <span style={{ fontSize:10, color:T.inkMuted }}>+</span> {d.label}
                                                    </button>
                                                ))}
                                                {allAvailDims.length===0&&builderDims.length>0&&<span style={{ fontSize:11, color:T.inkMuted, padding:'3px 4px', fontFamily:T.sans }}>Toggle Advanced for more fields</span>}
                                            </div>
                                        </div>
                                        <div>
                                            <div style={{ ...ebD(T.inkMid), marginBottom:6 }}>Measure <span style={{ color:T.inkMuted, fontWeight:400, letterSpacing:0, textTransform:'none', fontSize:10 }}>(what to count or sum)</span></div>
                                            <div style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, padding:8, display:'flex', flexWrap:'wrap', gap:5, minHeight:38 }}>
                                                {builderMetrics.map(m=><FieldChip key={m.id} label={m.label} kind="metric" onRemove={()=>{ setBuilderMetrics(builderMetrics.filter(x=>x.id!==m.id)); setBuilderDirty(true); }}/>)}
                                                {allAvailMetrics.map(m=>(
                                                    <button key={m.id} onClick={()=>{ setBuilderMetrics([...builderMetrics,{id:m.id,label:m.label,kind:'metric'}]); setBuilderDirty(true); }}
                                                        style={{ display:'inline-flex', alignItems:'center', gap:3, padding:'3px 8px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:2, fontSize:11, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>
                                                        <span style={{ fontSize:10, color:T.inkMuted }}>+</span> {m.label}
                                                    </button>
                                                ))}
                                                {allAvailMetrics.length===0&&builderMetrics.length>0&&<span style={{ fontSize:11, color:T.inkMuted, padding:'3px 4px', fontFamily:T.sans }}>Toggle Advanced for more fields</span>}
                                            </div>
                                        </div>
                                        <div style={{ paddingTop:10, borderTop:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                                            <div><div style={{ fontSize:11.5, color:T.ink, fontWeight:600, fontFamily:T.sans }}>Advanced fields</div>
                                                <div style={{ fontSize:10.5, color:T.inkMuted, fontFamily:T.sans }}>Joins, formulas, conditional format</div>
                                            </div>
                                            <div onClick={()=>setBuilderAdvanced(!builderAdvanced)} style={{ width:30, height:16, borderRadius:8, background:builderAdvanced?T.ink:T.borderStrong, position:'relative', cursor:'pointer', transition:'background 120ms', flexShrink:0 }}>
                                                <div style={{ position:'absolute', top:2, left:builderAdvanced?16:2, width:12, height:12, borderRadius:'50%', background:T.surface, transition:'left 120ms' }}/>
                                            </div>
                                        </div>
                                    </div>
                                )}
                                {builderTab==='Filters' && (
                                    <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                                        {/* The period is real (§0.133): it reads the source's own day through
                                            the tab's reportPeriod, so "Q3" here is the tab's Q3. The old
                                            add-filter button and compare-to picker were labels with nothing
                                            behind them and are gone until something computes them. */}
                                        <div><div style={{ ...ebD(T.inkMid), marginBottom:6 }}>Period</div>
                                            <select value={builderPeriod} onChange={e=>{ setBuilderPeriod(e.target.value); setBuilderDirty(true); }}
                                                style={{ width:'100%', padding:'6px 9px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:2, fontSize:12, color:T.ink, fontFamily:T.sans }}>
                                                {REPORT_PERIODS.map(p=><option key={p.value} value={p.value}>{p.label}</option>)}
                                                <option value="custom">Custom range…</option>
                                            </select>
                                            {builderPeriod==='custom' && (
                                                /* §0.139 — the engine's custom range (periodRange 'custom'); either end may be open */
                                                <div style={{ display:'flex', gap:6, marginTop:6, alignItems:'center' }}>
                                                    <input type="date" value={builderFrom} onChange={e=>{ setBuilderFrom(e.target.value); setBuilderDirty(true); }} aria-label="From" style={{ flex:1, padding:'5px 8px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:2, fontSize:11.5, color:T.ink, fontFamily:T.sans }}/>
                                                    <span style={{ fontSize:11, color:T.inkMuted }}>to</span>
                                                    <input type="date" value={builderTo} onChange={e=>{ setBuilderTo(e.target.value); setBuilderDirty(true); }} aria-label="To" style={{ flex:1, padding:'5px 8px', background:T.surface, border:`1px solid ${T.border}`, borderRadius:2, fontSize:11.5, color:T.ink, fontFamily:T.sans }}/>
                                                </div>
                                            )}
                                        </div>
                                        <div style={{ fontSize:11, color:T.inkMuted, lineHeight:1.45, fontFamily:T.sans }}>
                                            Deals count by forecasted close date (or creation when none), activities by their date, leads and accounts by creation. The Rep / Team / Territory slice above the tab applies first.
                                        </div>
                                        {/* §0.139 — row filters: the engine's allowlist for this source, in words */}
                                        <WhereEditor source={builderSource} where={builderWhere} onChange={w=>{ setBuilderWhere(w); setBuilderDirty(true); }}/>
                                    </div>
                                )}
                                {builderTab==='Chart' && (
                                    <div>
                                        <div style={{ ...ebD(T.inkMid), marginBottom:8 }}>Visualization type</div>
                                        <div style={{ display:'grid', gridTemplateColumns:'repeat(2,1fr)', gap:8 }}>
                                            {CHART_TYPES.map(ct=>(
                                                <button key={ct.id} onClick={()=>{ setBuilderChart(ct.id); setBuilderDirty(true); }}
                                                    style={{ background:T.surface, border:`1px solid ${builderChart===ct.id?T.ink:T.border}`, borderRadius:T.r, padding:'10px 8px', cursor:'pointer', textAlign:'left', fontFamily:T.sans, boxShadow:builderChart===ct.id?`inset 0 0 0 1px ${T.ink}`:'none' }}>
                                                    <div style={{ fontSize:12, fontWeight:600, color:T.ink }}>{ct.label}</div>
                                                    <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:2, lineHeight:1.3 }}>{ct.desc}</div>
                                                </button>
                                            ))}
                                        </div>
                                    </div>
                                )}
                            </div>
                        </div>
                    </div>
                </div>
            );
        }

        return null; // fallback
    }
    // ── End Create Report flow ──────────────────────────────────────

    return (
        <div style={{ display:'flex', flexDirection:'column', gap:0, padding:'1rem 1.25rem 1.5rem' }}>
            {/* Toolbar */}
            <div style={{ display:'flex', alignItems:'center', gap:12, marginBottom:20, flexWrap:'wrap' }}>
                <div style={{ position:'relative', flex:1, maxWidth:340 }}>
                    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke={T.inkMuted} strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" style={{ position:'absolute', left:10, top:'50%', transform:'translateY(-50%)' }}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>
                    <input value={srchQ} onChange={e=>setSrchQ(e.target.value)} placeholder="Search your library…" style={{ width:'100%', padding:'7px 10px 7px 30px', border:`1px solid ${T.border}`, borderRadius:T.r, background:T.surface, color:T.ink, fontSize:12.5, fontFamily:T.sans, outline:'none', boxSizing:'border-box' }}/>
                </div>
                <div style={{ flex:1 }}/>
                <button onClick={()=>{setShowCreateReport(true);setCreateMode('picker');setAiPrompt('');setAiInterpretation(null);setBuilderTab('Data');setBuilderDirty(true);setBuilderRendered(false);}} style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'7px 14px', background:T.ink, color:T.surface, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>+ Create report</button>
            </div>

            {filteredPinned.length > 0 && (
                <SectionS title="Pinned" subtitle="Live metrics — updated from your pipeline data" count={`${filteredPinned.length} views`}>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12 }}>
                        {filteredPinned.map(r=><PinnedCardS key={r.id} r={r}/>)}
                    </div>
                </SectionS>
            )}
            {libError && (
                <div role="alert" style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 12px', marginBottom:12, background:`${T.danger}12`, borderLeft:`3px solid ${T.danger}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, color:T.danger, fontFamily:T.sans }}>
                    <span style={{ flex:1 }}>{libError}</span>
                    <button onClick={()=>setLibError('')} style={{ background:'transparent', border:`1px solid ${T.border}`, borderRadius:T.r, color:T.inkMid, cursor:'pointer', fontSize:12, padding:'3px 8px', fontFamily:T.sans }}>Dismiss</button>
                </div>
            )}
            {filteredSaved.some(r=>r.ownerId===clerkUserId) && (
                <SectionS title="Your reports" subtitle="Reports you've created and saved to your library — share one with the team, pin it to your Home, or schedule its delivery" count={`${filteredSaved.filter(r=>r.ownerId===clerkUserId).length} report${filteredSaved.filter(r=>r.ownerId===clerkUserId).length!==1?'s':''}`}>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12 }}>
                        {filteredSaved.filter(r=>r.ownerId===clerkUserId).map(r=>(
                            <LibraryCard key={r.id} r={r} mayTouch={mayTouch(r)} pinned={isPinned(r)}
                                onOpen={openCard} onPin={togglePin} onShare={toggleShare} onDeliver={openDelivery} onDelete={confirmDelete}/>
                        ))}
                    </div>
                </SectionS>
            )}
            {filteredSaved.some(r=>r.ownerId!==clerkUserId) && (
                <SectionS title="Shared with you" subtitle="Reports other members shared with the team — open them, pin them; only the owner or an Admin changes them" count={`${filteredSaved.filter(r=>r.ownerId!==clerkUserId).length} report${filteredSaved.filter(r=>r.ownerId!==clerkUserId).length!==1?'s':''}`}>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(4,1fr)', gap:12 }}>
                        {filteredSaved.filter(r=>r.ownerId!==clerkUserId).map(r=>(
                            <LibraryCard key={r.id} r={r} mayTouch={mayTouch(r)} pinned={isPinned(r)}
                                onOpen={openCard} onPin={togglePin} onShare={toggleShare} onDeliver={openDelivery} onDelete={confirmDelete}/>
                        ))}
                    </div>
                </SectionS>
            )}
            {deliveryFor && (
                <DeliveryDialog report={deliveryFor} users={settings?.users || []} slackConfigured={!!settings?.connectedApps?.slack}
                    currentUserId={currentUserId} busy={deliveryBusy} note={deliveryNote}
                    onSave={saveDelivery} onSendNow={sendNow} onClose={()=>{ setDeliveryFor(null); setDeliveryNote(null); }}/>
            )}
            {/* A read of the list that failed is said, never "No saved reports yet" (state §0.266): kept until a read lands. */}
            {savedReportsUnread && (
                <div role="alert" style={{ marginBottom:20, padding:'10px 14px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, display:'flex', alignItems:'flex-start', gap:12, fontSize:12.5, color:T.danger, fontFamily:T.sans }}>
                    <span style={{ flex:1, minWidth:0 }}>The saved reports could not be loaded — {savedReportsUnread}</span>
                    {onReadSavedAgain && <button onClick={onReadSavedAgain} style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>Try again</button>}
                </div>
            )}
            {filteredSaved.length === 0 && !srchQ && !savedReportsUnread && (
                <div style={{ marginBottom:20, padding:'14px 16px', background:T.surface, border:`1px dashed ${T.borderStrong}`, borderRadius:T.r, display:'flex', alignItems:'center', justifyContent:'space-between', fontFamily:T.sans }}>
                    <div>
                        <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>No saved reports yet</div>
                        <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3 }}>Create a report using the builder and click "Save to library" to see it here.</div>
                    </div>
                    <button onClick={()=>{setShowCreateReport(true);setCreateMode('picker');}} style={{ display:'inline-flex', alignItems:'center', gap:5, padding:'6px 12px', background:T.ink, border:'none', borderRadius:T.r, fontSize:12, fontWeight:600, color:T.surface, cursor:'pointer', fontFamily:T.sans }}>+ Create one</button>
                </div>
            )}
            {filteredTemplates.length > 0 && (
                <SectionS title="Start from a template" subtitle="Pre-built report layouts you can customize" count={`${filteredTemplates.length} templates`}>
                    <div style={{ display:'grid', gridTemplateColumns:'repeat(3,1fr)', gap:10 }}>
                        {filteredTemplates.map(t=><TemplateCardS key={t.id} t={t}/>)}
                    </div>
                </SectionS>
            )}
            {filteredPinned.length===0 && filteredSaved.length===0 && filteredTemplates.length===0 && srchQ && (
                <div style={{ padding:'3rem', textAlign:'center', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>No reports match "{srchQ}"</div>
            )}
        </div>
    );
}
function RecommendationReport({ currentUser, canSeeAll, scopedRepNames = null, settings }) {
    // `isMobile` was read from the parent's scope, which this component does not
    // have — it threw on render at the grid below.
    const { isMobile } = useApp();
    const [data, setData] = React.useState(null);
    const [loading, setLoading] = React.useState(true);
    const [error, setError] = React.useState(null);
    const [selectedRep, setSelectedRep] = React.useState('');
    const [days, setDays] = React.useState(30);

    const allReps = canSeeAll
        ? visibleReps([...new Set((settings.users || []).filter(u => u.name).map(u => u.name))].sort(), scopedRepNames)
        : [currentUser];

    const fetchData = React.useCallback(async () => {
        setLoading(true); setError(null);
        try {
            const rep = canSeeAll ? (selectedRep || '') : currentUser;
            const params = new URLSearchParams({ days });
            if (rep) params.append('rep', rep);
            // dbFetch resolves to the RESPONSE for any status (18b1/18b3); the
            // endpoint returns { logs, summary } as a JSON body. Storing the
            // Response left data.summary undefined forever, so this report read
            // "No actions logged yet" over any number of rows (0.68).
            // The server's words with their ref, else "The server returned N." (state §0.249) — never "HTTP N"; an answer
            // with no summary is no answer, never "No actions logged yet".
            const res = await dbFetch(`/.netlify/functions/recommendation-log?${params}`);
            if (!res.ok) throw new Error(await readRefusal(res));
            const body = await res.json();
            if (!body || typeof body !== 'object' || !body.summary) throw new Error('Its answer could not be read.');
            setData(body);
        } catch (err) {
            setError(failureWords(err));
        } finally {
            setLoading(false);
        }
    }, [selectedRep, days, currentUser, canSeeAll]);

    React.useEffect(() => { fetchData(); }, [fetchData]);

    const actionTypeLabels = {
        stale:            'Stale deal',
        stuck:            'Stuck in stage',
        lapsed:           'Date lapsed',
        coverage:         'Low coverage',
        velocity:         'High velocity',
        task:             'Overdue task',
        silent:           'Deal gone silent',
        scoreDrop:        'Win chance fell to Critical',   // AI scoring batch 2C; before 17 Nov, Claude's score below 40
        'score-critical': 'Win chance critical',
        next_step:        'Claude next step',   // AI scoring batch 3: a next action Claude gave, and whether the deal moved after it
    };
    const outcomeColors = {
        resolved: { bg: 'rgba(77,107,61,0.12)', text: '#2e4a24', label: 'Resolved' },
        ignored:  { bg: 'rgba(184,115,51,0.1)', text: '#6b4820', label: 'Ignored' },
        pending:  { bg: 'rgba(58,90,122,0.08)', text: '#3a5a7a', label: 'Pending' },
    };
    const fmtCurrency = (v) => v >= 1000000 ? '$' + (v/1000000).toFixed(1) + 'M' : v >= 1000 ? '$' + Math.round(v/1000) + 'K' : '$' + Math.round(v||0).toLocaleString();
    const fmtDate = (d) => d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

    return (
        <div style={{ padding: '1.5rem' }}>
            {/* Controls */}
            <div style={{ display: 'flex', gap: '0.75rem', marginBottom: '1.5rem', alignItems: 'center', flexWrap: 'wrap' }}>
                {canSeeAll && (
                    <select value={selectedRep} onChange={e => setSelectedRep(e.target.value)}
                        style={{ fontSize: '0.8125rem', padding: '0.375rem 0.75rem', border: '1px solid #e6ddd0', borderRadius: '6px', fontFamily: 'inherit', color: '#2a2622' }}>
                        <option value="">All reps</option>
                        {allReps.map(r => <option key={r} value={r}>{r}</option>)}
                    </select>
                )}
                <select value={days} onChange={e => setDays(Number(e.target.value))}
                    style={{ fontSize: '0.8125rem', padding: '0.375rem 0.75rem', border: '1px solid #e6ddd0', borderRadius: '6px', fontFamily: 'inherit', color: '#2a2622' }}>
                    <option value={7}>Last 7 days</option>
                    <option value={30}>Last 30 days</option>
                    <option value={60}>Last 60 days</option>
                    <option value={90}>Last 90 days</option>
                </select>
                <button onClick={fetchData} style={{ fontSize: '0.8125rem', padding: '0.375rem 0.875rem', border: '1px solid #e6ddd0', borderRadius: '6px', background: '#fbf8f3', color: '#2a2622', cursor: 'pointer', fontFamily: 'inherit' }}>Refresh</button>
            </div>

            {loading && <div style={{ textAlign: 'center', padding: '3rem', color: '#8a8378', fontSize: '0.875rem' }}>Loading…</div>}
            {error && <div style={{ textAlign: 'center', padding: '2rem', color: '#9c3a2e', fontSize: '0.875rem' }}>Failed to load: {error}</div>}

            {!loading && !error && data && (
                <>
                {/* Summary cards */}
                {data.summary && data.summary.total > 0 ? (
                    <>
                    <div style={{ display: 'grid', gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)', gap: '10px', marginBottom: '1.5rem' }}>
                        {[
                            { val: data.summary.total, lbl: 'Total actions', color: '#2a2622' },
                            { val: data.summary.resolveRate != null ? data.summary.resolveRate + '%' : '—', lbl: 'Resolution rate', color: data.summary.resolveRate >= 60 ? '#2e4a24' : data.summary.resolveRate >= 35 ? '#7a6a48' : '#9c3a2e' },
                            { val: data.summary.resolved, lbl: 'Resolved', color: '#2e4a24' },
                            { val: data.summary.avgDays != null ? data.summary.avgDays + 'd' : '—', lbl: 'Avg days to resolve', color: '#3a5a7a' },
                        ].map(({ val, lbl, color }) => (
                            <div key={lbl} style={{ background: '#fbf8f3', border: '1px solid #e6ddd0', borderRadius: '8px', padding: '12px 14px' }}>
                                <div style={{ fontSize: '1.375rem', fontWeight: '700', color }}>{val}</div>
                                <div style={{ fontSize: '0.6875rem', color: '#8a8378', marginTop: '2px' }}>{lbl}</div>
                            </div>
                        ))}
                    </div>

                    {/* By type breakdown */}
                    {Object.keys(data.summary.byType || {}).length > 0 && (
                        <div style={{ marginBottom: '1.5rem' }}>
                            <div style={{ fontSize: '0.6875rem', fontWeight: '700', color: '#8a8378', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.75rem' }}>Effectiveness by action type</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: '8px' }}>
                                {Object.entries(data.summary.byType).map(([type, stats]) => {
                                    const rate = stats.total > 0 ? Math.round((stats.resolved / stats.total) * 100) : 0;
                                    return (
                                        <div key={type} style={{ background: '#fbf8f3', border: '1px solid #e6ddd0', borderRadius: '8px', padding: '10px 12px' }}>
                                            <div style={{ fontSize: '0.8125rem', fontWeight: '600', color: '#2a2622', marginBottom: '6px' }}>{actionTypeLabels[type] || type}</div>
                                            <div style={{ height: '4px', background: '#f5efe3', borderRadius: '2px', marginBottom: '6px' }}>
                                                <div style={{ height: '100%', width: rate + '%', background: rate >= 60 ? '#4d6b3d' : rate >= 35 ? '#b87333' : '#9c3a2e', borderRadius: '2px' }} />
                                            </div>
                                            <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', color: '#8a8378' }}>
                                                <span>{rate}% resolved</span>
                                                <span>{stats.resolved}/{stats.total}</span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* Log table */}
                    <div style={{ fontSize: '0.6875rem', fontWeight: '700', color: '#8a8378', textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.75rem' }}>Action history</div>
                    <div style={{ border: '1px solid #e6ddd0', borderRadius: '8px', overflow: 'hidden' }}>
                        <div style={{ overflowX: 'auto', WebkitOverflowScrolling: 'touch' }}>
<table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
                            <thead>
                                <tr style={{ background: '#fbf8f3', borderBottom: '1px solid #e6ddd0' }}>
                                    {['Date', 'Rep', 'Type', 'Deal', 'Revenue', 'Signal', 'Outcome', 'Days'].map(h => (
                                        <th key={h} style={{ padding: '8px 12px', textAlign: 'left', fontSize: '0.6875rem', fontWeight: '700', color: '#8a8378', whiteSpace: 'nowrap' }}>{h}</th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody>
                                {data.logs.map((log, i) => {
                                    const oc = outcomeColors[log.outcome] || outcomeColors.pending;
                                    return (
                                        <tr key={log.id} style={{ borderBottom: i < data.logs.length-1 ? '1px solid #f5efe3' : 'none', background: i % 2 === 0 ? '#fff' : '#fbf8f3' }}>
                                            <td style={{ padding: '8px 12px', color: '#8a8378', whiteSpace: 'nowrap' }}>{fmtDate(log.dismissedAt)}</td>
                                            <td style={{ padding: '8px 12px', color: '#2a2622', whiteSpace: 'nowrap' }}>{log.repName}</td>
                                            <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                                                <span style={{ background: '#f5efe3', color: '#5a544c', fontSize: '0.6875rem', padding: '2px 8px', borderRadius: '4px', fontWeight: '600' }}>
                                                    {actionTypeLabels[log.actionType] || log.actionType}
                                                </span>
                                            </td>
                                            <td style={{ padding: '8px 12px', color: '#2a2622', maxWidth: '160px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{log.dealName || '—'}</td>
                                            <td style={{ padding: '8px 12px', color: '#8a8378', whiteSpace: 'nowrap' }}>{log.arrAtRisk ? fmtCurrency(log.arrAtRisk) : '—'}</td>
                                            <td style={{ padding: '8px 12px', color: '#8a8378', maxWidth: '200px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={log.signal}>{log.signal || '—'}</td>
                                            <td style={{ padding: '8px 12px', whiteSpace: 'nowrap' }}>
                                                <span style={{ background: oc.bg, color: oc.text, fontSize: '0.6875rem', padding: '2px 8px', borderRadius: '999px', fontWeight: '600' }}>{oc.label}</span>
                                            </td>
                                            <td style={{ padding: '8px 12px', color: '#8a8378', whiteSpace: 'nowrap' }}>{log.daysToResolve != null ? log.daysToResolve + 'd' : '—'}</td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
</div>
                    </div>
                    </>
                ) : (
                    <div style={{ textAlign: 'center', padding: '3rem', color: '#8a8378', fontSize: '0.875rem', border: '1px dashed #e6ddd0', borderRadius: '8px' }}>
                        No actions logged yet. Actions are recorded when you dismiss recommendations on the home screen, or when pipeline-alerts sends automated alerts.
                    </div>
                )}
                </>
            )}
        </div>
    );
}

// ─────────────────────────────────────────────────────────────
//  Activity History Tab — Account History + Contact History
// ─────────────────────────────────────────────────────────────
// ── Contact Row Kebab Menu ────────────────────────────────────────────────────
// Kebab for each contact row in the Opp History contacts table.
// Must be module-scope (not defined inside the render loop) to prevent remount.
// Renders the dropdown via a portal-style fixed div so it escapes table overflow.
function ContactRowKebab({ contact, buyerPersonas, onRemove, onSetPersona }) {
    const [open,       setOpen]       = React.useState(false);
    const [rect,       setRect]       = React.useState(null);
    const [showPersona,setShowPersona]= React.useState(false);
    const btnRef = React.useRef();


    const toggle = (e) => {
        e.stopPropagation();
        if (open) { setOpen(false); setRect(null); setShowPersona(false); return; }
        const r = btnRef.current?.getBoundingClientRect();
        if (r) setRect(r);
        setOpen(true);
        setShowPersona(false);
    };

    // Closes on a mousedown outside it and its ⋮, and on a scroll (state §0.230): a click listener
    // never heard a click on another row's ⋮ — its toggle stops the click — so two stayed open;
    // drawn fixed where it opened, a scroll left it behind. Escape closes it, the one on top only.
    const menuRef = React.useRef(null);
    const close = React.useCallback(() => { setOpen(false); setRect(null); setShowPersona(false); }, []);
    React.useEffect(() => {
        if (!open) return undefined;
        const onDown = (e) => { if ((btnRef.current && btnRef.current.contains(e.target)) || (menuRef.current && menuRef.current.contains(e.target))) return; close(); };
        document.addEventListener('mousedown', onDown);
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
    }, [open, close]);
    useLocalLayer(open, { onClose: close });

    const menuStyle = rect ? {
        position: 'fixed',
        top:  rect.bottom + 4,
        left: rect.right - (showPersona ? 180 : 160),
        zIndex: 9999,
        background: T.surface,
        border: `1px solid ${T.borderStrong}`,
        borderRadius: 6,
        boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
        minWidth: showPersona ? 180 : 160,
        fontFamily: T.sans,
        overflow: 'hidden',
    } : null;

    const itemStyle = (danger) => ({
        padding: '9px 14px', fontSize: 12.5, cursor: 'pointer',
        color: danger ? T.danger : T.ink, display: 'flex',
        alignItems: 'center', gap: 8, userSelect: 'none',
        transition: 'background 80ms',
    });

    return (
        <>
            <button ref={btnRef} onClick={toggle}
                style={{ background:'none', border:'none', cursor:'pointer', padding:'4px 6px',
                    borderRadius:4, color: T.inkMuted, fontSize:16, lineHeight:1,
                    display:'flex', alignItems:'center', justifyContent:'center' }}>
                ⋮
            </button>
            {open && rect && menuStyle && (
                <div ref={menuRef} style={menuStyle} onClick={e => e.stopPropagation()}>
                    {!showPersona ? (
                        <>
                            <div style={itemStyle(false)}
                                onMouseEnter={e=>e.currentTarget.style.background='#f5efe3'}
                                onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                                onClick={() => { setShowPersona(true); }}>
                                <span>🎭</span> Buyer Persona
                                <span style={{ marginLeft:'auto', fontSize:10, color:T.inkMuted }}>▶</span>
                            </div>
                            <div style={{ borderTop:`1px solid ${T.border}` }}/>
                            <div style={itemStyle(true)}
                                onMouseEnter={e=>e.currentTarget.style.background='#f5efe3'}
                                onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                                onClick={() => { setOpen(false); onRemove(contact); }}>
                                <span>✕</span> Remove from deal
                            </div>
                        </>
                    ) : (
                        <>
                            <div style={{ padding:'8px 14px 6px', fontSize:10, fontWeight:700,
                                color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.5,
                                borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', gap:6 }}>
                                <span style={{ cursor:'pointer', color:T.inkMid }}
                                    onClick={() => setShowPersona(false)}>◀</span>
                                Assign persona
                            </div>
                            {(buyerPersonas||[]).map(p => {
                                const active = (contact.buyerPersona === p.id || contact.buyerPersona === p.name);
                                return (
                                    <div key={p.id} style={{ ...itemStyle(false), gap:10 }}
                                        onMouseEnter={e=>e.currentTarget.style.background='#f5efe3'}
                                        onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                                        onClick={() => { setOpen(false); onSetPersona(contact, p.id); }}>
                                        <span style={{ width:14, height:14, borderRadius:'50%',
                                            background: p.color || T.inkMuted, flexShrink:0,
                                            display:'inline-block' }}/>
                                        <span>{p.name}</span>
                                        {active && <span style={{ marginLeft:'auto', fontSize:11, color:p.color || T.inkMuted }}>✓</span>}
                                    </div>
                                );
                            })}
                            {(!buyerPersonas||buyerPersonas.length===0) && (
                                <div style={{ padding:'10px 14px', fontSize:12, color:T.inkMuted, fontStyle:'italic' }}>
                                    No personas configured
                                </div>
                            )}
                        </>
                    )}
                </div>
            )}
        </>
    );
}


// Inline picker rendered below the section header. Shows all org contacts not
// already on the deal. Search + multi-select + Save PUTs updated contactIds.
function AddContactToOppPanel({ opp, allContacts, onSave, onCancel, saving }) {
    const alreadyIds = new Set(opp?.contactIds || []);
    const [search,   setSearch]   = React.useState('');
    const [selected, setSelected] = React.useState(new Set());
    const searchRef = React.useRef();

    React.useEffect(() => { searchRef.current?.focus(); }, []);


    const available = (allContacts || []).filter(c => {
        if (alreadyIds.has(c.id)) return false;
        if (!search.trim()) return true;
        const tokens = search.toLowerCase().split(/\s+/).filter(Boolean);
        const hay = [
            (c.firstName||''), (c.lastName||''),
            ((c.firstName||'')+' '+(c.lastName||'')),
            (c.company||''), (c.email||''), (c.title||''),
        ].join(' ').toLowerCase();
        return tokens.every(t => hay.includes(t));
    });

    const toggle = (id) => setSelected(prev => {
        const next = new Set(prev);
        next.has(id) ? next.delete(id) : next.add(id);
        return next;
    });

    return (
        <div style={{ borderTop:`1px solid ${T.border}`, background:T.surface2, padding:'14px 22px' }}>
            <div style={{ marginBottom:10, fontSize:12, fontWeight:700, color:T.inkMid, fontFamily:T.sans }}>
                Select contacts to add to this deal
            </div>
            {/* Search */}
            <input
                ref={searchRef}
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search contacts by name, company, email…"
                style={{ width:'100%', boxSizing:'border-box', padding:'7px 10px', fontSize:12.5,
                    border:`1px solid ${T.borderStrong}`, borderRadius:4, background:T.surface,
                    color:T.ink, fontFamily:T.sans, outline:'none', marginBottom:10 }}
            />
            {/* Contact list */}
            <div style={{ maxHeight:220, overflowY:'auto', border:`1px solid ${T.border}`, borderRadius:4,
                background:T.surface, marginBottom:12 }}>
                {available.length === 0 ? (
                    <div style={{ padding:'16px', fontSize:12.5, color:T.inkMuted, fontStyle:'italic',
                        textAlign:'center', fontFamily:T.sans }}>
                        {search.trim() ? 'No contacts match that search.' : 'All contacts are already on this deal.'}
                    </div>
                ) : available.map((c, i) => {
                    const fullName = ((c.firstName||'')+' '+(c.lastName||'')).trim() || c.name || '—';
                    const initials = fullName.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();
                    const checked = selected.has(c.id);
                    return (
                        <div key={c.id} onClick={() => toggle(c.id)}
                            style={{ display:'flex', alignItems:'center', gap:10, padding:'9px 14px',
                                cursor:'pointer', borderBottom: i < available.length-1 ? `1px solid ${T.border}` : 'none',
                                background: checked ? `${T.goldInk}10` : 'transparent',
                                transition:'background 100ms' }}
                            onMouseEnter={e => { if (!checked) e.currentTarget.style.background = T.surface2; }}
                            onMouseLeave={e => { e.currentTarget.style.background = checked ? `${T.goldInk}10` : 'transparent'; }}>
                            <input type="checkbox" checked={checked} onChange={() => toggle(c.id)}
                                onClick={e => e.stopPropagation()}
                                style={{ width:14, height:14, accentColor:T.goldInk, flexShrink:0, cursor:'pointer' }}/>
                            <div style={{ width:28, height:28, borderRadius:'50%', background:T.ink, color:'#fbf8f3',
                                fontSize:10, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                {initials}
                            </div>
                            <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontSize:12.5, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{fullName}</div>
                                <div style={{ fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>
                                    {[c.title, c.company].filter(Boolean).join(' · ') || c.email || '—'}
                                </div>
                            </div>
                        </div>
                    );
                })}
            </div>
            {/* Footer */}
            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                <button onClick={onCancel} disabled={saving}
                    style={{ padding:'7px 16px', fontSize:12.5, fontWeight:600, borderRadius:4,
                        border:`1px solid ${T.borderStrong}`, background:T.surface, color:T.inkMid,
                        cursor:'pointer', fontFamily:T.sans }}>
                    Cancel
                </button>
                <button
                    onClick={() => onSave([...selected])}
                    disabled={selected.size === 0 || saving}
                    style={{ padding:'7px 18px', fontSize:12.5, fontWeight:700, borderRadius:4,
                        border:'none', background: selected.size === 0 ? T.border : T.ink,
                        color: selected.size === 0 ? T.inkMuted : '#fbf8f3',
                        cursor: selected.size === 0 ? 'default' : 'pointer', fontFamily:T.sans,
                        transition:'background 150ms' }}>
                    {saving ? 'Saving…' : `Add ${selected.size > 0 ? selected.size : ''} contact${selected.size !== 1 ? 's' : ''}`}
                </button>
                {selected.size > 0 && (
                    <span style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>
                        {selected.size} selected
                    </span>
                )}
            </div>
        </div>
    );
}

// Module scope. Declared inside ActivityHistoryTab it was a new component type on
// every render, and its search input sets state in the PARENT — so each keystroke
// remounted it. `autoFocus` masked outright focus loss, but the caret still jumped
// to the end of the field mid-word.
//
// Everything it needs already arrives as a prop, so nothing had to be re-threaded.
// Hoisted out of ActivityHistoryTab. EntitySelector sits at module scope (it owns
// an <input autoFocus>, so it must not be redeclared per render — 16) but it read
// T from ActivityHistoryTab's closure, which module scope does not have. That threw
// "T is not defined" and took down the whole Reports tab behind the error boundary.
//
// The object is a pure literal with no local dependencies, so hoisting it is
// behaviour-neutral and both scopes now resolve the same T. check-tdz's
// shouty-constant escape had been skipping the name outright; see 18b0.

const EntitySelector = ({ label, selected, filtered, search, setSearch, open, setOpen, onSelect, refEl, nameOf }) => (
    <div ref={refEl} style={{ position:'relative', minWidth:260 }}>
        <div onClick={() => setOpen(o=>!o)} style={{ display:'flex', alignItems:'center', gap:8, padding:'7px 12px', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, cursor:'pointer', fontSize:13, color:T.ink, fontFamily:T.sans }}>
            <span style={{ flex:1, fontWeight: selected ? 500 : 400, color: selected ? T.ink : T.inkMuted }}>{selected ? nameOf(selected) : `Type to search ${label}s…`}</span>
            <span style={{ fontSize:9, color:T.inkMuted }}>▾</span>
        </div>
        {open && (
            <div style={{ position:'absolute', top:'100%', left:0, right:0, marginTop:3, zIndex:200, background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, boxShadow:'0 8px 24px rgba(42,38,34,0.12)', overflow:'hidden', maxHeight:260, display:'flex', flexDirection:'column' }}>
                <div style={{ padding:'8px 10px', borderBottom:`1px solid ${T.border}` }}>
                    <input autoFocus value={search} onChange={e=>setSearch(e.target.value)} placeholder={`Search ${label}s…`} style={{ width:'100%', border:'none', outline:'none', fontSize:12, color:T.ink, background:'transparent', fontFamily:T.sans }} />
                </div>
                <div style={{ overflowY:'auto', flex:1 }}>
                    {filtered.length === 0 ? (
                        <div style={{ padding:'12px', fontSize:12, color:T.inkMuted, fontFamily:T.sans }}>No results.</div>
                    ) : filtered.map(item => (
                        <div key={item.id} onClick={() => { onSelect(item.id); setOpen(false); setSearch(''); }}
                            style={{ padding:'8px 12px', fontSize:13, color:T.ink, cursor:'pointer', fontFamily:T.sans, background: item.id === (selected?.id) ? T.surface2 : 'transparent', fontWeight: item.id === (selected?.id) ? 600 : 400 }}
                            onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                            onMouseLeave={e=>e.currentTarget.style.background=item.id===(selected?.id)?T.surface2:'transparent'}>
                            {nameOf(item)}
                        </div>
                    ))}
                </div>
            </div>
        )}
    </div>
);

function ActivityHistoryTab({ accounts, contacts, activities, opportunities, tasks, currentUser, userRole, settings, canSeeAll, onSaveReport }) {
    // Same: read from the parent's closure, absent here.
    const { setViewingAccount } = useApp();

    const [historySubTab, setHistorySubTab] = React.useState('account');
    const [selectedAccountId, setSelectedAccountId] = React.useState('');
    const [selectedContactId, setSelectedContactId] = React.useState('');
    const [selectedOppId,     setSelectedOppId]     = React.useState('');
    // The deal shown now, read by an answer to "Contacts on this deal" (state §0.245, the review): an answer that lands
    // after the member picked another deal sets nothing and says nothing — never the last deal's words or list on this one.
    const shownOppIdRef = React.useRef(''); shownOppIdRef.current = selectedOppId;
    const [showAddContact,    setShowAddContact]    = React.useState(false);
    const [addContactSaving,  setAddContactSaving]  = React.useState(false);
    const [localContactIds,   setLocalContactIds]   = React.useState(null);
    const [localPersonaMap,   setLocalPersonaMap]   = React.useState({}); // contactId → personaId override
    // One buyer persona save at a time per contact (state §0.245, the review): a second pick while the first is out
    // sends nothing — two refused picks put back the first pick, never stored.
    const personaSavingRef = React.useRef(new Set());
    // A refused add, remove or buyer persona on "Contacts on this deal" (state §0.245, Q6): one banner in that section,
    // kept until its Close — never on a timer; a landed change clears it, and so does picking another deal.
    const [dealContactsError, setDealContactsError] = React.useState('');
    const [period, setPeriod] = React.useState('6months');
    const [oppPeriod, setOppPeriod] = React.useState('all');
    const [showFilter, setShowFilter] = React.useState('all');
    const [accSearch, setAccSearch] = React.useState('');
    const [conSearch, setConSearch] = React.useState('');
    const [oppSearch, setOppSearch] = React.useState('');
    const [accOpen, setAccOpen] = React.useState(false);
    const [conOpen, setConOpen] = React.useState(false);
    const [oppOpen, setOppOpen] = React.useState(false);
    const accRef = React.useRef(null);
    const conRef = React.useRef(null);
    const oppRef = React.useRef(null);

    const currentUserName = currentUser?.name || currentUser || '';
    const isAdmin = userRole === 'Admin';
    const isManager = userRole === 'Manager';
    // A Dispatcher reads every account and contact (§0.151), as an Admin does.
    const seesAllRecords = isAdmin || isManager || isDispatcher(userRole);

    // ── Close dropdowns on outside click ──────────────────────
    React.useEffect(() => {
        const handler = (e) => {
            if (accRef.current && !accRef.current.contains(e.target)) setAccOpen(false);
            if (conRef.current && !conRef.current.contains(e.target)) setConOpen(false);
            if (oppRef.current && !oppRef.current.contains(e.target)) setOppOpen(false);
        };
        document.addEventListener('mousedown', handler);
        return () => document.removeEventListener('mousedown', handler);
    }, []);
    // Escape closes each picker, the one on top only (state §0.230).
    useLocalLayer(accOpen, { onClose: () => setAccOpen(false) });
    useLocalLayer(conOpen, { onClose: () => setConOpen(false) });
    useLocalLayer(oppOpen, { onClose: () => setOppOpen(false) });

    // ── Period cutoff ──────────────────────────────────────────
    const periodCutoff = React.useMemo(() => {
        const now = new Date();
        if (period === '1month')  { const d = new Date(now); d.setMonth(d.getMonth()-1); return d; }
        if (period === '6months') { const d = new Date(now); d.setMonth(d.getMonth()-6); return d; }
        if (period === '1year')   { const d = new Date(now); d.setFullYear(d.getFullYear()-1); return d; }
        return null; // all time
    }, [period]);

    const inPeriod = (dateStr) => {
        if (!periodCutoff || !dateStr) return true;
        return new Date(dateStr) >= periodCutoff;
    };

    // ── Access-controlled account list ────────────────────────
    const visibleAccounts = React.useMemo(() => {
        // The live accounts (state §0.209): one merged into another is listed nowhere.
        const all = unarchived(accounts);
        if (seesAllRecords) return all;
        // Rep: only accounts they own or are on the team for
        const myTeam = (() => {
            const me = (settings?.users || []).find(u => u.name === currentUserName);
            if (!me?.team) return new Set([currentUserName]);
            const members = (settings?.users || []).filter(u => u.team === me.team).map(u => u.name);
            return new Set(members);
        })();
        return all.filter(a => {
            const owner = a.accountOwner || a.assignedRep || '';
            return myTeam.has(owner);
        });
    }, [accounts, seesAllRecords, currentUserName, settings]);

    // ── Access-controlled contact list ────────────────────────
    const visibleContacts = React.useMemo(() => {
        // The live contacts (state §0.209): one merged into another is listed nowhere.
        const all = unarchived(contacts);
        if (seesAllRecords) return all;
        const myTeam = (() => {
            const me = (settings?.users || []).find(u => u.name === currentUserName);
            if (!me?.team) return new Set([currentUserName]);
            const members = (settings?.users || []).filter(u => u.team === me.team).map(u => u.name);
            return new Set(members);
        })();
        return all.filter(c => {
            const owner = c.assignedRep || c.accountOwner || '';
            return myTeam.has(owner) || !owner;
        });
    }, [contacts, seesAllRecords, currentUserName, settings]);

    // No auto-select — user must choose an account/contact

    const selectedAccount = visibleAccounts.find(a => a.id === selectedAccountId) || null;
    const selectedContact = visibleContacts.find(c => c.id === selectedContactId) || null;

    // ── Filtered account/contact lists for search ──────────────
    const filteredAccounts = React.useMemo(() => {
        if (!accSearch.trim()) return visibleAccounts;
        const q = accSearch.toLowerCase();
        return visibleAccounts.filter(a => (a.name||'').toLowerCase().includes(q));
    }, [visibleAccounts, accSearch]);

    const filteredContacts = React.useMemo(() => {
        if (!conSearch.trim()) return visibleContacts;
        const q = conSearch.toLowerCase();
        return visibleContacts.filter(c => ((c.firstName||'')+' '+(c.lastName||'')+' '+(c.company||'')).toLowerCase().includes(q));
    }, [visibleContacts, conSearch]);

    // ── Build event feed for selected account ─────────────────
    // What belongs to an account is accountRecords.js's one rule (state §0.339; Jeff, 7 Dec: "Account, deals,
    // contacts") — the Accounts tab's and the account rail's too — read for the account alone. The links are worked
    // out once over the whole lists: an id merged into another stands for the one it was merged into (state §0.209).
    const links = React.useMemo(() => accountLinks({ accounts, deals: opportunities, contacts }), [accounts, opportunities, contacts]);
    const accountEvents = React.useMemo(() => {
        if (!selectedAccount) return [];
        const events = [];

        // Its deals: by the deal's link — this account, or one merged into it — and an old deal with no link on the ONE
        // live account of its name, never twins (pickLink.js accountForDeal; state §0.209, Jeff, 18 Oct: "Fix both
        // now"; §0.339, "Neither twin"). UKG's two "Shell - Port Allen" each read their own.
        const liveId = links.liveOf(selectedAccount.id);
        const accOppsAll = (opportunities || []).filter(o => !!liveId && links.dealAccountOf(o.id) === liveId);
        const accOppIds = new Set(accOppsAll.map(o => o.id));

        // Activities on the account, on one of its deals, or naming one of its contacts (the rail's Activity History)
        (activities || []).forEach(a => {
            const linkedByOpp = a.opportunityId && accOppIds.has(a.opportunityId);
            if (!belongsToAccount(a, selectedAccount.id, links)) return;
            const opp = linkedByOpp ? accOppsAll.find(o => o.id === a.opportunityId) : null;
            events.push({
                id: 'act_' + a.id,
                date: a.date || a.createdAt || '',
                created: a.createdAt || '',
                type: 'activity',
                actType: a.type || 'Activity',
                label: a.subject || a.type || 'Activity',
                sub: a.notes || a.outcome || (opp ? opp.opportunityName || opp.name : '') || '',
                rep: a.author || '',
                amount: null,
            });
        });

        // Tasks by the same rule: on the account, one of its deals, or a contact of it (its contactId or chips)
        (tasks || []).forEach(t => {
            if (!belongsToAccount(t, selectedAccount.id, links)) return;
            events.push({
                id: 'task_' + t.id,
                date: taskDay(t),
                created: t.createdAt || '',
                type: 'task',
                actType: t.completed ? 'Task Done' : 'Task',
                label: t.title || t.subject || 'Task',
                sub: t.description || '',
                rep: t.assignedTo || '',
                amount: null,
                done: !!t.completed,
            });
        });

        // Opportunities linked to this account
        accOppsAll.forEach(o => {
            if (o.stage === 'Closed Won') {
                events.push({
                    id: 'opp_won_' + o.id,
                    date: o.closedAt || o.closeDate || o.updatedAt || '',
                    type: 'won', actType: 'Won',
                    label: o.opportunityName || o.name || 'Deal',
                    sub: o.stage, rep: o.salesRep || o.assignedTo || '',
                    amount: parseFloat(o.arr||o.revenue||0)||0,
                });
            } else if (o.stage === 'Closed Lost') {
                events.push({
                    id: 'opp_lost_' + o.id,
                    date: o.closedAt || o.closeDate || o.updatedAt || '',
                    type: 'lost', actType: 'Lost',
                    label: o.opportunityName || o.name || 'Deal',
                    sub: lossBucketOf(o, ''), rep: o.salesRep || o.assignedTo || '',
                    amount: parseFloat(o.arr||o.revenue||0)||0,
                });
            } else {
                events.push({
                    id: 'opp_open_' + o.id,
                    date: o.createdAt || o.closeDate || '',
                    type: 'deal', actType: 'Deal',
                    label: o.opportunityName || o.name || 'Deal',
                    sub: o.stage, rep: o.salesRep || o.assignedTo || '',
                    amount: parseFloat(o.arr||o.revenue||0)||0,
                });
            }
        });

        return events
            .filter(e => inPeriod(e.date))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }, [selectedAccount, activities, tasks, opportunities, links, period, periodCutoff]);

    // ── Build event feed for selected contact ─────────────────
    const contactEvents = React.useMemo(() => {
        if (!selectedContact) return [];
        // Every contact merged into this one too (state §0.209): a contact merge moves activities' and tasks' contactId,
        // not their contactIds or chips (OPEN_ITEMS §4.7), so what still names the merged-away contact is this one's
        // history; an Undo, the lists read again, takes it off.
        const cIds = [...standsFor(selectedContact, contacts)];
        const events = [];

        // Opps this contact is linked to
        const conOppsAll = (opportunities || []).filter(o => {
            const ids = Array.isArray(o.contactIds) ? o.contactIds : [];
            return ids.some(id => cIds.includes(id));
        });
        const conOppIds = new Set(conOppsAll.map(o => o.id));

        // Activities: linked via opportunityId on a contact opp, or directly by contactId/name/contactSearch
        (activities || []).forEach(a => {
            const linkedByOpp  = a.opportunityId && conOppIds.has(a.opportunityId);
            if (!cIds.some(id => linkedToContact(a, id, conOppIds))) return;
            const opp = linkedByOpp ? conOppsAll.find(o => o.id === a.opportunityId) : null;
            events.push({
                id: 'act_' + a.id,
                date: a.date || a.createdAt || '',
                created: a.createdAt || '',
                type: 'activity', actType: a.type || 'Activity',
                label: a.subject || a.type || 'Activity',
                sub: a.notes || a.outcome || (opp ? opp.opportunityName || opp.name : '') || '',
                rep: a.author || '',
                amount: null,
            });
        });

        // Tasks: linked via opportunityId on a contact opp, or directly
        (tasks || []).forEach(t => {
            if (!cIds.some(id => linkedToContact(t, id, conOppIds))) return;
            events.push({
                id: 'task_' + t.id,
                date: taskDay(t),
                created: t.createdAt || '',
                type: 'task', actType: t.completed ? 'Task Done' : 'Task',
                label: t.title || t.subject || 'Task',
                sub: t.description || '',
                rep: t.assignedTo || '',
                amount: null, done: !!t.completed,
            });
        });

        // Opportunities
        conOppsAll.forEach(o => {
            if (o.stage === 'Closed Won') {
                events.push({ id:'opp_won_'+o.id, date:o.closedAt||o.closeDate||o.updatedAt||'', type:'won', actType:'Won', label:o.opportunityName||o.name||'Deal', sub:o.stage, rep:o.salesRep||o.assignedTo||'', amount:parseFloat(o.arr||o.revenue||0)||0 });
            } else if (o.stage === 'Closed Lost') {
                events.push({ id:'opp_lost_'+o.id, date:o.closedAt||o.closeDate||o.updatedAt||'', type:'lost', actType:'Lost', label:o.opportunityName||o.name||'Deal', sub:lossBucketOf(o, ''), rep:o.salesRep||o.assignedTo||'', amount:parseFloat(o.arr||o.revenue||0)||0 });
            } else {
                events.push({ id:'opp_open_'+o.id, date:o.createdAt||o.closeDate||'', type:'deal', actType:'Deal', label:o.opportunityName||o.name||'Deal', sub:o.stage, rep:o.salesRep||o.assignedTo||'', amount:parseFloat(o.arr||o.revenue||0)||0 });
            }
        });

        return events
            .filter(e => inPeriod(e.date))
            .sort((a, b) => (b.date || '').localeCompare(a.date || ''));
    }, [selectedContact, activities, tasks, opportunities, contacts, period, periodCutoff]);

    // ── KPIs ───────────────────────────────────────────────────
    const buildKpis = (events, oppsForEntity) => {
        // Tasks count as activity engagement on the account/contact rollup, alongside
        // logged Calls/Emails/Meetings. Deals stay separate (Open/Won/Lost KPIs).
        const acts   = events.filter(e => e.type === 'activity' || e.type === 'task');
        const tasksDone = events.filter(e => e.type === 'task' && e.done);
        const won    = oppsForEntity.filter(o => o.stage === 'Closed Won');
        const lost   = oppsForEntity.filter(o => o.stage === 'Closed Lost');
        const open   = oppsForEntity.filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
        const wonVal = won.reduce((s, o) => s + (parseFloat(o.arr||o.revenue||0)||0), 0);
        const lostVal= lost.reduce((s, o) => s + (parseFloat(o.arr||o.revenue||0)||0), 0);
        const openVal= open.reduce((s, o) => s + (parseFloat(o.arr||o.revenue||0)||0), 0);
        return { acts: acts.length, tasksDone: tasksDone.length, won: won.length, wonVal, lost: lost.length, lostVal, open: open.length, openVal };
    };

    const fmtMoney = (n) => n >= 1e6 ? '$'+(n/1e6).toFixed(1)+'M' : n >= 1e3 ? '$'+Math.round(n/1e3)+'K' : n > 0 ? '$'+Math.round(n) : '$0';

    const accOpps = React.useMemo(() => {
        if (!selectedAccount) return [];
        // By the deal's account link — this account, or one merged into it — and an old deal with none on the ONE live
        // account of its name, never twins (state §0.209; §0.339) — the timeline's deals.
        const liveId = links.liveOf(selectedAccount.id);
        return (opportunities||[]).filter(o => !!liveId && links.dealAccountOf(o.id) === liveId && inPeriod(o.createdAt||o.closeDate||''));
    }, [selectedAccount, opportunities, links, period, periodCutoff]);

    const conOpps = React.useMemo(() => {
        if (!selectedContact) return [];
        // Its deals and those naming a contact merged into it (state §0.209).
        const conIds = standsFor(selectedContact, contacts);
        return (opportunities||[]).filter(o => (Array.isArray(o.contactIds) ? o.contactIds.some(id => conIds.has(id)) : false) && inPeriod(o.createdAt||o.closeDate||''));
    }, [selectedContact, opportunities, contacts, period, periodCutoff]);

    // ── Filter events by showFilter ────────────────────────────
    const filterEvents = (events) => {
        if (showFilter === 'all') return events;
        if (showFilter === 'activities') return events.filter(e => e.type === 'activity');
        if (showFilter === 'tasks')      return events.filter(e => e.type === 'task');
        if (showFilter === 'deals')      return events.filter(e => ['won','lost','deal'].includes(e.type));
        if (showFilter === 'notes')      return events.filter(e => e.actType === 'Note');
        return events;
    };

    // Parse a date value safely. A bare YYYY-MM-DD is read at LOCAL noon — never
    // `new Date('YYYY-MM-DD')`, which is parsed as UTC midnight and renders as the
    // previous evening in zones behind UTC (that both shifted the day bucket and
    // fabricated the bogus uniform time). Full timestamps parse as-is.
    const parseLocal = (v) => {
        if (!v) return null;
        const s = String(v);
        const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(s + 'T12:00:00') : new Date(s);
        return isNaN(d.getTime()) ? null : d;
    };

    // ── Group events by date bucket ────────────────────────────
    const groupByDate = (events) => {
        const today = new Date(); today.setHours(0,0,0,0);
        const yesterday = new Date(today); yesterday.setDate(today.getDate()-1);
        const weekAgo = new Date(today); weekAgo.setDate(today.getDate()-7);
        const monthAgo = new Date(today); monthAgo.setMonth(today.getMonth()-1);
        const groups = {};
        const order = [];
        events.forEach(e => {
            const d = parseLocal(e.date);
            let bucket = 'Older';
            if (d) {
                const day = new Date(d); day.setHours(0,0,0,0);
                if (day.getTime() === today.getTime())     bucket = 'Today';
                else if (day.getTime() === yesterday.getTime()) bucket = 'Yesterday';
                else if (day >= weekAgo)  bucket = 'This week';
                else if (day >= monthAgo) bucket = 'Last month';
            }
            if (!groups[bucket]) { groups[bucket] = []; order.push(bucket); }
            groups[bucket].push(e);
        });
        return order.filter((v,i,a) => a.indexOf(v) === i).map(k => ({ bucket: k, events: groups[k] }));
    };

    // ── Event type display config ──────────────────────────────
    const typeConfig = {
        activity: { bg: '#f0ece4', ink: '#5a544c' },
        task:     { bg: '#f5efe3', ink: '#7a6a48' },
        won:      { bg: 'rgba(77,107,61,0.12)', ink: '#4d6b3d' },
        lost:     { bg: 'rgba(156,58,46,0.10)', ink: '#9c3a2e' },
        deal:     { bg: 'rgba(58,90,122,0.10)', ink: '#3a5a7a' },
    };
    const typeLabels = { Call:'CALL', Email:'EMAIL', Meeting:'MEETING', Task:'TASK', 'Task Done':'TASK DONE', Won:'WON', Lost:'LOST', Deal:'DEAL', Note:'NOTE', Activity:'ACTIVITY', Quote:'QUOTE' };

    const EventRow = ({ event }) => {
        const cfg = typeConfig[event.type] || typeConfig.activity;
        const label = typeLabels[event.actType] || (event.actType||'').toUpperCase().slice(0,12);
        // Clock time comes from the real logged timestamp (createdAt). Only fall back
        // to `date` if it itself carries a time component — a date-only value has no
        // real time of day to display.
        const tsRaw = event.created || (/\dT\d/.test(String(event.date)) ? event.date : '');
        const tsDate = tsRaw ? new Date(tsRaw) : null;
        const timeStr = (tsDate && !isNaN(tsDate.getTime()))
            ? tsDate.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',hour12:true}).toLowerCase()
            : '';
        return (
            <div style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 0', borderBottom:`1px solid ${T.border}` }}>
                <div style={{ width:42, fontSize:11, color:T.inkMuted, fontFamily:T.sans, flexShrink:0, paddingTop:2, textAlign:'right' }}>{timeStr}</div>
                <div style={{ width:36, height:36, borderRadius:'50%', background:cfg.bg, border:`1.5px solid ${T.borderStrong}`, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                    <span style={{ fontSize:11, color:cfg.ink }}>
                        {event.type==='won'?'★':event.type==='lost'?'✕':event.type==='task'?'✓':event.type==='deal'?'◈':'●'}
                    </span>
                </div>
                <div style={{ flex:1, minWidth:0 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                        <span style={{ display:'inline-block', padding:'2px 7px', background:cfg.bg, color:cfg.ink, fontSize:10, fontWeight:700, borderRadius:999, letterSpacing:0.5, fontFamily:T.sans }}>{label}</span>
                        <span style={{ fontSize:13, color:T.ink, fontWeight:500, fontFamily:T.sans }}>{event.label}</span>
                        {event.amount > 0 && <span style={{ fontSize:12, fontWeight:700, color: event.type==='won' ? T.ok : event.type==='lost' ? T.danger : T.inkMid, fontFamily:T.sans, marginLeft:'auto' }}>{fmtMoney(event.amount)}</span>}
                    </div>
                    {event.sub && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{event.sub}</div>}
                    {event.rep && <div style={{ fontSize:11, color:T.inkMuted, marginTop:2, fontFamily:T.sans }}>by {event.rep}</div>}
                </div>
            </div>
        );
    };

    // ── Activity mix ───────────────────────────────────────────
    const buildMix = (events) => {
        const calls    = events.filter(e => (e.actType||'').toLowerCase().includes('call')).length;
        const emails   = events.filter(e => (e.actType||'').toLowerCase().includes('email')).length;
        const meetings = events.filter(e => (e.actType||'').toLowerCase().includes('meeting')).length;
        const tasks    = events.filter(e => e.type === 'task').length;
        const max = Math.max(calls, emails, meetings, tasks, 1);
        return [
            { label:'Calls',    count:calls,    pct:Math.round(calls/max*100),    color:'#7a6a48' },
            { label:'Emails',   count:emails,   pct:Math.round(emails/max*100),   color:'#5a7a8a' },
            { label:'Meetings', count:meetings, pct:Math.round(meetings/max*100), color:'#4d6b3d' },
            { label:'Tasks',    count:tasks,    pct:Math.round(tasks/max*100),    color:'#9c7a4d' },
        ];
    };

    // ── Period pills ───────────────────────────────────────────
    const PeriodPill = ({ value, label }) => (
        <button onClick={() => setPeriod(value)} style={{ padding:'4px 12px', border:`1px solid ${period===value ? T.ink : T.border}`, borderRadius:999, background: period===value ? T.ink : T.surface, color: period===value ? T.surface : T.inkMid, fontSize:12, fontWeight:500, cursor:'pointer', fontFamily:T.sans }}>
            {label}
        </button>
    );

    // ── KPI card ───────────────────────────────────────────────
    const KpiCard = ({ label, value, sub, danger }) => (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'14px 16px', flex:1, minWidth:0 }}>
            <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, fontFamily:T.sans }}>{label}</div>
            <div style={{ fontSize:24, fontWeight:700, color: danger ? T.danger : T.ink, fontFamily:T.sans, lineHeight:1.1, marginTop:4 }}>{value}</div>
            {sub && <div style={{ fontSize:11, color:T.inkMuted, marginTop:3, fontFamily:T.sans }}>{sub}</div>}
        </div>
    );

    // ── Shared toolbar ─────────────────────────────────────────
    const Toolbar = ({ selector }) => (
        <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14, flexWrap:'wrap' }}>
            {selector}
            <div style={{ flex:1 }}/>
            <div style={{ display:'flex', gap:4 }}>
                {[{v:'1month',l:'1 month'},{v:'6months',l:'6 months'},{v:'1year',l:'1 year'},{v:'all',l:'All time'}].map(p => (
                    <PeriodPill key={p.v} value={p.v} label={p.l}/>
                ))}
            </div>
        </div>
    );

    // ── Show filter bar ────────────────────────────────────────
    const FilterBar = ({ shown, total }) => (
        <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:12, flexWrap:'wrap' }}>
            {[{v:'all',l:'All'},{v:'activities',l:'Activities'},{v:'tasks',l:'Tasks'},{v:'deals',l:'Deals'},{v:'notes',l:'Notes'}].map(f => (
                <button key={f.v} onClick={() => setShowFilter(f.v)} style={{ padding:'4px 12px', border:`1px solid ${showFilter===f.v ? T.ink : T.border}`, borderRadius:T.r, background: showFilter===f.v ? T.ink : T.surface, color: showFilter===f.v ? T.surface : T.inkMid, fontSize:11.5, fontWeight:500, cursor:'pointer', fontFamily:T.sans }}>
                    {f.l}
                </button>
            ))}
            <span style={{ marginLeft:'auto', fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>Showing {shown} of {total} events</span>
        </div>
    );

    // ── Grouped event feed ─────────────────────────────────────
    const EventFeed = ({ events }) => {
        const filtered = filterEvents(events);
        const grouped = groupByDate(filtered);
        if (filtered.length === 0) return (
            <div>
                {/* The bar stays: with it gone there was no way back to "All". */}
                <FilterBar shown={0} total={events.length}/>
                <div style={{ textAlign:'center', padding:'3rem', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                    {events.length === 0 ? 'No events in this period.' : `No ${showFilter} in this period — ${events.length} under All.`}
                </div>
            </div>
        );
        return (
            <div>
                <FilterBar shown={filtered.length} total={events.length}/>
                {grouped.map(g => (
                    <div key={g.bucket} style={{ marginBottom:20 }}>
                        <div style={{ fontSize:11, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.8, marginBottom:6, fontFamily:T.sans, display:'flex', alignItems:'center', gap:8 }}>
                            {g.bucket}
                            <span style={{ background:T.surface2, padding:'1px 7px', borderRadius:8, fontSize:10, fontWeight:600, color:T.inkMuted }}>{g.events.length}</span>
                        </div>
                        {g.events.map(e => <EventRow key={e.id} event={e}/>)}
                    </div>
                ))}
            </div>
        );
    };

    // ── Right rail: Account at a glance ───────────────────────
    const AccountGlance = ({ account, kpis, mix }) => {
        if (!account) return null;
        const owner = account.accountOwner || account.assignedRep || '—';
        return (
            <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'14px 16px' }}>
                    <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:10, fontFamily:T.sans }}>Account at a glance</div>
                    <div style={{ fontSize:14, fontWeight:700, color:T.ink, fontFamily:T.sans, marginBottom:2 }}>{account.name}</div>
                    {account.industry && <div style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans, marginBottom:10 }}>{account.industry}{account.totalEmployees ? ` · ${Number(account.totalEmployees).toLocaleString()} employees` : ''}</div>}
                    {[
                        { label:'Segment', value: account.accountSegment || account.accountTier || '—' },
                        { label:'Owner', value: owner },
                        { label:'Lifetime value', value: fmtMoney(kpis.wonVal), bold:true },
                        { label:'Open pipeline', value: fmtMoney(kpis.openVal), color:T.warn },
                    ].map(r => (
                        <div key={r.label} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'5px 0', borderBottom:`1px solid ${T.border}` }}>
                            <span style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>{r.label}</span>
                            {typeof r.value === 'string'
                                ? <span style={{ fontSize:12.5, fontWeight: r.bold ? 700 : 500, color: r.color || T.ink, fontFamily:T.sans }}>{r.value}</span>
                                : r.value}
                        </div>
                    ))}
                </div>
                <ActivityMixPanel mix={mix}/>
                <InsightPanel events={accountEvents} kpis={kpis}/>
            </div>
        );
    };

    // ── Right rail: Contact at a glance ───────────────────────
    const ContactGlance = ({ contact, kpis, mix }) => {
        if (!contact) return null;
        const name = ((contact.firstName||'')+' '+(contact.lastName||'')).trim();
        const engagement = kpis.acts >= 10 ? 'HOT' : kpis.acts >= 4 ? 'WARM' : 'COOL';
        const engColor = engagement==='HOT' ? T.danger : engagement==='WARM' ? T.warn : T.inkMuted;
        return (
            <div style={{ display:'flex', flexDirection:'column', gap:12 }}>
                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'14px 16px' }}>
                    <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:10, fontFamily:T.sans }}>Contact at a glance</div>
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:10 }}>
                        <div style={{ width:36, height:36, borderRadius:'50%', background:'#7a5a3c', color:'#fef4e6', display:'flex', alignItems:'center', justifyContent:'center', fontSize:13, fontWeight:700, flexShrink:0 }}>
                            {(contact.firstName||'?')[0]}{(contact.lastName||'')[0]}
                        </div>
                        <div>
                            <div style={{ fontSize:14, fontWeight:700, color:T.ink, fontFamily:T.sans }}>{name}</div>
                            <div style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>{contact.title || contact.jobTitle || ''}</div>
                        </div>
                    </div>
                    {[
                        { label:'Company', value: contact.company || contact.accountName || '—' },
                        { label:'Engagement', value: <span style={{ background: engagement==='HOT'?'rgba(156,58,46,0.12)':engagement==='WARM'?'rgba(184,115,51,0.12)':'rgba(138,131,120,0.12)', color:engColor, fontSize:11, fontWeight:700, padding:'2px 8px', borderRadius:999 }}>{engagement}</span> },
                        { label:'Email', value: contact.email || '—' },
                        { label:'Phone', value: contact.phone || '—' },
                        { label:'Influenced rev.', value: fmtMoney(kpis.wonVal), bold:true },
                        { label:'Open pipeline', value: fmtMoney(kpis.openVal), color:T.warn },
                    ].map(r => (
                        <div key={r.label} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'5px 0', borderBottom:`1px solid ${T.border}` }}>
                            <span style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>{r.label}</span>
                            {typeof r.value === 'string'
                                ? <span style={{ fontSize:12, fontWeight: r.bold ? 700 : 500, color: r.color || T.ink, fontFamily:T.sans, maxWidth:140, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{r.value}</span>
                                : r.value}
                        </div>
                    ))}
                </div>
                <ActivityMixPanel mix={mix}/>
                <InsightPanel events={contactEvents} kpis={kpis}/>
            </div>
        );
    };

    const ActivityMixPanel = ({ mix }) => (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'14px 16px' }}>
            <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:10, fontFamily:T.sans }}>Activity Mix (Period)</div>
            {mix.map(m => (
                <div key={m.label} style={{ display:'flex', alignItems:'center', gap:8, marginBottom:7 }}>
                    <div style={{ fontSize:12, color:T.inkMid, width:56, fontFamily:T.sans }}>{m.label}</div>
                    <div style={{ flex:1, height:6, background:T.surface2, borderRadius:3, overflow:'hidden' }}>
                        <div style={{ width:m.pct+'%', height:'100%', background:m.color, borderRadius:3 }}/>
                    </div>
                    <div style={{ fontSize:12, fontWeight:600, color:T.ink, width:20, textAlign:'right', fontFamily:T.sans }}>{m.count}</div>
                </div>
            ))}
        </div>
    );

    const InsightPanel = ({ events, kpis }) => {
        const actTrend = kpis.acts >= 5 ? `+${kpis.acts} activities logged in this period.` : kpis.acts === 0 ? 'No activities logged in this period.' : `${kpis.acts} activities logged in this period.`;
        const dealNote = kpis.open > 0 ? ` ${kpis.open} open deal${kpis.open!==1?'s':''} worth ${fmtMoney(kpis.openVal)}.` : '';
        return (
            <div style={{ background:'rgba(200,185,154,0.12)', border:`1px solid ${T.gold}`, borderRadius:T.r, padding:'12px 14px' }}>
                <div style={{ fontSize:10, fontWeight:700, color:T.goldInk, textTransform:'uppercase', letterSpacing:0.7, marginBottom:6, fontFamily:T.sans }}>Insight</div>
                <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.55, fontFamily:T.sans }}>{actTrend}{dealNote}</div>
            </div>
        );
    };

    // ── Sub-tab strip ──────────────────────────────────────────
    const SubTabBtn = ({ value, label }) => (
        <button onClick={() => setHistorySubTab(value)} style={{ padding:'8px 18px 10px', border:'none', borderBottom: historySubTab===value ? `2px solid ${T.ink}` : '2px solid transparent', background:'transparent', cursor:'pointer', fontFamily:T.sans, marginBottom:-1, transition:'border-color 120ms' }}>
            <div style={{ fontSize:13.5, fontWeight: historySubTab===value ? 700 : 500, color: historySubTab===value ? T.ink : T.inkMuted }}>{label}</div>
        </button>
    );

    // ── Action buttons ─────────────────────────────────────────
    const [saveReportState, setSaveReportState] = React.useState('idle'); // idle | saving | saved | error
    // A refused "Save as report" (state §0.246, Q9): one banner at the top of Activity history for its three buttons,
    // in the house words, kept until its Close — never on a timer.
    const [saveReportError, setSaveReportError] = React.useState('');
    const { userId: clerkUserId } = useAuth();   // the viewer's Clerk id: a report they make is theirs (state §0.250)

    // Since §0.261 (the unknown-save rule, Part 3; Part 6) as the library's save: the same report pressed again after an
    // answer that proved nothing sends the same id, and "already in use" is the earlier press landed; only the server's
    // own refusal is "not saved"; a landed answer that cannot be read is saved (census-B finding (a)).
    const heldReportIds = React.useRef({});
    const handleSaveAsReport = React.useCallback(async (entityName, entityType) => {
        setSaveReportState('saving');
        setSaveReportError('');
        const key = `${entityType}\n${entityName || ''}`;
        const held = heldReportIds.current[key];
        const id = held || ('rpt_' + crypto.randomUUID());
        const name = entityName ? `${entityType} history — ${entityName}` : `${entityType} history report`;
        const payload = {
            id, name, source: entityType === 'Account' ? 'Accounts' : 'Contacts',
            dims: [{id:'date',label:'Date',kind:'dim'},{id:'type',label:'Type',kind:'dim'}],
            metrics: [{id:'count',label:'Events',kind:'metric'}],
            chartType: 'table', description: `Activity history for ${entityName || entityType}`,
        };   // no maker, neither id nor name: who made it is the server's (state §0.250, guide §18b125 rule 2)
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        try {
            // dbFetch returns a Response — check ok, then parse. This used to
            // read `data?.report` off the Response AND never checked ok, so a
            // rejected save showed "Saved" while the report never persisted.
            const res = await dbFetch('/.netlify/functions/saved-reports', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            let data;
            if (!res.ok) {
                const refused = await res.json().catch(() => null);
                if (!(held && landedBefore(res.status, refused))) throw Object.assign(new Error(refusalWords(res, refused)), { unknown: !heardRefusal(res.status, refused) });
                const stored = await storedReportOf(id);
                if (!stored) throw new Error('It could not be read again.');
                data = { report: stored };
            } else data = await res.json().catch(() => null);
            delete heldReportIds.current[key];
            if (!stillOrg(askedOrg)) return;
            // Update shared savedReportsList in parent so it shows in Saved Reports tab immediately
            // A 2xx whose answer names no row (state §0.250): the viewer made it — their Clerk id and name, here only.
            if (onSaveReport) onSaveReport(data?.report || { ...payload, ownerId: clerkUserId, ownerName: currentUser });
            setSaveReportState('saved');
            // The success's timer clears only a success, never a later refusal (Q10).
            setTimeout(() => setSaveReportState(s => (s === 'saved' ? 'idle' : s)), 3000);
        } catch (e) {
            if (!stillOrg(askedOrg)) return;
            const unknown = e?.unknown !== false;
            if (unknown) heldReportIds.current[key] = id; else delete heldReportIds.current[key];
            setSaveReportState('error');
            setSaveReportError(unknown ? maybeSaid('The history report', 'saved', failureWords(e)) : `The history report was not saved — ${failureWords(e)}`);
        }
    }, [currentUser, clerkUserId, onSaveReport]);
    const closeSaveReportRefusal = () => { setSaveReportError(''); setSaveReportState(s => (s === 'error' ? 'idle' : s)); };

    // An account's or contact's history as a print page (state §0.334): built and opened by printWindow.js.
    const handleExportPDF = React.useCallback((entityName, entityType, events) => {
        const printDate = new Date().toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });
        const title = entityName ? `${entityType} History — ${entityName}` : `${entityType} History Report`;
        const typeLabelsP = { Call:'CALL', Email:'EMAIL', Meeting:'MEETING', Task:'TASK', 'Task Done':'TASK DONE', Won:'WON', Lost:'LOST', Deal:'DEAL', Note:'NOTE', Activity:'ACTIVITY', Quote:'QUOTE' };
        const rowsHtml = events.map(e => {
            const lbl = typeLabelsP[e.actType] || (e.actType||'').toUpperCase().slice(0,10);
            // A day read at local noon, an instant on the local clock (state §0.242): new Date(day) printed the day before west of Greenwich.
            const date = parseLocalDate(e.date)?.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) || '—';
            const amt = e.amount > 0 ? '$' + (e.amount >= 1e6 ? (e.amount/1e6).toFixed(1)+'M' : e.amount >= 1e3 ? Math.round(e.amount/1e3)+'K' : Math.round(e.amount)) : '';
            const weight = e.amount > 0 ? 700 : 400;
            const tone = e.type === 'won' ? '#4d6b3d' : e.type === 'lost' ? '#9c3a2e' : '#2a2622';
            // Every value escaped (state §0.334): the type too — an activity's stored type is whatever its writer sent,
            // and `<script>/*` in that cell once ran in this window as the member who printed.
            return `<tr><td>${esc(date)}</td><td><span style="background:#f5efe3;color:#5a544c;font-size:9px;font-weight:700;padding:1px 6px;border-radius:3px;letter-spacing:0.5px">${esc(lbl)}</span></td><td>${esc(e.label||'—')}</td><td style="color:#8a8378;font-size:11px">${esc(e.sub||'')}</td><td style="color:#8a8378">${esc(e.rep||'')}</td><td style="text-align:right;font-weight:${esc(weight)};color:${esc(tone)}">${esc(amt)}</td></tr>`;
        }).join('');
        const body = `<div class="hdr"><h1>${esc(title)}</h1><div class="meta">Generated ${esc(printDate)}<br>Accelerep · Confidential</div></div><table><thead><tr><th>Date</th><th>Type</th><th>Event</th><th>Detail</th><th>Rep</th><th style="text-align:right">Amount</th></tr></thead><tbody>${rowsHtml}</tbody></table><div class="footer"><span>Accelerep · Confidential</span><span>Generated ${esc(printDate)}</span></div>`;
        openPrint(printPage({ title, style: HISTORY_PRINT_STYLE, body }), 'width=900,height=700');
    }, []);

    // A deal's history as a print page (state §0.334): built and opened by printWindow.js, every value escaped.
    const handleOppExportPDF = React.useCallback((opp, events) => {
        const printDate = new Date().toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });
        const title = `Opportunity History — ${opp.account} · ${opp.opportunityName || ''}`;
        const amt = parseFloat(opp.arr||0);
        const amtFmt = amt >= 1000 ? `$${(amt/1000).toFixed(1)}k` : `$${Math.round(amt)}`;
        const closeDate = (opp.forecastedCloseDate||opp.closeDate) ? new Date((opp.forecastedCloseDate||opp.closeDate)+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) : '—';
        const rowsHtml = events.map(e => {
            const tone = { call:'CALL', email:'EMAIL', meeting:'MEETING', task:'TASK', note:'NOTE', quote:'QUOTE', stage:'STAGE', amount:'AMOUNT', prob:'PROB', slip:'SLIP', open:'CREATED' };
            const lbl = tone[e.type] || (e.type||'').toUpperCase().slice(0,10);
            // The type escaped too (state §0.334): e.type is an activity's stored type, lower-cased.
            return `<tr><td style="white-space:nowrap">${esc(e.ts||'—')}</td><td><span style="background:#f5efe3;color:#5a544c;font-size:9px;font-weight:700;padding:1px 6px;border-radius:3px">${esc(lbl)}</span></td><td style="font-weight:600">${esc(e.title||'—')}</td><td style="color:#8a8378;font-size:11px">${esc(e.sub||'')}</td><td style="color:#8a8378">${esc(e.who||'')}</td></tr>`;
        }).join('');
        const body = `
<div class="hdr"><h1>${esc(title)}</h1><div class="meta">Generated ${esc(printDate)}<br>Accelerep · Confidential</div></div>
<div class="kpi">
  <div class="kpi-tile"><div class="kpi-label">Amount</div><div class="kpi-val">${esc(amtFmt)}</div></div>
  <div class="kpi-tile"><div class="kpi-label">Stage</div><div class="kpi-val">${esc(opp.stage||'—')}</div></div>
  <div class="kpi-tile"><div class="kpi-label">Probability</div><div class="kpi-val">${esc(probabilityText(countedProbability(opp, settings?.funnelStages)))}</div></div>
  <div class="kpi-tile"><div class="kpi-label">Close date</div><div class="kpi-val">${esc(closeDate)}</div></div>
  <div class="kpi-tile"><div class="kpi-label">Forecast</div><div class="kpi-val">${esc(categoryLabel(opp)||'—')}</div></div>
</div>
<table><thead><tr><th>Date</th><th>Type</th><th>Event</th><th>Detail</th><th>Rep</th></tr></thead><tbody>${rowsHtml}</tbody></table>
<div class="footer"><span>Accelerep · Confidential</span><span>Generated ${esc(printDate)}</span></div>`;
        openPrint(printPage({ title, style: DEAL_HISTORY_PRINT_STYLE, body }), 'width=1100,height=800');
    }, [settings?.funnelStages]);

    const ActionButtons = ({ entityName, entityType, events }) => (
        <div style={{ display:'flex', gap:8 }}>
            <button
                onClick={() => handleSaveAsReport(entityName, entityType)}
                disabled={saveReportState === 'saving'}
                style={{ padding:'6px 14px', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12, fontWeight:500, color: saveReportState==='saved' ? T.ok : saveReportState==='error' ? T.danger : T.ink, cursor:'pointer', fontFamily:T.sans, opacity: saveReportState==='saving' ? 0.6 : 1 }}>
                {saveReportState==='saving' ? 'Saving…' : saveReportState==='saved' ? '✓ Saved' : saveReportState==='error' ? 'Error — retry' : 'Save as report'}
            </button>
            <button
                onClick={() => handleExportPDF(entityName, entityType, events||[])}
                style={{ padding:'6px 14px', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12, fontWeight:500, color:T.ink, cursor:'pointer', fontFamily:T.sans }}>
                Export PDF
            </button>
        </div>
    );

    const accKpis = buildKpis(accountEvents, accOpps);
    const conKpis = buildKpis(contactEvents, conOpps);
    const accMix  = buildMix(accountEvents);
    const conMix  = buildMix(contactEvents);

    return (
        <div style={{ padding:'1rem 1.25rem 1.5rem', display:'flex', flexDirection:'column', gap:0 }}>
            {/* A refused "Save as report" (§0.246, Q9): one banner for the three buttons, kept until its Close. */}
            {saveReportError && (
                <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 16px', marginBottom:12, background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, fontSize:12.5, color:T.danger, fontWeight:600, fontFamily:T.sans }}>
                    <span style={{ flex:1, minWidth:0 }}>✕ {saveReportError}</span>
                    <button onClick={closeSaveReportRefusal}
                        style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                        Close
                    </button>
                </div>
            )}
            {/* Sub-tab strip */}
            <div style={{ display:'flex', borderBottom:`1px solid ${T.border}`, marginBottom:16 }}>
                <SubTabBtn value="account" label="Account history"/>
                <SubTabBtn value="contact" label="Contact history"/>
                <SubTabBtn value="opportunity" label="Opportunity history"/>
            </div>

            {/* ── ACCOUNT HISTORY ── */}
            {historySubTab === 'account' && (
                <div>
                    {/* Toolbar */}
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14, flexWrap:'wrap' }}>
                        <EntitySelector
                            label="account"
                            selected={selectedAccount}
                            filtered={filteredAccounts}
                            search={accSearch}
                            setSearch={setAccSearch}
                            open={accOpen}
                            setOpen={setAccOpen}
                            onSelect={setSelectedAccountId}
                            refEl={accRef}
                            nameOf={a => a.name || ''}
                        />
                        <div style={{ flex:1 }}/>
                        <ActionButtons entityName={selectedAccount?.name} entityType="Account" events={accountEvents}/>
                    </div>
                    <div style={{ display:'flex', gap:8, marginBottom:16, flexWrap:'wrap' }}>
                        {[{v:'1month',l:'1 month'},{v:'6months',l:'6 months'},{v:'1year',l:'1 year'},{v:'all',l:'All time'}].map(p => (
                            <PeriodPill key={p.v} value={p.v} label={p.l}/>
                        ))}
                    </div>

                    {selectedAccount ? (
                        <>
                            {/* Owner/CSM line */}
                            <div style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans, marginBottom:12 }}>
                                Owner <strong style={{ color:T.ink }}>{selectedAccount.accountOwner || selectedAccount.assignedRep || '—'}</strong>
                                {selectedAccount.csm && <> &nbsp;·&nbsp; CSM <strong style={{ color:T.ink }}>{selectedAccount.csm}</strong></>}
                                {selectedAccount.createdAt && <> &nbsp;·&nbsp; Customer since {dayOf(selectedAccount.createdAt)}</>}
                            </div>

                            {/* KPI strip */}
                            <div style={{ display:'flex', gap:10, marginBottom:16, flexWrap:'wrap' }}>
                                <KpiCard label="Activities" value={accKpis.acts} sub={`${Math.round(accKpis.acts/monthsSpanned(accountEvents, period))} / mo avg over ${monthsSpanned(accountEvents, period)} mo`}/>
                                <KpiCard label="Tasks Done" value={accKpis.tasksDone}/>
                                <KpiCard label="Deals Won" value={accKpis.won} sub={accKpis.wonVal > 0 ? fmtMoney(accKpis.wonVal)+' closed' : ''}/>
                                <KpiCard label="Deals Lost" value={accKpis.lost} sub={accKpis.lostVal > 0 ? fmtMoney(accKpis.lostVal)+' value' : ''} danger={accKpis.lost > 0}/>
                                <KpiCard label="Open Deals" value={accKpis.open} sub={accKpis.openVal > 0 ? fmtMoney(accKpis.openVal)+' pipeline' : ''}/>
                            </div>

                            {/* Main layout: feed + right rail */}
                            <div style={{ display:'flex', gap:16, alignItems:'flex-start' }}>
                                <div style={{ flex:1, minWidth:0 }}>
                                    <EventFeed events={accountEvents}/>
                                </div>
                                <div style={{ width:220, flexShrink:0 }}>
                                    <AccountGlance account={selectedAccount} kpis={accKpis} mix={accMix}/>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div style={{ textAlign:'center', padding:'3rem', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                            {visibleAccounts.length === 0 ? 'No accounts available.' : 'Select an account to view its history.'}
                        </div>
                    )}
                </div>
            )}

            {/* ── CONTACT HISTORY ── */}
            {historySubTab === 'contact' && (
                <div>
                    {/* Toolbar */}
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14, flexWrap:'wrap' }}>
                        <EntitySelector
                            label="contact"
                            selected={selectedContact}
                            filtered={filteredContacts}
                            search={conSearch}
                            setSearch={setConSearch}
                            open={conOpen}
                            setOpen={setConOpen}
                            onSelect={setSelectedContactId}
                            refEl={conRef}
                            nameOf={c => ((c.firstName||'')+' '+(c.lastName||'')).trim() + (c.company ? ' — '+c.company : '')}
                        />
                        <div style={{ flex:1 }}/>
                        <ActionButtons entityName={selectedContact ? ((selectedContact.firstName||'')+' '+(selectedContact.lastName||'')).trim() : ''} entityType="Contact" events={contactEvents}/>
                    </div>
                    <div style={{ display:'flex', gap:8, marginBottom:16, flexWrap:'wrap' }}>
                        {[{v:'1month',l:'1 month'},{v:'6months',l:'6 months'},{v:'1year',l:'1 year'},{v:'all',l:'All time'}].map(p => (
                            <PeriodPill key={p.v} value={p.v} label={p.l}/>
                        ))}
                    </div>

                    {selectedContact ? (
                        <>
                            {/* First touch line */}
                            <div style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans, marginBottom:12 }}>
                                Owner <strong style={{ color:T.ink }}>{selectedContact.assignedRep || selectedContact.accountOwner || '—'}</strong>
                                {selectedContact.createdAt && <> &nbsp;·&nbsp; First touch {dayOf(selectedContact.createdAt)}</>}
                            </div>

                            {/* KPI strip */}
                            <div style={{ display:'flex', gap:10, marginBottom:16, flexWrap:'wrap' }}>
                                <KpiCard label="Activities" value={conKpis.acts} sub="logged"/>
                                <KpiCard label="Tasks Done" value={conKpis.tasksDone}/>
                                <KpiCard label="Deals Won" value={conKpis.won} sub={conKpis.wonVal > 0 ? fmtMoney(conKpis.wonVal)+' influenced' : ''}/>
                                <KpiCard label="Deals Lost" value={conKpis.lost} danger={conKpis.lost > 0}/>
                                <KpiCard label="Open Deals" value={conKpis.open} sub={conKpis.openVal > 0 ? fmtMoney(conKpis.openVal)+' pipeline' : ''}/>
                            </div>

                            {/* Main layout: feed + right rail */}
                            <div style={{ display:'flex', gap:16, alignItems:'flex-start' }}>
                                <div style={{ flex:1, minWidth:0 }}>
                                    <EventFeed events={contactEvents}/>
                                </div>
                                <div style={{ width:220, flexShrink:0 }}>
                                    <ContactGlance contact={selectedContact} kpis={conKpis} mix={conMix}/>
                                </div>
                            </div>
                        </>
                    ) : (
                        <div style={{ textAlign:'center', padding:'3rem', color:T.inkMuted, fontSize:13, fontStyle:'italic', fontFamily:T.sans }}>
                            {visibleContacts.length === 0 ? 'No contacts available.' : 'Select a contact to view their history.'}
                        </div>
                    )}
                </div>
            )}

            {/* ── OPPORTUNITY HISTORY ── */}
            {historySubTab === 'opportunity' && (() => {
                // ── Derived data ───────────────────────────────────────────────────────
                const visibleOpps = (opportunities || []).filter(o => {
                    if (!canSeeAll) {
                        const isOwner = o.salesRep === currentUserName;
                        if (!isOwner) return false;
                    }
                    return true;
                });
                // The picker's search, by the shared matcher (state §0.194): best first, the rest
                // announced. The deal chosen stays on the page while another is sought.
                const { shown: shownOpps, more: oppsMore } = matchSearch(visibleOpps, oppSearch, { text: o => `${o.account || ''} ${o.opportunityName || o.name || ''}` });

                const selectedOpp = visibleOpps.find(o => o.id === selectedOppId) || null;
                // The deal's own account, by its link — one merged into another as the account it was merged into — and, for an
                // old deal with none, the later live account of its name (state §0.209; pickLink.js accountOfDeal).
                const selectedAccount = selectedOpp ? accountOfDeal(selectedOpp, accounts) : null;

                // Stage journey from opportunity data
                const funnelStages = openStagesOf(settings).map(name => ({ name, ...(settings?.funnelStages || []).find(s => s?.name === name) }));

                // A won deal has visited every stage; a lost deal sits at the stage it
                // left (exitStageOf). Both used to read −1 — "Stages completed 0 of 6".
                const currentStageIdx = !selectedOpp ? -1
                    : selectedOpp.stage === 'Closed Won' ? funnelStages.length
                    : selectedOpp.stage === 'Closed Lost' ? funnelStages.findIndex(s => s.name === exitStageOf(selectedOpp))
                    : funnelStages.findIndex(s => s.name === selectedOpp.stage);

                // Events: merge activities + tasks for this opp
                const oppActivities = (activities||[]).filter(a => a.opportunityId === selectedOppId);
                const oppTasks = (tasks||[]).filter(t => t.opportunityId === selectedOppId);
                const allEvents = [
                    ...oppActivities.map(a => ({
                        id: a.id, type: a.type?.toLowerCase() || 'note',
                        ts: a.date ? new Date(a.date+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}) : '—',
                        who: a.author || 'Rep',
                        title: a.subject || a.notes?.slice(0,60) || 'Activity',
                        sub: a.notes || '',
                        value: null, delta: null,
                        rawDate: a.date || '1900-01-01',
                    })),
                    ...oppTasks.map(t => ({
                        id: t.id, type: 'task',
                        ts: t.dueDate ? new Date(t.dueDate+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric'}) : '—',
                        who: t.assignedTo || 'Rep',
                        title: t.title || 'Task',
                        sub: t.description || '',
                        value: null, delta: null,
                        rawDate: t.dueDate || '1900-01-01',
                    })),
                ].sort((a,b) => new Date(b.rawDate) - new Date(a.rawDate));

                // Bucket events
                // By calendar day (timelineBucket, dateLocal.js; state §0.240): "this week" began at
                // the current time of day on Sunday, so a Sunday event left it every afternoon.
                const now = new Date();
                const bucketName = (dateStr) => (
                    !dateStr || dateStr === '1900-01-01' ? 'Earlier' : timelineBucket(dateStr, now)
                );
                const buckets = {};
                const BUCKET_ORDER = ['Upcoming','Today','Yesterday','This week','Last month','Earlier'];
                allEvents.forEach(e => {
                    const b = bucketName(e.rawDate);
                    (buckets[b] ||= []).push(e);
                });
                // Upcoming (future-dated) items list soonest-first; everything else stays newest-first.
                if (buckets['Upcoming']) buckets['Upcoming'].sort((a,b) => new Date(a.rawDate+'T12:00:00') - new Date(b.rawDate+'T12:00:00'));

                // Event tone map
                const eventTone = {
                    call:    { color: T.info,    label: 'Call',     glyph: '☏' },
                    email:   { color: T.info,    label: 'Email',    glyph: '✉' },
                    meeting: { color: T.info,    label: 'Meeting',  glyph: '◑' },
                    task:    { color: T.warn,    label: 'Task',     glyph: '✓' },
                    note:    { color: T.inkMuted,label: 'Note',     glyph: '✎' },
                    quote:   { color: T.goldInk, label: 'Quote',    glyph: '$' },
                    stage:   { color: T.ok,      label: 'Stage',    glyph: '⇨' },
                    amount:  { color: T.goldInk, label: 'Amount',   glyph: '↑' },
                    prob:    { color: T.goldInk, label: 'Probability',glyph:'%' },
                    slip:    { color: T.danger,  label: 'Close slip',glyph:'⇥' },
                    open:    { color: T.ok,      label: 'Created',  glyph: '◆' },
                };

                // Buyer persona lookup from settings
                const personaLookup = {};
                (settings?.buyerPersonas || []).forEach(p => {
                    personaLookup[p.id] = { color: p.color || T.inkMuted, icon: (p.name||'?')[0] };
                });

                // Opp contacts — use localContactIds override when set (after adding a contact)
                const oppContactIds = localContactIds ?? (selectedOpp?.contactIds || []);
                const oppContacts = (contacts||[]).filter(c =>
                    (c.opportunityId === selectedOppId) ||
                    oppContactIds.includes(c.id)
                );

                // Quotes for this opp
                const quotes = []; // from opportunities data if available

                // Amount data
                const amount = parseFloat(selectedOpp?.arr || selectedOpp?.revenue || 0) || 0;
                const amountFmt = amount >= 1000 ? `$${(amount/1000).toFixed(1)}k` : `$${amount.toFixed(0)}`;

                const stageColor = (idx, curIdx) =>
                    idx < curIdx ? T.ok : idx === curIdx ? T.goldInk : T.inkMuted;

                // Period filter for metrics
                const PERIODS = [
                    { k:'1m', label:'1 month' },
                    { k:'6m', label:'6 months' },
                    { k:'1y', label:'1 year' },
                    { k:'all', label:'All time' },
                ];

                return (
                    <div>
                        {/* Toolbar */}
                        <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:14, flexWrap:'wrap' }}>
                            {/* Opportunity picker */}
                            <div style={{ position:'relative', minWidth:360 }} ref={oppRef}>
                                <div onClick={() => setOppOpen(p => !p)}
                                    style={{ padding:'7px 12px', background:T.surface,
                                        border:`1.5px solid ${oppOpen ? T.goldInk : T.borderStrong}`,
                                        borderRadius:T.r, display:'flex', alignItems:'center', gap:10, cursor:'pointer' }}>
                                    <svg width="13" height="13" viewBox="0 0 16 16" fill="none" stroke={T.inkMid} strokeWidth="1.5">
                                        <circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L13 13" strokeLinecap="round"/>
                                    </svg>
                                    <div style={{ flex:1, minWidth:0 }}>
                                        <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, letterSpacing:0.5, textTransform:'uppercase' }}>Opportunity</div>
                                        <div style={{ fontSize:13.5, fontWeight:700, color:selectedOpp ? T.ink : T.inkMuted,
                                            overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', fontStyle: selectedOpp ? 'normal' : 'italic' }}>
                                            {selectedOpp
                                                ? `${selectedOpp.account} · ${selectedOpp.opportunityName || selectedOpp.name || ''}`
                                                : 'Type to search opportunities…'}
                                        </div>
                                    </div>
                                    <span style={{ fontSize:10, color:T.inkMuted }}>▾</span>
                                </div>
                                {oppOpen && (
                                    <div style={{ position:'absolute', top:'100%', left:0, right:0, marginTop:4,
                                        background:T.surface, border:`1px solid ${T.borderStrong}`,
                                        borderRadius:T.r, boxShadow:'0 8px 24px rgba(42,38,34,0.12)', zIndex:50, padding:4 }}>
                                        <div style={{ padding:'6px 8px 8px', borderBottom:`1px solid ${T.border}` }}>
                                            <input autoFocus value={oppSearch} onChange={e => setOppSearch(e.target.value)}
                                                placeholder="Search opportunities…"
                                                style={{ width:'100%', padding:'6px 10px', background:T.surface2,
                                                    border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12,
                                                    color:T.ink, fontFamily:T.sans, outline:'none', boxSizing:'border-box' }}/>
                                        </div>
                                        <div style={{ maxHeight:260, overflowY:'auto' }}>
                                            {shownOpps.map(o => (
                                                <div key={o.id}
                                                    onClick={() => { setSelectedOppId(o.id); setOppOpen(false); setOppSearch(''); setLocalContactIds(null); setShowAddContact(false); setLocalPersonaMap({}); setDealContactsError(''); }}
                                                    style={{ padding:'9px 12px', borderRadius:T.r, cursor:'pointer',
                                                        background: o.id === selectedOppId ? `${T.goldInk}14` : 'transparent',
                                                        display:'flex', alignItems:'center', gap:10 }}
                                                    onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                                                    onMouseLeave={e=>e.currentTarget.style.background=o.id===selectedOppId?`${T.goldInk}14`:'transparent'}>
                                                    <div style={{ flex:1, minWidth:0 }}>
                                                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink,
                                                            overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>
                                                            {o.account} · {o.opportunityName || o.name || ''}
                                                        </div>
                                                        <div style={{ fontSize:10.5, color:T.inkMuted }}>
                                                            {o.arr || o.revenue ? `$${(parseFloat(o.arr||o.revenue||0)/1000).toFixed(1)}k` : ''} · {o.stage} · {probabilityText(countedProbability(o, settings?.funnelStages))}
                                                        </div>
                                                    </div>
                                                    {o.id === selectedOppId && <span style={{ color:T.goldInk, fontSize:11, fontWeight:700 }}>✓</span>}
                                                </div>
                                            ))}
                                            {oppsMore > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: T.surface, padding: '6px 12px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{oppsMore} more — keep typing</div>}
                                            {shownOpps.length === 0 && (
                                                <div style={{ padding:'16px 12px', fontSize:12.5, color:T.inkMuted, textAlign:'center', fontStyle:'italic' }}>
                                                    No opportunities found
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </div>
                            <div style={{ flex:1 }}/>
                            <button
                                onClick={() => selectedOpp && handleSaveAsReport(selectedOpp.opportunityName || selectedOpp.account, 'Opportunity')}
                                disabled={!selectedOpp || saveReportState === 'saving'}
                                style={{ padding:'7px 14px', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5,
                                    color: saveReportState==='saved' ? T.ok : saveReportState==='error' ? T.danger : T.inkMid,
                                    cursor:'pointer', fontFamily:T.sans, opacity: saveReportState==='saving' ? 0.6 : 1 }}>
                                {saveReportState==='saving' ? 'Saving…' : saveReportState==='saved' ? '✓ Saved' : saveReportState==='error' ? 'Error — retry' : 'Save as report'}
                            </button>
                            <button disabled={!selectedOpp} onClick={() => selectedOpp && handleOppExportPDF(selectedOpp, allEvents)} style={{ padding:'7px 14px', background:T.surface, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>Export PDF</button>
                            <button
                                onClick={() => {
                                    if (!selectedOpp) return;
                                    const owner = selectedOpp.salesRep || '';
                                    // salesRep is a display name; the address is on the roster.
                                    const ownerEmail = (settings?.users||[]).find(u => u.name === owner)?.email || '';
                                    if (!ownerEmail) { alert(`No email on file for ${owner || 'the owner'} — add one under Settings → People.`); return; }
                                    const subject = `Opportunity history: ${selectedOpp.opportunityName || selectedOpp.account}`;
                                    const body = `Hi ${owner},\n\nPlease find the opportunity history report for ${selectedOpp.opportunityName || selectedOpp.account} attached.\n\nDeal: ${selectedOpp.opportunityName || ''}\nAccount: ${selectedOpp.account || ''}\nStage: ${selectedOpp.stage || ''}\nAmount: $${(parseFloat(selectedOpp.arr||0)/1000).toFixed(1)}k\nClose date: ${selectedOpp.forecastedCloseDate || selectedOpp.closeDate || '—'}\n`;
                                    // The owner's address encoded, the subject and body too (state §0.334): a roster email holding a
                                    // "?bcc=" or a comma is one address, never a second recipient.
                                    window.location.href = mailtoHref(ownerEmail, subject, body);
                                }}
                                style={{ padding:'7px 14px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                                Email to owner
                            </button>
                        </div>

                        {/* Period pills */}
                        <div style={{ display:'flex', gap:6, marginBottom:20, alignItems:'center' }}>
                            <span style={{ fontSize:11.5, fontWeight:600, color:T.inkMuted, marginRight:4 }}>Period</span>
                            {PERIODS.map(p => (
                                <button key={p.k} onClick={() => setOppPeriod(p.k)}
                                    style={{ padding:'5px 12px', fontSize:12.5, fontWeight:600, borderRadius:12,
                                        background: oppPeriod===p.k ? T.ink : T.surface,
                                        color: oppPeriod===p.k ? '#fbf8f3' : T.inkMid,
                                        border:`1px solid ${oppPeriod===p.k ? T.ink : T.borderStrong}`,
                                        cursor:'pointer', fontFamily:T.sans }}>
                                    {p.label}
                                </button>
                            ))}
                        </div>

                        {!selectedOpp ? (
                            <div style={{ textAlign:'center', padding:'4rem', color:T.inkMuted, fontSize:14, fontStyle:'italic', fontFamily:T.sans }}>
                                Select an opportunity to view its history.
                            </div>
                        ) : (
                            <div style={{ display:'flex', flexDirection:'column', gap:18 }}>

                                {/* ── Section 1: Account ── */}
                                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:6, overflow:'hidden' }}>
                                    <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', gap:12 }}>
                                        <div style={{ flex:1 }}>
                                            <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:4 }}>Account</div>
                                            <div style={{ fontSize:17, fontWeight:700, color:T.ink }}>{selectedOpp.account}</div>
                                        </div>
                                        <div style={{ display:'flex', alignItems:'center', gap:14, fontSize:11.5, color:T.inkMid }}>
                                            {selectedAccount?.website && !webHref(selectedAccount.website) && (
                                                <span style={{ fontFamily:'ui-monospace,Menlo,monospace' }}>{selectedAccount.website}</span>
                                            )}
                                            {selectedAccount?.website && webHref(selectedAccount.website) && (
                                                <a
                                                    href={webHref(selectedAccount.website)}
                                                    target="_blank"
                                                    rel="noopener noreferrer"
                                                    style={{ fontFamily:'ui-monospace,Menlo,monospace', color:T.info, textDecoration:'none' }}
                                                    onMouseEnter={e => e.currentTarget.style.textDecoration='underline'}
                                                    onMouseLeave={e => e.currentTarget.style.textDecoration='none'}
                                                >
                                                    {selectedAccount.website}
                                                </a>
                                            )}
                                            {selectedAccount?.city && <><span style={{ width:1, height:14, background:T.border }}/><span>{selectedAccount.city}{selectedAccount.state ? ', '+selectedAccount.state : ''}</span></>}
                                            <span style={{ width:1, height:14, background:T.border }}/>
                                            <span
                                                onClick={(e) => { e.stopPropagation(); if (selectedAccount) { const askedOrg = requestOrg(); setTimeout(() => { if (stillOrg(askedOrg)) setViewingAccount(selectedAccount); }, 0); } }}
                                                style={{ color:T.goldInk, fontWeight:600, cursor: selectedAccount ? 'pointer' : 'default', opacity: selectedAccount ? 1 : 0.4 }}>
                                                Open account panel ↗
                                            </span>
                                        </div>
                                    </div>
                                    <div style={{ padding:22, display:'grid', gridTemplateColumns:'1fr 300px', gap:24 }}>
                                        <div>
                                            <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:6 }}>Company description</div>
                                            <div style={{ fontSize:13.5, color:T.ink, lineHeight:1.65 }}>
                                                {selectedAccount?.description || selectedAccount?.notes || <span style={{ color:T.inkMuted, fontStyle:'italic' }}>No description on file.</span>}
                                            </div>
                                        </div>
                                        <div style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r+2, padding:'14px 16px' }}>
                                            <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:10 }}>At a glance</div>
                                            {[
                                                { l:'Industry',  v: selectedAccount?.verticalMarket || selectedAccount?.vertical || selectedAccount?.industry || '—' },
                                                { l:'Employees', v: (() => { const n = selectedAccount?.totalEmployees ?? selectedAccount?.employeeCount ?? selectedAccount?.employees; return (n != null && n !== '') ? Number(n).toLocaleString() : '—'; })() },
                                                { l:'Segment',   v: selectedAccount?.accountSegment || selectedAccount?.accountTier || '—' },
                                                { l:'Owner',     v: selectedOpp.salesRep || selectedOpp.rep || '—' },
                                            ].map((r,i) => (
                                                <div key={i} style={{ display:'flex', alignItems:'center', gap:10, marginBottom:6, fontSize:12 }}>
                                                    <span style={{ width:72, fontSize:11, color:T.inkMuted, flexShrink:0 }}>{r.l}</span>
                                                    <span style={{ flex:1, color:T.ink }}>{r.v}</span>
                                                </div>
                                            ))}
                                        </div>
                                    </div>
                                </div>

                                {/* ── Section 2: Opportunity KPI strip ── */}
                                {(() => {
                                    const amt = parseFloat(selectedOpp.arr||selectedOpp.revenue||0)||0;
                                    const stage = selectedOpp.stage || '—';
                                    // FIX 4: use forecastedCloseDate || closeDate, same pattern as rest of codebase
                                    const rawCloseDate = selectedOpp.forecastedCloseDate || selectedOpp.closeDate || '';
                                    const closeDate = rawCloseDate
                                        ? new Date(rawCloseDate+'T12:00:00').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})
                                        : '—';
                                    // FIX 2: use createdDate (the actual field) not createdAt/openedDate
                                    const openedRaw = selectedOpp.createdDate || selectedOpp.createdAt || selectedOpp.openedDate || '';
                                    // daysSince reads a createdAt instant too; noon appended to one was NaN (§0.240).
                                    const age = openedRaw
                                        ? daysSince(openedRaw)
                                        : null;
                                    // A createdDate day at local noon, a createdAt instant on the local clock (state §0.242): noon
                                    // appended to an instant read "Invalid Date". Not guarded by a scan (the shape is not reliably one).
                                    const openedLabel = parseLocalDate(openedRaw)?.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}) || null;
                                    // Days in current stage: prefer stageHistory match, fall back to stageChangedDate
                                    const stageEnteredRaw = (() => {
                                        const history = selectedOpp.stageHistory || [];
                                        const match = [...history].reverse().find(h => h.stage === selectedOpp.stage);
                                        if (match) return match.date || match.changedAt || '';
                                        return selectedOpp.stageChangedDate || selectedOpp.stageChangedAt || '';
                                    })();
                                    // Calendar days (§0.240); a changedAt instant reads as its local day, not NaN.
                                    const daysInStage = stageEnteredRaw
                                        ? daysSince(stageEnteredRaw)
                                        : null;

                                    const stageStatusColor = stage.includes('Won') ? T.ok : stage.includes('Lost') ? T.danger : T.warn;

                                    return (
                                        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:6, overflow:'hidden' }}>
                                            <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', gap:12 }}>
                                                <div style={{ flex:1 }}>
                                                    <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:4 }}>Opportunity</div>
                                                    <div style={{ fontSize:17, fontWeight:700, color:T.ink }}>{selectedOpp.opportunityName || selectedOpp.name || '—'}</div>
                                                </div>
                                                <span style={{ padding:'3px 10px', fontSize:11, fontWeight:700, borderRadius:12,
                                                    background:`${stageStatusColor}18`, color:stageStatusColor,
                                                    border:`1px solid ${stageStatusColor}40`, textTransform:'uppercase', letterSpacing:0.5 }}>
                                                    {stage}
                                                </span>
                                                <span style={{ fontSize:11.5, color:T.inkMid }}>
                                                    Forecast: <b style={{ color:T.ink, textTransform:'capitalize' }}>{categoryLabel(selectedOpp) || '—'}</b>
                                                </span>
                                            </div>
                                            <div style={{ padding:22 }}>
                                                {/* FIX 1+3: 5-tile KPI strip — Amount, Stage, Days in stage, Probability, Close date, Age */}
                                                <div style={{ display:'grid', gridTemplateColumns:'repeat(5,1fr)', gap:10, marginBottom:16 }}>
                                                    {[
                                                        { label:'Amount', value: amt >= 1000 ? `$${(amt/1000).toFixed(1)}k` : `$${Math.round(amt)}`, sub: null, serif:true, tone:T.ok },
                                                        { label:'Stage', value: stage, sub: null, serif:true },
                                                        { label:'Days in stage', value: daysInStage != null ? `${daysInStage}d` : '—', sub: null, mono:true, tone: daysInStage > 30 ? T.warn : undefined },
                                                        { label:'Probability', value: probabilityText(countedProbability(selectedOpp, settings?.funnelStages)), sub: null, mono:true },
                                                        { label:'Close date', value: closeDate, sub: null },
                                                        // FIX 2+3: Age in pipeline — no Pipeline tile
                                                    ].map((kpi,i) => (
                                                        <div key={i} style={{ padding:'12px 14px', background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r+2 }}>
                                                            <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6, marginBottom:6 }}>{kpi.label}</div>
                                                            <div style={{ fontFamily: kpi.mono ? 'ui-monospace,Menlo,monospace' : kpi.serif ? T.serif : T.sans,
                                                                fontStyle: kpi.serif ? 'italic' : 'normal', fontWeight:700, fontSize:22,
                                                                color: kpi.tone || T.ink, lineHeight:1 }}>{kpi.value}</div>
                                                            {kpi.sub && <div style={{ fontSize:11, color:T.inkMid, marginTop:6 }}>{kpi.sub}</div>}
                                                        </div>
                                                    ))}
                                                </div>
                                                {/* Age in pipeline — separate row below the main strip */}
                                                {age != null && (
                                                    <div style={{ display:'flex', alignItems:'center', gap:8, padding:'8px 14px', marginBottom:10,
                                                        background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12 }}>
                                                        <span style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6 }}>Age in pipeline</span>
                                                        <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontWeight:700, color:T.ink, fontSize:13 }}>{age}d</span>
                                                        {openedLabel && <span style={{ color:T.inkMuted }}>· opened {openedLabel}</span>}
                                                    </div>
                                                )}
                                                {/* Products + next step */}
                                                {(productsListOf(selectedOpp.products).length > 0 || selectedOpp.nextSteps) && (
                                                    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'10px 14px',
                                                        background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, flexWrap:'wrap' }}>
                                                        {productsListOf(selectedOpp.products).length > 0 && <>
                                                            <span style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6 }}>Products</span>
                                                            {productsListOf(selectedOpp.products).map((p,i) => (
                                                                <span key={i} style={{ display:'inline-flex', alignItems:'center', gap:6, fontSize:12 }}>
                                                                    <span style={{ fontWeight:600, color:T.ink }}>{p.name || p}</span>
                                                                </span>
                                                            ))}
                                                            <span style={{ width:1, height:14, background:T.border }}/>
                                                        </>}
                                                        {selectedOpp.nextSteps && <>
                                                            <span style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.6 }}>Next step</span>
                                                            <span style={{ fontSize:12, color:T.ink, fontWeight:600 }}>{selectedOpp.nextSteps}</span>
                                                        </>}
                                                    </div>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })()}

                                {/* ── Section 3: Contacts on this deal ── */}
                                {(oppContacts.length > 0 || selectedOpp) && (
                                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:6, overflow:'hidden' }}>
                                        <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center' }}>
                                            <div style={{ flex:1 }}>
                                                <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:4 }}>Opportunity contacts</div>
                                                <div style={{ fontSize:17, fontWeight:700, color:T.ink }}>Contacts on this deal ({oppContacts.length})</div>
                                            </div>
                                            {selectedOpp && (
                                                <button
                                                    onClick={() => setShowAddContact(v => !v)}
                                                    style={{ padding:'7px 14px', fontSize:12, fontWeight:700, borderRadius:4,
                                                        border:`1px solid ${showAddContact ? T.borderStrong : T.borderStrong}`,
                                                        background: showAddContact ? T.ink : T.surface,
                                                        color: showAddContact ? '#fbf8f3' : T.inkMid,
                                                        cursor:'pointer', fontFamily:T.sans, display:'flex', alignItems:'center', gap:5,
                                                        transition:'background 150ms, color 150ms' }}>
                                                    <span style={{ fontSize:14, lineHeight:1 }}>{showAddContact ? '×' : '+'}</span>
                                                    Contact to opp
                                                </button>
                                            )}
                                        </div>
                                        {/* A refused add, remove or buyer persona (§0.245, Q6): said where it was made, kept until closed. */}
                                        {dealContactsError && (
                                            <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 16px', margin:'12px 22px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, fontSize:12.5, color:T.danger, fontWeight:600 }}>
                                                <span style={{ flex:1, minWidth:0 }}>✕ {dealContactsError}</span>
                                                <button onClick={() => setDealContactsError('')}
                                                    style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                                                    Close
                                                </button>
                                            </div>
                                        )}
                                        {showAddContact && selectedOpp && (
                                            <AddContactToOppPanel
                                                opp={{ ...selectedOpp, contactIds: oppContactIds }}
                                                allContacts={unarchived(contacts)}
                                                saving={addContactSaving}
                                                onCancel={() => setShowAddContact(false)}
                                                onSave={async (newIds) => {
                                                    if (!newIds.length) return;
                                                    const forDeal = selectedOpp.id;   // the deal asked about; another picked since hears nothing
                                                    setAddContactSaving(true);
                                                    try {
                                                        const mergedIds = [...new Set([...oppContactIds, ...newIds])];
                                                        const mergedNames = mergedIds.map(id => {
                                                            const c = (contacts||[]).find(x => x.id === id);
                                                            return c ? ((c.firstName||'')+' '+(c.lastName||'')).trim() : null;
                                                        }).filter(Boolean);
                                                        // What it changes and nothing else, merged over the stored row (state
                                                        // §0.198, as the Kanban's drag): the whole row this report loaded wrote
                                                        // back another session's save — a deal re-linked, its Site Name reset.
                                                        // A refusal is said in the section's banner (§0.245, Q6), the panel left open.
                                                        const added = await dbWrite(`/.netlify/functions/opportunities?id=${forDeal}`, {
                                                            method: 'PUT',
                                                            body: JSON.stringify({
                                                                id:         forDeal,
                                                                contactIds: mergedIds,
                                                                contacts:   contactNamesText(mergedNames),
                                                            }),
                                                        });
                                                        if (shownOppIdRef.current !== forDeal) return;   // another deal picked since: its section hears nothing
                                                        // An answer that proves nothing keeps the change as sent and says it may have
                                                        // been saved (state §0.261, the unknown-save rule — Jeff's Q2).
                                                        if (!added.ok && added.unknown) { setDealContactsError(maybeSaid(newIds.length === 1 ? 'The contact' : `${newIds.length} contacts`, 'added to this deal', added.error, newIds.length !== 1)); setLocalContactIds(mergedIds); setShowAddContact(false); return; }
                                                        if (!added.ok) { setDealContactsError(`${newIds.length === 1 ? 'The contact was' : `${newIds.length} contacts were`} not added to this deal — ${added.error}`); return; }
                                                        setDealContactsError('');
                                                        setLocalContactIds(mergedIds);
                                                        setShowAddContact(false);
                                                    } catch (e) {
                                                        console.error('Add contact to opp failed:', e);
                                                    } finally {
                                                        setAddContactSaving(false);
                                                    }
                                                }}
                                            />
                                        )}
                                        {oppContacts.length > 0 && (
                                        <div style={{ overflowX:'auto' }}>
                                            <table style={{ width:'100%', borderCollapse:'collapse', fontFamily:T.sans, tableLayout:'fixed' }}>
                                                <colgroup>
                                                    <col style={{ width:'21%' }}/>
                                                    <col style={{ width:'15%' }}/>
                                                    <col style={{ width:'20%' }}/>
                                                    <col style={{ width:'13%' }}/>
                                                    <col style={{ width:'13%' }}/>
                                                    <col style={{ width:'12%' }}/>
                                                    <col style={{ width:'36px' }}/>
                                                </colgroup>
                                                <thead>
                                                    <tr style={{ background:T.surface2, borderBottom:`1px solid ${T.border}` }}>
                                                        {['Name','Title','Email','Phone','Buyer persona','Engagement',''].map(h => (
                                                            <th key={h} style={{ padding:'8px 16px', fontSize:10, fontWeight:700, color:T.inkMuted,
                                                                textTransform:'uppercase', letterSpacing:0.5, textAlign:'left', fontFamily:T.sans }}>
                                                                {h}
                                                            </th>
                                                        ))}
                                                    </tr>
                                                </thead>
                                                <tbody>
                                                {oppContacts.map((c,i) => {
                                                    const touch = contactTouch(activities, c.id);
                                                    const personaId = localPersonaMap[c.id] ?? c.buyerPersona ?? c.persona ?? '';
                                                    const persona = (settings?.buyerPersonas||[]).find(p => p.id === personaId || p.name === personaId);
                                                    const personaColor = persona?.color || T.inkMuted;
                                                    const fullName = ((c.firstName||'')+' '+(c.lastName||'')).trim();
                                                    const initials = fullName.split(' ').map(w=>w[0]).join('').slice(0,2).toUpperCase();

                                                    const handleRemove = async (contact) => {
                                                        const merged = (localContactIds ?? oppContactIds).filter(id => id !== contact.id);
                                                        const mergedNames = merged.map(id => {
                                                            const cx = (contacts||[]).find(x => x.id === id);
                                                            return cx ? ((cx.firstName||'')+' '+(cx.lastName||'')).trim() : null;
                                                        }).filter(Boolean);
                                                        const name = ((contact.firstName||'')+' '+(contact.lastName||'')).trim();
                                                        const forDeal = selectedOpp.id;   // the deal asked about; another picked since hears nothing
                                                        // The contacts alone, as the add path sends them (state §0.198); a refusal said in the
                                                        // section's banner, the contact left on the deal (§0.245, Q6).
                                                        const removed = await dbWrite(`/.netlify/functions/opportunities?id=${forDeal}`, {
                                                            method: 'PUT',
                                                            body: JSON.stringify({ id: forDeal, contactIds: merged, contacts: contactNamesText(mergedNames) }),
                                                        });
                                                        if (shownOppIdRef.current !== forDeal) return;   // another deal picked since: its section hears nothing
                                                        if (!removed.ok && removed.unknown) { setDealContactsError(maybeSaid(name || 'The contact', 'taken off this deal', removed.error)); setLocalContactIds(merged); return; }   // kept as sent (state §0.261)
                                                        if (!removed.ok) { setDealContactsError(`${name || 'The contact'} was not taken off this deal — ${removed.error}`); return; }
                                                        setDealContactsError('');
                                                        setLocalContactIds(merged);
                                                    };

                                                    const handleSetPersona = async (contact, personaId) => {
                                                        // One save at a time per contact (the review): a pick while one is out sends nothing.
                                                        if (personaSavingRef.current.has(contact.id)) return;
                                                        personaSavingRef.current.add(contact.id);
                                                        try {
                                                            // What the chip showed when the member picked, by its own fallback (§0.245): a refusal
                                                            // puts that back — never the loaded copy, which reverted a persona that landed earlier.
                                                            const shown = localPersonaMap[contact.id] ?? contact.buyerPersona ?? contact.persona ?? '';
                                                            const name = ((contact.firstName||'')+' '+(contact.lastName||'')).trim();
                                                            const forDeal = selectedOpp.id;   // the deal shown at the pick; another picked since hears nothing
                                                            setLocalPersonaMap(prev => ({ ...prev, [contact.id]: personaId }));
                                                            // The revert existed but was
                                                            // unreachable: dbFetch resolves
                                                            // for ANY status (guide 18b1),
                                                            // so a 403 never hit the catch.
                                                            // Only what changes (guide §18b125 rule 1): the whole loaded copy wrote every stale field.
                                                            const rp = await dbWrite(`/.netlify/functions/contacts?id=${contact.id}`, {
                                                                method: 'PUT',
                                                                body: JSON.stringify({ id: contact.id, buyerPersona: personaId }),
                                                            });
                                                            if (shownOppIdRef.current !== forDeal) return;   // another deal picked since: its map and banner hear nothing
                                                            // An answer that proves nothing keeps the pick and says it may have been
                                                            // saved (state §0.261, the unknown-save rule — Jeff's Q2).
                                                            if (!rp.ok && rp.unknown) { setDealContactsError(maybeSaid(`${name || 'The contact'}'s buyer persona`, 'saved', rp.error)); return; }
                                                            if (!rp.ok) {
                                                                // Only while this pick is still the one shown: a later pick stands.
                                                                setLocalPersonaMap(prev => (prev[contact.id] === personaId ? { ...prev, [contact.id]: shown } : prev));
                                                                setDealContactsError(`${name || 'The contact'}'s buyer persona was not saved — ${rp.error}`);
                                                                return;
                                                            }
                                                            setDealContactsError('');
                                                        } finally {
                                                            personaSavingRef.current.delete(contact.id);
                                                        }
                                                    };

                                                    return (
                                                        <tr key={c.id||i} style={{ borderBottom:`1px solid ${T.border}`, background:T.surface, verticalAlign:'middle' }}>
                                                            <td style={{ padding:'12px 16px' }}>
                                                                <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                                                    <div style={{ width:32, height:32, borderRadius:'50%', background:T.ink, color:'#fbf8f3',
                                                                        fontSize:11, fontWeight:700, display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                                                        {initials}
                                                                    </div>
                                                                    <div>
                                                                        <div style={{ fontWeight:700, color:T.ink, fontSize:12.5 }}>{fullName}</div>
                                                                        <div style={{ fontSize:10.5, color:T.inkMuted }}>
                                                                            last touch {touch.lastTouch || '—'} · {touch.count} activities
                                                                        </div>
                                                                    </div>
                                                                </div>
                                                            </td>
                                                            <td style={{ padding:'12px 16px', fontSize:12.5, color:T.inkMid }}>{c.title || '—'}</td>
                                                            <td style={{ padding:'12px 16px', fontSize:12.5 }}>
                                                                {c.email ? <a href={mailtoHref(c.email)} style={{ color:T.info, fontWeight:500, fontSize:12 }}>{c.email}</a> : <span style={{ color:T.inkMuted }}>—</span>}
                                                            </td>
                                                            <td style={{ padding:'12px 16px', fontSize:12.5, color:T.inkMid, fontFamily:T.sans }}>{c.phone || '—'}</td>
                                                            <td style={{ padding:'12px 16px' }}>
                                                                {persona ? (
                                                                    <span style={{ display:'inline-flex', alignItems:'center', gap:6, padding:'2px 8px 2px 4px',
                                                                        borderRadius:12, background:`${personaColor}14`, border:`1px solid ${personaColor}40` }}>
                                                                        <span style={{ width:16, height:16, borderRadius:'50%', background:personaColor, color:'#fbf8f3',
                                                                            display:'inline-flex', alignItems:'center', justifyContent:'center',
                                                                            fontSize:9, fontWeight:700, fontFamily:T.serif }}>
                                                                            {(persona.name||'?')[0]}
                                                                        </span>
                                                                        <span style={{ fontSize:11, fontWeight:600, color:personaColor }}>{persona.name}</span>
                                                                    </span>
                                                                ) : <span style={{ color:T.inkMuted, fontStyle:'italic', fontSize:11 }}>—</span>}
                                                            </td>
                                                            <td style={{ padding:'12px 16px' }}>
                                                                {(() => {
                                                                    const eng = touch.tier;
                                                                    const ec = eng==='hot' ? T.danger : eng==='cool' ? T.info : (eng==='stale'||eng==='none') ? T.inkMuted : T.warn;
                                                                    return <span style={{ display:'inline-flex', alignItems:'center', gap:5 }}>
                                                                        <span style={{ width:7, height:7, borderRadius:'50%', background:ec, flexShrink:0 }}/>
                                                                        <span style={{ fontSize:11.5, color:T.inkMid, textTransform:'capitalize' }}>{eng==='none' ? 'no touches' : eng}</span>
                                                                    </span>;
                                                                })()}
                                                            </td>
                                                            <td style={{ padding:'12px 8px', textAlign:'center', width:36 }}>
                                                                <ContactRowKebab
                                                                    contact={{ ...c, buyerPersona: personaId }}
                                                                    buyerPersonas={settings?.buyerPersonas || []}
                                                                    onRemove={handleRemove}
                                                                    onSetPersona={handleSetPersona}
                                                                />
                                                            </td>
                                                        </tr>
                                                    );
                                                })}
                                                </tbody>
                                            </table>
                                        </div>
                                        )}
                                    </div>
                                )}

                                {/* ── Section 4: Stage progression & activity ── */}
                                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:6, overflow:'hidden' }}>
                                    <div style={{ padding:'14px 22px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center' }}>
                                        <div style={{ flex:1 }}>
                                            <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7, marginBottom:4 }}>Deal history</div>
                                            <div style={{ fontSize:17, fontWeight:700, color:T.ink }}>Stage progression & activity</div>
                                        </div>
                                        <span style={{ fontSize:11.5, color:T.inkMid }}>
                                            <b style={{ color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{allEvents.length}</b> events ·{' '}
                                            <b style={{ color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{oppActivities.length}</b> activities
                                        </span>
                                    </div>
                                    <div style={{ padding:22 }}>

                                        {/* Stage track */}
                                        <div style={{ display:'grid', gridTemplateColumns:`repeat(${funnelStages.length}, 1fr)`, gap:0, marginBottom:14, border:`1px solid ${T.border}`, borderRadius:T.r+2, overflow:'hidden' }}>
                                            {funnelStages.map((s, i) => {
                                                const visited = i < currentStageIdx;
                                                const current = i === currentStageIdx;
                                                const future = i > currentStageIdx;
                                                const color = current ? T.goldInk : visited ? T.ok : T.inkMuted;
                                                const bg = current ? 'rgba(122,106,72,0.10)' : visited ? `${T.ok}0a` : T.surface2;
                                                return (
                                                    <div key={s.name} style={{ padding:'12px 10px', background:bg, borderTop:`2px solid ${color}`,
                                                        borderRight: i < funnelStages.length-1 ? `1px solid ${T.border}` : 'none',
                                                        opacity: future ? 0.6 : 1 }}>
                                                        <div style={{ display:'flex', alignItems:'center', gap:6, marginBottom:5 }}>
                                                            <span style={{ width:20, height:20, borderRadius:'50%',
                                                                background: visited||current ? color : T.surface,
                                                                color: visited||current ? '#fbf8f3' : T.inkMuted,
                                                                border:`1.5px solid ${color}`,
                                                                display:'inline-flex', alignItems:'center', justifyContent:'center',
                                                                fontSize:10, fontWeight:700, fontFamily:T.serif, fontStyle:'italic', flexShrink:0 }}>
                                                                {visited ? '✓' : i+1}
                                                            </span>
                                                            <span style={{ fontSize:11.5, fontWeight:700, color:T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{s.name}</span>
                                                            {current && <span style={{ fontSize:8, fontWeight:700, color:T.goldInk, background:'rgba(200,185,154,0.3)', borderRadius:2, padding:'1px 4px', marginLeft:'auto', textTransform:'uppercase', flexShrink:0 }}>Now</span>}
                                                        </div>
                                                        {future ? (
                                                            <div style={{ fontSize:10.5, color:T.inkMuted, fontStyle:'italic' }}>not yet · avg {s.weight}%</div>
                                                        ) : (
                                                            <div style={{ fontSize:10.5, color:T.inkMid, lineHeight:1.5 }}>
                                                                <div style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:10 }}>{s.enteredDate || '—'}</div>
                                                                <div style={{ fontSize:9.5, color:T.inkMuted }}>prob set <b style={{ color:T.inkMid }}>{s.weight}%</b></div>
                                                            </div>
                                                        )}
                                                    </div>
                                                );
                                            })}
                                        </div>

                                        {/* Summary line */}
                                        <div style={{ display:'flex', alignItems:'center', gap:16, padding:'9px 14px',
                                            background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:11.5, marginBottom:20 }}>
                                            <span style={{ color:T.inkMid }}>Stages completed <b style={{ color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{currentStageIdx >= 0 ? Math.min(currentStageIdx+1, funnelStages.length) : 0} of {funnelStages.length}</b></span>
                                            <span style={{ width:1, height:14, background:T.border }}/>
                                            <span style={{ color:T.inkMid }}>Current stage: <b style={{ color:T.ink }}>{selectedOpp.stage}</b></span>
                                        </div>

                                        {/* Activity log */}
                                        <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:10 }}>
                                            <div style={{ fontSize:9.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.7 }}>Activity log</div>
                                            <span style={{ flex:1, height:1, background:T.border }}/>
                                            <span style={{ fontSize:11.5, color:T.inkMid }}>{(buckets['Upcoming']?.length || 0) > 0 ? `${buckets['Upcoming'].length} upcoming · ${allEvents.length - buckets['Upcoming'].length} logged` : `${allEvents.length} events · newest first`}</span>
                                        </div>

                                        {allEvents.length === 0 ? (
                                            <div style={{ textAlign:'center', padding:'2rem', color:T.inkMuted, fontSize:13, fontStyle:'italic' }}>
                                                No activities logged against this opportunity yet.
                                            </div>
                                        ) : (
                                            <div style={{ border:`1px solid ${T.border}`, borderRadius:T.r, background:T.surface, overflow:'hidden' }}>
                                                {BUCKET_ORDER.filter(b => buckets[b]).map((bucket, bi) => (
                                                    <div key={bucket}>
                                                        <div style={{ padding:'8px 16px 4px', display:'flex', alignItems:'center', gap:10,
                                                            borderTop: bi > 0 ? `1px solid ${T.border}` : 'none', background: bucket === 'Upcoming' ? 'rgba(200,185,154,0.18)' : T.surface2 }}>
                                                            <span style={{ fontSize:9.5, fontWeight:700, color: bucket === 'Upcoming' ? T.goldInk : T.inkMuted, textTransform:'uppercase', letterSpacing:0.7 }}>{bucket}</span>
                                                            <span style={{ fontSize:10, padding:'1px 7px', borderRadius:8, background:T.surface, color: bucket === 'Upcoming' ? T.goldInk : T.inkMuted, border:`1px solid ${bucket === 'Upcoming' ? T.gold : T.border}` }}>{buckets[bucket].length}</span>
                                                            <span style={{ flex:1, height:1, background:T.border, marginLeft:4 }}/>
                                                        </div>
                                                        {buckets[bucket].map((e, i) => {
                                                            const tone = eventTone[e.type] || eventTone.note;
                                                            return (
                                                                <div key={e.id} style={{ padding:'10px 16px', display:'grid',
                                                                    gridTemplateColumns:'60px 28px 1fr auto', gap:14, alignItems:'flex-start',
                                                                    borderBottom: i < buckets[bucket].length-1 ? `1px solid ${T.border}` : 'none',
                                                                    borderTop: i === 0 ? `1px solid ${T.border}` : 'none' }}>
                                                                    <span style={{ fontSize:11, color:T.inkMuted, fontFamily:'ui-monospace,Menlo,monospace', paddingTop:3 }}>{e.ts}</span>
                                                                    <span style={{ width:28, height:28, borderRadius:'50%',
                                                                        background:`${tone.color}18`, border:`1.5px solid ${tone.color}`,
                                                                        color:tone.color, display:'inline-flex', alignItems:'center', justifyContent:'center',
                                                                        fontSize:12, fontWeight:700, fontFamily:T.serif, flexShrink:0 }}>{tone.glyph}</span>
                                                                    <div>
                                                                        <div style={{ fontSize:12.5, fontWeight:600, color:T.ink, lineHeight:1.4 }}>{e.title}</div>
                                                                        {e.sub && <div style={{ fontSize:11.5, color:T.inkMid, marginTop:2, lineHeight:1.45 }}>{e.sub}</div>}
                                                                        <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:4, display:'flex', alignItems:'center', gap:6 }}>
                                                                            <span style={{ padding:'1px 6px', fontSize:9.5, fontWeight:700, background:`${tone.color}14`, color:tone.color, borderRadius:8, textTransform:'uppercase', letterSpacing:0.4 }}>{tone.label}</span>
                                                                            <span>by {e.who}</span>
                                                                            {e.delta && <span style={{ padding:'1px 6px', fontSize:9.5, fontWeight:700, background:T.surface2, color:T.inkMid, borderRadius:8, fontFamily:'ui-monospace,Menlo,monospace', border:`1px solid ${T.border}` }}>Δ {e.delta}</span>}
                                                                        </div>
                                                                    </div>
                                                                    {e.value != null && <span style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:700, fontSize:16, color:T.ink, whiteSpace:'nowrap' }}>${(e.value/1000).toFixed(1)}k</span>}
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                </div>
                            </div>
                        )}
                    </div>
                );
            })()}
        </div>
    );
}
