import React from 'react';
import { useApp } from '../../AppContext';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../../utils/storage';
import { maybeSaid } from '../../utils/refusalWords.js';
import { accountLinks } from '../../utils/accountRecords.js';
import { isoLocal } from '../../utils/dateLocal';
import { T } from '../../tokens.js';
import { rankMatches, capMatches, searchKey } from '../../utils/searchMatch.js';
import { unarchived } from '../../utils/pickLink.js';
import { contactName } from '../../utils/taskLinks.js';
import { heldDealWords, quickLogReady } from '../../utils/quickLog.js';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { useListKeys } from '../../hooks/useListKeys';
import { pipelineReader, pipelinesOf } from '../../utils/pipelines.js';

// A deal as Quick log offers it: its name ("Unnamed" with none), and its pipeline's where the org has more than one —
// every pipeline's open deals are offered (state §0.328), so two of one name in two pipelines are told apart (two in one
// pipeline still read alike). The list read as the app reads it (pipelinesOf); the reader built once for every option.
export function quickLogDealLabeller(pipelines) {
    const list = pipelinesOf(pipelines);
    const nameOf = (o) => o?.opportunityName || o?.account || 'Unnamed';
    if (list.length < 2) return nameOf;
    const of = pipelineReader(list);
    return (o) => {
        const p = list.find((x) => x.id === of(o));
        return p ? `${nameOf(o)} · ${p.name}` : nameOf(o);
    };
}
export const quickLogDealLabel = (o, pipelines) => quickLogDealLabeller(pipelines)(o);

export default function QuickLogFab() {
    const {
        activeTab, accounts, contacts, opportunities, visibleAllPipelines, allPipelines, currentUser, addAudit, activities, setActivities,
        quickLogOpen, setQuickLogOpen,
        quickLogForm, setQuickLogForm,
        quickLogContactResults, setQuickLogContactResults,
        followUpPrompt, setFollowUpPrompt,
        setEditingTask, setTaskRailId, setTaskRailMode, isMobile,
        setUndoToast, adoptDealScores, loadActivities,
        escapeBlocked,
    } = useApp();
    const dealLabel = quickLogDealLabeller(allPipelines);   // once a render, for every option (state §0.328)

    // The log being sent (state §0.252): nothing closes the panel while it is out, and a second press sends nothing —
    // the panel closed on Escape, its backdrop or Cancel mid-send (Cancel emptying the draft), and each press minted a
    // new id, so two presses logged two activities. The ref holds two presses in one tick; the state draws the wait.
    const [logging, setLogging] = React.useState(false);
    const loggingRef = React.useRef(false);
    // The draft's activity id (state §0.261, Part 6): given at its first press, kept until it logs or is cancelled.
    const draftIdRef = React.useRef(null);
    // Why Log sent nothing (state §0.397), beside its button until the draft changes.
    const [refused, setRefused] = React.useState('');
    React.useEffect(() => { setRefused(''); }, [quickLogForm, quickLogOpen]);
    // Escape closes the panel as its backdrop does, the draft kept, and the follow-up as
    // its × does (state §0.186) — each while no layer above it is open; the panel never mid-send.
    useEscapeLayer(quickLogOpen, () => { if (!loggingRef.current) setQuickLogOpen(false); }, escapeBlocked('quickLog'));
    useEscapeLayer(!!followUpPrompt, () => setFollowUpPrompt(null), escapeBlocked('followUp'));
    // A click outside the follow-up is its Skip (state §0.230; Jeff, 4 Nov: "Close on outside
    // click"): it never closed by itself, and while it shows no shortcut fires.
    const followUpRef = React.useRef(null);
    React.useEffect(() => {
        if (!followUpPrompt) return undefined;
        const onDown = (e) => { if (followUpRef.current && !followUpRef.current.contains(e.target)) setFollowUpPrompt(null); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [followUpPrompt, setFollowUpPrompt]);

    const inputStyle = {
        width: '100%', fontSize: '0.875rem', border: '1px solid #e5e2db',
        borderRadius: '8px', padding: '0.5rem 0.75rem',
        background: '#f0ece4', color: '#1c1917', fontFamily: 'inherit', outline: 'none',
        boxSizing: 'border-box',
    };
    const labelStyle = {
        display: 'block', fontSize: '0.75rem', fontWeight: '600',
        color: T.inkMid, marginBottom: '0.375rem',
    };
    // The contact search's matches, best first (state §0.194): six drawn, the rest announced.
    const { shown: quickLogShown, more: quickLogMore } = capMatches(quickLogContactResults, 6);
    const contactKeys = useListKeys({ open: quickLogOpen && quickLogContactResults.length > 0 && !quickLogForm.contactId && !logging, query: quickLogForm.contactSearch, onClose: () => setQuickLogContactResults([]), host: 'quickLog' });
    const openDeals = (visibleAllPipelines || []).filter(o => o.stage !== 'Closed Won' && o.stage !== 'Closed Lost');
    const heldDeal = heldDealWords(quickLogForm.opportunityId, openDeals, opportunities, dealLabel);

    return (
        <>
            {quickLogOpen && (
                <div style={{ position: 'fixed', bottom: 0, right: 0, top: 0, left: 0, zIndex: 9989 }} onClick={() => { if (!loggingRef.current) setQuickLogOpen(false); }} />
            )}
            {quickLogOpen && (
                <div style={{ position: 'fixed', top: '4.5rem', right: '1.5rem', zIndex: 9990 }}>
                    <div style={{
                        background: '#fff', border: '1px solid #e5e2db', borderRadius: '16px',
                        boxShadow: '0 12px 40px rgba(0,0,0,0.15)', padding: '1.5rem',
                        width: '360px', display: 'flex', flexDirection: 'column', gap: '1rem',
                    }} onClick={e => e.stopPropagation()}>

                        {/* Title */}
                        <div style={{ fontSize: '1.125rem', fontWeight: '700', color: '#1c1917' }}>⚡ Log Activity</div>

                        {/* Activity type */}
                        <div>
                            <label style={labelStyle}>Activity Type</label>
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.5rem' }}>
                                {['Call','Email','Meeting','Demo','Follow-up','Note'].map(t => (
                                    <button key={t} disabled={logging} onClick={() => setQuickLogForm(f => ({ ...f, type: t }))}
                                        style={{
                                            padding: '0.45rem 0.25rem', borderRadius: '8px', cursor: 'pointer',
                                            fontFamily: 'inherit', fontSize: '0.8125rem', fontWeight: '600', transition: 'all 0.15s',
                                            border: '1px solid ' + (quickLogForm.type === t ? '#1c1917' : '#e5e2db'),
                                            background: quickLogForm.type === t ? '#1c1917' : '#f0ece4',
                                            color: quickLogForm.type === t ? '#f5f1eb' : T.inkMid,
                                        }}>
                                        {t}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {/* Contact */}
                        <div style={{ position: 'relative' }}>
                            <label style={labelStyle}>Contact</label>
                            <div style={{ position: 'relative' }}>
                                <input
                                    value={quickLogForm.contactSearch} readOnly={logging}
                                    onChange={e => {
                                        const q = e.target.value;
                                        setQuickLogForm(f => ({ ...f, contactSearch: q, contactId: '' }));
                                        // Only punctuation typed is no search yet: the matcher reads it as nothing (state §0.194).
                                        if (!searchKey(q)) { setQuickLogContactResults([]); return; }
                                        // A contact merged into another is no one's to log against (D12, state §0.198).
                                        setQuickLogContactResults(rankMatches(unarchived(contacts), q, (c) => (c.firstName || '') + ' ' + (c.lastName || ''), (c) => [c.company, c.email]));
                                    }}
                                    placeholder="Type contact name…"
                                    onKeyDown={contactKeys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!contactKeys.listId} aria-controls={contactKeys.listId} aria-activedescendant={contactKeys.activeId}
                                    style={{ ...inputStyle, paddingRight: '2rem' }}
                                />
                                {quickLogForm.contactSearch.length > 0 && !logging && (
                                    <button onClick={() => { setQuickLogForm(f => ({ ...f, contactId: '', contactSearch: '' })); setQuickLogContactResults([]); }}
                                        style={{ position: 'absolute', right: '0.5rem', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: '1rem', lineHeight: 1, padding: 0 }}>×</button>
                                )}
                            </div>
                            {quickLogContactResults.length > 0 && !quickLogForm.contactId && !logging && (
                                <div style={{ position: 'absolute', top: 'calc(100% + 2px)', left: 0, right: 0, background: '#fff', border: '1px solid #e5e2db', borderRadius: '8px', boxShadow: '0 4px 16px rgba(0,0,0,0.1)', zIndex: 10, overflow: 'hidden' }} {...contactKeys.list}>
                                    {quickLogShown.map((c, idx) => {
                                        const fullName = contactName(c);   // one with no name by its email (§0.397): it was drawn —, and picked with an empty box
                                        const sub = [c.title, c.company].filter(Boolean).join(' · ');
                                        return (
                                            <div key={c.id} onClick={() => { setQuickLogForm(f => ({ ...f, contactId: c.id, contactSearch: fullName })); setQuickLogContactResults([]); }}
                                                style={{ padding: '0.5rem 0.75rem', cursor: 'pointer', borderBottom: idx < quickLogShown.length - 1 ? `1px solid ${T.surface2}` : 'none' }}
                                                onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                                onMouseLeave={e => e.currentTarget.style.background = '#fff'}
                                                {...contactKeys.row(c.id)}>
                                                <div style={{ fontSize: '0.875rem', fontWeight: '600', color: '#1c1917' }}>{fullName || '—'}</div>
                                                {sub && <div style={{ fontSize: '0.75rem', color: T.inkMuted }}>{sub}</div>}
                                            </div>
                                        );
                                    })}
                                    {quickLogMore > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{quickLogMore} more — keep typing</div>}
                                </div>
                            )}
                        </div>

                        {/* Opportunity */}
                        <div>
                            <label style={labelStyle}>Opportunity</label>
                            <select value={quickLogForm.opportunityId} disabled={logging} onChange={e => setQuickLogForm(f => ({ ...f, opportunityId: e.target.value }))}
                                style={inputStyle}>
                                <option value="">Type opportunity or account name…</option>
                                {heldDeal && <option value={quickLogForm.opportunityId} disabled>{heldDeal}</option>}
                                {openDeals.map(o => (
                                    <option key={o.id} value={o.id}>{dealLabel(o)}</option>
                                ))}
                            </select>
                        </div>

                        {/* Notes */}
                        <div>
                            <label style={labelStyle}>Notes *</label>
                            <div style={{ border: inputStyle.border, borderRadius: inputStyle.borderRadius, overflow: 'hidden', background: inputStyle.background }}>
                            <textarea value={quickLogForm.notes} readOnly={logging} onChange={e => setQuickLogForm(f => ({ ...f, notes: e.target.value }))}
                                placeholder="What was discussed? Next steps? Important details…" rows={3}
                                style={{ ...inputStyle, border: 'none', borderRadius: 0, display: 'block', resize: 'vertical', lineHeight: 1.5 }} />
                            </div>
                        </div>

                        {/* No calendar box (state §0.246, docs/design/refusal-sweep 7c; Jeff's Q16): it promised an event
                            the submit never asked for — no flag was sent and no calendar was called. A real calendar event
                            is §3.6's meetings. */}

                        {refused && <div role="alert" style={{ fontSize: '0.8125rem', color: T.danger }}>{refused}</div>}

                        {/* Actions */}
                        <div style={{ display: 'flex', gap: '0.625rem', paddingTop: '0.25rem' }}>
                            <button disabled={logging} onClick={() => { if (loggingRef.current) return; draftIdRef.current = null; setQuickLogOpen(false); setQuickLogForm({ type: 'Call', notes: '', opportunityId: '', contactId: '', contactSearch: '' }); setQuickLogContactResults([]); }}
                                style={{ flex: 1, padding: '0.625rem', borderRadius: '8px', border: '1px solid #e5e2db', background: '#fff', color: T.inkMid, fontSize: '0.875rem', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>
                                Cancel
                            </button>
                            <button disabled={logging} onClick={async () => {
                                if (loggingRef.current) return;
                                const ready = quickLogReady(quickLogForm, contacts);
                                if (ready.error) { setRefused(ready.error); return; }
                                loggingRef.current = true; setLogging(true); setRefused('');
                                try {
                                const linkedOpp = quickLogForm.opportunityId ? (opportunities || []).find(o => o.id === quickLogForm.opportunityId) : null;
                                const today = [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-');
                                // Its account (state §0.339; Jeff, 7 Dec: "Every account reader"): the account its deal stands
                                // on, else — no deal — its contact's, by their links (accountRecords.js), and only one the list
                                // holds, live: a deleted account's id, which a contact or a closed deal can still carry, is
                                // refused (404) and the log with it (the second review); another rep's is left to the links,
                                // read live. It sent opportunityName, companyName and salesRep — no such columns; the server
                                // dropped them.
                                const links = accountLinks({ accounts, deals: opportunities, contacts });
                                const held = (id) => (id && links.nameOf(id) ? id : null);
                                const dealAccount = links.dealAccountOf(quickLogForm.opportunityId);
                                const newActivity = {
                                    // A UUID, as useActivities mints (state §0.173). Ids are
                                    // keys across every org, and 'act_' + Date.now() was the
                                    // same for two logs in one millisecond — the second refused
                                    // as an id another record holds (§0.166).
                                    // One per draft, kept until it logs (state §0.261, Part 6): a second press after an answer that
                                    // proved nothing is the same activity — answered already stored, it landed with the first.
                                    id: draftIdRef.current || (draftIdRef.current = 'id_' + crypto.randomUUID()),
                                    type: quickLogForm.type,
                                    notes: quickLogForm.notes,
                                    date: today,
                                    opportunityId: quickLogForm.opportunityId || null,
                                    accountId: dealAccount ? held(dealAccount) : held(links.contactAccountOf(ready.contactId)),
                                    contactId: ready.contactId || null,
                                    createdAt: new Date().toISOString(),
                                };
                                // The row an earlier press left, its answer proving nothing, goes: one activity, one row (state §0.397).
                                setActivities(prev => [newActivity, ...(prev || []).filter(a => a.id !== newActivity.id)]);
                                const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
                                // The FAB closes straight after this, so a failure was
                                // invisible: the activity showed in the list and was
                                // gone on reload.
                                const rq = await dbWrite('/.netlify/functions/activities', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(newActivity) });
                                if (!stillOrg(askedOrg)) return;
                                // Already stored: an earlier press landed — the list read again, the log done. One whose answer
                                // proves nothing may be in (§0.261, Jeff's Q2): kept, said as maybe, the panel and its id kept.
                                if (!rq.ok && rq.landed) { setActivities(prev => (prev || []).filter(a => a.id !== newActivity.id)); loadActivities?.(); }
                                else if (!rq.ok && rq.unknown) { setUndoToast({ error: maybeSaid('The activity', 'logged', rq.error) }); return; }
                                else if (!rq.ok) {
                                    setActivities(prev => (prev || []).filter(a => a.id !== newActivity.id));
                                    setUndoToast({ error: `Activity not logged \u2014 ${rq.error}` });
                                    return;
                                }
                                // The row as stored takes the place of the one drawn (state §0.339): what the server wrote, not
                                // what was sent.
                                if (rq.ok && rq.data?.activity?.id === newActivity.id) setActivities(prev => (prev || []).map(a => (a.id === newActivity.id ? rq.data.activity : a)));
                                // Its deal's score, moved by the server (AI scoring batch 2A).
                                if (rq.data?.dealScores && typeof adoptDealScores === 'function') adoptDealScores(rq.data.dealScores);
                                if (linkedOpp) setFollowUpPrompt({ opportunityId: linkedOpp.id, opportunityName: linkedOpp.opportunityName || linkedOpp.account });
                                draftIdRef.current = null;   // logged: the next draft is another activity
                                setQuickLogOpen(false);
                                setQuickLogForm({ type: 'Call', notes: '', opportunityId: '', contactId: '', contactSearch: '' });
                                setQuickLogContactResults([]);
                                } finally { loggingRef.current = false; setLogging(false); }
                            }} style={{ flex: 1, padding: '0.625rem', borderRadius: '8px', border: 'none', background: '#1c1917', color: '#f5f1eb', fontSize: '0.875rem', fontWeight: '700', cursor: 'pointer', fontFamily: 'inherit' }}>
                                {logging ? 'Logging…' : 'Log Activity'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ════ FOLLOW-UP TASK PROMPT ════ */}
            {followUpPrompt && (
                <div ref={followUpRef} style={{ position: 'fixed', bottom: '2rem', right: isMobile ? '0.75rem' : '1.5rem', left: isMobile ? '0.75rem' : 'auto', zIndex: 100050,   /* above the rails (state §0.177) */ background: '#fff', border: '1px solid #e5e2db', borderRadius: '12px', boxShadow: '0 8px 32px rgba(0,0,0,0.16)', padding: '1.25rem', width: isMobile ? 'auto' : '280px' }}
                    onClick={e => e.stopPropagation()}>
                    <div style={{ fontSize: '0.875rem', fontWeight: '700', color: '#1c1917', marginBottom: '0.375rem' }}>✅ Activity logged!</div>
                    <div style={{ fontSize: '0.8125rem', color: T.inkMid, marginBottom: '0.875rem' }}>Create a follow-up task for <strong>{followUpPrompt.opportunityName}</strong>?</div>
                    <div style={{ display: 'flex', gap: '0.5rem' }}>
                        <button onClick={() => setFollowUpPrompt(null)}
                            style={{ flex: 1, padding: '0.5rem', borderRadius: '8px', border: '1px solid #e5e2db', background: '#fff', color: T.inkMid, fontSize: '0.875rem', fontWeight: '600', cursor: 'pointer', fontFamily: 'inherit' }}>
                            Skip
                        </button>
                        <button onClick={() => {
                            setEditingTask({ relatedTo: followUpPrompt.opportunityId, opportunityId: followUpPrompt.opportunityId, type: 'Follow-up', dueDate: isoLocal(new Date(Date.now() + 86400000)) });
                            setTaskRailId('new');
                            setTaskRailMode('new');
                            setFollowUpPrompt(null);
                        }} style={{ flex: 1, padding: '0.5rem', borderRadius: '8px', border: 'none', background: '#1c1917', color: '#f5f1eb', fontSize: '0.875rem', fontWeight: '700', cursor: 'pointer', fontFamily: 'inherit' }}>
                            + Add Task
                        </button>
                    </div>
                </div>
            )}
        </>
    );
}
