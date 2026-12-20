import React, { useState } from 'react';
import { useApp } from '../AppContext';
import { quarterRange, fiscalStartOf } from '../utils/quarters';
import { todayLocal, calendarDays } from '../utils/dateLocal';
import { weightedOf, totalOf, quarterShown, shownParts } from '../utils/pipelineViews.js';
import { T } from '../tokens.js';
import { commitStagesOf, laneReader } from '../utils/stages.js';
import { rosterById, ownerShownOf, ownerWords } from '../utils/recordOwner.js';

// ── Tokens — exact match to PipelineTab ──────────────────────

const stageColor = (s) => T.stages[s] || T.inkMuted;
const eyebrow = { fontSize: 10, fontWeight: 700, color: T.inkMuted, letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans };

function qSummary(opps, laneOf, funnelStages) {
    const weighted = opps.reduce((s, o) => s + weightedOf(o, funnelStages), 0);   // the open deals' alone (state §0.374)
    return { total: totalOf(opps), weighted, commit: totalOf(opps.filter(o => laneOf(o) === 'commit')), count: opps.length, parts: shownParts(opps) };
}

function fmtMoney(n) {
    if (!n) return '$0';
    return n >= 1e6 ? '$' + (n / 1e6).toFixed(1) + 'M' : '$' + Math.round(n / 1000) + 'K';
}

function relativeDay(isoDate) {
    if (!isoDate) return '—';
    // Signed calendar days (state §0.240); an unreadable day reads as no day, not "Invalid Date".
    const diff = calendarDays(todayLocal(), isoDate);
    if (diff === null) return '—';
    if (diff === 0)   return 'today';
    if (diff < 0)     return new Date(isoDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    if (diff <= 14)   return diff + 'd';
    return new Date(isoDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

// ── Stage pill ────────────────────────────────────────────────
function StagePill({ stage }) {
    const c = stageColor(stage);
    return (
        <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            padding: '2px 8px',
            background: c + '22',
            border: `1px solid ${c}44`,
            borderRadius: 999,
            fontSize: 11, fontWeight: 600, fontFamily: T.sans,
            color: c,
            whiteSpace: 'nowrap',
        }}>
            {stage}
        </span>
    );
}

// ── Grid ──────────────────────────────────────────────────────
// The header and every row share one grid. canSeeAll adds a Rep column; Select mode
// adds a leading checkbox column (state §0.179 — the List view is the Pipeline's
// default, and its Select ticked nothing). The quarter rail already organises by
// date, so there is no Days column.
const listCols = (canSeeAll, selectMode) => (selectMode ? '32px ' : '') + (canSeeAll
    ? '1.4fr 0.9fr 100px 100px 90px 90px 70px 24px'
    : '1.6fr 1fr 100px 90px 90px 70px 24px');

// ── Table header ──────────────────────────────────────────────
function TableHeader({ canSeeAll, selectMode }) {
    return (
        <div style={{
            display: 'grid',
            gridTemplateColumns: listCols(canSeeAll, selectMode),
            alignItems: 'center',
            padding: '0 14px', height: 34,
            background: T.surface2,
            borderBottom: `1px solid ${T.border}`,
            ...eyebrow,
            position: 'sticky', top: 0, zIndex: 1,
        }}>
            {selectMode && <div/>}
            <div>Deal</div>
            <div>Account</div>
            {canSeeAll && <div>Rep</div>}
            <div>Stage</div>
            <div style={{ textAlign: 'right' }}>Revenue</div>
            {/* Revenue sits right, Close left: the gap between them is Close's (state §0.187) */}
            <div style={{ paddingLeft: 16 }}>Close</div>
            <div>Win %</div>
            <div/>
        </div>
    );
}

// ── Table row ─────────────────────────────────────────────────
function TableRow({ opp, canSeeAll, dealScoreOf, onEdit, selectMode, isSelected, onToggleSelect, repWords }) {
    const [hover, setHover] = useState(false);

    // The deal's win chance, the server's (AI scoring batch 2A); none while Deal scoring is off or before it is scored.
    const win       = dealScoreOf(opp);
    const closeDays = opp.forecastedCloseDate
        ? calendarDays(todayLocal(), opp.forecastedCloseDate)   // signed calendar days: overdue from the next morning (§0.240)
        : null;
    const overdue   = closeDays !== null && closeDays < 0;

    return (
        <div
            onClick={() => (selectMode ? onToggleSelect(opp.id) : onEdit(opp))}
            onMouseEnter={() => setHover(true)}
            onMouseLeave={() => setHover(false)}
            style={{
                display: 'grid',
                gridTemplateColumns: listCols(canSeeAll, selectMode),
                alignItems: 'center',
                padding: '0 14px', height: 42,
                borderBottom: `1px solid ${T.border}`,
                background: isSelected ? 'rgba(42,38,34,0.05)' : hover ? T.surface2 : 'transparent',
                fontSize: 12, color: T.ink,
                cursor: 'pointer', fontFamily: T.sans,
                transition: 'background 100ms',
            }}
        >
            {/* Checkbox — Select mode only, as in the Funnel and Kanban views */}
            {selectMode && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={e => { e.stopPropagation(); onToggleSelect(opp.id); }}>
                    <div style={{ width: 15, height: 15, borderRadius: 3, border: `1.5px solid ${isSelected ? T.ink : T.borderStrong}`, background: isSelected ? T.ink : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'center', transition: 'all 120ms' }}>
                        {isSelected && <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="#fbf8f3" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M4 12l5 5L20 6"/></svg>}
                    </div>
                </div>
            )}

            {/* Deal name + next step hint — a deal's next step is nextSteps; the hint read
                nextStep, which a deal does not have, and never showed (state §0.187) */}
            <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 12 }}
                title={opp.nextSteps ? `Next step: ${opp.nextSteps}` : undefined}>
                {opp.opportunityName || opp.account}
                {opp.nextSteps && (
                    <span style={{ marginLeft: 5, fontSize: 10, color: T.goldInk, fontWeight: 400 }}>
                        → {opp.nextSteps.length > 40 ? opp.nextSteps.slice(0, 40) + '…' : opp.nextSteps}
                    </span>
                )}
            </div>

            {/* Account */}
            <div style={{ color: T.inkMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 12 }}>
                {opp.account}
            </div>

            {/* Rep — admins/managers only */}
            {canSeeAll && (
                <div title={repWords} style={{ color: T.inkMid, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', paddingRight: 8, fontSize: 11 }}>
                    {repWords}
                </div>
            )}

            {/* Stage */}
            <div><StagePill stage={opp.stage}/></div>

            {/* Revenue */}
            <div style={{ fontWeight: 700, fontVariantNumeric: 'tabular-nums', textAlign: 'right', color: T.ink }}>
                {fmtMoney(parseFloat(opp.arr) || 0)}
            </div>

            {/* Close date */}
            <div style={{ fontSize: 11, color: overdue ? T.danger : T.inkMid, fontWeight: overdue ? 600 : 400, paddingLeft: 16 }}>
                {relativeDay(opp.forecastedCloseDate)}
            </div>

            {/* Win chance */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 5 }} title={win ? win.words : undefined}>
                {win ? (
                    <>
                        <div style={{ width: 6, height: 6, borderRadius: '50%', background: T[win.tone], flexShrink: 0 }}/>
                        <span style={{ fontSize: 11, color: T.inkMid, fontVariantNumeric: 'tabular-nums' }}>{win.percent}</span>
                    </>
                ) : (
                    <span style={{ fontSize: 11, color: T.inkMuted }}>—</span>
                )}
            </div>

            {/* Row action — ⋯ on hover */}
            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                {hover && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke={T.inkMuted}
                        strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                        <circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>
                    </svg>
                )}
            </div>
        </div>
    );
}

// ── Quarter rail ──────────────────────────────────────────────
function QuarterRail({ laneOf, funnelStages, groups, activeKey, onSelect, totalAll, currentKey, fiscalStart }) {
    return (
        <div style={{
            width: 220,
            flexShrink: 0,
            background: T.surface,
            border: `1px solid ${T.border}`,
            borderRadius: T.rMd,
            padding: 8,
            display: 'flex',
            flexDirection: 'column',
            gap: 2,
            overflowY: 'auto',
        }}>
            <div style={{ ...eyebrow, padding: '6px 10px 8px' }}>Quarters</div>

            {groups.map(g => {
                const s       = qSummary(g.opps, laneOf, funnelStages);
                const isActive  = g.key === activeKey;
                const isCurrent = g.key === currentKey;
                const pct       = totalAll > 0 ? Math.min(100, (s.total / totalAll) * 100) : 0;

                return (
                    <button
                        key={g.key}
                        onClick={() => onSelect(g.key)}
                        style={{
                            background: isActive ? T.surface2 : 'transparent',
                            border: 'none',
                            borderLeft: `3px solid ${isActive ? T.gold : 'transparent'}`,
                            padding: '10px 10px 10px 12px',
                            textAlign: 'left',
                            cursor: 'pointer',
                            fontFamily: T.sans,
                            borderRadius: T.rSm,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 3,
                            transition: 'background 100ms',
                        }}
                        onMouseEnter={e => { if (!isActive) e.currentTarget.style.background = T.surface2; }}
                        onMouseLeave={e => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                    >
                        {/* Label + CURRENT tag */}
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                            <div style={{ fontFamily: T.serif, fontStyle: 'italic', fontSize: 15, fontWeight: 600, color: T.ink }}>
                                {g.longLabel}
                            </div>
                            {isCurrent && (
                                <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: T.goldInk }}>
                                    Current
                                </div>
                            )}
                        </div>

                        {/* Date range — undated has none, and quarterRange would
                            invent one from the 9999 sort sentinel. */}
                        <div style={{ fontSize: 10, color: T.inkMuted }}>
                            {g.undated ? 'Not scheduled' : quarterRange(g.fiscalYear, g.q, fiscalStart)}
                        </div>

                        {/* Total + count */}
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 5, marginTop: 2 }}>
                            <div style={{ fontSize: 13, fontWeight: 700, fontVariantNumeric: 'tabular-nums', color: T.ink }}>
                                {fmtMoney(s.total)}
                            </div>
                            <div style={{ fontSize: 10, color: T.inkMuted }}>· {s.count} deal{s.count === 1 ? '' : 's'}</div>
                        </div>

                        {/* Mini bar */}
                        <div style={{ height: 3, background: T.border, borderRadius: 2, marginTop: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${pct}%`, height: '100%', background: isActive ? T.gold : T.borderStrong, transition: 'width 200ms' }}/>
                        </div>
                    </button>
                );
            })}
        </div>
    );
}

// ── Stat strip ────────────────────────────────────────────────
// What its first figure totals: the quarter's deals as they are — only open ones are pipeline (state §0.374).
const TOTAL_LABEL = { open: 'Pipeline', won: 'Won', lost: 'Lost' };
function StatStrip({ sum, activeGroup, fiscalStart, commitStages }) {
    const cells = [
        { label: sum.parts.length === 1 ? TOTAL_LABEL[sum.parts[0].key] : 'Shown', value: fmtMoney(sum.total),    sub: `${sum.count} deal${sum.count === 1 ? '' : 's'}`,      accent: T.borderStrong },
        { label: 'Weighted',  value: fmtMoney(sum.weighted), sub: 'probability-adjusted',        accent: T.borderStrong },
        { label: 'Commit',    value: fmtMoney(sum.commit),   sub: `marked commit, else in ${commitStages.join(' or ')}`,       accent: T.ok           },
        { label: 'Quarter',   value: activeGroup ? activeGroup.longLabel : '—',
                                                              sub: !activeGroup ? ''
                                                                   : activeGroup.undated ? 'no close date set'
                                                                   : quarterRange(activeGroup.fiscalYear, activeGroup.q, fiscalStart),
                                                                                                  accent: T.gold         },
    ];

    return (
        <div style={{
            display: 'flex',
            background: T.surface,
            border: `1px solid ${T.border}`,
            borderRadius: T.rMd,
            overflow: 'hidden',
            flexShrink: 0,
        }}>
            {cells.map((c, i) => (
                <div key={c.label} style={{
                    flex: 1,
                    padding: '13px 16px',
                    borderRight: i < 3 ? `1px solid ${T.border}` : 'none',
                    borderTop: `2px solid ${c.accent}`,
                }}>
                    <div style={eyebrow}>{c.label}</div>
                    <div style={{
                        fontFamily: T.serif, fontStyle: 'italic',
                        fontSize: 20, fontWeight: 600,
                        color: T.ink, marginTop: 4,
                        fontVariantNumeric: 'tabular-nums',
                    }}>{c.value}</div>
                    <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2 }}>{c.sub}</div>
                </div>
            ))}
        </div>
    );
}

// The list and its rail fit the screen under the page's header, and never fall under a few rows.
const LIST_MAX_HEIGHT = 'max(420px, 72vh)';

// ── ListView — exported component ─────────────────────────────
// Props passed from PipelineTab, same pattern as KanbanView/FunnelView.
// `quarter` is the one picked, the tab's: what Delete (N) acts on is what this list draws (state §0.374).
export default function ListView({ pipelineFilteredOpps, handleEdit, quarter = null, setQuarter, selectMode = false, selectedOpps = [], setSelectedOpps }) {
    const { canSeeAll, dealScoreOf, settings } = useApp();
    const toggleSelect = (id) => setSelectedOpps && setSelectedOpps(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
    const fiscalStart = fiscalStartOf(settings?.fiscalYearStart);
    const commitStages = commitStagesOf(settings);   // the org's last two open stages (state §0.299)
    const laneOf = laneReader(settings);   // a deal's own forecast category, else its stage (state §0.301)
    const funnelStages = settings?.funnelStages;
    // Whose a deal is, drawn by its owner id (Q4, state §0.355): the current name, '(former member)', '(not a member)',
    // else Unassigned — the tab waits for the team before it draws this list.
    const roster = React.useMemo(() => rosterById(settings?.users), [settings?.users]);

    // The tab decides what the list shows. Its "All open" default already
    // excludes closed deals when no stage filter is set; when the Filter popover
    // asks for Closed Won or Closed Lost the list must show them — an
    // unconditional drop here left "Filter · Closed Won" reading "No deals match
    // the current filter." under a header counting six (Jeff, 11 Sep).
    const listOpps = pipelineFilteredOpps;

    // Grouped by close quarter; the one open is the one picked while it has deals, else this quarter, else the first —
    // worked out on every render, so a quarter a filter empties falls back with no stale state.
    const { groups, currentKey, group: activeGroup } = quarterShown(listOpps, quarter, fiscalStart);
    const sum         = qSummary(activeGroup?.opps ?? [], laneOf, funnelStages);
    const totalAll    = totalOf(listOpps);

    // ── Empty state ───────────────────────────────────────────
    if (listOpps.length === 0) {
        return (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
                No deals match the current filter.
            </div>
        );
    }

    return (
        // Bounded by the screen (state §0.374; Jeff, 15 Dec, Q16: "List scrolls in its own box"): the table scrolls under its
        // header, and the quarters in their rail. With no height of their own neither ever scrolled, and the header left with the page.
        <div style={{ display: 'flex', gap: 12, maxHeight: LIST_MAX_HEIGHT, overflow: 'hidden', fontFamily: T.sans }}>

            {/* Quarter rail */}
            <QuarterRail
                laneOf={laneOf}
                funnelStages={settings?.funnelStages}
                groups={groups}
                activeKey={activeGroup?.key ?? null}
                onSelect={setQuarter}
                totalAll={totalAll}
                currentKey={currentKey}
                fiscalStart={fiscalStart}
            />

            {/* Detail panel */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 10, overflow: 'hidden', minWidth: 0 }}>

                {/* Stat strip */}
                <StatStrip sum={sum} activeGroup={activeGroup} fiscalStart={fiscalStart} commitStages={commitStages}/>

                {/* Table: a quarter's own box (the key), so one picked opens at its top, not where the last was scrolled to */}
                <div key={activeGroup?.key} style={{
                    background: T.surface,
                    border: `1px solid ${T.border}`,
                    borderRadius: T.rMd,
                    flex: 1,
                    overflow: 'auto',
                }}>
                    <TableHeader canSeeAll={canSeeAll} selectMode={selectMode}/>

                    {activeGroup && activeGroup.opps.length > 0 ? (
                        activeGroup.opps
                            .slice()
                            .sort((a, b) => new Date(a.forecastedCloseDate || '9999') - new Date(b.forecastedCloseDate || '9999'))
                            .map(opp => (
                                <TableRow
                                    key={opp.id}
                                    opp={opp}
                                    canSeeAll={canSeeAll}
                                    dealScoreOf={dealScoreOf}
                                    onEdit={handleEdit}
                                    selectMode={selectMode}
                                    isSelected={selectedOpps.includes(opp.id)}
                                    onToggleSelect={toggleSelect}
                                    repWords={canSeeAll ? ownerWords(ownerShownOf(opp, roster, 'opportunity')) : undefined}
                                />
                            ))
                    ) : (
                        <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>
                            {activeGroup?.undated ? 'No deals without a close date.' : 'No deals closing this quarter.'}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
