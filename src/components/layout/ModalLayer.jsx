import React from 'react';
import { useApp } from '../../AppContext';
import { dbFetch, requestOrg, stillOrg, stopped } from '../../utils/storage';
import { readRefusal, refusalWords, failureWords } from '../../utils/refusalWords.js';
import { heardRefusal, landedBefore, maybeSaid } from '../../utils/refusalWords.js';   // the unknown-save rule (§0.261)
import { makeBulkClient, precheckDealImport, precheckImport } from '../../utils/bulkClient';
import { todayLocal } from '../../utils/dateLocal';
import { defaultPipelineOf } from '../../utils/pipelines.js';
import { showTargetOf, pressShow, elsewhereWordsOf } from '../../utils/pressNotice.js';   // a notice's Show (state §0.387)
import { nextStanding, standingCount, dueStands, reminderStands } from '../../utils/taskAlerts.js';
import { buildOpportunityRow, newContactRow, newAccountRow, heldAsStamped } from '../../utils/importRows';
import { importLevels, sendLevels } from '../../utils/importParents.js';
import { teamsWithMembers } from '../../utils/teamMembership.js';
// A SPIFF claim's rules, the server's too (state §0.367): the member picked by id, the body with no figures, the pairs left.
import { claimFigures, claimRepOptionsOf, claimRepSendable, claimBodyOf, claimKeyOf, heldPairKey, claimableSpiffsOf, CHOOSE_MEMBER_WORDS } from '../../utils/spiffClaims.js';
import OwnerSelect from '../ui/OwnerSelect.jsx';
// The member import's teams save (state §0.225): the one settings sender, with the list's token.
import { addToSettingsList } from '../../Tabs/settings/shared/saveSettings.js';
import { TEAMS_CHANGED_TWICE } from '../../utils/settingsRevs.js';
import {
    mergeReceipts, receiptFromInsert, receiptFromUpdate, isClean, ImportError, emptyReceipt, unreadOnRoster,
} from '../../utils/importReceipt';
import OpportunityModal from '../modals/OpportunityModal';
import ContactRail from '../rails/ContactRail';
import ListsWait from '../ui/ListsWait.jsx';
import { areRead, unreadWords, RECORD_LISTS, LEAD_LISTS, TEAM_LISTS } from '../../utils/listLoads.js';
import { rosterById, ownerLineWords } from '../../utils/recordOwner.js';
import { Unread } from '../ui/ListsGate.jsx';
import AccountRail from '../rails/AccountRail';
import TaskRail from '../rails/TaskRail';
import UserModal from '../modals/UserModal';
import ActivityRail from '../rails/ActivityRail';
import DocumentRail from '../documents/DocumentRail';
import DocumentUploadRail from '../documents/DocumentUploadRail';
import DocumentLinkPicker from '../documents/DocumentLinkPicker';
import CsvImportModal from '../modals/CsvImportModal';
import LeadImportModal from '../modals/LeadImportModal';
import LeadModal from '../modals/LeadModal';
import LostReasonModal from '../modals/LostReasonModal';
import WonReasonModal from '../modals/WonReasonModal';
import MergeReviewModal from '../modals/MergeReviewModal';
import ContactMergeReviewModal from '../modals/ContactMergeReviewModal';
import { CoachingNoteDialogHost } from '../modals/CoachingNoteDialog';
import { ActivityDetailDialogHost } from '../modals/ActivityDetailDialog';
import { T } from '../../tokens.js';
import { lostReasonsOf, wonReasonsOf } from '../../utils/closeReasons.js';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
// ViewingContactPanel and ViewingAccountPanel replaced by ContactRail and AccountRail

// Chunked bulk transport for the CSV importer.
//
// postNew and saveBulk used to live here, at module scope inside a file that
// imports React — so neither could be reached by `node --test`, and every
// property that makes them correct (chunk size, accumulation across chunks, the
// never-throw contract) is invisible in the return value. They now live in
// src/utils/bulkClient.js with an injected fetch, the same seam bulkInsert uses
// for its db client, and are pinned by tests/bulk-client.test.mjs.
//
// saveBulk is gone rather than renamed: it threw from inside its own loop, so a
// failure on chunk 3 discarded the counts from chunks 1 and 2 even though those
// rows were already written server-side. 18b15 forbids exactly that for postNew;
// it was live in the PUT half. putBulk returns instead, and returns appliedIds.
const bulk = makeBulkClient(dbFetch);

// Progress is a module-level callback because CsvImportModal owns the bar and
// ModalLayer owns the requests. Unchanged in behaviour, named once here.
const onProgress = (done, total) => {
    if (typeof window.__importProgressCb === 'function') window.__importProgressCb(done, total);
};

// Apply an overwrite to local state for EXACTLY the ids the server accepted.
//
// Every overwrite path used to do setX(...) and THEN await the request, so the
// UI showed edits that may never have been written — the same defect 18b15 fixed
// on the new-record paths, left in place on the overwrite ones. appliedIds is
// (sent - notFound - forbidden), derived per chunk, with any chunk whose count
// disagrees with its own id lists excluded rather than guessed at.
const applyOverwrites = (setter, rows, appliedIds) => {
    if (!appliedIds.length) return;
    const byId = new Map(rows.filter(r => appliedIds.includes(r.id)).map(r => [r.id, r]));
    if (byId.size === 0) return;
    setter(prev => prev.map(existing => {
        const ow = byId.get(existing.id);
        return ow ? { ...existing, ...ow } : existing;
    }));
};

// Every handler ends the same way: hand the modal a receipt it can render from,
// or throw one it can read fields off. Never a sentence to be parsed back.
const settle = (receipt, noun) => {
    if (!isClean(receipt)) throw new ImportError(receipt, noun);
    return receipt;
};

export default function ModalLayer() {
    // Claim submit state lives here: the SPIFF modal below is an IIFE,
    // not a component, so it cannot own hooks.
    const [spiffClaimError, setSpiffClaimError] = React.useState(null);
    const [spiffClaimBusy, setSpiffClaimBusy] = React.useState(null);
    // One claim id per deal and SPIFF (state §0.261, the unknown-save rule's Part 6): a second Submit after an answer that
    // proved nothing is the same claim — answered already stored if the first landed — never a second.
    const spiffClaimIds = React.useRef({});
    const {
        showModal, setShowModal, editingOpp, setEditingOpp, newDealSeed, setNewDealSeed,
        oppModalError, setOppModalError, oppModalSaving, setOppModalSaving,
        accountModalError, setAccountModalError, accountModalSaving, setAccountModalSaving,
        lastCreatedRepId, setLastCreatedRepId, setNewContactSeed, madeContact, setMadeContact,
        editingContact, setEditingContact,
        contactModalError, setContactModalError, contactModalSaving, setContactModalSaving,
        accountRailId, setAccountRailId, accountRailMode, setAccountRailMode,
        railStack, setRailStack,
        editingTask, setEditingTask,
        taskModalError, setTaskModalError, taskModalSaving, setTaskModalSaving,
        taskRailId, setTaskRailId, taskRailMode, setTaskRailMode,
        showUserModal, setShowUserModal, editingUser, setEditingUser,
        userModalError, setUserModalError, userModalErrorField, userModalSaving, setUserModalSaving, handleSaveUser,
        showActivityModal, setShowActivityModal, editingActivity, setEditingActivity,
        activityInitialContext, setActivityInitialContext,
        activityModalError, setActivityModalError, activityModalSaving, setActivityModalSaving,
        showCsvImportModal, setShowCsvImportModal, csvImportType,
        showLeadImportModal, setShowLeadImportModal,
        showLeadModal, setShowLeadModal,
        showSpiffClaimModal, setShowSpiffClaimModal, spiffClaimContext, setSpiffClaimContext,
        spiffPairsHeld, setSpiffPairsHeld, userRole,
        confirmModal, setConfirmModal,
        promptModal, setPromptModal,
        blockedDeleteModal, setBlockedDeleteModal,
        lostReasonModal, setLostReasonModal, completeLostSave,
        wonReasonAsk, answerWonReason,
        notesPopover, setNotesPopover,
        undoToast, setUndoToast,
        pressNotices, setPressNotices, showNavGuard,
        taskReminderPopup, setTaskReminderPopup, taskReminderQueue, setTaskReminderQueue, setSnoozedReminders,
        taskReminderSnoozeH, setTaskReminderSnoozeH, taskReminderSnoozeM, setTaskReminderSnoozeM,
        taskDuePopup, setTaskDuePopup,
        taskDueQueue, setTaskDueQueue,
        taskDueSnoozeH, setTaskDueSnoozeH, taskDueSnoozeM, setTaskDueSnoozeM,
        dismissedDueTodayAlerts, setDismissedDueTodayAlerts,
        snoozedDueAlerts, setSnoozedDueAlerts,
        showShortcuts, setShowShortcuts,
        followUpPrompt, setFollowUpPrompt,
        quickLogOpen, setQuickLogOpen, quickLogForm, setQuickLogForm,
        quickLogContactResults, setQuickLogContactResults,
        // Data
        opportunities, setOpportunities, accounts, setAccounts,
        contacts, setContacts, tasks, setTasks, activities,
        currentUserId, activeOrgId,
        leads, setLeads, settings, setSettings, currentUser, stages, allPipelines, activePipeline,
        spiffClaims, setSpiffClaims,
        handleSave, handleSaveAccount, handleSaveContact, handleSaveTask, handleSaveActivity,
        handleDeleteActivity, handleDeleteTask, handleLogActivity, saveDealNote,
        addAudit, softDelete, showConfirm, loadOpportunities, loadAccounts,
        loadContacts, loadTasks, loadActivities, loadLeads,
        setActiveTab, activeTab,
        setViewingContact, setViewingAccount,
        isMobile,
        escapeBlocked,
        // The lists the record windows read (state §0.294)
        loads, recordWait, retryLoads,
        setContactRailId, setContactRailMode, setDocumentRailId, setShowUploadRail, setUploadRailContext, setShowDocLinkPicker, setDocLinkPickerContext, setMergeModal, setContactMergeModal, setViewingActivity, setMeetingPrepOpen, setMeetingPrepOppId,
    } = useApp();

    // A record's window is drawn once the lists it reads were read (state §0.294; listLoads.js RECORD_LISTS, LEAD_LISTS, TEAM_LISTS): one
    // asked for before that waits (ListsWait), and opens by itself when they are. Read once, they stay read — no open window
    // is ever taken down. The team import waits for no list but the team. All wait for whose session this is and the settings (ORG_LOADS, state §0.296).
    const recordsRead = areRead(loads, RECORD_LISTS);
    const leadsRead = areRead(loads, LEAD_LISTS);
    const teamRead = areRead(loads, TEAM_LISTS);
    const claimsRead = areRead(loads, ['spiffClaims']);
    // A task popup's Assigned: its owner by id (§0.368 — "Left by §0.366" (i)), never the name the row carries; none, no line.
    const taskOwnerLine = (task) => ownerLineWords(task, rosterById(settings?.users), 'task', unreadWords(loads, ['users']));
    const reminderOwner = taskReminderPopup ? taskOwnerLine(taskReminderPopup) : '';
    const dueOwner = taskDuePopup ? taskOwnerLine(taskDuePopup) : '';
    const csvReads = csvImportType !== 'users';
    // Close: each window that waits is let go, its seed with it (a task's, an activity's, a deal's), the rails' stack whole.
    const stopWaiting = () => {
        if (!recordsRead) {
            setShowModal(false); setNewDealSeed(null);
            if (csvReads) setShowCsvImportModal(false);
            setShowActivityModal(false); setEditingActivity(null); setActivityInitialContext(null);
            setTaskRailId(null); setEditingTask(null);
            setContactRailId(null); setAccountRailId(null); setRailStack([]);
            setShowDocLinkPicker(false); setDocLinkPickerContext(null); setMergeModal(null); setContactMergeModal(null); setViewingActivity(null);
            setQuickLogOpen(false); setMeetingPrepOpen(false); setMeetingPrepOppId(null);
        }
        if (!leadsRead) { setShowLeadModal(false); setShowLeadImportModal(false); }
        if (!teamRead) {
            if (!csvReads) setShowCsvImportModal(false);
            setDocumentRailId(null); setShowUploadRail(false); setUploadRailContext(null);
        }
    };
    const waiting = recordWait.length > 0;

    // A deal's team notes, saved as they change (state §0.177), one operation at a time (state §0.236): the
    // server applies it to the notes as stored. The list on screen and the open deal take the notes the server
    // answers — on a refusal too, so a note deleted since, or written since, shows as stored.
    const saveNotes = async (oppId, note) => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        const r = await saveDealNote(oppId, note);
        if (!stillOrg(askedOrg)) return stopped();
        if (Array.isArray(r.comments)) setEditingOpp(prev => (prev && prev.id === oppId ? { ...prev, comments: r.comments } : prev));
        return r;
    };

    // Who an alert is for and what still stands, as App's checkers read it (state §0.200): a
    // queued alert shows only while it still stands in the list as it is now — one completed,
    // reassigned or dismissed since is skipped, and its title and notes show as they are now.
    const alertWho = { me: currentUserId, org: activeOrgId };
    const dueNow = () => ({ today: todayLocal(), nowMs: Date.now(), ...alertWho, dismissed: dismissedDueTodayAlerts, snoozed: snoozedDueAlerts });
    const showNextDue = () => {
        const { task, rest } = nextStanding(taskDueQueue, tasks, (t) => dueStands(t, dueNow()));
        setTaskDuePopup(task);
        setTaskDueQueue(rest);
    };
    // The task reminder's close — Dismiss, its backdrop, its Escape, Open Task, Snooze: the
    // next reminder waiting its turn shows, while it still stands.
    const showNextReminder = () => {
        const { task, rest } = nextStanding(taskReminderQueue, tasks, (t) => reminderStands(t, alertWho));
        setTaskReminderPopup(task);
        setTaskReminderQueue(rest);
    };
    // The due-task reminder's Dismiss — its button, its backdrop and its Escape. Closing
    // without acting counts as dismissing the current alert, or the checker would re-fire
    // it on the next tick; the next one queued that still stands shows.
    const dismissDueAlert = () => {
        if (taskDuePopup) setDismissedDueTodayAlerts(prev => prev.includes(taskDuePopup.id) ? prev : [...prev, taskDuePopup.id]);
        showNextDue();
    };
    const closeClaimModal = () => { setSpiffClaimError(null); setSpiffClaimBusy(null); setShowSpiffClaimModal(false); };
    // The layers drawn here that had no Escape take their own (state §0.186), each while no
    // layer above it is open: the blocked-delete notice closes, a claim not being submitted
    // closes, and each reminder is dismissed.
    useEscapeLayer(!!blockedDeleteModal, () => setBlockedDeleteModal(null), escapeBlocked('blockedDelete'));
    useEscapeLayer(!!(showSpiffClaimModal && spiffClaimContext), () => { if (!spiffClaimBusy) closeClaimModal(); }, escapeBlocked('spiffClaim'));
    useEscapeLayer(!!taskDuePopup, dismissDueAlert, escapeBlocked('duePopup'));
    useEscapeLayer(!!taskReminderPopup, showNextReminder, escapeBlocked('reminderPopup'));
    // How many waiting still stand — each popup's "+N more" and "Dismiss · Next (N)" (state §0.200).
    const reminderWaiting = taskReminderPopup ? standingCount(taskReminderQueue, tasks, (t) => reminderStands(t, alertWho)) : 0;
    const dueWaiting = taskDuePopup ? standingCount(taskDueQueue, tasks, (t) => dueStands(t, dueNow())) : 0;

    return (
        <>
            {showModal && recordsRead && (
                <OpportunityModal
                    opportunity={editingOpp}
                    seed={editingOpp ? null : newDealSeed}
                    onSeedTaken={() => setNewDealSeed(null)}
                    accounts={accounts}
                    contacts={contacts}
                    settings={settings}
                    pipelines={allPipelines}
                    activePipelineId={activePipeline.id}
                    currentUser={currentUser}
                    activities={activities}
                    tasks={tasks}
                    // What the deal's History tab logs and deletes, and its team notes, are
                    // saved (state §0.177): these five set the screen and sent nothing — gone,
                    // or back, on reload. Each answers { ok, error } for the modal to show.
                    onSaveActivity={(activityData) => handleLogActivity({ ...activityData, id: activityData.id || ('id_' + crypto.randomUUID()), createdAt: new Date().toISOString() })}   // the form's id (§0.261); who logs it the server's, by id (§0.369)
                    onDeleteActivity={(activityId) => handleDeleteActivity(activityId)}
                    currentUserId={currentUserId}
                    onSaveComment={(oppId, text) => saveNotes(oppId, { op: 'add', text })}
                    onEditComment={(oppId, commentId, newText) => saveNotes(oppId, { op: 'edit', id: commentId, text: newText })}
                    onDeleteComment={(oppId, commentId, sending) => new Promise((answer) => {
                        // Asked first — a cancel never answers, and the modal shows nothing; once confirmed, the window is
                        // told the delete is out (`sending`, state §0.252), so it holds its close until the answer.
                        showConfirm('Delete this note? It cannot be undone.', () => { if (sending) sending(); saveNotes(oppId, { op: 'delete', id: commentId }).then(answer); });
                    })}
                    onClose={() => { document.activeElement?.blur(); setShowModal(false); setOppModalError(null); setOppModalSaving(false); }}
                    onDismissError={() => setOppModalError(null)}
                    onSave={(formData) => handleSave(formData, editingOpp, activePipeline, currentUser, setShowModal, setLostReasonModal)}
                    errorMessage={oppModalError}
                    saving={oppModalSaving}
                    lastCreatedRepId={lastCreatedRepId}
                    onLastCreatedRepUsed={() => setLastCreatedRepId(null)}
                    onNewContact={(seed) => { setNewContactSeed(seed); setContactRailId('new'); setContactRailMode('new'); }}
                    madeContact={madeContact}
                    onMadeContactTaken={() => setMadeContact(null)}
                    onAddRep={() => {
                        setShowUserModal(true);
                        setEditingUser(null);
                    }}
                />
            )}



            {showUserModal && (
                <UserModal
                    user={editingUser}
                    settings={settings}
                    onClose={() => { document.activeElement?.blur(); setShowUserModal(false); setUserModalError(null); setUserModalSaving(false); }}
                    onDismissError={() => setUserModalError(null)}
                    onSave={handleSaveUser}
                    errorMessage={userModalError}
                    errorField={userModalErrorField}
                    saving={userModalSaving}
                />
            )}

            {/* TaskModal replaced by TaskRail */}


            {/* ViewingAccountPanel replaced by AccountRail */}

            {/* ViewingContactPanel replaced by ContactRail */}

            {/* AccountModal replaced by AccountRail */}

            {/* Notes Popover */}
            {/* ── Keyboard Shortcuts Overlay ───────────────────────── */}
            {/* Over the rails and the windows (state §0.230): at 9998 it opened under them. */}
            {showShortcuts && (
                <div onClick={() => setShowShortcuts(false)} style={{
                    position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.6)', zIndex: 11015,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    backdropFilter: 'blur(2px)', animation: 'fadeIn 0.15s ease'
                }}>
                    <div onClick={e => e.stopPropagation()} style={{
                        background: T.surface, borderRadius: isMobile ? '0' : '16px', width: isMobile ? '100%' : '540px', maxWidth: isMobile ? '100%' : '95vw', height: isMobile ? '100%' : 'auto',
                        maxHeight: isMobile ? '100%' : '85vh', overflow: 'hidden', display: 'flex', flexDirection: 'column',
                        boxShadow: '0 25px 60px rgba(0,0,0,0.25)', animation: 'slideUp 0.18s ease'
                    }}>
                        {/* The panel clips and this box scrolls, so the scrollbar keeps the rounded corners (state §0.213). */}
                        <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
                        {/* Header */}
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '1.25rem 1.5rem', borderBottom: `1px solid ${T.surface2}` }}>
                            <div>
                                <div style={{ fontSize: '1rem', fontWeight: '800', color: T.ink }}>⌨ Keyboard Shortcuts</div>
                                <div style={{ fontSize: '0.75rem', color: T.inkMuted, marginTop: '0.125rem' }}>Press <kbd style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: '4px', padding: '0.1rem 0.375rem', fontSize: '0.6875rem', fontFamily: 'monospace', fontWeight: '700' }}>?</kbd> to toggle this panel</div>
                            </div>
                            <button onClick={() => setShowShortcuts(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: '1.25rem', lineHeight: 1, padding: '0.25rem' }}>✕</button>
                        </div>
                        {/* Sections */}
                        {[
                            { section: 'Navigation', icon: '🧭', shortcuts: [
                                { keys: ['1'], desc: 'Home' },
                                { keys: ['2'], desc: 'Pipeline' },
                                { keys: ['3'], desc: 'Tasks' },
                                { keys: ['4'], desc: 'Accounts' },
                                { keys: ['5'], desc: 'Contacts' },
                                { keys: ['6'], desc: 'Leads' },
                                { keys: ['7'], desc: 'Quotes' },
                                { keys: ['8'], desc: 'Reports' },
                            ]},
                            { section: 'Create', icon: '✏️', shortcuts: [
                                { keys: ['O'], desc: 'New Opportunity' },
                                { keys: ['A'], desc: 'New Account' },
                                { keys: ['C'], desc: 'New Contact' },
                                { keys: ['T'], desc: 'New Task' },
                            ]},
                            { section: 'Search & UI', icon: '🔍', shortcuts: [
                                { keys: ['/'], desc: 'Focus search bar' },
                                { keys: ['Esc'], desc: 'Close modal or popover' },
                            ]},
                        ].map(group => (
                            <div key={group.section} style={{ padding: '1rem 1.5rem', borderBottom: `1px solid ${T.surface2}` }}>
                                <div style={{ fontSize: '0.6875rem', fontWeight: '800', color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.1em', marginBottom: '0.625rem' }}>
                                    {group.icon} {group.section}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem' }}>
                                    {group.shortcuts.map(sc => (
                                        <div key={sc.desc} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                            <span style={{ fontSize: '0.8125rem', color: T.inkMid }}>{sc.desc}</span>
                                            <div style={{ display: 'flex', gap: '0.25rem', flexShrink: 0, marginLeft: '1rem' }}>
                                                {sc.keys.map(k => (
                                                    <kbd key={k} style={{ background: T.surface2, border: `1px solid ${T.border}`, borderBottom: `2px solid ${T.borderStrong}`, borderRadius: '6px', padding: '0.2rem 0.5rem', fontSize: '0.75rem', fontFamily: 'monospace', fontWeight: '700', color: T.ink, minWidth: '28px', textAlign: 'center' }}>{k}</kbd>
                                                ))}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                        <div style={{ padding: '0.75rem 1.5rem', background: T.surface2 }}>
                            <div style={{ fontSize: '0.6875rem', color: T.inkMuted, textAlign: 'center' }}>
                                Shortcuts are disabled while typing in a field
                            </div>
                        </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Undo Toast ───────────────────────────────────────── */}
            {undoToast && (
                <div style={{ position: 'fixed', bottom: '1.5rem', left: '50%', transform: 'translateX(-50%)', zIndex: 100200,   // above every rail and modal (state §0.177)
                    background: T.ink, color: T.surface, borderRadius: '10px', padding: '0.75rem 1.25rem',
                    display: 'flex', alignItems: 'center', gap: '1rem', boxShadow: '0 8px 32px rgba(0,0,0,0.25)',
                    minWidth: isMobile ? 'calc(100vw - 2rem)' : '320px', maxWidth: isMobile ? 'calc(100vw - 2rem)' : '480px' }}>
                    {/* Four shapes, one slot. A delete's is { label, restore, timerId }; a merge's
                        { merged, into, restore, timerId } (state §0.207 — Jeff, 17 Oct: "Approve as
                        written"). A notice is { notice, timerId } and an error { error } — neither carries
                        a restore, so neither shows Undo: the error shape is how a FAILED undo reports
                        itself, since the row has already been put back on screen and then taken away
                        again. Rendering .label for an error toast would print "undefined deleted" and give
                        an Undo button that throws on click. 🗑 and "deleted" are a delete's alone. */}
                    <span style={{ fontSize: '0.875rem', flex: 1, overflowWrap: 'anywhere' }}>
                        {undoToast.error
                            ? <>⚠ {undoToast.error}</>
                            : undoToast.notice
                                ? <>✓ {undoToast.notice}</>
                                : undoToast.merged
                                    ? <>Merged <strong>“{undoToast.merged}”</strong> into <strong>“{undoToast.into}”</strong>{undoToast.left && `.${undoToast.left}`}</>
                                    : <>🗑 <strong>{undoToast.label}</strong> deleted</>}
                    </span>
                    {undoToast.restore && (
                        <button onClick={() => { clearTimeout(undoToast.timerId); undoToast.restore(); }}
                            style={{ padding: '0.3rem 0.875rem', background: T.ink, color: T.surface, border: 'none',
                                borderRadius: '6px', fontWeight: '700', cursor: 'pointer', fontSize: '0.8125rem', fontFamily: 'inherit', whiteSpace: 'nowrap' }}>
                            ↩ Undo
                        </button>
                    )}
                    <button onClick={() => { clearTimeout(undoToast.timerId); setUndoToast(null); }}
                        style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '1rem', padding: '0 0.25rem', lineHeight: 1 }}>✕</button>
                </div>
            )}

            {/* ── A task completion's notices (state §0.199's fifth re-check) ─────────────────────
                A press whose task rail moved on says here what did not land, each notice kept until its ✕ or an
                org switch — the toast above is one slot, and a later toast replaced the words (a delete's Undo
                too); a layer's crash keeps them (useModalState's remembered). Notes refused show as typed, with
                "Log these notes": Log Activity, prefilled with them and the links last sent — the notice stays
                until its ✕ — offered only when nothing it would open under or over is open: Log Activity, the
                task rail, QuickLog. Bottom-left, clear of the rails' column and the follow-up card (under the
                header on a phone), newest first. */}
            {pressNotices && pressNotices.length > 0 && (
                <div style={{ position: 'fixed', left: '1rem', zIndex: 100200,   // above every rail and modal, as the toast (state §0.177)
                    ...(isMobile ? { right: '1rem', top: '4.5rem' } : { bottom: '5.5rem', width: '420px' }),
                    display: 'flex', flexDirection: 'column', gap: '0.5rem', maxHeight: '70vh', overflowY: 'auto' }}>
                    {[...pressNotices].reverse().map(n => {
                        // A deal saved into another pipeline (state §0.387): said as done, with Show — the Pipeline tab on
                        // that pipeline, by its id, its name now; the move through the guarded switch, the notice gone once
                        // the board shows it (App). Held while the leave guard asks — a press would replace the move it holds.
                        // A pipeline gone since is said, with nothing to press.
                        const showTo = showTargetOf(n, allPipelines);
                        return (
                        <div key={n.id} style={{ background: T.ink, color: T.surface, borderRadius: '10px', padding: '0.75rem 1rem', boxShadow: '0 8px 32px rgba(0,0,0,0.25)' }}>
                            <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'flex-start' }}>
                                <span style={{ fontSize: '0.875rem', flex: 1, overflowWrap: 'anywhere' }}>{n.show
                                    ? <>✓ <strong>“{n.title}”</strong> {elsewhereWordsOf(n, allPipelines)}</>
                                    : <>⚠ <strong>{n.title}</strong> — {n.words}</>}</span>
                                <button onClick={() => setPressNotices(list => list.filter(x => x.id !== n.id))}
                                    style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: '1rem', padding: '0 0.25rem', lineHeight: 1 }}>✕</button>
                            </div>
                            {n.show && (showTo
                                ? <button disabled={showNavGuard} onClick={() => pressShow(n, allPipelines, setActiveTab)}
                                    style={{ marginTop: '0.5rem', padding: '0.3rem 0.875rem', background: T.surface, color: T.ink, border: 'none', borderRadius: '6px', fontWeight: '700', cursor: showNavGuard ? 'default' : 'pointer', opacity: showNavGuard ? 0.5 : 1, fontSize: '0.8125rem', fontFamily: 'inherit', maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    Show {showTo.name}
                                  </button>
                                : <div style={{ marginTop: '0.5rem', fontSize: '0.8125rem', color: T.inkMuted }}>That pipeline is no longer here.</div>)}
                            {n.refused?.notes && (
                                <>
                                    <div style={{ marginTop: '0.5rem', background: 'rgba(255,255,255,0.08)', borderRadius: '6px', overflow: 'hidden' }}>
                                    <div style={{ padding: '0.5rem 0.625rem', fontSize: '0.8125rem', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', maxHeight: '30vh', overflowY: 'auto' }}>
                                        {n.refused.notes}
                                    </div>
                                    </div>
                                    <button disabled={showActivityModal || !!taskRailId || quickLogOpen}
                                        title={showActivityModal || taskRailId || quickLogOpen ? 'Finish what is open first' : undefined}
                                        onClick={() => { setEditingActivity(null); setActivityInitialContext({ ...n.refused }); setShowActivityModal(true); }}
                                        style={{ marginTop: '0.5rem', padding: '0.3rem 0.875rem', background: T.surface, color: T.ink, border: 'none', borderRadius: '6px', fontWeight: '700', cursor: showActivityModal || taskRailId || quickLogOpen ? 'not-allowed' : 'pointer', opacity: showActivityModal || taskRailId || quickLogOpen ? 0.6 : 1, fontSize: '0.8125rem', fontFamily: 'inherit' }}>
                                        Log these notes
                                    </button>
                                </>
                            )}
                        </div>
                        );
                    })}
                </div>
            )}

            {notesPopover && (() => {
                const { opp, type, rect } = notesPopover;
                const popH = 300;
                const spaceBelow = window.innerHeight - rect.bottom;
                const top = spaceBelow >= popH + 12 ? rect.bottom + 6 : rect.top - popH - 6;
                const left = Math.min(rect.left, window.innerWidth - 360);
                const avatarColors = ['#2563eb','#10b981','#f59e0b','#8b5cf6','#ec4899','#0891b2','#ef4444'];
                const getColor = (name) => avatarColors[(name||'A').charCodeAt(0) % avatarColors.length];
                const getInitials = (name) => (name||'?').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
                return (
                    <>
                        <div onClick={() => setNotesPopover(null)} style={{ position: 'fixed', inset: 0, zIndex: 998 }} />
                        <div style={{ position: 'fixed', top, left, zIndex: 999, background: T.surface, borderRadius: '10px', boxShadow: '0 8px 32px rgba(0,0,0,0.16)', border: `1px solid ${T.border}`, width: isMobile ? 'calc(100vw - 2rem)' : '340px', maxHeight: '300px', overflow: 'hidden', display: 'flex', flexDirection: 'column' }}>
                            <div style={{ padding: '0.625rem 0.875rem', borderBottom: `1px solid ${T.surface2}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: T.surface2, borderRadius: '10px 10px 0 0' }}>
                                <div style={{ fontWeight: '700', fontSize: '0.75rem', color: T.ink }}>
                                    {type === 'notes' ? '📝 Notes' : '💬 Team Notes'} · <span style={{ color: T.inkMid, fontWeight: '500' }}>{opp.opportunityName || opp.account}</span>
                                </div>
                                <button onClick={() => setNotesPopover(null)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: '1rem', lineHeight: 1, padding: '0 0.25rem' }}>✕</button>
                            </div>
                            <div style={{ overflowY: 'auto', padding: '0.75rem 0.875rem', flex: 1 }}>
                                {type === 'notes' ? (
                                    <p style={{ margin: 0, fontSize: '0.8125rem', color: T.ink, lineHeight: '1.6', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{opp.notes}</p>
                                ) : (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.625rem' }}>
                                        {(opp.comments || []).slice().sort((a,b) => new Date(b.timestamp) - new Date(a.timestamp)).map(c => (
                                            <div key={c.id} style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-start' }}>
                                                <div style={{ width: '26px', height: '26px', borderRadius: '50%', background: getColor(c.author), color: T.surface, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.5625rem', fontWeight: '800', flexShrink: 0 }}>{getInitials(c.author)}</div>
                                                <div style={{ flex: 1 }}>
                                                    <div style={{ display: 'flex', gap: '0.375rem', alignItems: 'baseline', marginBottom: '0.125rem' }}>
                                                        <span style={{ fontWeight: '700', fontSize: '0.75rem', color: T.ink }}>{c.author}</span>
                                                        <span style={{ fontSize: '0.6875rem', color: T.inkMuted }}>{new Date(c.timestamp).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</span>
                                                    </div>
                                                    <p style={{ margin: 0, fontSize: '0.8125rem', color: T.ink, lineHeight: '1.5', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{c.text}</p>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                            <div style={{ padding: '0.5rem 0.875rem', borderTop: `1px solid ${T.surface2}`, background: T.surface2, borderRadius: '0 0 10px 10px' }}>
                                <button onClick={() => { setNotesPopover(null); setEditingOpp(notesPopover.opp); setShowModal(true); }}
                                    style={{ background: 'none', border: 'none', color: T.info, fontSize: '0.75rem', fontWeight: '600', cursor: 'pointer', padding: 0, fontFamily: 'inherit' }}>
                                    Open full opportunity →
                                </button>
                            </div>
                        </div>
                    </>
                );
            })()}

            {/* ActivityModal replaced by ActivityRail */}

            {showCsvImportModal && (csvReads ? recordsRead : teamRead) && (
                <CsvImportModal
                    importType={csvImportType}
                    contacts={contacts}
                    accounts={accounts}
                    opportunities={opportunities}
                    users={settings.users || []}
                    teams={settings.teams || []}
                    territories={settings.territories || []}
                    stages={stages}
                    dealPipeline={allPipelines.length > 1 ? defaultPipelineOf(allPipelines).name : ''}
                    onClose={() => { document.activeElement?.blur(); setShowCsvImportModal(false); }}
                    onImportContacts={async (newContacts, overwrites = [], { blankOwnerId } = {}) => {
                        // Three phases: auto-create missing companies, POST new
                        // contacts, PUT overwrites. Each returns a receipt; the
                        // modal renders the sum. Counts never travel as prose
                        // (18b15) — the accounts phase in particular used to
                        // throw "2 of 3 new companies failed to save", which the
                        // modal regexed and rendered as contacts.
                        const totalProgress = newContacts.length + overwrites.length;
                        const phases = [];
                        // An import cut by an org switch stops (state §0.175): no next
                        // chunk with the new org's token, nothing set on its screen.
                        const askedOrg = requestOrg();
                        const still = () => stillOrg(askedOrg);

                        // Phase 1: the new companies the rows sent name — each Company no account has, made ONCE for
                        // every row whose Company reads as it, under its first row's spelling, top level, no owner
                        // (src/utils/importLinks.js planContactImport, state §0.216). A skipped row makes none. It was
                        // every Company met in no case of the whole list — a merged-away account too — "Acme" and "ACME"
                        // two of them, and no contact was linked to any account.
                        const made = new Map();   // the Company's searchKey → { id, name }
                        for (const c of [...newContacts, ...overwrites]) {
                            const co = c._company;
                            if (co && co.key && !made.has(co.key)) made.set(co.key, { id: crypto.randomUUID(), name: co.name });
                        }
                        // A row's Company as the pair it saves: an account of the list, or a new company — its id with
                        // its own name. A row with no Company sends none. Its row in the file (`_row`) is never sent.
                        const paired = (c) => {
                            const { _company: co, _row: _fileRow, ...row } = c;
                            if (!co) return row;
                            // A Company the plan could not check (an account outside a rep's list): the stored pair stands.
                            if (co.keep) { const { company: _held, ...kept } = row; return kept; }
                            const to = co.id ? co : made.get(co.key);
                            return { ...row, company: to.name, accountId: to.id };
                        };

                        // New contacts — each the importer's, by id (state §0.217; Jeff, 30 Oct: "Imported contacts become
                        // the owners"), or where an Admin's or a Manager's "New contacts go to:" says (state §0.369); the server
                        // stamps the member's name, read back below. Built here, before any company is made: the owners are
                        // checked first.
                        const rowOfId = new Map();
                        const contactsWithIds = newContacts.map((c) => {
                            const made1 = { ...newContactRow(paired(c), currentUserId, blankOwnerId), id: crypto.randomUUID(), createdAt: new Date().toISOString() };
                            if (Number.isFinite(c._row)) rowOfId.set(made1.id, c._row);
                            return made1;
                        });
                        // Every new contact's owner checked before anything is sent (state §0.369; PLAN step 31; Jeff, 18 Dec:
                        // "Refuse whole file"): an Assign Rep who cannot own records refuses the file, nothing made — no
                        // company either. The rows' other links are asked at the write (their companies are made first).
                        const pre = await precheckImport({ checkBulk: bulk.checkBulk, url: '/.netlify/functions/contacts', rows: contactsWithIds, rowOfId, stillOrg: still, check: 'owners' });
                        if (!stillOrg(askedOrg) || pre?.stopped) return stopped();
                        if (pre) throw new ImportError({ ...emptyReceipt(), failed: totalProgress, attempted: totalProgress, error: pre.words }, 'contact');

                        let companies = 0;
                        if (made.size > 0) {
                            const newAccts = [...made.values()].map(({ id, name }) => ({
                                id, name,
                                verticalMarket: '', address: '', city: '', state: '',
                                zip: '', country: '', website: '', phone: '', accountOwner: '',
                                // The importer's, by id (ANSWERS-2 Q100 A, "The importer"; folded by §0.369, design-B31 §3.4):
                                // decided by the accounts import's owner rule; no id here (no profile yet), the server's blank.
                                ...(currentUserId ? { ownerId: currentUserId } : {}),
                            }));
                            const acc = await bulk.postNew('/.netlify/functions/accounts', newAccts, { stillOrg: still });
                            if (!stillOrg(askedOrg)) return stopped();
                            if (acc.landed.length > 0) setAccounts(prev => [...prev, ...acc.landed.map(r => ({ ...r, orgId: askedOrg }))]);   // the org it was sent to: Mine reads it (§0.356)
                            companies = acc.landed.length;
                            // A contact whose company failed would point at an account that does not exist, so this
                            // stops rather than importing them orphaned: every contact is counted as not saved, and the
                            // companies apart — they were counted, and named, as contacts.
                            if (companies < newAccts.length) {
                                const total = newContacts.length + overwrites.length;
                                // Companies whose answer proved nothing may be in (state §0.261): said so — reload and see.
                                const unsureCo = Math.min(acc.unsure || 0, newAccts.length - companies);
                                throw new ImportError({
                                    ...emptyReceipt(), failed: total, attempted: total, companies,
                                    error: unsureCo
                                        ? `${unsureCo} of ${newAccts.length} new companies may have saved — reload the page to see whether they did${acc.error ? ` (${acc.error})` : ''}; no contact was sent.`
                                        : `${newAccts.length - companies} of ${newAccts.length} new companies did not save${acc.error ? ` (${acc.error})` : ''}, so no contact was sent.`,
                                }, 'contact');
                            }
                        }
                        // Phase 2: the new contacts, built and checked above.
                        let owned = false;
                        if (contactsWithIds.length > 0) {
                            const res = await bulk.postNew('/.netlify/functions/contacts', contactsWithIds, { onProgress, progressTotal: totalProgress, stillOrg: still });
                            if (!stillOrg(askedOrg)) return stopped();
                            if (res.landed.length > 0) setContacts(prev => [...prev, ...heldAsStamped(res.landed, 'assignedRep', currentUserId, currentUser).map(r => ({ ...r, orgId: askedOrg }))]);   // the org it was sent to: Mine reads it (§0.356)
                            owned = res.landed.some((c) => c.ownerId);
                            phases.push(receiptFromInsert(res));
                        }

                        // Phase 3: overwrites — state applied from appliedIds. A Company the file fills re-links the
                        // contact (Q4: "Re-link it"); a blank one is not sent, and the stored pair stands.
                        if (overwrites.length > 0) {
                            const overwritesWithIds = overwrites.map((c) => {
                                const { _existingId, ...row } = paired(c);
                                return { ...row, id: _existingId, updatedAt: new Date().toISOString() };
                            });
                            const ow = await bulk.putBulk('/.netlify/functions/contacts', overwritesWithIds, { onProgress, progressOffset: contactsWithIds.length, progressTotal: totalProgress, stillOrg: still });
                            if (!stillOrg(askedOrg)) return stopped();
                            applyOverwrites(setContacts, overwritesWithIds, ow.appliedIds);
                            // The server moved owner ids with the rep names (state §0.193); the app's copy reads them back — and reads
                            // again what it still lists as live, merged away since: the next import matches the survivor (§0.389).
                            if (ow.merged.length || (ow.appliedIds.length && overwritesWithIds.some(r => 'assignedRep' in r))) loadContacts();
                            // A name or title the file fills is on their deals now (state §0.391).
                            if (ow.appliedIds.length && overwritesWithIds.some(r => ['firstName', 'lastName', 'title'].some(k => k in r))) loadOpportunities();
                            phases.push(receiptFromUpdate(ow));
                        }
                        // The app's copy holds the id it sent, not the name the server stamped with it: read them back.
                        if (owned) loadContacts();

                        return settle(mergeReceipts(...phases, { ...emptyReceipt(), companies }), 'contact');
                    }}
                    onImportAccounts={async (newAccounts, overwrites = [], { blankOwnerId } = {}) => {
                        const totalProgress = newAccounts.length + overwrites.length;
                        const phases = [];
                        const askedOrg = requestOrg();   // an import cut by an org switch stops (state §0.175)
                        const still = () => stillOrg(askedOrg);

                        // The rows a name did not refuse at Preview, each under the parent planned there — an account
                        // of the list, or a row of the file (src/utils/importLinks.js, state §0.215) — sent by depth:
                        // the file's top-level accounts, then the rows under them, then the rows under those
                        // (src/utils/importParents.js). A row whose file parent did not save goes with no parent (the
                        // receipt names the parents lost), never naming a row that is not there — the server refuses
                        // a request whose parent is no live row of the org; a failed request sends no level after it.
                        // Each row's row in the file (`_row`) kept apart, never sent: the owner check names a refused row by it.
                        // A row with no Account Owner goes where "Rows with no Account Owner go to:" says — the importer by id
                        // unless an Admin or a Manager picked another member or Unassigned (state §0.369; newAccountRow).
                        const rowOfId = new Map();
                        const levels = importLevels(newAccounts, () => crypto.randomUUID())
                            .map((level) => level.map(({ _row: fileRow, ...r }) => { if (Number.isFinite(fileRow)) rowOfId.set(r.id, fileRow); return newAccountRow(r, currentUserId, blankOwnerId); }));
                        const allWithIds = levels.flat();
                        // Every new account's owner checked before the first level is sent (state §0.369; PLAN step 31; Jeff,
                        // 18 Dec: "Refuse whole file"): an Account Owner who cannot own records refuses the file, nothing
                        // sent. A row's Parent Account may be a row of the file a level above makes — asked at the write.
                        const pre = await precheckImport({ checkBulk: bulk.checkBulk, url: '/.netlify/functions/accounts', rows: allWithIds, rowOfId, stillOrg: still, check: 'owners' });
                        if (!stillOrg(askedOrg) || pre?.stopped) return stopped();
                        if (pre) throw new ImportError({ ...emptyReceipt(), failed: totalProgress, attempted: totalProgress, error: pre.words }, 'account');

                        // The accounts the POST landed: the copy holds the owner names the file sent, not the ids the server
                        // read them as, so the list reads them again as stored and each owner is drawn and filtered by id
                        // (state §0.356) — once every request is answered, never while the overwrite is in flight (as the
                        // deal import's: a read begun before it could answer after it and put the old values back).
                        let created = 0;

                        if (allWithIds.length > 0) {
                            onProgress(0, totalProgress);
                            // Each level's landed rows reach the screen as they land — before a failure is said.
                            const sentLevels = await sendLevels(levels,
                                (rows, offset) => bulk.postNew('/.netlify/functions/accounts', rows, { onProgress, progressOffset: offset, progressTotal: totalProgress, stillOrg: still }),
                                { stillOrg: still, onLanded: (landed) => setAccounts(prev => [...prev, ...landed.map(r => ({ ...r, orgId: askedOrg }))]) });   // the org it was sent to: Mine reads it (§0.356)
                            if (sentLevels.stopped) return stopped();
                            const { res } = sentLevels;
                            created = res.landed.length;

                            // parentAccountId is a plain text column, not a
                            // foreign key, so a sub-account whose parent failed
                            // lands pointing at nothing and the hierarchy looks
                            // wrong rather than erroring. Name the parents so a
                            // re-import fixes the cause, not the symptom. This is
                            // the one piece of prose that survives, because it
                            // identifies ROWS rather than reporting a count.
                            const lostParents = res.failed.filter(f => allWithIds.some(r => r.parentAccountId === f.id));
                            // Only the sub-accounts that landed under a lost parent landed without it: a level after a
                            // failed request was never sent (the review of 3a).
                            const lostIds = new Set(lostParents.map(p => p.id));
                            const parentOf = new Map(allWithIds.map(r => [r.id, r.parentAccountId]));
                            const orphaned = res.landed.filter(r => lostIds.has(parentOf.get(r.id)));
                            const receipt = receiptFromInsert(res);
                            if (lostParents.length > 0) {
                                receipt.error = [
                                    receipt.error,
                                    `${lostParents.length} of the failures are parent accounts (${lostParents.slice(0, 3).map(p => p.name).join(', ')}${lostParents.length > 3 ? '…' : ''})${orphaned.length ? `, so ${orphaned.length} sub-account${orphaned.length === 1 ? '' : 's'} under them imported without a parent link` : ''}.`,
                                ].filter(Boolean).join(' ');
                            }
                            phases.push(receipt);
                            if (!isClean(receipt) && created) loadAccounts();
                            if (!isClean(receipt)) throw new ImportError(mergeReceipts(...phases), 'account');
                        }

                        // Overwrites — PUT with the existing id, state from appliedIds. The account keeps its name (the
                        // row matched it as its name reads — state §0.215; the server refuses a bulk rename, and a name
                        // sent from a screen loaded before another session's rename would refuse the whole request) and
                        // where it stands: neither its name nor its Parent Account is sent (Q5, said on the Results).
                        if (overwrites.length > 0) {
                            const overwritesWithIds = overwrites.map(a => {
                                const { parentAccount: _drop, name: _name, _existingId, ...rest } = a;
                                return { ...rest, id: _existingId };
                            });
                            const ow = await bulk.putBulk('/.netlify/functions/accounts', overwritesWithIds, { onProgress, progressOffset: allWithIds.length, progressTotal: totalProgress, stillOrg: still });
                            if (!stillOrg(askedOrg)) return stopped();
                            applyOverwrites(setAccounts, overwritesWithIds, ow.appliedIds);
                            // The server moved owner ids with the owner names (state §0.193); the app's copy reads them back — and one
                            // merged away since that it still lists as live (§0.389).
                            if (ow.merged.length || (ow.appliedIds.length && overwritesWithIds.some(r => 'accountOwner' in r))) loadAccounts();
                            phases.push(receiptFromUpdate(ow));
                        }
                        if (created) loadAccounts();

                        return settle(mergeReceipts(...phases), 'account');
                    }}
                    onImportOpportunities={async (newOpps, overwrites = [], { blankOwnerId } = {}) => {
                        // Stored on every imported deal (createdDate, stageChangedDate),
                        // so it must be the day the user is looking at (dateLocal.js).
                        const today = todayLocal();
                        const totalProgress = newOpps.length + overwrites.length;
                        const askedOrg = requestOrg();   // an import cut by an org switch stops (state §0.175)
                        const still = () => stillOrg(askedOrg);

                        // `existingId` set means OVERWRITE, and the two cases are
                        // not the same record. The builder lives in
                        // src/utils/importRows.js: it was a closure inside this
                        // prop, unreachable by `node --test`, and it carried a
                        // comment claiming an overwrite "sends only the columns
                        // the CSV actually describes" while building all thirteen
                        // unconditionally — reassigning the deal's rep, zeroing
                        // its implementation cost and blanking next steps,
                        // products, territory and vertical on every import.
                        // A deal goes on the account its row's Account names, by id with the account's own name
                        // (src/utils/importLinks.js planDealImport, state §0.216) — it went by the text alone, stored
                        // with no id: a site typed in full is its account, the site its Site Name (an overwrite is a
                        // deal on that same account: with no site typed, its Site Name stands). A blank Sales Rep goes
                        // where the Preview's "Rows with no Sales Rep go to:" says — the importer by id unless an Admin or
                        // a Manager picked another member or Unassigned (state §0.369) — the server deciding every row.
                        // Each deal sent, by id, its row in the file (planDealImport's `_row`): the whole-file check names a
                        // refused row by it (state §0.366).
                        const rowOfId = new Map();
                        const buildOpp = (o, existingId) => {
                            const { _link: link, _row: fileRow, ...csv } = o;
                            const row = buildOpportunityRow(csv, {
                                existingId,
                                currentUserId,
                                blankOwnerId,   // "Rows with no Sales Rep go to:" (state §0.369; Jeff, 18 Dec: "Pick on the import")
                                today,
                                newId: () => crypto.randomUUID(),
                            });
                            if (Number.isFinite(fileRow)) rowOfId.set(row.id, fileRow);
                            if (!link) return row;
                            // A rep's own deal on an account outside her list: the stored pair stands, neither sent.
                            if (link.keep) { const { account: _held, ...kept } = row; return kept; }
                            return { ...row, account: link.name, accountId: link.id, ...(link.site ? { site: link.site } : {}) };
                        };

                        const phases = [];

                        // Every row built once — the check asks the very rows the write sends, the new ones' ids included.
                        const oppsWithIds = newOpps.map(o => buildOpp(o, null));
                        const overwritesBuilt = overwrites.map(o => buildOpp(o, o._existingId));

                        // The whole file checked before any row is sent (state §0.366; Jeff, 17 Dec, Q2: "Check whole
                        // file"): every part of the new rows and the overwrites asked of the server's dry run — a refusal
                        // stops the import with nothing sent, its rows named by their row in the file.
                        const pre = await precheckDealImport({ checkBulk: bulk.checkBulk, url: '/.netlify/functions/opportunities', newRows: oppsWithIds, overwrites: overwritesBuilt, rowOfId, stillOrg: still });
                        if (!stillOrg(askedOrg) || pre?.stopped) return stopped();
                        if (pre) throw new ImportError({ ...emptyReceipt(), failed: totalProgress, attempted: totalProgress, error: pre.words }, 'opportunity');

                        // The deals the POST landed: the server stamps each one's owner id (a blank Sales Rep where the
                        // Preview's choice says, §0.369) and its account's own name, so the list reads them again as stored — once
                        // every request is answered, never while the overwrite is in flight (the review of 3b: a read
                        // begun before it could answer after it and put the old deals back).
                        let created = 0;

                        // POST new opps
                        if (newOpps.length > 0) {
                            onProgress(0, totalProgress);
                            const res = await bulk.postNew('/.netlify/functions/opportunities', oppsWithIds, { onProgress, progressTotal: totalProgress, stillOrg: still });
                            if (!stillOrg(askedOrg)) return stopped();
                            if (res.landed.length > 0) setOpportunities(prev => [...prev, ...heldAsStamped(res.landed, 'salesRep', currentUserId, currentUser).map(r => ({ ...r, orgId: askedOrg }))]);   // the org it was sent to: Mine and the filters read it (§0.355)
                            created = res.landed.length;
                            const receipt = receiptFromInsert(res);
                            phases.push(receipt);
                            if (!isClean(receipt) && created) loadOpportunities();
                            if (!isClean(receipt)) throw new ImportError(mergeReceipts(...phases), 'opportunity');
                        }

                        // PUT overwrites.
                        //
                        // This path called dbFetch directly with the entire array
                        // and read the body only when the response was NOT ok, so
                        // it was the one overwrite path with no chunking, and
                        // `updated` / `notFound` / `forbidden` were discarded
                        // outright. An overwrite matching zero ids returned 200
                        // with updated: 0, and the Results tile rendered
                        // "3 overwritten" — the count the CLIENT decided to send,
                        // never a number the server agreed with.
                        if (overwrites.length > 0) {
                            const ow = await bulk.putBulk('/.netlify/functions/opportunities', overwritesBuilt, { onProgress, progressOffset: newOpps.length, progressTotal: totalProgress, stillOrg: still });
                            if (!stillOrg(askedOrg)) return stopped();
                            applyOverwrites(setOpportunities, overwritesBuilt, ow.appliedIds);
                            // The server moved owner ids with the rep names (state §0.193); the app's copy reads them back.
                            if (ow.appliedIds.length && overwritesBuilt.some(r => 'salesRep' in r)) loadOpportunities();
                            // A CSV that named an account: the server kept a linked deal's spelling, or unlinked one
                            // renamed (§0.198) — the list reads the deals as stored, not as the file sent them.
                            if (ow.appliedIds.length && !overwritesBuilt.some(r => 'salesRep' in r) && overwritesBuilt.some(r => 'account' in r)) loadOpportunities();
                            // A CSV that named a stage or a close date: the server appended each move to the deal's history in
                            // the write (state §0.239) — the list reads the deals as stored, so the History tab shows them.
                            else if (ow.appliedIds.length && !overwritesBuilt.some(r => 'salesRep' in r) && overwritesBuilt.some(r => 'stage' in r || 'forecastedCloseDate' in r)) loadOpportunities();
                            phases.push(receiptFromUpdate(ow));
                        }
                        if (created) loadOpportunities();

                        return settle(mergeReceipts(...phases), 'opportunity');
                    }}
                    onImportUsers={async (invites) => {
                        // A team member's row is an INVITATION (state §0.167): it goes
                        // through the invite path — the Invite page's request, ten
                        // addresses at a time — which sends Clerk's email and writes
                        // the row. The path answers per address: `invited` holds the
                        // rows it wrote, `errors` each address it refused and why. A
                        // request answered any other way (a 403, a 500, no network)
                        // stops the run, and the rest are counted as not sent — never
                        // guessed at. Nothing here throws a refusal: the modal renders
                        // the receipt, and the refusals name the people.
                        const INVITES_PER_REQUEST = 10;
                        // Cut by an org switch, the run stops (state §0.175): the next
                        // request would invite these people to the org now on screen.
                        const askedOrg = requestOrg();
                        const receipt = { ...emptyReceipt(), attempted: invites.length };
                        const refusals = [];
                        const landed = [];
                        const sentUnread = [];   // the requests answered unread (state §0.249), each apart — matched to the roster read again
                        for (let i = 0; i < invites.length; i += INVITES_PER_REQUEST) {
                            if (!stillOrg(askedOrg)) return stopped();
                            const chunk = invites.slice(i, i + INVITES_PER_REQUEST);
                            let res = null, d = {};
                            try {
                                res = await dbFetch('/.netlify/functions/users', {
                                    method: 'POST', headers: { 'Content-Type': 'application/json' },
                                    body: JSON.stringify({ action: 'invite', invites: chunk }),
                                });
                                d = await res.json().catch(() => ({}));
                            } catch (e) {
                                d = { error: failureWords(e) };   // in plain words (state §0.249) — never a raw message
                            }
                            if (!stillOrg(askedOrg)) return stopped();
                            const answered = !!res && (res.status === 201 || (res.status === 400 && Array.isArray(d.errors)));
                            if (!answered) {
                                // An answer that proves nothing — a throw, a 5xx, a page, a wordless 4xx — may have sent this
                                // request's invitations (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing is said as maybe): counted as maybe, never "not sent"; the rest were never sent.
                                const unsureHere = !res || !heardRefusal(res.status, d) ? chunk.length : 0;
                                receipt.maybe += unsureHere;
                                receipt.failed += invites.length - i - unsureHere;
                                // The server's words with their ref, else "The server returned N." (state §0.249) — never "HTTP N".
                                receipt.error = `Sending stopped: ${res ? refusalWords(res, d) : d.error}`;
                                break;
                            }
                            // Landed, with an answer that cannot be read (state §0.249): a 201 is the server's word that it
                            // invited at least one of this request's people and sent their emails (users.mjs answers 201 when
                            // any was invited), but not which — so they are counted as sent unread ("up to"), never as not
                            // sent, and the run goes on. Their ids are the server's, so they join no team list here; the
                            // roster is read again after the last request, and says which were not invited.
                            if (res.status === 201 && !Array.isArray(d.invited)) {
                                receipt.unread += chunk.length;
                                sentUnread.push(chunk);   // apart (round 4): its 201 says one of THIS request was invited
                                onProgress(i + chunk.length, invites.length);
                                continue;
                            }
                            const sent = Array.isArray(d.invited) ? d.invited : [];
                            landed.push(...sent);
                            receipt.created += sent.length;
                            receipt.failed += chunk.length - sent.length;
                            if (Array.isArray(d.errors)) refusals.push(...d.errors);
                            // The new rows join the roster on screen, as the Invite page's do.
                            if (sent.length) setSettings(prev => {
                                const byId = new Map((prev.users || []).map(u => [u.id, u]));
                                sent.forEach(u => byId.set(u.id, { ...(byId.get(u.id) || {}), ...u }));
                                return { ...prev, users: [...byId.values()] };
                            });
                            onProgress(i + chunk.length, invites.length);
                        }
                        // The ones sent unread are the server's (the §0.249 review, round 2): the roster is read again, as
                        // the Invite page's send does, so the import's own duplicate check (settings.users) knows who was
                        // sent — a second import of the same file never emails them twice. Only a read that fails says to
                        // reload, in the house words with the server's ref; after an org switch nothing is set or said.
                        let rosterWhy = '';
                        let roster = null;
                        if (receipt.unread) {
                            try {
                                const rosterRes = await dbFetch('/.netlify/functions/users');
                                if (!rosterRes.ok) throw new Error(await readRefusal(rosterRes));
                                const ud = await rosterRes.json();
                                if (!stillOrg(askedOrg)) return stopped();
                                if (!Array.isArray(ud?.users)) throw new Error('Its answer could not be read.');
                                setSettings(prev => ({ ...prev, users: ud.users }));
                                roster = ud.users;
                            } catch (e) { rosterWhy = failureWords(e); }
                            if (!stillOrg(askedOrg)) return stopped();
                        }
                        // The roster read again landed (the §0.249 review, rounds 3-4): each sent unread not on it is a "Not
                        // invited" row in plain words; each on it is on the roster — invited by this import or before it (a
                        // row shows no who or when; the screen's roster may have been stale), still unread, said so — and
                        // counted sent only where the answer proves it (the one of a request on it, the rest not). Only a
                        // read that failed leaves them "up to".
                        let teamless = sentUnread.flat();   // the ones sent unread that join no team's list here
                        if (roster) {
                            const { invited, onRoster, notInvited } = unreadOnRoster(sentUnread, roster);
                            receipt.created += invited.length;
                            receipt.failed += notInvited.length;
                            receipt.unread = onRoster.length;
                            receipt.onRoster = onRoster.length;
                            refusals.push(...notInvited);
                            teamless = [...invited, ...onRoster];
                        }
                        const unreadTeams = teamless.filter(v => v && v.teamId).length;
                        // Each new member joins the list of the team its row names
                        // (state §0.168): the invite stores the team's name and id on
                        // the row, and the Teams page reads the team's own list. The
                        // invitations went out either way, so a failed save is a
                        // warning, not a failed import. A list another tab saved since is
                        // read again and the members added to it once more (state §0.225,
                        // J-B6); a second refusal is the warning.
                        let warning = null;
                        const added = await addToSettingsList('teams', (l) => teamsWithMembers(l, landed), { list: settings.teams, rev: settings.revs?.teams ?? null, setSettings });
                        if (!stillOrg(askedOrg)) return stopped();
                        if (added.twice) warning = TEAMS_CHANGED_TWICE;
                        else if (!added.ok) warning = `The invitations went out, but the team list was not updated — ${added.error}`;
                        // A roster that could not be read again: reload to see who was sent (the §0.249 review, round 2).
                        if (rosterWhy) warning = [warning, `The roster could not be read again — reload the page to see ${receipt.unread === 1 ? 'the invitation' : 'the invitations'} sent: ${rosterWhy}`].filter(Boolean).join(' ');
                        // The ones sent unread that named a team joined no team's list here (state §0.249) — said, never
                        // left silent; it claims only that they named a team, and asks the Admin to check their lists: one on
                        // the roster may have been a member before the import, already on its team's list, and a re-invited
                        // held row keeps its own team (users.mjs) — no row says which (the review, last pass). A person is
                        // "they", never "it" (round 3).
                        if (unreadTeams) warning = [warning, `${unreadTeams} whose ${unreadTeams === 1 ? 'answer' : 'answers'} could not be read named a team — ${rosterWhy ? 'reload the page, then ' : ''}check on the Teams page that they are on ${unreadTeams === 1 ? 'its list' : "their teams' lists"}.`].filter(Boolean).join(' ');
                        return { receipt, refusals, warning };
                    }}
                />
            )}

            {showLeadModal && leadsRead && (
                <LeadModal
                    onClose={() => setShowLeadModal(false)}
                    onSaved={(lead) => {
                        setLeads(prev => [...(prev||[]), lead]);
                        if (!lead.orgId) loadLeads();   // the window's own copy (an earlier press had stored it): whose it is is read back (state §0.361)
                    }}
                    onSavedOpenCockpit={(id) => {
                        setShowLeadModal(false);
                        // Switch leads tab to cockpit with this lead selected
                        try { localStorage.setItem('tab:leads:subTab', 'cockpit'); } catch {}
                        try { localStorage.setItem('tab:leads:cockpitLead', id); } catch {}
                    }}
                />
            )}
            {showLeadImportModal && leadsRead && (
                <LeadImportModal
                    existingLeads={leads}
                    onClose={() => { document.activeElement?.blur(); setShowLeadImportModal(false); }}
                    onImport={async (newLeads) => {
                        // Was a hand-rolled single POST that sent the whole array
                        // and then read `data.leads` off the response — a key the
                        // endpoint has never returned. Both halves were wrong and
                        // neither was reachable by a test. This uses the same
                        // chunked client as the other three importers.
                        const askedOrg = requestOrg();   // an import cut by an org switch stops (state §0.175)
                        // Each lead's row in the file (`_row`) kept apart, never sent; the whole file checked before any lead
                        // is sent (state §0.369; PLAN step 31; Jeff, 18 Dec: "Refuse whole file") — an Assigned To who cannot
                        // own the lead refuses it, nothing sent, the rows named by their row in the file.
                        const rowOfId = new Map();
                        const sent = newLeads.map(({ _row: fileRow, ...l }) => { if (Number.isFinite(fileRow)) rowOfId.set(l.id, fileRow); return l; });
                        const pre = await precheckImport({ checkBulk: bulk.checkBulk, url: '/.netlify/functions/leads', rows: sent, rowOfId, stillOrg: () => stillOrg(askedOrg) });
                        if (!stillOrg(askedOrg) || pre?.stopped) return stopped();
                        if (pre) throw new ImportError({ ...emptyReceipt(), failed: sent.length, attempted: sent.length, error: pre.words }, 'lead');
                        const res = await bulk.postNew('/.netlify/functions/leads', sent, { stillOrg: () => stillOrg(askedOrg) });
                        if (!stillOrg(askedOrg)) return stopped();

                        // 18b15: commit what actually landed BEFORE raising, or a
                        // failure in a later chunk discards rows already written
                        // server-side and state disagrees with the database.
                        // Whose each one is is the server's (a name in the file, resolved to a member): the list is read
                        // again for it, as a deal import's is — a lead with no owner id is nobody's in Reports (state §0.361).
                        // Waited for under the window's "Importing…", so no press on the list is undone by a read begun before it.
                        if (res.landed.length > 0) { setLeads(prev => [...(prev || []), ...res.landed.map(r => ({ ...r, orgId: askedOrg }))]); await loadLeads(); }
                        if (!stillOrg(askedOrg)) return stopped();
                        // The receipt the other three importers end on (§0.249, the review's round 2): a chunk that failed
                        // after earlier ones landed throws an ImportError carrying how many leads were saved, and the
                        // modal says them on its Results — it threw the words alone, stayed on Preview, and a second
                        // Import re-sent the leads that had landed. Clean, the receipt is the answer.
                        return settle(receiptFromInsert(res), 'lead');
                    }}
                />
            )}

            {/* Lost Reason Modal */}
            {lostReasonModal && (
                <LostReasonModal
                    oppName={lostReasonModal.pendingFormData.opportunityName || lostReasonModal.pendingFormData.account}
                    onSave={(category, reason) => completeLostSave(lostReasonModal.pendingFormData, lostReasonModal.editingOpp, reason, category, activePipeline, currentUser, setLostReasonModal)}
                    onSkip={() => completeLostSave(lostReasonModal.pendingFormData, lostReasonModal.editingOpp, '', '', activePipeline, currentUser, setLostReasonModal)}
                    onCancel={() => setLostReasonModal(null)}
                    reasons={lostReasonsOf(settings)}
                />
            )}

            {/* Won Reason Modal — asked before a move to Closed Won is sent (state §0.386) */}
            {wonReasonAsk && (
                <WonReasonModal
                    oppName={wonReasonAsk.oppName}
                    reasons={wonReasonsOf(settings)}
                    onAnswer={answerWonReason}
                />
            )}

            {confirmModal && (
                <div className="modal-overlay" onClick={() => setConfirmModal(null)}>
                    <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: isMobile ? 'calc(100vw - 2rem)' : '420px', width: '100%', padding: 0 }}>
                        <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0, padding: isMobile ? '1.25rem' : '2rem' }}>
                        <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
                            <div style={{ width: '48px', height: '48px', borderRadius: '50%', background: confirmModal.danger !== false ? `${T.danger}14` : `${T.info}14`, display: 'flex', alignItems: 'center', justifyContent: 'center', margin: '0 auto 1rem' }}>
                                <span style={{ fontSize: '1.5rem' }}>{confirmModal.danger !== false ? '\u26A0\uFE0F' : '\u2139\uFE0F'}</span>
                            </div>
                            <h3 style={{ margin: '0 0 0.75rem 0', fontSize: '1.125rem', fontWeight: '700', color: T.ink }}>Confirm Action</h3>
                            <p style={{ color: T.inkMid, fontSize: '0.9rem', margin: 0, lineHeight: '1.5', whiteSpace: 'pre-line' }}>{confirmModal.message}</p>
                        </div>
                        <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center' }}>
                            <button
                                onClick={() => setConfirmModal(null)}
                                style={{ padding: '0.625rem 1.5rem', border: `1px solid ${T.border}`, borderRadius: '6px', background: T.surface, color: T.inkMid, fontWeight: '600', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}
                                onMouseEnter={e => e.target.style.background = T.surface2}
                                onMouseLeave={e => e.target.style.background = T.surface}
                            >{confirmModal.labels?.cancel || 'Cancel'}</button>
                            <button
                                onClick={() => { const fn = confirmModal.onConfirm; setConfirmModal(null); fn(); }}
                                style={{ padding: '0.625rem 1.5rem', border: 'none', borderRadius: '6px', background: confirmModal.danger !== false ? T.danger : T.ink, color: T.surface, fontWeight: '600', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}
                                onMouseEnter={e => e.target.style.opacity = '0.9'}
                                onMouseLeave={e => e.target.style.opacity = '1'}
                            >{confirmModal.labels?.confirm || (confirmModal.danger !== false ? 'Delete' : 'Confirm')}</button>
                        </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ════ PROMPT MODAL — the app's own prompt dialog (state §0.79) ════ */}
            {promptModal && (() => {
                const value = promptModal.value ?? '';
                const submit = () => { const v = value.trim(); if (!v) return; const fn = promptModal.onSubmit; setPromptModal(null); fn(v); };
                return (
                    <div className="modal-overlay" onClick={() => setPromptModal(null)}>
                        <div className="modal" onClick={e => e.stopPropagation()} style={{ maxWidth: isMobile ? 'calc(100vw - 2rem)' : '460px', width: '100%', padding: 0 }}>
                            <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0, padding: isMobile ? '1.25rem' : '2rem' }}>
                            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.125rem', fontWeight: '700', color: T.ink }}>{promptModal.title}</h3>
                            {promptModal.help && <p style={{ color: T.inkMid, fontSize: '0.85rem', margin: '0 0 1rem 0', lineHeight: '1.5' }}>{promptModal.help}</p>}
                            {promptModal.label && <label style={{ display: 'block', fontSize: '0.75rem', fontWeight: '700', color: T.inkMid, textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.375rem' }}>{promptModal.label}</label>}
                            <input
                                autoFocus
                                value={value}
                                placeholder={promptModal.placeholder || ''}
                                onChange={e => setPromptModal(m => ({ ...m, value: e.target.value }))}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); submit(); } }}
                                style={{ width: '100%', padding: '0.625rem 0.75rem', border: `1px solid ${T.border}`, borderRadius: '6px', fontSize: '0.9rem', fontFamily: 'inherit', boxSizing: 'border-box', marginBottom: '1.25rem' }}
                            />
                            <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'flex-end' }}>
                                <button onClick={() => setPromptModal(null)}
                                    style={{ padding: '0.625rem 1.5rem', border: `1px solid ${T.border}`, borderRadius: '6px', background: T.surface, color: T.inkMid, fontWeight: '600', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit' }}>Cancel</button>
                                <button onClick={submit} disabled={!value.trim()}
                                    style={{ padding: '0.625rem 1.5rem', border: 'none', borderRadius: '6px', background: '#1c1917', color: T.surface, fontWeight: '600', fontSize: '0.875rem', cursor: value.trim() ? 'pointer' : 'default', opacity: value.trim() ? 1 : 0.5, fontFamily: 'inherit' }}>{promptModal.submitLabel || 'Save'}</button>
                            </div>
                            </div>
                        </div>
                    </div>
                );
            })()}

            {/* ════ BLOCKED DELETE MODAL ════ */}
            {blockedDeleteModal && (
                <div style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.55)', zIndex: 100100, /* above every rail and modal (state §0.177) */ display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center', padding: isMobile ? '0' : '1rem' }}
                    onClick={() => setBlockedDeleteModal(null)}>
                    <div style={{ background: T.surface, borderRadius: isMobile ? '16px 16px 0 0' : '14px', padding: 0, width: '100%', maxWidth: isMobile ? '100%' : '440px', boxShadow: '0 20px 60px rgba(0,0,0,0.28)', overflow: 'hidden' }}
                        onClick={e => e.stopPropagation()}>
                        {/* Header band */}
                        <div style={{ background: T.danger, padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                <span style={{ fontSize: '1.125rem', lineHeight: 1 }}>🚫</span>
                            </div>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ fontWeight: '800', fontSize: '0.9375rem', color: T.surface, lineHeight: 1.2 }}>
                                    {blockedDeleteModal.title}
                                </div>
                            </div>
                            <button onClick={() => setBlockedDeleteModal(null)}
                                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', borderRadius: '6px', color: T.surface, cursor: 'pointer', fontSize: '1.125rem', lineHeight: 1, padding: '0.25rem 0.5rem', fontFamily: 'inherit', flexShrink: 0 }}>
                                ×
                            </button>
                        </div>
                        {/* Body */}
                        <div style={{ padding: '1.5rem 1.5rem 0.75rem' }}>
                            <p style={{ margin: '0 0 1.25rem', fontSize: '0.9rem', color: T.inkMid, lineHeight: '1.6' }}>
                                {blockedDeleteModal.message}
                            </p>
                        </div>
                        {/* Footer */}
                        <div style={{ padding: '0 1.5rem 1.25rem', display: 'flex', justifyContent: 'flex-end' }}>
                            <button onClick={() => setBlockedDeleteModal(null)}
                                style={{ padding: '0.6rem 1.75rem', background: '#1c1917', color: T.surface, border: 'none', borderRadius: '8px', fontWeight: '700', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit' }}>
                                OK, Got It
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Task Reminder Popup */}
            {taskReminderPopup && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 10000, display: 'flex', alignItems: isMobile ? 'flex-end' : 'center', justifyContent: 'center' }}
                    onClick={showNextReminder}
                >
                    <div style={{ background: T.surface, borderRadius: isMobile ? '16px 16px 0 0' : '12px', padding: '0', width: isMobile ? '100%' : '420px', maxWidth: isMobile ? '100%' : '90vw', boxShadow: '0 20px 60px rgba(0,0,0,0.3)', overflow: 'hidden' }}
                        onClick={e => e.stopPropagation()}
                    >
                        <div style={{ background: T.warn, padding: '1rem 1.25rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span style={{ fontSize: '1.5rem' }}>🔔</span>
                            <div>
                                <div style={{ fontWeight: '700', fontSize: '1rem', color: T.surface }}>Task Reminder</div>
                                <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.85)', fontWeight: '500' }}>
                                    {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                                    {reminderWaiting > 0 && <span style={{ marginLeft: '0.5rem', background: 'rgba(255,255,255,0.25)', padding: '0.1rem 0.4rem', borderRadius: '999px', fontSize: '0.6875rem', fontWeight: '700' }}>+{reminderWaiting} more</span>}
                                </div>
                            </div>
                        </div>
                        <div style={{ padding: '1.25rem' }}>
                            <div style={{ fontSize: '1.0625rem', fontWeight: '700', color: T.ink, marginBottom: '0.75rem' }}>
                                {taskReminderPopup.title}
                            </div>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', marginBottom: '1rem' }}>
                                {taskReminderPopup.type && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <span style={{ fontSize: '0.75rem', color: T.inkMid, width: '55px' }}>Type:</span>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink, background: T.surface2, padding: '0.125rem 0.5rem', borderRadius: '4px' }}>{taskReminderPopup.type}</span>
                                    </div>
                                )}
                                {taskReminderPopup.dueDate && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <span style={{ fontSize: '0.75rem', color: T.inkMid, width: '55px' }}>Due:</span>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: new Date(taskReminderPopup.dueDate + 'T12:00:00') < new Date() ? T.danger : T.ink }}>
                                            {new Date(taskReminderPopup.dueDate + 'T12:00:00').toLocaleDateString()}
                                        </span>
                                    </div>
                                )}
                                {reminderOwner && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                        <span style={{ fontSize: '0.75rem', color: T.inkMid, width: '55px' }}>Assigned:</span>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink }}>{reminderOwner}</span>
                                    </div>
                                )}
                                {taskReminderPopup.notes && (
                                    <div style={{ marginTop: '0.375rem', fontSize: '0.8125rem', color: T.inkMid, background: T.surface2, borderRadius: '6px', padding: '0.5rem 0.625rem', border: `1px solid ${T.border}`, lineHeight: '1.4' }}>
                                        {taskReminderPopup.notes}
                                    </div>
                                )}
                            </div>
                            {/* Snooze selector */}
                            <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginBottom:'0.625rem', padding:'0.5rem 0.75rem', background:T.surface2, borderRadius:'8px', border:`1px solid ${T.border}` }}>
                                <span style={{ fontSize:'0.6875rem', fontWeight:'700', color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.05em', flexShrink:0 }}>Snooze</span>
                                <select value={taskReminderSnoozeH} onChange={e => setTaskReminderSnoozeH(Number(e.target.value))}
                                    style={{ padding:'3px 6px', border:`1px solid ${T.border}`, borderRadius:'6px', fontSize:'0.8125rem', fontFamily:'inherit', color:T.ink, background:T.surface }}>
                                    {[0,1,2,3,4,5,6,8,12,24].map(h => <option key={h} value={h}>{h}h</option>)}
                                </select>
                                <select value={taskReminderSnoozeM} onChange={e => setTaskReminderSnoozeM(Number(e.target.value))}
                                    style={{ padding:'3px 6px', border:`1px solid ${T.border}`, borderRadius:'6px', fontSize:'0.8125rem', fontFamily:'inherit', color:T.ink, background:T.surface }}>
                                    {[0,5,10,15,20,30,45].map(m => <option key={m} value={m}>{m}m</option>)}
                                </select>
                                <button onClick={() => {
                                        const task = taskReminderPopup;
                                        const ms = (taskReminderSnoozeH * 60 + taskReminderSnoozeM) * 60 * 1000;
                                        if (ms <= 0) return;
                                        // A re-alert-at time, as the due alert's snooze (state §0.200): App's
                                        // checker brings it back once it runs out — only while the task still
                                        // stands, and in turn behind a reminder open. A timer showed the copy
                                        // snoozed, over the one open, completed or reassigned since or not;
                                        // an org switch clears it (it showed the last org's task — §0.175).
                                        setSnoozedReminders(prev => ({ ...prev, [task.id]: Date.now() + ms }));
                                        showNextReminder();
                                    }}
                                    style={{ padding:'4px 14px', background:T.warn, color:T.surface, border:'none', borderRadius:'6px', fontWeight:'700', fontSize:'0.75rem', cursor:'pointer', fontFamily:'inherit', flexShrink:0 }}>
                                    Snooze
                                </button>
                            </div>
                            <div style={{ display: 'flex', gap: '0.75rem' }}>
                                <button
                                    onClick={() => {
                                        const task = taskReminderPopup;
                                        showNextReminder();
                                        setActiveTab('tasks');
                                        const askedOrg = requestOrg();
                                        setTimeout(() => {
                                            if (!stillOrg(askedOrg)) return;
                                            setTaskRailId(task.id);
                                            setTaskRailMode('view');
                                        }, 150);
                                    }}
                                    style={{ flex: 1, padding: '0.625rem 1rem', background: T.ink, color: T.surface, border: 'none', borderRadius: '6px', fontWeight: '600', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}
                                    onMouseEnter={e => e.target.style.background = T.ink}
                                    onMouseLeave={e => e.target.style.background = T.ink}
                                >Open Task</button>
                                <button
                                    onClick={showNextReminder}
                                    style={{ flex: 1, padding: '0.625rem 1rem', background: T.surface, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: '6px', fontWeight: '600', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}
                                    onMouseEnter={e => { e.target.style.background = T.surface2; e.target.style.color = T.inkMid; }}
                                    onMouseLeave={e => { e.target.style.background = T.surface; e.target.style.color = T.inkMid; }}
                                >{reminderWaiting > 0 ? `Dismiss · Next (${reminderWaiting})` : 'Dismiss'}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* Task Due Today Popup */}
            {taskDuePopup && (
                <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.5)', zIndex: 10001, display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    onClick={dismissDueAlert}
                >
                    <div style={{ background: T.surface, borderRadius: isMobile ? '16px 16px 0 0' : '16px', padding: '0', width: isMobile ? '100%' : '440px', maxWidth: isMobile ? '100%' : '90vw', boxShadow: '0 24px 64px rgba(0,0,0,0.35)', overflow: 'hidden', animation: 'slideUp 0.25s ease' }}
                        onClick={e => e.stopPropagation()}
                    >
                        {/* Red header */}
                        <div style={{ background: `linear-gradient(135deg, ${T.danger}, ${T.danger})`, padding: '1.125rem 1.5rem', display: 'flex', alignItems: 'center', gap: '0.875rem' }}>
                            <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '1.375rem', flexShrink: 0 }}>⏰</div>
                            <div style={{ flex: 1 }}>
                                <div style={{ fontWeight: '800', fontSize: '1rem', color: T.surface, letterSpacing: '-0.01em' }}>{taskDuePopup.dueDate && taskDuePopup.dueDate < [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-') ? 'Task Overdue' : 'Task Due Today'}</div>
                                <div style={{ fontSize: '0.75rem', color: 'rgba(255,255,255,0.8)', fontWeight: '500', marginTop: '1px' }}>
                                    {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
                                    {dueWaiting > 0 && <span style={{ marginLeft: '0.5rem', background: 'rgba(255,255,255,0.25)', padding: '0.1rem 0.4rem', borderRadius: '999px', fontSize: '0.6875rem', fontWeight: '700' }}>+{dueWaiting} more</span>}
                                </div>
                            </div>
                        </div>

                        {/* Body */}
                        <div style={{ padding: '1.375rem 1.5rem' }}>
                            <div style={{ fontSize: '1.125rem', fontWeight: '800', color: T.ink, marginBottom: '1rem', lineHeight: '1.3' }}>
                                {taskDuePopup.title}
                            </div>

                            {/* Detail rows */}
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '1.25rem' }}>
                                {taskDuePopup.type && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                                        <span style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.05em', width: '60px', flexShrink: 0 }}>Type</span>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink, background: T.surface2, padding: '0.2rem 0.625rem', borderRadius: '6px', border: `1px solid ${T.border}` }}>{taskDuePopup.type}</span>
                                    </div>
                                )}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                                    <span style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.05em', width: '60px', flexShrink: 0 }}>Due</span>
                                    <span style={{ fontSize: '0.8125rem', fontWeight: '700', color: T.danger, background: `${T.danger}14`, padding: '0.2rem 0.625rem', borderRadius: '6px', border: `1px solid ${T.danger}33` }}>
                                        {new Date(taskDuePopup.dueDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                                        {taskDuePopup.dueTime && <span style={{ marginLeft: '0.375rem' }}>at {taskDuePopup.dueTime}</span>}
                                    </span>
                                </div>
                                {dueOwner && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                                        <span style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.05em', width: '60px', flexShrink: 0 }}>Assigned</span>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink }}>{dueOwner}</span>
                                    </div>
                                )}
                                {taskDuePopup.account && (
                                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.625rem' }}>
                                        <span style={{ fontSize: '0.6875rem', fontWeight: '700', color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.05em', width: '60px', flexShrink: 0 }}>Account</span>
                                        <span style={{ fontSize: '0.8125rem', fontWeight: '600', color: T.ink }}>{taskDuePopup.account}</span>
                                    </div>
                                )}
                                {taskDuePopup.notes && (
                                    <div style={{ marginTop: '0.25rem', fontSize: '0.8125rem', color: T.inkMid, background: T.surface2, borderRadius: '8px', padding: '0.625rem 0.75rem', border: `1px solid ${T.border}`, lineHeight: '1.5' }}>
                                        {taskDuePopup.notes}
                                    </div>
                                )}
                            </div>

                            {/* Snooze selector */}
                            <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', marginBottom:'0.875rem', padding:'0.5rem 0.75rem', background:T.surface2, borderRadius:'8px', border:`1px solid ${T.border}` }}>
                                <span style={{ fontSize:'0.6875rem', fontWeight:'700', color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.05em', flexShrink:0 }}>Snooze</span>
                                <select value={taskDueSnoozeH} onChange={e => setTaskDueSnoozeH(Number(e.target.value))}
                                    style={{ padding:'3px 6px', border:`1px solid ${T.border}`, borderRadius:'6px', fontSize:'0.8125rem', fontFamily:'inherit', color:T.ink, background:T.surface }}>
                                    {[0,1,2,3,4,5,6,8,12,24].map(h => <option key={h} value={h}>{h}h</option>)}
                                </select>
                                <select value={taskDueSnoozeM} onChange={e => setTaskDueSnoozeM(Number(e.target.value))}
                                    style={{ padding:'3px 6px', border:`1px solid ${T.border}`, borderRadius:'6px', fontSize:'0.8125rem', fontFamily:'inherit', color:T.ink, background:T.surface }}>
                                    {[0,5,10,15,20,30,45].map(m => <option key={m} value={m}>{m}m</option>)}
                                </select>
                                <button onClick={() => {
                                        const task = taskDuePopup;
                                        const ms = (taskDueSnoozeH * 60 + taskDueSnoozeM) * 60 * 1000;
                                        if (ms <= 0) return;
                                        // Record a re-alert-at timestamp; the 60s checker in App re-fires
                                        // it when the snooze elapses (robust across re-renders, unlike a
                                        // setTimeout, which also could not re-fire a pre-dismissed task).
                                        setSnoozedDueAlerts(prev => ({ ...prev, [task.id]: Date.now() + ms }));
                                        showNextDue();
                                    }}
                                    style={{ padding:'4px 14px', background:T.warn, color:T.surface, border:'none', borderRadius:'6px', fontWeight:'700', fontSize:'0.75rem', cursor:'pointer', fontFamily:'inherit', flexShrink:0 }}>
                                    Snooze
                                </button>
                            </div>

                            {/* Action buttons */}
                            <div style={{ display: 'flex', gap: '0.75rem' }}>
                                <button
                                    onClick={() => {
                                        const task = taskDuePopup;
                                        setDismissedDueTodayAlerts(prev => prev.includes(task.id) ? prev : [...prev, task.id]);
                                        showNextDue();
                                        setActiveTab('tasks');
                                        const askedOrg = requestOrg();
                                        setTimeout(() => { if (!stillOrg(askedOrg)) return; setTaskRailId(task.id); setTaskRailMode('view'); }, 150);
                                    }}
                                    style={{ flex: 1, padding: '0.7rem 1rem', background: `linear-gradient(135deg, ${T.danger}, ${T.danger})`, color: T.surface, border: 'none', borderRadius: '8px', fontWeight: '700', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s', boxShadow: '0 2px 8px rgba(220,38,38,0.3)' }}
                                    onMouseEnter={e => e.currentTarget.style.boxShadow = '0 4px 12px rgba(220,38,38,0.45)'}
                                    onMouseLeave={e => e.currentTarget.style.boxShadow = '0 2px 8px rgba(220,38,38,0.3)'}
                                >Open Task</button>
                                <button
                                    onClick={dismissDueAlert}
                                    style={{ flex: 1, padding: '0.7rem 1rem', background: T.surface, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: '8px', fontWeight: '600', fontSize: '0.875rem', cursor: 'pointer', fontFamily: 'inherit', transition: 'all 0.15s' }}
                                    onMouseEnter={e => { e.currentTarget.style.background = T.surface2; e.currentTarget.style.color = T.inkMid; }}
                                    onMouseLeave={e => { e.currentTarget.style.background = T.surface; e.currentTarget.style.color = T.inkMid; }}
                                >{dueWaiting > 0 ? `Dismiss · Next (${dueWaiting})` : 'Dismiss'}</button>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* ════ SPIFF CLAIM MODAL ════ */}
            {showSpiffClaimModal && spiffClaimContext && (() => {
                const { opp } = spiffClaimContext;
                const activeSpiffsList = (settings.spiffs||[]).filter(s => s.active);
                const existingClaims = spiffClaims.filter(c => c.opportunityId === opp.id);
                // What is left to claim (state §0.367): none of this member's claims on the deal, nor a pair the server said
                // another member's claim holds (the 409's `held`, kept for the session — spiffPairsHeld).
                const claimableSpiffs = claimableSpiffsOf(settings.spiffs, spiffClaims, opp.id, spiffPairsHeld);
                const dealArr = parseFloat(opp.arr) || 0;
                // The figure shown is an estimate by the server's own rule (Q4 A): what is filed is worked out when filed.
                const estimateOf = (spiff) => claimFigures(spiff, opp).figures || null;
                // Whose claim (Q14 A): an Admin or a Manager picks the member by id, opening on the deal's owner; a Sales
                // Rep's is her own (the server stamps her).
                const picksMember = userRole === 'Admin' || userRole === 'Manager';
                const repPicks = picksMember ? claimRepOptionsOf(settings.users, opp) : null;
                const repPick = picksMember ? (spiffClaimContext.repPick ?? repPicks.opened) : null;
                return (
                <div style={{ position:'fixed', inset:0, background:'rgba(0,0,0,0.45)', zIndex:10100, display:'flex', alignItems:'center', justifyContent:'center', padding:'1rem' }}
                    onClick={() => { if (!spiffClaimBusy) closeClaimModal(); }}>
                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius: isMobile ? '12px 12px 0 0' : '12px', padding:'1.25rem 1.5rem', width:'100%', maxWidth: isMobile ? '100%' : '480px', boxShadow:'0 12px 40px rgba(0,0,0,0.15)', fontFamily:"'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}
                        onClick={e => e.stopPropagation()}>
                        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'1rem' }}>
                            <div>
                                <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                    <div style={{ width:'3px', height:'16px', borderRadius:'1px', background:T.gold }} />
                                    <div style={{ fontWeight:'700', fontSize:'1rem', color:'#1c1917' }}>Claim SPIFF</div>
                                </div>
                                <div style={{ fontSize:'0.75rem', color:T.inkMuted, marginTop:'3px' }}>{opp.opportunityName || opp.account} · ${dealArr.toLocaleString()} ARR</div>
                            </div>
                            <button onClick={() => { if (!spiffClaimBusy) closeClaimModal(); }} style={{ background:'none', border:'none', fontSize:'1.25rem', color:T.inkMuted, cursor:'pointer', lineHeight:1, fontFamily:'inherit' }}>×</button>
                        </div>

                        {existingClaims.length > 0 && (
                            <div style={{ marginBottom:'1rem' }}>
                                <div style={{ fontSize:'0.6875rem', fontWeight:'700', color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:'0.5rem' }}>Already claimed</div>
                                {existingClaims.map(c => {
                                    const sp = activeSpiffsList.find(s => s.id === c.spiffId) || {};
                                    return (
                                        <div key={c.id} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'0.5rem 0.75rem', background:T.bg, border:`1px solid ${T.border}`, borderRadius:'6px', marginBottom:'4px', fontSize:'0.8125rem' }}>
                                            <span style={{ fontWeight:'600', color:'#1c1917' }}>{sp.name || 'SPIFF'}</span>
                                            <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                                <span style={{ fontWeight:'700', color:T.goldInk }}>{c.spiffType === 'multiplier' ? (c.multiplier == null ? '—' : `${c.multiplier}×`) : c.amount == null ? '—' : `$${Math.round(c.amount).toLocaleString()}`}</span>
                                                <span style={{ fontSize:'0.625rem', padding:'2px 7px', borderRadius:'999px', fontWeight:'700', textTransform:'uppercase', letterSpacing:'0.04em',
                                                    background: c.status==='approved'?`${T.ok}18`:c.status==='rejected'?`${T.danger}18`:c.status==='paid'?`${T.ink}18`:`${T.warn}18`,
                                                    color: c.status==='approved'?T.ok:c.status==='rejected'?T.danger:c.status==='paid'?T.info:T.warn }}>
                                                    {c.status.toUpperCase()}
                                                </span>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        {/* Whose claim (state §0.367): the member by id, the deal's owner offered first; one the picks leave out drawn as itself, disabled. A pick clears only the window's own
                            "Choose the member" words — a refusal or a "may have been submitted" stays until its × (§0.367 review). */}
                        {picksMember ? (
                            <div style={{ marginBottom:'1rem' }}>
                                <div style={{ fontSize:'0.6875rem', fontWeight:'700', color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:'0.375rem' }}>Claim for</div>
                                <OwnerSelect options={repPicks.options} value={repPick} held={repPicks.held} ariaLabel="Claim for" disabled={!!spiffClaimBusy}
                                    onChange={(v) => { setSpiffClaimError(e => (e === CHOOSE_MEMBER_WORDS ? null : e)); setSpiffClaimContext(prev => (prev ? { ...prev, repPick: v } : prev)); }}/>
                            </div>
                        ) : (
                            <div style={{ fontSize:'0.75rem', color:T.inkMuted, marginBottom:'0.75rem' }}>Filed for you.</div>
                        )}

                        {spiffClaimError && (
                            <div style={{ background:`${T.danger}14`, border:`1px solid ${T.danger}40`, borderRadius:'8px', padding:'0.625rem 0.875rem', marginBottom:'0.875rem', fontSize:'0.8125rem', color:T.danger, display:'flex', alignItems:'center', gap:'0.5rem' }}>
                                <span>⚠</span><span style={{ flex:1 }}>{spiffClaimError}</span>
                                <button onClick={() => setSpiffClaimError(null)} style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:'1rem', lineHeight:1, fontFamily:'inherit' }}>×</button>
                            </div>
                        )}

                        {/* The claims decide what is left to claim (state §0.295): not read, none is offered, nor said claimed. */}
                        {!claimsRead ? (
                            <Unread loads={loads} lists={['spiffClaims']} onRetry={retryLoads}/>
                        ) : claimableSpiffs.length === 0 ? (
                            <div style={{ textAlign:'center', padding:'2rem', color:T.inkMuted, fontSize:'0.875rem', background:T.bg, border:`1px solid ${T.border}`, borderRadius:'8px' }}>
                                All active SPIFFs have already been claimed for this deal.
                            </div>
                        ) : (
                            <div>
                                <div style={{ fontSize:'0.6875rem', fontWeight:'700', color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.07em', marginBottom:'0.5rem' }}>Select SPIFFs to claim</div>
                                <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem', maxHeight:'300px', overflowY:'auto' }}>
                                    {claimableSpiffs.map(spiff => {
                                        const est = estimateOf(spiff);
                                        return (
                                            <div key={spiff.id} style={{ border:`1px solid ${T.border}`, borderRadius:'8px', padding:'0.75rem', background:T.surface }}>
                                                <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'0.375rem' }}>
                                                    <div style={{ fontWeight:'600', fontSize:'0.875rem', color:'#1c1917' }}>{spiff.name || 'Unnamed SPIFF'}</div>
                                                    <div style={{ fontWeight:'700', color:T.goldInk, fontSize:'0.875rem' }}>
                                                        {spiff.type === 'multiplier' ? `${spiff.amount}× multiplier` : est?.amount == null ? '—' : `about $${est.amount.toLocaleString()}`}
                                                    </div>
                                                </div>
                                                <div style={{ fontSize:'0.75rem', color:T.inkMuted, marginBottom:'0.625rem' }}>
                                                    {spiff.type==='flat'?`$${parseFloat(spiff.amount||0).toLocaleString()} flat bonus`:spiff.type==='pct'?`${spiff.amount}% of deal ARR`:`Commission multiplier ${spiff.amount}×`}
                                                    {spiff.condition && <span> · {spiff.condition}</span>}
                                                </div>
                                                <button onClick={async () => {
                                                    // One claim at a time (state §0.252): a second while the first was out
                                                    // took the busy mark, and the first's answer cleared it under the second.
                                                    if (spiffClaimBusy) return;
                                                    // An Admin's or a Manager's claim names its member by id (Q14 A): one whose row this org
                                                    // holds — a former member, a name no member holds, or none asks for a member, nothing sent (M8).
                                                    const repId = picksMember && claimRepSendable(repPick, settings.users) ? repPick : null;
                                                    if (picksMember && !repId) { setSpiffClaimError(CHOOSE_MEMBER_WORDS); return; }
                                                    const claimKey = claimKeyOf(opp.id, spiff.id, repId);
                                                    // The claim's id, SPIFF, deal and member — no figure, name, status or time: the server's (Q4 A, Q6 A).
                                                    const newClaim = claimBodyOf({
                                                        id: spiffClaimIds.current[claimKey] || (spiffClaimIds.current[claimKey] = 'claim_' + crypto.randomUUID()),
                                                        spiffId: spiff.id,
                                                        opportunityId: opp.id,
                                                        repId,
                                                    });
                                                    // The claims as the server holds them, read again: an earlier press that landed, a filed claim
                                                    // whose answer could not be read.
                                                    const readClaimsAgain = (askedOrg) => dbFetch('/.netlify/functions/spiff-claims')
                                                        .then(r => (r.ok ? r.json() : null))
                                                        .then(data => { if (stillOrg(askedOrg) && data?.spiffClaims) setSpiffClaims(data.spiffClaims); })
                                                        .catch(() => { /* the list as it was; a reload reads it */ });
                                                    // dbFetch returns a Response and does NOT throw on 4xx/5xx.
                                                    setSpiffClaimError(null);
                                                    setSpiffClaimBusy(spiff.id);
                                                    const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
                                                    try {
                                                        const res = await dbFetch('/.netlify/functions/spiff-claims', {
                                                            method: 'POST',
                                                            headers: { 'Content-Type': 'application/json' },
                                                            body: JSON.stringify(newClaim),
                                                        });
                                                        // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a
                                                        // refusal in the server's words with their ref, else "The server returned N.".
                                                        // Only a 4xx in the server's words filed nothing; any other refused answer
                                                        // may have (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing is said as maybe). Already stored: an earlier press filed it — the claims
                                                        // read again.
                                                        if (!res.ok) {
                                                            const refused = await res.json().catch(() => null);
                                                            if (!stillOrg(askedOrg)) return;
                                                            if (landedBefore(res.status, refused)) {
                                                                readClaimsAgain(askedOrg);
                                                                return;
                                                            }
                                                            // Claimed already — this screen lacked it (state §0.295): the claim that holds it.
                                                            if (refused?.code === 'claimed' && refused.spiffClaim) setSpiffClaims(prev => (prev.some(c => c.id === refused.spiffClaim.id) ? prev : [...prev, refused.spiffClaim]));
                                                            // …held by a claim this member may not read (state §0.367): the pair alone — not offered again this session.
                                                            else if (refused?.code === 'claimed' && refused.held) setSpiffPairsHeld(prev => (prev.includes(heldPairKey(opp.id, spiff.id)) ? prev : [...prev, heldPairKey(opp.id, spiff.id)]));
                                                            const why = refusalWords(res, refused);
                                                            setSpiffClaimError(heardRefusal(res.status, refused) ? `Claim not submitted — ${why}` : maybeSaid('The claim', 'submitted', why));
                                                            return;
                                                        }
                                                        // Filed: the claim as the server worked it out. An answer that cannot be read: the claims
                                                        // read again — the body sent holds no figures to show (state §0.367).
                                                        let payload = null;
                                                        try { payload = await res.json(); } catch { /* an answer that is no JSON */ }
                                                        if (!stillOrg(askedOrg)) return;
                                                        if (payload && payload.spiffClaim && payload.spiffClaim.id === newClaim.id) setSpiffClaims(prev => (prev.some(c => c.id === newClaim.id) ? prev : [...prev, payload.spiffClaim]));
                                                        else readClaimsAgain(askedOrg);
                                                    } catch (err) {
                                                        if (!stillOrg(askedOrg)) return;
                                                        console.error('Failed to submit SPIFF claim:', err);
                                                        setSpiffClaimError(maybeSaid('The claim', 'submitted', failureWords(err)));   // a throw proves nothing (§0.261)
                                                    } finally {
                                                        setSpiffClaimBusy(null);
                                                    }
                                                }}
                                                disabled={!!spiffClaimBusy}
                                                style={{ width:'100%', padding:'0.4rem 0.875rem', background: spiffClaimBusy === spiff.id ? T.inkMid : '#1c1917', color:T.surface, border:'none', borderRadius:'8px', fontSize:'0.75rem', fontWeight:'500', cursor: spiffClaimBusy === spiff.id ? 'wait' : spiffClaimBusy ? 'not-allowed' : 'pointer', opacity: spiffClaimBusy && spiffClaimBusy !== spiff.id ? 0.5 : 1, fontFamily:'inherit' }}>
                                                    {spiffClaimBusy === spiff.id ? 'Submitting…' : 'Submit Claim'}
                                                </button>
                                            </div>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </div>
                </div>
                );
            })()}

            {recordsRead && <ActivityRail />}
            {recordsRead && <TaskRail />}
            {recordsRead && <ContactRail />}
            {recordsRead && <AccountRail />}
            {teamRead && <DocumentRail />}
            {teamRead && <DocumentUploadRail />}
            {recordsRead && <DocumentLinkPicker />}
            {recordsRead && <MergeReviewModal />}
            {recordsRead && <ContactMergeReviewModal />}
            <CoachingNoteDialogHost />
            {recordsRead && <ActivityDetailDialogHost />}
            {waiting && <ListsWait lists={recordWait} onClose={stopWaiting}/>}
        </>
    );
}
