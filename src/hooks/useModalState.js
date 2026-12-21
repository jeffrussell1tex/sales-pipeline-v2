import { useOrgBoundState, resetAllOf } from './useOrgBoundState.js';

export function useModalState() {
    // Every value here — each modal, rail, confirm, undo and reminder — belongs
    // to the org on screen (state §0.174): registered with useOrgBoundState, and
    // put back by resetOnOrgSwitch when the org switches. What is open is
    // registered in resets, which a crash in a layer puts back too (closeLayers —
    // state §0.185); what the reminders remember — the alerts dismissed and
    // snoozed, the reminders fired — in remembered, which only a switch puts back:
    // a crash that put them back brought every one back, with its chime. A task
    // completion's notices are remembered too: each holds notes a save refused,
    // kept until its ✕ (state §0.199). So are the reminders snoozed and those come
    // due and waiting their turn: each came due at a minute that has passed, and
    // nothing would bring it back (state §0.200).
    const resets = [];
    const remembered = [];
    const [showModal, setShowModal] = useOrgBoundState(resets, false);
    const [showSpiffClaimModal, setShowSpiffClaimModal] = useOrgBoundState(resets, false);
    const [spiffClaimContext, setSpiffClaimContext] = useOrgBoundState(resets, null);
    const [showUserModal, setShowUserModal] = useOrgBoundState(resets, false);
    const [showActivityModal, setShowActivityModal] = useOrgBoundState(resets, false);
    const [showShortcuts, setShowShortcuts] = useOrgBoundState(resets, false);
    const [showCsvImportModal, setShowCsvImportModal] = useOrgBoundState(resets, false);
    const [showLeadImportModal, setShowLeadImportModal] = useOrgBoundState(resets, false);
    const [showLeadModal, setShowLeadModal] = useOrgBoundState(resets, false);
    const [csvImportType, setCsvImportType] = useOrgBoundState(resets, 'contacts');
    const [mergeModal, setMergeModal] = useOrgBoundState(resets, null); // { aId, bId } | null
    const [contactMergeModal, setContactMergeModal] = useOrgBoundState(resets, null); // { aId, bId } | null
    // A Settings catalogue id to open on the next Settings render (state §0.97):
    // App.jsx sets it when the calendar OAuth callback lands the user back on
    // a Settings panel; AdminView opens that item and clears it.
    const [settingsOpenPanel, setSettingsOpenPanel] = useOrgBoundState(resets, null);

    // ── Contact Rail ──────────────────────────────────────────────────────────
    // contactRailId: null (closed) | string id (view/edit existing) | 'new' (create)
    // contactRailMode: 'view' | 'edit' | 'new'
    const [contactRailId,   setContactRailId]   = useOrgBoundState(resets, null);
    const [contactRailMode, setContactRailMode] = useOrgBoundState(resets, 'view');

    // ── Account Rail ──────────────────────────────────────────────────────────
    // accountRailId: null (closed) | string id (view/edit existing) | 'new' (create)
    // accountRailMode: 'view' | 'edit' | 'new'
    const [accountRailId,   setAccountRailId]   = useOrgBoundState(resets, null);
    const [accountRailMode, setAccountRailMode] = useOrgBoundState(resets, 'view');

    // ── Task Rail ───────────────────────────────────────────────────────────────
    // taskRailId: null (closed) | string id (view/edit) | 'new' (create)
    // taskRailMode: 'view' | 'edit' | 'new'
    const [taskRailId,   setTaskRailId]   = useOrgBoundState(resets, null);
    const [taskRailMode, setTaskRailMode] = useOrgBoundState(resets, 'view');

    // ── Rail stack — supports Option B stacking (Contact → Account → back) ───
    // Each entry: { type: 'contact'|'account', id: string|'new', mode: string }
    const [railStack, setRailStack] = useOrgBoundState(resets, []);

    // ── Document Rail / Upload / Link picker ──────────────────────────────────
    const [documentRailId,       setDocumentRailId]       = useOrgBoundState(resets, null);
    const [showUploadRail,       setShowUploadRail]       = useOrgBoundState(resets, false);
    const [uploadRailContext,    setUploadRailContext]    = useOrgBoundState(resets, null);
    const [showDocLinkPicker,    setShowDocLinkPicker]    = useOrgBoundState(resets, false);
    const [docLinkPickerContext, setDocLinkPickerContext] = useOrgBoundState(resets, null);

    const [editingOpp, setEditingOpp] = useOrgBoundState(resets, null);
    // A new deal's starting values (state §0.253): a lead's convert opens the deal window on them — the deal window
    // takes them as it opens, and clears them, so the next new deal opens blank. { opportunityName, account, salesRep,
    // arr, fromLeadId } | null.
    const [newDealSeed, setNewDealSeed] = useOrgBoundState(resets, null);
    const [editingUser, setEditingUser] = useOrgBoundState(resets, null);
    const [editingTask, setEditingTask] = useOrgBoundState(resets, null);
    const [editingContact, setEditingContact] = useOrgBoundState(resets, null);
    const [editingActivity, setEditingActivity] = useOrgBoundState(resets, null);
    // The read-only activity viewer (state §0.93): the row being read, or null.
    // Rendered by ActivityDetailDialogHost in ModalLayer; Edit hands the row to
    // editingActivity + showActivityModal.
    const [viewingActivity, setViewingActivity] = useOrgBoundState(resets, null);
    const [activityInitialContext, setActivityInitialContext] = useOrgBoundState(resets, null);

    const [lastCreatedRepId, setLastCreatedRepId] = useOrgBoundState(resets, null);
    // '+ New Contact' in the deal window (state §0.372): the name typed there and the deal it is for, { firstName, lastName,
    // forDeal } — the contact rail opens on it and lets it go as it closes; then the contact made, { contact, forDeal }, the
    // deal window's to take, once.
    const [newContactSeed, setNewContactSeed] = useOrgBoundState(resets, null);
    const [madeContact, setMadeContact] = useOrgBoundState(resets, null);

    const [confirmModal, setConfirmModal] = useOrgBoundState(resets, null);
    // { title, label, help, placeholder, initial, submitLabel, value, onSubmit } — the
    // app's own prompt dialog; opened through showPrompt in App.jsx (state §0.79).
    const [promptModal, setPromptModal] = useOrgBoundState(resets, null);
    // {} while the coaching-note dialog is open (state §0.82); opened through
    // showCoachingNote in App.jsx, rendered by CoachingNoteDialogHost in ModalLayer.
    const [coachingNoteModal, setCoachingNoteModal] = useOrgBoundState(resets, null);
    const [blockedDeleteModal, setBlockedDeleteModal] = useOrgBoundState(resets, null);
    const [lostReasonModal, setLostReasonModal] = useOrgBoundState(resets, null);
    // { oppName } while the Closed Won reason is asked (state §0.386); asked and answered through App.jsx's askWonReason.
    const [wonReasonAsk, setWonReasonAsk] = useOrgBoundState(resets, null);
    const [notesPopover, setNotesPopover] = useOrgBoundState(resets, null);
    const [undoToast, setUndoToast] = useOrgBoundState(resets, null);

    const [taskReminderPopup, setTaskReminderPopup] = useOrgBoundState(resets, null);
    const [taskReminderSnoozeH, setTaskReminderSnoozeH] = useOrgBoundState(resets, 0);
    const [taskReminderSnoozeM, setTaskReminderSnoozeM] = useOrgBoundState(resets, 15);
    const [taskDuePopup, setTaskDuePopup] = useOrgBoundState(resets, null);
    const [taskDueQueue, setTaskDueQueue] = useOrgBoundState(resets, []);
    const [taskDueSnoozeH, setTaskDueSnoozeH] = useOrgBoundState(resets, 0);
    const [taskDueSnoozeM, setTaskDueSnoozeM] = useOrgBoundState(resets, 15);
    const [dismissedDueTodayAlerts, setDismissedDueTodayAlerts] = useOrgBoundState(remembered, []);
    const [snoozedDueAlerts, setSnoozedDueAlerts] = useOrgBoundState(remembered, {}); // { [taskId]: re-alert-at timestamp (ms) }
    const [dismissedReminders, setDismissedReminders] = useOrgBoundState(remembered, []);
    const [snoozedReminders, setSnoozedReminders] = useOrgBoundState(remembered, {}); // { [taskId]: re-alert-at timestamp (ms) } — back through App's checker (§0.200)
    const [taskReminderQueue, setTaskReminderQueue] = useOrgBoundState(remembered, []); // reminders come due, waiting their turn behind the one open (§0.200)
    const [pressNotices, setPressNotices] = useOrgBoundState(remembered, []);   // the press notices (src/utils/pressNotice.js): a task completion's, one per press whose rail moved on (§0.199), and others
    // A deal's SPIFF the server said another member's claim holds (state §0.367 — the 409 `claimed` with `held`, to a member who
    // may not read that claim): 'dealId|spiffId', kept for the session so neither the claim window nor a Closed Won save offers it again.
    const [spiffPairsHeld, setSpiffPairsHeld] = useOrgBoundState(remembered, []);

    return {
        resetOnOrgSwitch: resetAllOf([...resets, ...remembered]),
        closeLayers: resetAllOf(resets),
        showModal, setShowModal,
        showSpiffClaimModal, setShowSpiffClaimModal,
        spiffClaimContext, setSpiffClaimContext,
        spiffPairsHeld, setSpiffPairsHeld,
        showUserModal, setShowUserModal,
        showActivityModal, setShowActivityModal,
        showShortcuts, setShowShortcuts,
        showCsvImportModal, setShowCsvImportModal,
        showLeadImportModal, setShowLeadImportModal,
        showLeadModal, setShowLeadModal,
        csvImportType, setCsvImportType,
        mergeModal, setMergeModal,
        contactMergeModal, setContactMergeModal,
        settingsOpenPanel, setSettingsOpenPanel,
        // Rail state
        taskRailId,      setTaskRailId,
        taskRailMode,    setTaskRailMode,
        contactRailId,   setContactRailId,
        contactRailMode, setContactRailMode,
        accountRailId,   setAccountRailId,
        accountRailMode, setAccountRailMode,
        railStack,       setRailStack,
        documentRailId, setDocumentRailId,
        showUploadRail, setShowUploadRail, uploadRailContext, setUploadRailContext,
        showDocLinkPicker, setShowDocLinkPicker, docLinkPickerContext, setDocLinkPickerContext,
        editingOpp, setEditingOpp,
        newDealSeed, setNewDealSeed,
        editingUser, setEditingUser,
        editingTask, setEditingTask,
        editingContact, setEditingContact,
        editingActivity, setEditingActivity,
        viewingActivity, setViewingActivity,
        activityInitialContext, setActivityInitialContext,
        lastCreatedRepId, setLastCreatedRepId,
        newContactSeed, setNewContactSeed, madeContact, setMadeContact,
        confirmModal, setConfirmModal,
        promptModal, setPromptModal,
        coachingNoteModal, setCoachingNoteModal,
        blockedDeleteModal, setBlockedDeleteModal,
        lostReasonModal, setLostReasonModal,
        wonReasonAsk, setWonReasonAsk,
        notesPopover, setNotesPopover,
        undoToast, setUndoToast,
        pressNotices, setPressNotices,
        taskReminderPopup, setTaskReminderPopup,
        taskReminderSnoozeH, setTaskReminderSnoozeH,
        taskReminderSnoozeM, setTaskReminderSnoozeM,
        taskDuePopup, setTaskDuePopup,
        taskDueQueue, setTaskDueQueue,
        taskDueSnoozeH, setTaskDueSnoozeH,
        taskDueSnoozeM, setTaskDueSnoozeM,
        dismissedDueTodayAlerts, setDismissedDueTodayAlerts,
        snoozedDueAlerts, setSnoozedDueAlerts,
        dismissedReminders, setDismissedReminders,
        snoozedReminders, setSnoozedReminders,
        taskReminderQueue, setTaskReminderQueue,
    };
}
