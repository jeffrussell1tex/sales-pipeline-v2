import React, { useState, useEffect, useRef, useMemo } from 'react';
import { readList, tabLists, loadsBanner, areRead, waitsFor, turnedOffIn, sayIfSlow, RECORD_LISTS, ORG_LOADS, LIST_NAMES } from './utils/listLoads.js';
import { useListLoads } from './hooks/useListLoads.js';
import ListsGate from './components/ui/ListsGate.jsx';
import { useUser, useClerk, useAuth, useOrganization, useOrganizationList, OrganizationSwitcher, SignIn } from '@clerk/clerk-react';
import { safeStorage, dbFetch, waitForToken, setRequestOrg, requestOrg, stillOrg } from './utils/storage';
import { dbWrite } from './utils/storage';   // a lead marked Converted once its deal lands (state §0.253)
import { readRefusal, failureWords, maybeSaid } from './utils/refusalWords.js';
import { readMyProfile } from './utils/myProfileLoad.js';
import { pipelinesOf, defaultPipelineOf, pipelineReader } from './utils/pipelines.js';
import { useCoachingNotes } from './hooks/useCoachingNotes';
import { unreadFor } from './utils/coachingNotes';
import { todayLocal, daysSince, calendarDays, inDaysWords, latestFirst } from './utils/dateLocal';
import { featureOn, dealScoreView, withDealScores } from './utils/dealScore.js';
import { quarterOf, fiscalStartOf } from './utils/quarters';
import { reminderStep, dueStep, taskBellEntries, bellDealsOf, overdueTaskCount, dueKey, reminderKey } from './utils/taskAlerts.js';
import { unreadMentions, lastNoteAt, mentionEntries } from './utils/mentions.js';
import { keepPopups, keptPopups, keepMentionsRead, keptMentionsRead } from './utils/alertMemory.js';
import TasksBadges from './components/ui/TasksBadges.jsx';
import { isDispatcher, isTechnician, canUseDispatch } from './utils/roles.js';
import { tabHere, tabClosedWords, landsOnDispatch, TECH_DISPATCH_OFF } from './utils/tabRule.js';
import { pendingMoveOf, arrivalOf, sliceSeedOf } from './utils/viewingSlice.js';
import { initialOpportunities, productOptions } from './utils/constants';
import { orgStages } from './utils/stages.js';
import { useSettings } from './hooks/useSettings';
import { useOpportunities } from './hooks/useOpportunities';
import { useAccounts } from './hooks/useAccounts';
import { useContacts } from './hooks/useContacts';
import { useTasks } from './hooks/useTasks';
import { useActivities } from './hooks/useActivities';
import { useDocuments } from './hooks/useDocuments';
import { AppProvider, useApp } from './AppContext';
import SalesManagerTab from './Tabs/SalesManagerTab';
import ReportsTab from './Tabs/ReportsTab';
import ContactsTab from './Tabs/ContactsTab';
import LeadsTab from './Tabs/LeadsTab';
import AccountsTab from './Tabs/AccountsTab';
import PipelineTab from './Tabs/PipelineTab';
import TasksTab from './Tabs/TasksTab';
import HomeTab from './Tabs/HomeTab';
import DocumentsTab from './Tabs/DocumentsTab';
import SettingsTab from './Tabs/SettingsTab';
import { LeaveGuardModal } from './Tabs/settings/shared/LeaveGuardModal.jsx';
import { guardFailureOf, leavesWork, stillSending, stillUnproven } from './Tabs/settings/shared/leaveGuard.js';
import AppHeader from './components/layout/AppHeader';
import QuickLogFab from './components/layout/QuickLogFab';
import ModalLayer from './components/layout/ModalLayer';
import { useModalState } from './hooks/useModalState';
import { useMerge } from './hooks/useMerge';
import { useUIState } from './hooks/useUIState';
import { useCalendarState } from './hooks/useCalendarState';
import { readCalendarReturn, calendarReturnSurface } from './utils/calendarReturn.js';
// A message's link into the app — a deal, a task, a quote, a tab, the Notifications tab (state §0.237).
import { takeAppLink, dropAppLink, keepAppLink, withoutAppLink, APP_LINK_WORDS } from './utils/appLinks.js';
import { useUserHandlers } from './hooks/useUserHandlers';
import { useQuotes } from './hooks/useQuotes';
import QuotesTab from './Tabs/QuotesTab';
import DispatchTab from './Tabs/DispatchTab';
import ErrorBoundary from './components/ErrorBoundary';
import LayerBoundary from './components/LayerBoundary';
import MeetingPrepPanel from './components/layout/MeetingPrepPanel';
import { layersAbove, topLayer } from './utils/escapeOrder.js';
import { pushLayer, removeLayer, onTopOfPlace, placesOpen, samePlaces } from './utils/tabLayers.js';
import { T } from './tokens.js';
import { csvFile } from './utils/csvCells.js';   // the one CSV rule (state §0.332), the file's mark (§0.337)
import { recordExport } from './utils/exportRecord.js';   // an export recorded before its file is saved (state §0.337)
import { failedCalendarsSaid } from './utils/calendarReads.js';   // the calendars that could not be read (state §0.421)
import { pressNoticeOf, elsewhereNoticeOf, withElsewhere, elsewhereGoneOf } from './utils/pressNotice.js';
import { mayOfferClaim, claimableSpiffsOf } from './utils/spiffClaims.js';   // who is offered a won deal's SPIFF claim, and which (state §0.367)
import { parentStackOf } from './utils/pickLink.js';   // Back's parent: one the list holds, a merged-away one as its survivor (state §0.382)


function App() {
    // Clerk auth — powered by @clerk/clerk-react
    // A session Clerk has parked as PENDING -- a setup-mfa task after "Require
    // multi-factor authentication", or a choose-organization task -- still
    // carries a user object: useUser() returns it regardless of session status,
    // and only useAuth() runs Clerk's resolveAuthState, where a pending session
    // becomes isSignedIn: false. Gating on the user alone let a pending session
    // render the whole app and call every endpoint (0.65, observed as Karen with
    // Require on). So the user this app trusts is null until the session is
    // ACTIVE; while pending, <SignIn /> below stays mounted and Clerk renders
    // the task inside it. The API refuses the pending token independently
    // (auth.mjs, pendingSessionRefusal).
    const { user: rawClerkUser, isLoaded: clerkLoaded } = useUser();
    const { signOut } = useClerk();
    const { getToken, isSignedIn } = useAuth();
    const clerkUser = isSignedIn ? rawClerkUser : null;
    const { organization, isLoaded: orgLoaded } = useOrganization();
    const prevOrgIdRef = React.useRef(null);
    const meLoadRef = React.useRef(0);      // the profile load on screen
    const listsOrgRef  = React.useRef(null);   // the org whose lists are on screen (state §0.173)
    const { userMemberships, setActive, isLoaded: orgListLoaded } = useOrganizationList({
        userMemberships: { infinite: true },
    });

    // Auto-activate the user's first org if none is active
    React.useEffect(() => {
        if (!orgListLoaded || !clerkLoaded) return;
        if (organization) return; // already active
        const firstMembership = userMemberships?.data?.[0];
        if (firstMembership?.organization?.id) {
            setActive({ organization: firstMembership.organization.id });
        }
    }, [orgListLoaded, clerkLoaded, organization, userMemberships?.data]);


    // The org every request is made for is the org on screen NOW (state §0.173) —
    // set here, as App renders, and read by the token getter below when a request
    // is made. A getter that closed over this render's org served the previous
    // org's token to a child's effect in the commit of a switch (Home's pinned
    // reports, observed), because App's effects run after its children's.
    setRequestOrg(organization?.id || null);

    // Make getToken available to dbFetch utility ONLY when org is active
    // organizationId in getToken ensures Clerk includes org_id in the JWT
    useEffect(() => {
        if (!organization?.id) {
            // Clear token getter so dbFetch won't fire without an org
            window.__getClerkToken = null;
            return;
        }
        window.__getClerkToken = () => getToken({ organizationId: requestOrg() });
    }, [getToken, organization]);

    // One gate for every load that fires on mount (state §0.125). The main load
    // below waits for a signed-in user AND an active org; the spiff-claims,
    // coaching-notes and calendar loads fired from mount on waitForToken alone,
    // whose 8-second give-up sent all three WITHOUT a token (401) whenever no
    // org was active for that long — the in-app sign-in with its MFA step, the
    // no-organization page — and none of the three reloaded when the header's
    // OrganizationSwitcher changed the org, so the previous org's rows stayed
    // on screen. Every mount-time load keys on this value: nothing before it
    // is set, again whenever it changes.
    const activeOrgId = (clerkUser && organization?.id) || null;

    // Clerk's display name is a FALLBACK, not the identity.
    //
    // Every ownership column in the database stores `users.name`, and nothing
    // keeps Clerk's profile equal to it. A rep whose Clerk first/last name was
    // blank fell through to the EMAIL branch below, so the client called her by
    // her email while the server called her by her name (0.26). Two consequences,
    // both silent: isRepVisible showed her only UNOWNED records, and every write
    // site that stamps `currentUser` wrote an email address into an owner column
    // (0.37 found exactly those addresses sitting in activities.author).
    //
    // The roster row is the source. `?me=true` already returns it, already
    // self-heals id/name drift, and is already loaded into myProfile. Clerk is
    // reached for only when there is no roster row at all.
    const clerkName = clerkUser
        ? (((clerkUser.firstName || '') + ' ' + (clerkUser.lastName || '')).trim() || clerkUser.primaryEmailAddress?.emailAddress || 'User')
        : '';
    // ── State hooks ──
    const modalState = useModalState();
    const uiState = useUIState();
    // How each record list loaded, for the org on screen (state §0.294; src/utils/listLoads.js).
    const { loads, reportLoad, resetLoads } = useListLoads(activeOrgId);
    const calState = useCalendarState(activeOrgId);   // the calendar strip of the org on screen, from the switch's own render (§0.249, round 4)

    // An org switch puts back every value that belongs to the org on screen
    // (state §0.174): each modal, rail, confirm, undo and reminder; each record
    // viewer, selection, drill-down and half-filled form; the calendar's
    // connections, meeting prep and log-from-calendar. Kept, they were the last
    // org's — a record open in a modal, a selection a bulk action would act on —
    // and named ids the new org does not have. On a switch only, from one org to
    // another or to none: the first load keeps what a mount-time effect set (the
    // calendar return opens a Settings panel). Declared before App's other
    // effects, so it runs first in the switch's commit: what they start there for
    // the new org is not put back (the calendar's fetch sets its loading flag).
    const uiOrgRef = useRef(null);   // the org the open UI belongs to
    useEffect(() => {
        const was = uiOrgRef.current;
        uiOrgRef.current = activeOrgId;
        if (!was || was === activeOrgId) return;
        modalState.resetOnOrgSwitch();
        uiState.resetOnOrgSwitch();
        calState.resetOnOrgSwitch();
        resetContactsOnOrgSwitch();   // the contact rail's save flag (§0.366's rider)
        // Nothing is read of what was just put back (state §0.296): the profile is empty now — a switch to none too, as signing
        // out is, and the next person to sign in may be another.
        resetLoads(activeOrgId);
    }, [activeOrgId]);   // eslint-disable-line react-hooks/exhaustive-deps
    // The org whose lists a checker or the bell may read (state §0.200): the active org,
    // its switch run — uiOrgRef moves in the switch's own effects, a switch to no org too —
    // and its list effect run for it (listsOrgRef, which a switch to no org leaves on the
    // last org). A checker reads it with the org of its own render: an old interval tick
    // holds the last. It is not "the lists are this org's": listsOrgRef moves before the
    // last org's lists are cleared, so in a switch's own commit the lists may still be the
    // last org's — every reader still asks each row its org (taskAlerts.js alertsMe).
    const listsOnScreen = (org) => !!org && uiOrgRef.current === org && listsOrgRef.current === org;

    // Destructure for use in this component
    const {
        activeTab: askedTab, setActiveTab, activePipelineId, setActivePipelineId,
        isMobile, setIsMobile,
        quickLogOpen, setQuickLogOpen, quickLogForm, setQuickLogForm,
        quickLogContactResults, setQuickLogContactResults,
        followUpPrompt, setFollowUpPrompt,
        notifications, setNotifications,
        showNotifications, setShowNotifications,
        globalSearch, setGlobalSearch, showSearchResults, setShowSearchResults,
        showProfilePanel, setShowProfilePanel, myProfile, setMyProfile,
        profileForm, setProfileForm,
        viewingRep, setViewingRep,
        accountsDeepFilter, setAccountsDeepFilter,
        dispatchDeepJob, setDispatchDeepJob,
        contactShowAllDeals, setContactShowAllDeals,
        accShowAllClosed, setAccShowAllClosed, accShowAllContacts, setAccShowAllContacts,
        expandedAccounts, setExpandedAccounts, expandedIndustry, setExpandedIndustry,
        accountsSortDir, setAccountsSortDir, accountsViewMode, setAccountsViewMode, selectedAccounts, setSelectedAccounts,
        contactsSortBy, setContactsSortBy, selectedContacts, setSelectedContacts,
        feedFilter, setFeedFilter, mentionsRead, setMentionsRead,
        pipelineSortField, setPipelineSortField, pipelineSortDir, setPipelineSortDir,
        quotaForecastFilter, setQuotaForecastFilter, commissionsFilter, setCommissionsFilter,
        reportOppSortField, setReportOppSortField, reportOppSortDir, setReportOppSortDir,
        settingsView, setSettingsView, tasksExpandedSections, setTasksExpandedSections,
        newPainPointInput, setNewPainPointInput, newVerticalMarketInput, setNewVerticalMarketInput,
        auditSearch, setAuditSearch, auditEntityFilter, setAuditEntityFilter, auditActionFilter, setAuditActionFilter,
        exportingCSV, setExportingCSV, exportingBackup, setExportingBackup, restoringBackup, setRestoringBackup,
    } = uiState;

    // ── Caller identity ──────────────────────────────────────────────────
    //
    // Declared HERE, not at the top of the component, because myProfile is
    // destructured from uiState immediately above and a const cannot be read
    // before its declaration (18b0 — the failure is a minified-build TDZ crash,
    // not a lint warning).
    //
    // currentUser is the display NAME — a label: each owned row stores the owner's
    // app id (`ownerId`) beside the name, and which records are a member's is that
    // id (state §0.349, guide §18b179); the screens that still compare the name are
    // held by THE GUARD until their batch. currentUserId is the app id (`usr_<uuid>`),
    // the value the server compares in mayMutate(); myIdHere (the context, below) is
    // the same id once the row is the active org's.
    //
    // myProfile is null until `?me=true` resolves. During that window currentUser
    // falls back to the Clerk name, which is the pre-existing behaviour, and
    // currentUserId is null — which fails CLOSED wherever it is compared, matching
    // the server's getCallerId contract.
    const currentUser   = myProfile?.name || clerkName;
    const currentUserId = myProfile?.id   || null;

    // The caller's role IN THE ACTIVE ORG (state §0.163): the role on their row in
    // this org's roster, as users?me=true returned it — the role the server
    // enforces on every request. It was Clerk's user-level metadata, one value for
    // every org a person is in, so an Admin of one org saw an Admin's screens in
    // every org. Read only while the profile is THIS org's: the switch puts the
    // profile back (useUIState — org-bound), so only the switch's own render still
    // holds the last org's row, and myProfileOrgId names the last org until the
    // new org's answer lands (guide §18b55); until then a rep's, which opens nothing
    // the server would not refuse — and no tab, and none of the windows that wait (ORG_LOADS,
    // state §0.296), is drawn.
    const [myProfileOrgId, setMyProfileOrgId] = React.useState(null);
    // Deactivated in the active org (state §0.164): users?me=true answers 403
    // 'deactivated' — the server refuses every request in that org — and the app
    // says so (below) instead of showing a screen of failed loads.
    const [accessRevokedOrg, setAccessRevokedOrg] = React.useState(null);
    const [noAccessWords, setNoAccessWords] = React.useState(null);   // { org, words }: why, when they were never let in (state §0.406); null — turned off
    // A list says it too (state §0.400): a member turned off while working sees the page at their next read, not "sign in again".
    const offHere = turnedOffIn(loads);
    React.useEffect(() => { if (offHere && activeOrgId) setAccessRevokedOrg(activeOrgId); }, [offHere, activeOrgId]);
    const roleKnown = !!myProfile && !!activeOrgId && myProfileOrgId === activeOrgId;
    const userRole  = (roleKnown && myProfile.role) || 'User';

    // Its own effect, with its own dependencies. These globals used to be set by
    // the old Clerk role effect, keyed on [clerkUser] — correct while the name came
    // from Clerk and could not change afterwards. It can now: it changes the
    // moment the roster row lands, which [clerkUser] does not observe. A console
    // global that lags the value it mirrors is worse than no global, because it
    // is what gets read while diagnosing exactly this class of bug.
    React.useEffect(() => {
        window.clerkCurrentUser   = currentUser;
        window.clerkCurrentUserId = currentUserId;
    }, [currentUser, currentUserId]);

    const {
        showModal, setShowModal, showSpiffClaimModal, setShowSpiffClaimModal,
        spiffClaimContext, setSpiffClaimContext,
        spiffPairsHeld, setSpiffPairsHeld,
        showUserModal, setShowUserModal,
        showActivityModal, setShowActivityModal, showShortcuts, setShowShortcuts,
        viewingActivity, setViewingActivity,
        showCsvImportModal, setShowCsvImportModal, showLeadImportModal, setShowLeadImportModal,
        showLeadModal, setShowLeadModal,
        csvImportType, setCsvImportType,
        taskRailId, setTaskRailId, taskRailMode, setTaskRailMode,
        contactRailId, setContactRailId, contactRailMode, setContactRailMode,
        accountRailId, setAccountRailId, accountRailMode, setAccountRailMode,
        railStack, setRailStack,
        documentRailId, setDocumentRailId,
        showUploadRail, setShowUploadRail, uploadRailContext, setUploadRailContext,
        showDocLinkPicker, setShowDocLinkPicker, docLinkPickerContext, setDocLinkPickerContext,
        editingOpp, setEditingOpp,
        newDealSeed, setNewDealSeed,
        editingTask, setEditingTask, editingContact, setEditingContact,
        editingActivity, setEditingActivity, activityInitialContext, setActivityInitialContext,
        lastCreatedRepId, setLastCreatedRepId,
        newContactSeed, setNewContactSeed, madeContact, setMadeContact,
        confirmModal, setConfirmModal, coachingNoteModal, setCoachingNoteModal, blockedDeleteModal, setBlockedDeleteModal, lostReasonModal, setLostReasonModal,
        wonReasonAsk, setWonReasonAsk,
        undoToast, setUndoToast, pressNotices, setPressNotices,
        taskReminderPopup, setTaskReminderPopup,
        taskReminderSnoozeH, setTaskReminderSnoozeH, taskReminderSnoozeM, setTaskReminderSnoozeM,
        taskDuePopup, setTaskDuePopup, taskDueQueue, setTaskDueQueue,
        taskDueSnoozeH, setTaskDueSnoozeH, taskDueSnoozeM, setTaskDueSnoozeM,
        dismissedDueTodayAlerts, setDismissedDueTodayAlerts,
        snoozedDueAlerts, setSnoozedDueAlerts,
        dismissedReminders, setDismissedReminders,
        snoozedReminders, setSnoozedReminders, taskReminderQueue, setTaskReminderQueue,
        mergeModal, setMergeModal,
        contactMergeModal, setContactMergeModal,
        settingsOpenPanel, setSettingsOpenPanel,
    } = modalState;

    const {
        calendarEvents, setCalendarEvents, calendarLoading, setCalendarLoading,
        calendarError, setCalendarError, calendarPartial, setCalendarPartial, calendarConnected, setCalendarConnected,
        calendarRead, setCalendarRead,
        calConnectResult, setCalConnectResult,
        calView, setCalView, calOffset, setCalOffset, showCalConfig, setShowCalConfig,
        calShowGcal, setCalShowGcal, calShowCalls, setCalShowCalls,
        calShowMeetings, setCalShowMeetings, calShowWeekends, setCalShowWeekends,
        calRepFilter, setCalRepFilter, calProvider, setCalProvider,
        logFromCalOpen, setLogFromCalOpen, logFromCalDateFrom, setLogFromCalDateFrom,
        logFromCalDateTo, setLogFromCalDateTo, logFromCalEvents, setLogFromCalEvents,
        logFromCalLoading, setLogFromCalLoading, logFromCalError, setLogFromCalError,
        loggedCalendarIds, setLoggedCalendarIds, logFromCalLinkingId, setLogFromCalLinkingId,
        logFromCalOppMap, setLogFromCalOppMap,
        meetingPrepEvent, setMeetingPrepEvent, meetingPrepOpen, setMeetingPrepOpen,
        meetingPrepOppId, setMeetingPrepOppId,
    } = calState;
    useEffect(() => {
        const onResize = () => setIsMobile(window.innerWidth < 640);
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    // ── Phase 1: Custom Hooks ─────────────────────────────────────────
    // The settings hook loads; it never writes (state §0.170) — each screen saves
    // the keys it owns, so there is no background save to report on here.
    const {
        settings, setSettings,
        loadSettings, loadRoster, readSettings, settingsOrgId,
    } = useSettings({ reportLoad });
    const orgRead = areRead(loads, ORG_LOADS);   // whose session this is, and their org's settings (state §0.296)
    const [dispatchLanded, setDispatchLanded] = useState(false);   // a Dispatcher's first landing, once per page load
    // The tab DRAWN (src/utils/tabRule.js), worked out in the render: one this org does not give the member is never drawn.
    const activeTab = orgRead ? tabHere(askedTab, { role: userRole, settings, landed: dispatchLanded }) : askedTab;
    const tabClosedRef = useRef(() => '');   // why a tab pressed for does not open, by this render's role and switches
    tabClosedRef.current = (tab) => (orgRead ? tabClosedWords(tab, userRole, settings) : '');
    // The org's deal stages (state §0.299; src/utils/stages.js): the Pipeline tab drew a list written into the app.
    const stages = useMemo(() => orgStages(settings), [settings?.funnelStages]);   // eslint-disable-line react-hooks/exhaustive-deps

    // Dependency refs — populated after showConfirm/softDelete are defined below
    const _showConfirmRef = useRef(null);
    const _softDeleteRef  = useRef(null);
    const _setUndoRef     = useRef(null);
    const _showBlockedDeleteRef = useRef(null);
    const _opportunitiesRef = useRef([]);
    const _onDealWonRef = useRef(null);
    const _onLeadConvertedRef = useRef(null);
    const _onDealElsewhereRef = useRef(null);
    const _onStaleStagesRef = useRef(null);
    const _adoptDealScoresRef = useRef(null);
    const _adoptDealRef = useRef(null);
    const _reloadDealsRef = useRef(null);
    const _deps = {
        get showConfirm()         { return _showConfirmRef.current; },
        get softDelete()          { return _softDeleteRef.current; },
        get setUndoToast()        { return _setUndoRef.current; },
        get showBlockedDelete()   { return _showBlockedDeleteRef.current; },
        get opportunities()       { return _opportunitiesRef.current; },
        get onDealWon()           { return _onDealWonRef.current; },
        get onLeadConverted()     { return _onLeadConvertedRef.current; },
        get onDealElsewhere()     { return _onDealElsewhereRef.current; },
        get onStaleStages()       { return _onStaleStagesRef.current; },
        get adoptDealScores()     { return _adoptDealScoresRef.current; },
        get adoptDeal()           { return _adoptDealRef.current; },
        get reloadDeals()         { return _reloadDealsRef.current; },
        reportLoad,   // stable (useListLoads): whether each list was read (state §0.294)
    };

    const {
        opportunities, setOpportunities,
        oppModalError, setOppModalError,
        oppModalSaving, setOppModalSaving,
        loadOpportunities,
        handleDeleteDeals, handleSave, completeLostSave, saveDealNote,
    } = useOpportunities(_deps);
    // The deal scores an activity's save handed back (AI scoring batch 2A): the server scored the deal again; the deals on
    // screen take it. The caller has checked its answer is this org's (stillOrg).
    const adoptDealScores = (scores) => setOpportunities(prev => withDealScores(prev, scores));
    _adoptDealScoresRef.current = adoptDealScores;
    // …and what an accepted quote wrote on its deal (state §0.376): its revenue, and the score made again.
    _reloadDealsRef.current = loadOpportunities;   // an accept that landed with its answer lost: the deals as stored (state §0.376)
    _adoptDealRef.current = (wrote) => setOpportunities(prev => prev.map(o => (o.id === wrote.id ? { ...o, ...wrote } : o)));

    const {
        accounts, setAccounts,
        accountModalError, setAccountModalError,
        accountModalSaving,
        setAccountModalSaving,
        loadAccounts, getSubAccounts,
        handleDeleteAccounts, handleSaveAccount,
    } = useAccounts(_deps);

    const {
        contacts, setContacts,
        contactModalError, setContactModalError,
        contactModalSaving,
        setContactModalSaving,
        resetContactsOnOrgSwitch,
        loadContacts,
        handleDeleteContacts, handleSaveContact,
    } = useContacts(_deps);

    const {
        tasks, setTasks,
        taskModalError, setTaskModalError,
        taskModalSaving,
        setTaskModalSaving,
        loadTasks,
        handleDeleteTask, handleSaveTask,
        handleCompleteTask,
    } = useTasks(_deps);

    const {
        activities, setActivities,
        activityModalError, setActivityModalError,
        activityModalSaving,
        setActivityModalSaving,
        loadActivities,
        handleDeleteActivity, handleLogActivity, handleSaveActivity,
    } = useActivities(_deps);   // the shared deps, as the other data hooks: it was handed showConfirm alone (state §0.177)

    const documentsHook = useDocuments(_deps);

    const [leads, setLeads] = React.useState([]);
    const leadsGen = React.useRef(0);
    const loadLeads = () => readList('leads', {
        read: () => dbFetch('/.netlify/functions/leads'),
        take: setLeads, gen: leadsGen, report: reportLoad,   // whether it was read (state §0.294)
    });
    // A lead becomes Converted once the deal made from it lands (state §0.253; Jeff, 16 Nov: "When the deal saves") —
    // through the leads endpoint, so its own rules hold (who may change the lead); the server stamps convertedAt. It
    // was marked on the Convert press, before any deal existed: a Cancel left a Converted lead with no deal. A refusal
    // is said, the deal kept. The deal's create marks it on the server and hands it back (`marked`, state §0.373): taken as it
    // is. None in the answer — not marked there, or a press an earlier one had landed — and it is asked for here.
    const markLeadConverted = async (leadId, marked = null) => {
        if (!leadId) return;
        if (marked && marked.id === leadId) { setLeads(prev => prev.map(l => (l.id === leadId ? marked : l))); return; }
        const askedOrg = requestOrg();
        const r = await dbWrite(`/.netlify/functions/leads?id=${encodeURIComponent(leadId)}`, { method: 'PUT', body: JSON.stringify({ id: leadId, status: 'Converted' }) });
        if (!stillOrg(askedOrg)) return;
        // An answer that proves nothing may have marked it (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe).
        if (!r.ok) { setPressNotices(list => [...list, pressNoticeOf('The deal was saved', r.unknown ? maybeSaid('Its lead', 'marked Converted', r.error) : `Its lead was not marked Converted: ${r.error}`)]); return; }
        const stored = r.data && r.data.lead;
        setLeads(prev => prev.map(l => (l.id === leadId ? (stored || { ...l, status: 'Converted' }) : l)));
    };
    const [spiffClaims, setSpiffClaims] = React.useState([]);
    const claimsGen = React.useRef(0);
    const loadSpiffClaims = () => readList('spiffClaims', {
        read: () => dbFetch('/.netlify/functions/spiff-claims'),
        take: setSpiffClaims, gen: claimsGen, report: reportLoad, wait: waitForToken,   // whether they were read (state §0.295)
    });

    // Offer the SPIFF claim modal for a Closed Won deal, but only when there
    // is actually something claimable — opening it to say "all claimed" is a
    // dead end. Deliberately not gated on the stage having just changed, so a
    // deal closed before SPIFFs existed can still be claimed by re-saving it.
    const promptSpiffClaim = (opp) => {
        if (!opp || opp.stage !== 'Closed Won') return false;
        // Who may file on it (state §0.367, Q5 A): an Admin or a Manager any deal; a Sales Rep only her own, by owner id —
        // on another's every press would be refused. Not until the role and the id are this org's.
        if (!mayOfferClaim(opp, { role: userRole, me: roleKnown ? (myProfile?.id || null) : null })) return false;
        const active = (settings.spiffs || []).filter(s => s.active);
        if (!active.length) return false;
        // Claims that were not read say nothing of what is claimed (state §0.295): the window opens, and waits for them. A pair
        // the server said another member's claim holds counts as claimed (spiffPairsHeld, state §0.367).
        if (areRead(loads, ['spiffClaims']) && !claimableSpiffsOf(settings.spiffs, spiffClaims, opp.id, spiffPairsHeld).length) return false;
        setSpiffClaimContext({ opp });
        setShowSpiffClaimModal(true);
        return true;
    };

    // Why a deal was won, asked before the move is sent (state §0.386; Jeff, 21 Dec: "Yes, ask for a reason"): the deal window's
    // save and the board's drop await it, then send the move with the reason in one request — the SPIFF claim after it lands.
    // Answers the reason picked, '' for Skip, or null for Cancel ("Cancel puts it back"). One ask at a time: a second while one
    // is open answers null. A dialog the org switch reset is answered null (the effect below), so no save waits on it.
    const wonAskResolve = useRef(null);
    const askWonReason = (oppName) => {
        if (wonAskResolve.current) return Promise.resolve(null);
        return new Promise((resolve) => { wonAskResolve.current = resolve; setWonReasonAsk({ oppName: oppName || '' }); });
    };
    const answerWonReason = (reason) => {
        const resolve = wonAskResolve.current;
        wonAskResolve.current = null;
        setWonReasonAsk(null);
        if (resolve) resolve(reason);
    };
    useEffect(() => {
        if (wonReasonAsk || !wonAskResolve.current) return;
        const resolve = wonAskResolve.current;
        wonAskResolve.current = null;
        resolve(null);
    }, [wonReasonAsk]);

    // ── Core utility functions ──
    // `labels` (state §0.230): the buttons' words, { confirm, cancel } — a tab's layer asks
    // "Discard changes?" with Discard / Keep editing; without them, Delete or Confirm, and Cancel.
    const showConfirm = (message, onConfirm, danger = true, labels = null) => {
        setConfirmModal({ message, onConfirm, danger, labels });
    };

    // The coaching-note dialog (state §0.82); rendered by CoachingNoteDialogHost in ModalLayer.
    // Opened bare from "+ Add coaching note", or with { recipientIds } from a
    // rep's Coach button (state §0.84) — the dialog pre-ticks those reps. The
    // guard keeps a click event passed as the first argument from becoming state.
    const showCoachingNote = (preset) => setCoachingNoteModal(Array.isArray(preset?.recipientIds) ? { recipientIds: preset.recipientIds } : {});

    const showBlockedDelete = (title, message) => {
        setBlockedDeleteModal({ title, message });
    };

    // Dispatch's own entries (state §0.416: a CRM save's row is the server's). The server reads the record by its id and takes its
    // name, the actor, the time and the row's id itself; `_label`, the name on screen, is not sent.
    const addAudit = (action, entity, entityId, _label, detail = '') => {
        // Fire-and-forget POST to Neon — never blocks the UI
        // dbfetch-ignore: mirrors the server's writeAudit, which is best-effort by
        // design — an audit failure must never roll back the operation it records.
        dbFetch('/.netlify/functions/audit-log', {
            method: 'POST',
            body: JSON.stringify({
                action,
                entityType: entity,
                entityId:   String(entityId || ''),
                detail:     detail || null,
            }),
        }).catch(err => console.warn('addAudit write failed:', err.message));
    };

    // The Undo toast (state §0.176, §0.207): five seconds, then it goes — a later toast, Escape or an org switch
    // takes it down sooner. A delete's toast ({ label, restore }), a merge's ({ merged, into, restore }) and a
    // notice ({ notice }) share it.
    const offerUndo = (toast) => {
        if (undoToast) clearTimeout(undoToast.timerId);
        const askedOrg = requestOrg();   // after an org switch the timer clears nothing (state §0.175)
        // A timer clears only the toast it put up (state §0.176). The data hooks hold
        // the softDelete of the render before the last, which read no toast when the
        // last delete's toast had just gone up: that timer kept running and cleared
        // the next delete's toast — and its Undo — when the first five seconds ran out.
        const timerId = setTimeout(() => { if (stillOrg(askedOrg)) setUndoToast(t => (t && t.timerId === timerId ? null : t)); }, 5000);
        setUndoToast({ ...toast, timerId });
    };
    const softDelete = (label, deleteFunc, restoreFunc) => {
        deleteFunc();
        offerUndo({ label, restore: restoreFunc });
    };

    // Duplicate merge — scans, merges, a merge's Undo and the org's past merges, exposed via context (state §0.207).
    // Called after offerUndo, which it is handed: named before its declaration, it would be read in its TDZ.
    const { mergeSaving, mergeError, setMergeError, findDuplicates, handleMerge,
        findContactDuplicates, handleContactMerge, findMerges, undoMerge, listsRead } =
        useMerge({ setAccounts, setContacts, loadAccounts, loadContacts, loadOpportunities, loadTasks, loadActivities, offerUndo, setUndoToast, currentUser: { name: currentUser } });

    // Populate refs so data hooks can call these safely
    _showConfirmRef.current = showConfirm;
    _softDeleteRef.current  = softDelete;
    _setUndoRef.current     = setUndoToast;
    _showBlockedDeleteRef.current = showBlockedDelete;
    _opportunitiesRef.current = opportunities;
    _onDealWonRef.current = promptSpiffClaim;
    _onLeadConvertedRef.current = markLeadConverted;

    // Quota & Commission

      useEffect(() => {
    if (!clerkUser || !organization?.id) return; // Don't load until authenticated + org active
    // A switch shows nothing of the last org (state §0.173): its lists are emptied
    // now, before this org's answers arrive. They stayed on screen under the new
    // org's name until each answer landed — for good when one failed — and a late
    // answer from the last org could land over the new one's. Each loader also
    // drops an answer for an org no longer on screen (stillOrg).
    if (listsOrgRef.current && listsOrgRef.current !== organization.id) {
        setOpportunities([]); setAccounts([]); setContacts([]); setTasks([]); setActivities([]);
        setLeads([]); documentsHook.setDocuments([]); setQuotes([]); setProducts([]); setSpiffClaims([]);   // another org's rows never survive a switch
        resetLoads(organization.id);   // an emptied list was not read (state §0.294)
        setQuotesDeepLinkOppId(null);  // a quote's link the Quotes tab has not taken yet is the last org's
        setQuoteModalError(null);      // …and so are a refused quote save's words, which name its members (state §0.441)
    }
    listsOrgRef.current = organization.id;
    const loadData = async () => {
        // Wait for Clerk token to be available before firing any DB calls
        await waitForToken();
        // Switched while it waited (state §0.296): the switch's own load reads its org. Run now, the settings and the profile would be read
        // for that org with this one's id on them — its settings taken as this org's, and its loads' state let go.
        if (!stillOrg(organization.id)) return;

        // ── Data loading delegated to hooks ──────────────────────────────
        loadOpportunities();
        loadAccounts();
        loadContacts();
        loadTasks();
        loadActivities();
        documentsHook.loadDocuments();
        loadQuotes();
        loadProducts();
        loadLeads();

// Settings + users loading delegated to useSettings hook
const orgSwitched = prevOrgIdRef.current && prevOrgIdRef.current !== organization?.id;
prevOrgIdRef.current = organization?.id || null;
loadSettings(clerkUser, orgSwitched, organization?.id || null);

loadMyProfile(organization?.id || null);
    };
    loadData();
}, [clerkUser, organization]);

           

    // The guarded tab switch (navigateTo, below — state §0.170) for the shortcuts,
    // read at key time, so the handler needs no dependency on unsaved state.
    const navigateToRef = useRef(null);
    // The Viewing slice and the tab at this render, for the N / O / T keys' seeds (§0.368, A1) — read at key time, as
    // navigateToRef is, so the handler needs no dependency on either.
    const sliceNowRef = useRef({ rep: null, tab: null });
    // The layers open at this render (openLayers, below — state §0.189), for the Escape:
    // read at key time, as navigateToRef is.
    const openLayersRef = useRef(null);
    // The layers drawn inside the tabs, and the popovers portaled out of them (state §0.230;
    // useLocalLayer): a stack in a ref, in the order they opened, each under its place in the
    // order. Registering and unregistering are stable, and App re-renders only when a place
    // goes empty or not empty (tabPlaces) — a menu's open costs no render of the whole app,
    // and a layer that remounts where it was ends where it started.
    const tabStackRef = useRef([]);
    const [tabPlaces, setTabPlaces] = useState({});
    const syncTabPlaces = React.useCallback(() => {
        const next = placesOpen(tabStackRef.current);
        setTabPlaces(prev => (samePlaces(prev, next) ? prev : next));
    }, []);
    const registerLayer = React.useCallback((id, place) => { tabStackRef.current = pushLayer(tabStackRef.current, { id, place }); syncTabPlaces(); }, [syncTabPlaces]);
    const unregisterLayer = React.useCallback((id) => { tabStackRef.current = removeLayer(tabStackRef.current, id); syncTabPlaces(); }, [syncTabPlaces]);
    // Every layer open now, App's and the tabs', read at key time — never a render's copy: within
    // one keypress React has re-rendered before a later listener runs.
    const layersNow = React.useCallback(() => ({ ...(openLayersRef.current || {}), ...placesOpen(tabStackRef.current) }), []);
    // Whether a tab's layer passes an Escape on: a layer above its place is open, or it is not
    // the top of its place.
    const localLayerBlocked = React.useCallback((id, place) => layersAbove(place, layersNow()) || !onTopOfPlace(tabStackRef.current, id), [layersNow]);
    // Whether any layer is drawn over the page, App's or a tab's — the shortcuts hold (state §0.230).
    const anyLayerOpen = React.useCallback(() => topLayer(layersNow()) !== null, [layersNow]);

    // ── Global keyboard shortcuts ─────────────────────────────
    useEffect(() => {
        const handler = (e) => {
            const tag = document.activeElement?.tagName?.toLowerCase();
            const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || document.activeElement?.isContentEditable;

            // Escape — the layer on top, by the screen's order (state §0.189): ESCAPE_ORDER and
            // the layers open at this render name it, and App closes it when it is one of
            // App's. A layer that takes its own Escape — a rail, a document, a window — took it
            // on document before this handler ran, and marked it; one that keeps itself open
            // (a rail keeping its draft) is still the one on top, and nothing under it closes.
            // Before, App closed from a list of its own: the coaching note after layers drawn
            // under it, the shortcuts before the rails drawn over them, the notifications
            // before the search results — and, under a rail's unmarked Escape, the shortcuts
            // or a header panel closed on the same keypress.
            if (e.key === 'Escape') {
                // A dialog, menu or form that handled this Escape marked it (state §0.177): the
                // lead form's Escape opened "Discard this lead?" and this handler — on window,
                // after the form's on document — closed it 2 ms later, in the same keypress.
                if (e.defaultPrevented) return;
                switch (topLayer(openLayersRef.current || {})) {
                    // The coaching note and the draggable windows — the deal and user windows, the imports, the lost
                    // reason — take their own (state §0.252): App closed the coaching note, and the deal and user
                    // windows, while their saves were out, and the deal window under "+ New Rep"'s user window.
                    case 'confirm': setConfirmModal(null); return;
                    case 'activityDetail': setViewingActivity(null); return;
                    case 'shortcuts': setShowShortcuts(false); return;
                    case 'search': setShowSearchResults(false); setGlobalSearch(''); return;
                    case 'profile': setShowProfilePanel(false); return;
                    case 'notifications': setShowNotifications(false); return;
                    case null: break;   // nothing is drawn over the page
                    default: return;    // the layer on top takes its own Escape
                }
                // Nothing drawn over the page: the undo toast. (The three flags no screen drew,
                // which an Escape cleared here, are gone — state §0.190.)
                if (undoToast) { clearTimeout(undoToast.timerId); setUndoToast(null); return; }
                return;
            }

            // A control took this key (state §0.230): the time picker's type-ahead marks the "3" of
            // "837", and App sent it to Tasks — the dialog the picker sat in, and its draft, gone.
            if (e.defaultPrevented) return;
            // Don't fire shortcuts while typing
            if (isTyping) return;
            // Don't fire while any layer is drawn over the page (except ? for help): App's, a tab's,
            // a popover (state §0.230; Jeff, 4 Nov: "Off while open"). Before, only App's windows
            // and dialogs held them — the lost reason too (state §0.193: N opened a deal window over
            // it) — and a "1" over a tab's dialog switched the tab under it, mid-save.
            const anyModalOpen = anyLayerOpen();

            if (e.key === '?' || (e.key === '/' && e.shiftKey)) {
                e.preventDefault();
                // Not under what is drawn over the list (the leave guard, a confirm, a document): it opened there unseen.
                if (layersAbove('shortcuts', layersNow())) return;
                setShowShortcuts(v => !v);
                return;
            }

            if (anyModalOpen) return;
            // A plain key alone: Ctrl+C opened a new contact in place of copying, Ctrl+A a new account.
            if (e.ctrlKey || e.metaKey || e.altKey) return;

            switch (e.key) {
                case 'n': case 'N':
                    e.preventDefault();
                    // Under a slice, on the board, the new deal opens on the viewed rep by id (§0.368; null clears a stale seed).
                    setNewDealSeed(sliceSeedOf(sliceNowRef.current.rep, { kind: 'deal', tab: sliceNowRef.current.tab }));
                    setEditingOpp(null); setShowModal(true);
                    break;
                case 'a': case 'A':
                    e.preventDefault();
                    setAccountRailId('new'); setAccountRailMode('new');
                    break;
                case 'c': case 'C':
                    e.preventDefault();
                    setContactRailId('new'); setContactRailMode('new');
                    break;
                case 't': case 'T':
                    e.preventDefault();
                    // Under a slice, on the Tasks tab, the new task opens on the viewed rep by id (§0.368).
                    setEditingTask(sliceSeedOf(sliceNowRef.current.rep, { kind: 'task', tab: sliceNowRef.current.tab }));
                    setTaskRailId('new'); setTaskRailMode('new');
                    break;
                case '1':
                    e.preventDefault(); navigateToRef.current('home'); break;
                case '2':
                    e.preventDefault(); navigateToRef.current('pipeline'); break;
                case '3':
                    e.preventDefault(); navigateToRef.current('tasks'); break;
                case '4':
                    e.preventDefault(); navigateToRef.current('accounts'); break;
                case '5':
                    e.preventDefault(); navigateToRef.current('contacts'); break;
                case '6':
                    e.preventDefault(); navigateToRef.current('leads'); break;
                case '7':
                    e.preventDefault(); navigateToRef.current('quotes'); break;
                case '8':
                    e.preventDefault(); navigateToRef.current('reports'); break;
                case 'o': case 'O':
                    if (!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) {
                        // The new deal opens only once the pipeline is open — not over the guard.
                        e.preventDefault();
                        const askedOrg = requestOrg();
                        // On the board it opens on: a slice standing seeds it with the viewed rep by id (§0.368).
                        if (navigateToRef.current('pipeline')) setTimeout(() => { if (!stillOrg(askedOrg)) return; setNewDealSeed(sliceSeedOf(sliceNowRef.current.rep, { kind: 'deal', tab: 'pipeline' })); setEditingOpp(null); setShowModal(true); }, 100);
                    }
                    break;
                case '/':
                    if (!['INPUT','TEXTAREA','SELECT'].includes(e.target.tagName)) {
                        e.preventDefault();
                        setShowSearchResults(false);
                        setTimeout(() => { const el = document.querySelector('.global-search-input'); if (el) { el.focus(); el.select(); } }, 50);
                    }
                    break;
                case 'f': case 'F':
                    e.preventDefault();
                    setShowSearchResults(false);
                    setTimeout(() => { const el = document.querySelector('.global-search-input'); if (el) { el.focus(); el.select(); } }, 50);
                    break;
                default: break;
            }
        };
        window.addEventListener('keydown', handler);
        return () => window.removeEventListener('keydown', handler);
    }, [showActivityModal, viewingActivity, lostReasonModal,
        confirmModal, coachingNoteModal, undoToast, showNotifications, showSearchResults, showShortcuts]);



    // Settings save effect managed by useSettings hook

    // Spiff claims: once signed in with an active org, and again per org (§0.125).
    useEffect(() => {
        if (!activeOrgId) return;                 // spiff claims: signed in with an org, or nothing
        loadSpiffClaims();
    }, [activeOrgId]);   // eslint-disable-line react-hooks/exhaustive-deps

    // And again each time a merge or its Undo reads the lists again (state §0.218; useMerge's listsRead): an account
    // merge renames the claims on its deals, and its Undo names them back — a list kept from before showed the old name.
    // An answer a later read overtook is dropped (the loader's count), and so is one for an org switched away from.
    useEffect(() => {
        if (!listsRead || !activeOrgId) return;
        loadSpiffClaims();
    }, [listsRead]); // eslint-disable-line react-hooks/exhaustive-deps -- the org's own load is the effect above

    // Coaching notes (state §0.82) — the server returns only what this caller may see.
    const { reloadCoachingNotes, coachingNotes, coachingNotesError, addCoachingNote, markCoachingNoteRead, deleteCoachingNote } = useCoachingNotes({ waitForToken, orgId: activeOrgId });







    // On mount: if landing back from OAuth callback, reset so events load when user goes to Home.
    const calendarFetchAttempted = useRef(false);
    useEffect(() => {
        const params = new URLSearchParams(window.location.search);
        if (params.get('calconnect') === 'success') {
            calendarFetchAttempted.current = false;
        }
    }, []);

    // Auto-fetch calendar events when the home tab is active — once per org and
    // session, and never before an org is active (§0.125).
    const calendarOrgRef = useRef(null);
    useEffect(() => {
        if (!activeOrgId) return;
        const switched = calendarOrgRef.current !== activeOrgId;
        if (switched) {   // a switch: the new org's calendar, not the last one's
            calendarOrgRef.current = activeOrgId;
            calendarFetchAttempted.current = false;
            setCalendarEvents([]);                       // the last org's meetings never show under the new org's name
        }
        // In the commit of a switch the loading flag is the last org's fetch's
        // (state §0.175): its answer is dropped, so it does not stand in for this
        // org's — the new org's calendar was not fetched until Home was left and
        // opened again.
        if (activeTab === 'home' && !calendarFetchAttempted.current && (switched || !calendarLoading)) {
            calendarFetchAttempted.current = true;
            fetchCalendarEvents();
        }
    }, [activeTab, activeOrgId]);

    // Security: determine user role
    // Role derived from Clerk user metadata (set via Clerk dashboard)
    // Roles: Admin | Manager | User | ReadOnly
    const isAdmin = userRole === 'Admin';
    const isManager = userRole === 'Manager';
    const isReadOnly = userRole === 'ReadOnly';

    // Landing back from a calendar OAuth Connect (state §0.97, item 30). The
    // callback sends `?calconnect=success|error&provider=&scope=&from=&reason=`
    // (allowlisted, readCalendarReturn drops anything else); the outcome goes
    // into calConnectResult for the surface that offered Connect, the URL is
    // cleaned so a refresh does not replay it, and the browser lands on that
    // surface: Connected apps or Company calendar for an Admin who started
    // there, the profile panel's Calendar tab otherwise. It waits for the
    // caller's role in this org (roleKnown — the profile's, §0.163): the surface
    // it opens is an Admin's.
    const calReturnHandled = useRef(false);
    // The profile panel's tab a message's link asks for (state §0.237): AppHeader selects it once the panel opens.
    const [profileTabAsk, setProfileTabAsk] = useState(null);
    useEffect(() => {
        if (!clerkUser || !roleKnown || calReturnHandled.current) return;
        const r = readCalendarReturn(window.location.search);
        if (!r) return;
        calReturnHandled.current = true;
        setCalConnectResult(r);
        window.history.replaceState(null, '', window.location.pathname);
        const on = calendarReturnSurface(r, userRole === 'Admin');
        if (on === 'profile') setShowProfilePanel(true);
        else {
            setSettingsOpenPanel(on);
            setActiveTab('settings');
        }
    }, [clerkUser, roleKnown]); // eslint-disable-line react-hooks/exhaustive-deps
    const canEdit = !isReadOnly;
    const canSeeAll = isAdmin || isManager;
    const canManageSettings = isAdmin;
    const canManageUsers = isAdmin;
    const canDeleteData = isAdmin || isManager;
    // Manager can see only reps assigned to them — their row's profile.managedReps
    // in THIS org (state §0.163; it was Clerk's user-level metadata, one list for
    // every org)
    const managedReps = new Set((roleKnown && myProfile.managedReps) || []);
    const isRepVisible = (repName) => {
        if (isAdmin) return true;
        if (isManager) return managedReps.size === 0 || managedReps.has(repName);
        // Rep path: the SERVER is the boundary since the 28 Aug GET-scoping
        // batch — every entity GET already returns a rep only their own rows
        // plus unassigned ones, keyed on ownerId. Re-filtering by display name
        // here could only HIDE rows the server granted (a stale name-string
        // after a rename, §18b22), so the client passes everything through.
        // The Manager branch above stays and is LOAD-BEARING: server-side
        // canSeeAll hands Managers the whole org on five of six entities, so
        // this managedReps narrowing is the only Manager scoping that exists
        // (§0.39). Do not delete it with the rep branch.
        return true;
    };

    // Filtered data based on role
    // ── Pipeline helpers ──────────────────────────────────────────────
    // The org's own, each with a name and a colour; the one picked, else its default (state §0.297; src/utils/pipelines.js).
    const allPipelines = pipelinesOf(settings.pipelines);
    const activePipeline = allPipelines.find(p => p.id === activePipelineId) || defaultPipelineOf(allPipelines);
    const inPipeline = pipelineReader(allPipelines);
    // A deal made or moved in a pipeline that is not the one picked leaves the Pipeline board: said (state §0.297; since
    // §0.328 Home, Reports and Quick log count every pipeline — the board alone follows the one picked). Since §0.387 (Jeff,
    // 21 Dec: "Add a Show button") a press notice, kept until its ✕ or until its pipeline is shown — the toast's 5 seconds went
    // unread, and it offered no way there; one at a time. A save of the deal back onto the pipeline shown takes its notice off.
    // Its callers answer in the org they asked in.
    const saidElsewhere = (deal) => {
        const to = allPipelines.find(p => p.id === inPipeline(deal));
        if (!to || to.id === activePipeline.id) {
            setPressNotices(list => elsewhereGoneOf(list, n => !!deal?.id && n.dealId === deal.id));
            return;
        }
        setPressNotices(list => withElsewhere(list, elsewhereNoticeOf(deal, to)));
    };
    // A notice stands while its pipeline is not the one shown: shown — by its Show, one the leave guard held and its Save or
    // Discard and continue took, a chip, the Filter's box — it goes (state §0.387, the review).
    React.useEffect(() => {
        setPressNotices(list => elsewhereGoneOf(list, n => n.show.pipelineId === activePipeline.id));
    }, [activePipeline.id, setPressNotices]);
    _onDealElsewhereRef.current = saidElsewhere;

    // Every pipeline's deals the caller may see — what Reports and Quick log count, and Home's pinned reports and deal
    // links (state §0.328; Jeff, 3 Dec: "Every pipeline"): a quota has no pipeline in it, and Sales Manager, the digest and
    // an emailed report count every one. Home's own figures read the member's deals by owner id from every loaded deal
    // (§0.350). The Viewing slice narrows none of it (state §0.354, Q5 A): it narrows the Pipeline board and the Tasks tab
    // alone, by owner id, where it is drawn and said (src/utils/viewingSlice.js). The Pipeline board alone follows the
    // pipeline picked under its Filter, and names it.
    const visibleAllPipelines = (opportunities || []).filter(opp => isRepVisible(opp.salesRep));
    const visibleOpportunities = visibleAllPipelines.filter(opp => inPipeline(opp) === activePipeline.id);
    const visibleAccounts = (accounts || [])
        .filter(acc => isRepVisible(acc.accountOwner))
        .filter(acc => !acc.parentAccountId);
    const visibleContacts = (contacts || []).filter(c => isRepVisible(c.assignedRep));
    // The tasks the caller may see — never through the Viewing slice, which the Tasks tab applies itself (state §0.354).
    const visibleTasks = (tasks || []).filter(t => isRepVisible(t.assignedTo));
    // The Tasks tab's two counts, the desktop header's and the phone's alike (state §0.405; Jeff, 15 Dec, Q44 A).
    const overdueCount = overdueTaskCount(visibleTasks, { today: todayLocal(), me: currentUserId, org: activeOrgId, slice: viewingRep });
    const myMentions = unreadMentions(opportunities, { me: currentUserId, name: currentUser, org: activeOrgId, read: mentionsRead });   // the bell's too

    const totalRevenue = visibleOpportunities.reduce((sum, opp) => sum + (parseFloat(opp.arr) || 0), 0);
    const activeOpps = visibleOpportunities.length;
    const avgRevenue = activeOpps > 0 ? totalRevenue / activeOpps : 0;
    
    // Calculate forecasted revenue by quarter
    // The company's fiscal quarter of a day, from quarters.js — the one reader of the
    // start (fiscalStartOf: January when none is set) and a plain date read as a local
    // day (state §0.203). This copy parsed '2026-10-01' as UTC — 30 Sep west of
    // Greenwich — and fell back to October where the Pipeline list fell back to January.
    const getQuarter = (dateString) => {
        const qk = quarterOf(dateString, fiscalStartOf(settings.fiscalYearStart));
        return qk ? `Q${qk.q}` : '';
    };

    const getQuarterLabel = (quarter, dateString) => {
        const qk = quarterOf(dateString, fiscalStartOf(settings.fiscalYearStart));
        return qk ? `FY${qk.fiscalYear} ${quarter}` : '';
    };





    // KPI color helper - returns CSS class and tolerance color based on value.
    // For quota-relative KPIs, pass annualQuota so percent thresholds resolve correctly.
    const getKpiColor = (kpiId, value, annualQuota = 0) => {
        const kpiDefs = settings.kpiConfig || [];
        const kpi = kpiDefs.find(k => k.id === kpiId);
        if (!kpi) return { className: 'primary', toleranceColor: null };
        const className = kpi.color || 'primary';
        if (kpi.tolerances && kpi.tolerances.length > 0) {
            const sorted = [...kpi.tolerances].sort((a, b) => b.min - a.min);
            for (const t of sorted) {
                // When thresholdType is percent_of_quota, t.min is a % (e.g. 150 = 150% of quota)
                const effectiveMin = kpi.thresholdType === 'percent_of_quota'
                    ? (annualQuota * (t.min / 100))
                    : t.min;
                if (value >= effectiveMin) return { className, toleranceColor: t.color, toleranceLabel: t.label };
            }
            return { className, toleranceColor: sorted[sorted.length - 1].color };
        }
        return { className, toleranceColor: null };
    };

    const handleAddNew = () => {
        setEditingOpp(null);
        setShowModal(true);
    };

    const {
        userModalError, setUserModalError, userModalErrorField, userModalErrorUnknown,
        userModalSaving, setUserModalSaving,
        handleSaveUser,
    } = useUserHandlers({ setSettings, showConfirm: (...a) => _showConfirmRef.current?.(...a), showModal, setLastCreatedRepId, setShowUserModal });

    const {
        quotes, setQuotes,
        products, setProducts,
        loadQuotes, loadProducts,
        quoteModalError, setQuoteModalError,
        quoteModalSaving, setQuoteModalSaving,
        handleSaveQuote,
        handleSaveProduct,
        quotesDeepLinkOppId, setQuotesDeepLinkOppId,
    } = useQuotes(_deps);

    // What this browser kept of the member's alerts (state §0.405; Q46 A): taken as their profile lands, kept as it changes. A
    // reminder still open or waiting its turn is kept as a snooze run out — a reload shows it again.
    const takeKeptAlerts = (org, me) => {
        setMentionsRead(keptMentionsRead(me));
        const kept = keptPopups(clerkUser?.id, org);
        if (!kept) return;
        setDismissedDueTodayAlerts(kept.dismissed || []); setSnoozedDueAlerts(kept.snoozed || {});
        setDismissedReminders(kept.fired || []); setSnoozedReminders(kept.back || {});
    };
    React.useEffect(() => {
        if (!roleKnown) return;
        const waiting = [taskReminderPopup, ...taskReminderQueue].filter(Boolean).map(t => [reminderKey(t), 0]);
        keepPopups(clerkUser?.id, activeOrgId, { dismissed: dismissedDueTodayAlerts, snoozed: snoozedDueAlerts, fired: dismissedReminders,
            back: { ...snoozedReminders, ...Object.fromEntries(waiting) } });
    }, [roleKnown, clerkUser?.id, activeOrgId, dismissedDueTodayAlerts, snoozedDueAlerts, dismissedReminders, snoozedReminders, taskReminderPopup, taskReminderQueue]);
    // A deal opened reads its notes, and with them its mentions (src/utils/mentions.js).
    React.useEffect(() => {
        const at = showModal ? lastNoteAt(editingOpp) : '';
        if (!currentUserId || at <= (mentionsRead[editingOpp?.id] || '')) return;
        const read = { ...mentionsRead, [editingOpp.id]: at };
        setMentionsRead(read); keepMentionsRead(currentUserId, read);
    }, [showModal, editingOpp, currentUserId, mentionsRead, setMentionsRead]);

    // Load the current user's own profile (notification prefs, etc.) — and with it the
    // caller's role in THIS org (state §0.163). An answer for an org the user has
    // since switched away from is dropped, not shown as this org's (§18b55) — asked as a list's
    // load asks it (stillOrg), so one that lands while there is no org fills nothing either (state §0.296).
    const loadMyProfile = (meOrgId, again = false) => {
        // Each load is its own (state §0.292): one the user's next load overtook says and sets nothing. It is tracked as the
        // lists' are (state §0.296): until it is read this session has Clerk's name and no id, no records of its own and a Sales Rep's
        // role, so no tab, nothing in the header or the nav, and none of the windows that wait, is drawn from it.
        const meLoad = ++meLoadRef.current;
        const meStill = () => meLoadRef.current === meLoad && stillOrg(meOrgId);
        const say = (ev) => reportLoad({ org: meOrgId, name: 'profile', ...ev });
        say({ type: 'begin' });
        const ended = sayIfSlow(meStill, say);
        return readMyProfile(() => dbFetch('/.netlify/functions/users?me=true'), meStill)
            .then(data => {
                if (!stillOrg(meOrgId)) return;
                // Their row here was linked, made or saved just now (state §0.295; users.mjs says so): what was asked beside it may
                // have been answered for no member of this org — short, or empty, or a rep's — and read as read. All of it is read again, whichever load this was: the
                // later load's lists may have been asked before the link too.
                // So is it on Try again (state §0.400): the lists beside the load that failed may have been answered for no member too, and the
                // row it made is older than the server's two minutes by now.
                if (data?.joined || (again && data?.user)) readAllAgain(meOrgId);
                if (meLoadRef.current !== meLoad) return;
                // Deactivated in this org (§0.164): every request here is refused.
                setAccessRevokedOrg(data?.deactivated ? meOrgId : null);
                setNoAccessWords(data?.words ? { org: meOrgId, words: data.words } : null);
                if (data?.user) {
                    setMyProfile(data.user);
                    setMyProfileOrgId(meOrgId);
                    takeKeptAlerts(meOrgId, data.user.id);   // with the profile, so no checker runs between the two
                }
                say({ type: 'ok' });
            })
            // Not read, twice (state §0.292): said by the banner, with Try again, and by what waits for it.
            .catch(err => {
                console.error('Failed to load your profile:', err);
                if (meStill()) say({ type: 'failed', words: failureWords(err), auth: !!err?.auth });
            })
            .finally(ended);
    };
    // Try again (state §0.294): the loads named, each read again by its own loader — never the whole of loadData.
    // (The settings here are the settings alone: loadSettings, with the org, brings the team too.)
    const retryLoads = (names) => {
        const loaders = {
            opportunities: loadOpportunities, accounts: loadAccounts, contacts: loadContacts, tasks: loadTasks, activities: loadActivities,
            leads: loadLeads, documents: documentsHook.loadDocuments, quotes: loadQuotes, products: () => loadProducts(),
            users: () => loadRoster(), spiffClaims: loadSpiffClaims,
            settings: () => readSettings(organization?.id || null), profile: () => loadMyProfile(organization?.id || null, true),
        };
        for (const n of names) loaders[n]?.();
    };
    // Everything the app read with the org (state §0.295): the lists, the settings (the team with them) and the notes.
    const readAllAgain = (orgId) => {
        retryLoads(Object.keys(LIST_NAMES).filter(n => n !== 'users'));
        loadSettings(clerkUser, false, orgId);
        reloadCoachingNotes();
    };
    // A stage the server refused: the org's stages were changed since this tab read them — they and the deals are read again
    // (state §0.375). The board keeps each column and each deal's old stage name until then.
    _onStaleStagesRef.current = () => retryLoads(['settings', 'opportunities']);
    const loadBanner = loadsBanner(loads);
    // A tab, once the lists it draws from were read.
    const gate = { loads, onRetry: retryLoads };
    const listsOf = (tab) => tabLists(tab, { technician: isTechnician(userRole) });
    const recordsRead = areRead(loads, RECORD_LISTS);   // meeting prep and the quick log wait with the record windows

    // A message's link into the app (state §0.237; src/utils/appLinks.js — Jeff's Q1-Q4): a deal opens its window,
    // a task its rail, a quote its deal's configurator in Quotes (§0.158), a task digest the Tasks tab, the
    // pipeline summary the Pipeline tab, a "Manage notification preferences" the profile panel's Notifications tab.
    // Read once on mount; opened signed out, it outlives the sign-in screen's reload of "/" in the tab's
    // sessionStorage (takeAppLink), and it leaves the URL once used, so a refresh does not reopen it. It waits for
    // the profile in an org (roleKnown). A link naming another of the member's orgs switches to it first (Q2); one
    // naming an org they're not in, or a record their list does not hold — another rep's, a deleted one — says so
    // (Q3): the server's own list decides, never a guess. Before §0.237 only ?quote= was read: "View Deal →",
    // "View All Tasks →", "View Full Pipeline →" and every preferences link opened Home.
    const appLinkRef = useRef(undefined);
    if (appLinkRef.current === undefined) appLinkRef.current = takeAppLink(window.location.search);
    const appLinkSwitchRef = useRef(null);   // the org this link switched to — once
    const appLinkWaitRef = useRef(null);     // the org a quote's link waits in for its switches
    const doneWithAppLink = () => {
        appLinkRef.current = null;
        dropAppLink();
        window.history.replaceState(null, '', withoutAppLink(window.location.href));
    };
    // A record a link names, from the server's own list for this member — or null when the list does not hold it. A
    // list that did not answer is no refusal (state §0.240): it throws, and the reader says the link couldn't be opened.
    const linkedRecord = async (fn, key, id) => {
        const res = await dbFetch(`/.netlify/functions/${fn}`);
        if (!res.ok) throw new Error('the list did not answer');
        const body = await res.json().catch(() => { throw new Error('the list did not read'); });
        const list = Array.isArray(body) ? body : (body?.[key] || []);
        return list.find(r => r && r.id === id) || null;
    };
    useEffect(() => {
        const link = appLinkRef.current;
        if (!link || !clerkUser || !organization?.id || !roleKnown) return;
        // The member left the org the link was waiting in: it never brings them back.
        if (appLinkWaitRef.current && appLinkWaitRef.current !== organization.id) { doneWithAppLink(); return; }
        if (link.org && link.org !== organization.id) {
            if (appLinkSwitchRef.current === link.org) return;   // switching: this runs again in that org
            const member = (userMemberships?.data || []).some(m => m.organization?.id === link.org);
            if (!orgListLoaded) return;
            // A refusal is said as an error — ⚠, kept until closed — never a ✓ gone in five seconds (state §0.240, finding 2).
            if (!member) { doneWithAppLink(); setUndoToast({ error: APP_LINK_WORDS.org }); return; }
            appLinkSwitchRef.current = link.org;
            setActive({ organization: link.org });
            return;
        }
        if (link.kind === 'quote' && !orgRead) { appLinkWaitRef.current = organization.id; return; }   // the org's switches decide whether Quotes opens
        doneWithAppLink();
        if (link.kind === 'quote' && tabClosedRef.current('quotes')) { setUndoToast({ error: tabClosedRef.current('quotes') }); return; }
        if (link.kind === 'tasks') { setActiveTab('tasks'); return; }
        if (link.kind === 'pipeline') { setActiveTab('pipeline'); return; }
        if (link.kind === 'notifications') { setProfileTabAsk('notifications'); setShowProfilePanel(true); return; }
        // An export's email (state §0.342) and a failed backup's (§0.434): their page in Settings → Data, an Admin's — anyone else is told so, nothing opened.
        if (link.kind === 'exports' || link.kind === 'backups') {
            if (userRole !== 'Admin') { setUndoToast({ error: APP_LINK_WORDS[link.kind] }); return; }
            setSettingsOpenPanel(link.kind === 'backups' ? 'backup' : 'export'); setActiveTab('settings'); return;
        }
        const askedOrg = requestOrg();   // an answer for an org switched away from opens nothing (state §0.175)
        (async () => {
            if (link.kind === 'deal') {
                const deal = await linkedRecord('opportunities', 'opportunities', link.id);
                if (!stillOrg(askedOrg)) return;
                if (!deal) { setUndoToast({ error: APP_LINK_WORDS.deal }); return; }
                setActiveTab('pipeline');
                setEditingOpp(_opportunitiesRef.current.find(o => o.id === deal.id) || deal);
                setShowModal(true);
            } else if (link.kind === 'task') {
                const task = await linkedRecord('tasks', 'tasks', link.id);
                if (!stillOrg(askedOrg)) return;
                if (!task) { setUndoToast({ error: APP_LINK_WORDS.task }); return; }
                setTasks(prev => (prev.some(t => t.id === task.id) ? prev : [...prev, task]));   // the rail finds it before the list's own load lands
                setTaskRailId(task.id);
                setTaskRailMode('view');
            } else if (link.kind === 'quote') {
                const q = await linkedRecord('quotes', 'quotes', link.id);
                if (!stillOrg(askedOrg)) return;
                if (!q) { setUndoToast({ error: APP_LINK_WORDS.quote }); return; }
                setQuotesDeepLinkOppId(q.opportunityId);
                setActiveTab('quotes');
            }
        })().catch(() => { if (stillOrg(askedOrg)) { keepAppLink(link); setUndoToast({ error: APP_LINK_WORDS.unread }); } });
    }, [clerkUser, organization?.id, roleKnown, orgListLoaded, orgRead]);   // eslint-disable-line react-hooks/exhaustive-deps


    const toggleAccountExpanded = (accountId) => {
        setExpandedAccounts({
            ...expandedAccounts,
            [accountId]: !expandedAccounts[accountId]
        });
    };

    const handleAddTask = () => {
        setTaskRailId('new');
        setTaskRailMode('new');
    };

    const handleEditTask = (task) => {
        setTaskRailId(task.id);
        setTaskRailMode('view');
    };

    // handleDeleteTask managed by useTasks hook


    // handleSaveTask managed by useTasks hook

    // handleCompleteTask managed by useTasks hook

    const handleAddContact = () => {
        setContactRailId('new');
        setContactRailMode('new');
    };

    const handleEditContact = (contact) => {
        setContactRailId(contact.id);
        setContactRailMode('view');
    };

    // handleDeleteContacts — every contact delete — managed by useContacts (state §0.178)


    // handleSaveContact managed by useContacts hook

    const handleEdit = (opp) => {
        setEditingOpp(opp);
        setShowModal(true);
    };

    // handleDeleteDeals — every deal delete — managed by useOpportunities (state §0.178)


        // handleSave managed by useOpportunities hook

    // completeLostSave managed by useOpportunities hook

    const handleAddAccount = () => {
        setAccountRailId('new');
        setAccountRailMode('new');
    };

    // getSubAccounts managed by useAccounts hook

    const handleEditAccount = (account, isSubAccount = false) => {
        setAccountRailId(account.id);
        setAccountRailMode('view');
    };

    // handleDeleteAccounts — every account delete — managed by useAccounts (state §0.178)


    // handleSaveAccount managed by useAccounts hook

    const stageColorPalette = [
        { bg: '#dbeafe', text: '#1e40af' },   // blue
        { bg: '#e9d5ff', text: '#7c3aed' },   // purple
        { bg: '#d1fae5', text: '#059669' },   // green
        { bg: '#fed7aa', text: '#c2410c' },   // orange
        { bg: '#fecaca', text: '#dc2626' },   // red
        { bg: '#fef3c7', text: '#d97706' },   // amber
        { bg: '#cffafe', text: '#0e7490' },   // cyan
        { bg: '#fce7f3', text: '#be185d' },   // pink
    ];
    const closedWonColor = { bg: '#d1fae5', text: '#047857' };
    const closedLostColor = { bg: '#fee2e2', text: '#b91c1c' };

    const getStageColor = (stage) => {
        if (stage === 'Closed Won') return closedWonColor;
        if (stage === 'Closed Lost') return closedLostColor;
        const openStages = stages.filter(s => s !== 'Closed Won' && s !== 'Closed Lost');
        const idx = openStages.indexOf(stage);
        if (idx >= 0) return stageColorPalette[idx % stageColorPalette.length];
        return stageColorPalette[0];
    };

    // ── CSV Export utility ──────────────────────────────────────────────
    // `exportKey` names the export (Accounts, Contacts, Pipeline, the forecast ledger) — the audit row's kind too.
    const exportToCSV = async (filename, headers, rows, exportKey) => {
        if (exportingCSV) return;   // a press while one is out sends nothing
        const askedOrg = requestOrg();
        setExportingCSV(exportKey);
        try {
            // Recorded in the audit log first (state §0.337; Jeff, 7 Dec: "Log every export"): no record, no file — said
            // in a press notice, the tabs' Export having no error place of its own. After an org switch the old org's
            // list is never saved, nor its words said (§0.175).
            const unrecorded = await recordExport({ kind: exportKey, format: 'CSV', rows: rows.length });
            if (!stillOrg(askedOrg)) return;
            if (unrecorded) { setPressNotices(list => [...list, pressNoticeOf(filename, unrecorded)]); return; }
            // Every cell by the one rule (state §0.332: a formula's start guarded, quoted as a spreadsheet reads it), the
            // file marked UTF-8 for Excel (§0.337).
            const blob = new Blob([csvFile(headers, rows)], { type: 'text/csv;charset=utf-8;' });
            const url  = URL.createObjectURL(blob);
            const a    = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            URL.revokeObjectURL(url);
        } finally {
            setTimeout(() => setExportingCSV(null), 1000);
        }
    };

    // An account's standing — its deals, logs and sub-accounts — is accountRecords.js's (state §0.339): the rollup
    // that stood here matched deals and contacts by name, and nothing read it but the Contacts tab's card.
    // Activity Management Handlers
    const handleAddActivity = (opportunityId = null, contactId = null) => {
        setEditingActivity(null);
        setActivityInitialContext({ opportunityId, contactId });
        setShowActivityModal(true);
    };

    const handleEditActivity = (activity) => {
        setEditingActivity(activity);
        setShowActivityModal(true);
    };

    // handleDeleteActivity managed by useActivities hook


    // handleSaveActivity managed by useActivities hook

    // ── Calendar strip auto-fetch (hoisted so useEffect can call it) ──────────
    // Only the latest calendar read's answer is kept (state §0.249, review fixes, round 3) — the list hooks' loadGen: an
    // older answer is dropped, and its finally never clears the flag of a newer read. A landed Disconnect moves it on
    // (dropCalendarReads), so a read sent before the DELETE never writes the deleted connection or its events back.
    const calendarReadGen = useRef(0);
    const dropCalendarReads = () => { calendarReadGen.current += 1; };
    const fetchCalendarEvents = async () => {
        // The calendar of the org on screen when it was asked for (state §0.173):
        // an answer for an org switched away from is dropped.
        const askedOrg = requestOrg();
        const gen = ++calendarReadGen.current;
        setCalendarLoading(true);
        setCalendarError(null);
        setCalendarPartial(null);
        try {
            await waitForToken();
            const now = new Date();
            const weekStart = new Date(now);
            weekStart.setHours(0, 0, 0, 0);
            const weekEnd = new Date(weekStart);
            weekEnd.setDate(weekStart.getDate() + 7);
            const res = await dbFetch('/.netlify/functions/calendar-events?timeMin=' + weekStart.toISOString() + '&timeMax=' + weekEnd.toISOString());
            // The house words (state §0.249, docs/design/refusal-sweep Part 12): the server's with their ref, else "The
            // server returned N."; a thrown failure in plain words — never "Failed to fetch" or "Unexpected token '<'".
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            if (!stillOrg(askedOrg)) return;
            if (gen !== calendarReadGen.current) return;   // a later read, or a landed Disconnect, overtook it
            if (data.connected === false) {
                setCalendarConnected(false);
                setCalendarEvents([]);
            } else {
                // A calendar that could not be read is said (state §0.421) — beside the others' events; with none read, as a
                // read that failed, the events last read kept.
                const unread = failedCalendarsSaid(data.failed);
                if (unread && !data.read) setCalendarError(unread);
                else { setCalendarEvents(data.events || []); setCalendarPartial(unread); }
                setCalendarConnected(true);
            }
            // A read landed in this org: from here "not connected" is the server's word, never a calendar unread.
            setCalendarRead(true);
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            if (gen !== calendarReadGen.current) return;
            // A read that failed says so and leaves calendarConnected as last read (state §0.249, review fixes): never
            // "not connected" — Home, Tasks and the profile panel draw the failure, never Connect, while it stands.
            setCalendarError(`The calendar could not be read — ${failureWords(err)}`);
        } finally {
            if (gen === calendarReadGen.current) {   // a newer read keeps its own flag
                if (stillOrg(askedOrg)) setCalendarLoading(false);   // the new org's fetch keeps its own
            }
        }
    };

    // Log from Calendar handlers
    // The calendar of the org on screen when it was asked for (state §0.175).
    // Nothing in the app opens Log from calendar today — no caller, no modal — so
    // the check is for the day it returns: its answer would set the new org's
    // screen, and a meeting logged from it would be filed in the new org.
    const fetchLogFromCalEvents = async () => {
        const askedOrg = requestOrg();
        setLogFromCalLoading(true);
        setLogFromCalError(null);
        try {
            const res = await dbFetch('/.netlify/functions/calendar-events?timeMin=' + logFromCalDateFrom + 'T00:00:00Z&timeMax=' + logFromCalDateTo + 'T23:59:59Z');
            if (!stillOrg(askedOrg)) return;
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            if (!stillOrg(askedOrg)) return;
            setLogFromCalEvents(data.events || []);
            setLogFromCalOpen(true);
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            setLogFromCalError(`The calendar could not be read — ${failureWords(err)}`);
        } finally {
            if (stillOrg(askedOrg)) setLogFromCalLoading(false);
        }
    };

    const handleLogFromCalendar = async (ev, opportunityId) => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        const eventDate = ev.start?.date || (ev.start?.dateTime ? ev.start.dateTime.split('T')[0] : [new Date().getFullYear(), String(new Date().getMonth()+1).padStart(2,'0'), String(new Date().getDate()).padStart(2,'0')].join('-'));
        const activityData = {
            type: 'Meeting',
            date: eventDate,
            notes: [ev.summary || '', ev.description || ''].filter(Boolean).join('\n'),
            opportunityId: opportunityId || '',
        };
        await handleSaveActivity(activityData, { editingActivity, currentUser, opportunities, setShowActivityModal, setFollowUpPrompt });
        if (!stillOrg(askedOrg)) return;
        setLoggedCalendarIds(prev => new Set([...prev, ev.id]));
        setLogFromCalOppMap(prev => ({ ...prev, [ev.id]: opportunityId || '' }));
        setLogFromCalLinkingId(null);
    };

    // A deal's score, its chance of winning (AI scoring batch 2A; docs/design/deal-score — Jeff, 17 Nov): the server's,
    // kept on the deal (opp.dealScore, netlify/functions/_dealScore.mjs), so every member reads one number — the health
    // score was worked out here from this screen's own activities, which a rep's list holds only in part (OPEN_ITEMS
    // §4.2). Its rules are src/utils/dealScore.js healthRules. Shown only while the org's "Deal scoring" switch is on
    // (Q6: the switch made to work — the screens asked an isFeatureEnabled nothing provided, so it answered on).
    const isFeatureEnabled = (flagId) => featureOn(settings?.featureFlags, flagId);
    const dealScoreOf = (opportunity) => (isFeatureEnabled('deal-scoring') ? dealScoreView(opportunity) : null);

    // Win Probability Helper (used by analytics)
    const getWinProbability = (stage) => {
        const fStage = (settings.funnelStages || []).find(s => s.name === stage);
        if (fStage) return fStage.weight / 100;
        return 0.3;
    };

    // Notification Generation
    useEffect(() => {
        const generateNotifications = () => {
            // The lists on screen are this org's (state §0.200): after a sign-out or a switch to
            // no org the last org's lists stay loaded, and a bell made from them showed in the next
            // org's header. activeOrgId is this render's and stays OUT of the deps — see the
            // reminder checker below; each entry asks its row's org.
            if (!listsOnScreen(activeOrgId)) { setNotifications(prev => (prev.length ? [] : prev)); return; }
            const newNotifications = [];
            const now = new Date();
            
            newNotifications.push(...mentionEntries(myMentions));   // first: an Admin's deals can be a long list

            // Whose deals alert whom (Q45 A; taskAlerts.js bellDealsOf).
            bellDealsOf(visibleAllPipelines, { role: userRole, me: currentUserId, org: activeOrgId }).forEach(opp => {
                // Stale deal alerts
                const oppActivities = activities.filter(a => a.opportunityId === opp.id);
                if (oppActivities.length > 0) {
                    // The last with a day: one with none made it no day at all, and the alert was never said (state §0.427).
                    const daysSinceActivity = daysSince(oppActivities.map(a => a.date).sort(latestFirst)[0], now);

                    if (daysSinceActivity > 14 && opp.stage !== 'Closed Won' && opp.stage !== 'Closed Lost') {
                        newNotifications.push({
                            id: `stale-${opp.id}`,
                            type: 'warning',
                            message: `${opp.account} - ${daysSinceActivity} days since last activity`,
                            opportunityId: opp.id,
                            date: now.toISOString()
                        });
                    }
                }
                
                // Close date reminders
                if (opp.forecastedCloseDate && opp.stage !== 'Closed Won' && opp.stage !== 'Closed Lost') {
                    const daysToClose = calendarDays(now, opp.forecastedCloseDate);

                    // Unreadable is null, which `>= 0` would take: it read NaN, matching neither.
                    if (daysToClose != null && daysToClose >= 0 && daysToClose <= 7) {
                        newNotifications.push({
                            id: `closing-${opp.id}`,
                            type: 'info',
                            // The close day itself reads "today", never "in 0 days" (state §0.240).
                            message: `${opp.account} closing ${inDaysWords(daysToClose)}`,
                            opportunityId: opp.id,
                            date: now.toISOString()
                        });
                    } else if (daysToClose < 0) {
                        newNotifications.push({
                            id: `overdue-${opp.id}`,
                            type: 'danger',
                            message: `${opp.account} is ${Math.abs(daysToClose)} days overdue`,
                            opportunityId: opp.id,
                            date: now.toISOString()
                        });
                    }
                }
            });
            
            // Tasks: the member's own and the ones nobody owns, due today or overdue (state §0.200 —
            // every member's showed, from noon the day before to noon on the due day, never overdue).
            newNotifications.push(...taskBellEntries(tasks, { now, me: currentUserId, org: activeOrgId }));
            
            // Coaching notes addressed to me that I have not read (state §0.82).
            for (const n of unreadFor(coachingNotes.filter(n => n.orgId === activeOrgId), currentUserId, myProfile?.teamId || null)) {
                newNotifications.push({
                    id: `coach-${n.id}`,
                    type: 'info',
                    message: `Coaching note from ${n.authorName || 'your manager'}`,
                    date: n.createdAt || now.toISOString()
                });
            }

            setNotifications(newNotifications);
        };
        
        generateNotifications();
        const interval = setInterval(generateNotifications, 60000); // Check every minute
        
        return () => clearInterval(interval);
    }, [opportunities, activities, tasks, coachingNotes, currentUserId, myProfile, mentionsRead]);

    // Task reminder popup checker. A reminder interrupts only the member it is for — their own task
    // or one nobody owns, the profile known — and only from the active org's list (state §0.200).
    // Several due in one minute each show in turn, a new one never over the one open, and a snoozed
    // one comes back through here, re-read in the list as it is then (taskAlerts.js reminderStep).
    useEffect(() => {
        const checkReminders = () => {
            // The lists on screen are this org's: never the last org's left loaded after a sign-out
            // or a switch to no org, nor an old tick's after a switch. activeOrgId is this render's
            // and stays OUT of the deps, so a switch alone never runs a checker in its own commit,
            // whose render still holds the last org's lists; a dep that changes with the switch can,
            // and then each row is asked its org (taskAlerts.js alertsMe).
            if (!listsOnScreen(activeOrgId)) return;
            const step = reminderStep({ tasks, now: new Date(), me: currentUserId, org: activeOrgId,
                fired: dismissedReminders, snoozed: snoozedReminders, open: taskReminderPopup, queue: taskReminderQueue });
            if (step.fired.length) setDismissedReminders(prev => [...prev, ...step.fired.filter(id => !prev.includes(id))]);
            if (step.ended.length) setSnoozedReminders(prev => { const left = { ...prev }; for (const id of step.ended) delete left[id]; return left; });
            if (step.queue !== taskReminderQueue) setTaskReminderQueue(step.queue);
            if (step.show) setTaskReminderPopup(step.show);
            if (step.chime) {
                // Play audio chime
                try {
                    const ctx = new (window.AudioContext || window.webkitAudioContext)();
                    const playTone = (freq, start, dur) => {
                        const osc = ctx.createOscillator();
                        const gain = ctx.createGain();
                        osc.connect(gain);
                        gain.connect(ctx.destination);
                        osc.type = 'sine';
                        osc.frequency.value = freq;
                        gain.gain.setValueAtTime(0.3, ctx.currentTime + start);
                        gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + dur);
                        osc.start(ctx.currentTime + start);
                        osc.stop(ctx.currentTime + start + dur);
                    };
                    playTone(523, 0, 0.2);
                    playTone(659, 0.2, 0.2);
                    playTone(784, 0.4, 0.3);
                    playTone(784, 0.8, 0.2);
                    playTone(659, 1.0, 0.2);
                    playTone(784, 1.2, 0.4);
                } catch(e) {}
            }
        };
        
        checkReminders();
        const interval = setInterval(checkReminders, 30000); // Check every 30 seconds
        return () => clearInterval(interval);
    }, [tasks, dismissedReminders, snoozedReminders, taskReminderPopup, taskReminderQueue, currentUserId]);

    // Task due/overdue popup checker. Alerts for the member's own open tasks and the ones nobody
    // owns, due today or overdue, from the active org's list only (state §0.200 — every member's
    // popped up for an Admin, Manager or Dispatcher). Tasks are NOT marked dismissed when the popup
    // shows — dismissal/snooze is recorded in ModalLayer when the user acts, and ModalLayer shows the
    // next queued one that still stands. If anything wipes the popup before the user responds, the
    // next tick shows the queue's next, or re-fires it (taskAlerts.js dueStep).
    useEffect(() => {
        const checkDueToday = () => {
            if (!listsOnScreen(activeOrgId)) return;   // this org's lists only — as the reminder checker
            const step = dueStep({ tasks, today: todayLocal(), nowMs: Date.now(), me: currentUserId, org: activeOrgId,
                dismissed: dismissedDueTodayAlerts, snoozed: snoozedDueAlerts, open: taskDuePopup, queue: taskDueQueue });
            if (step.queue !== taskDueQueue) setTaskDueQueue(step.queue);
            if (step.show) setTaskDuePopup(step.show);
            if (!step.chime) return;
            // Play a distinct alert sound (two-tone urgent chime)
            try {
                const ctx = new (window.AudioContext || window.webkitAudioContext)();
                const playTone = (freq, start, dur, vol) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.connect(gain); gain.connect(ctx.destination);
                    osc.type = 'sine'; osc.frequency.value = freq;
                    gain.gain.setValueAtTime(vol || 0.3, ctx.currentTime + start);
                    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + start + dur);
                    osc.start(ctx.currentTime + start);
                    osc.stop(ctx.currentTime + start + dur);
                };
                playTone(440, 0,   0.15, 0.35);
                playTone(440, 0.2, 0.15, 0.35);
                playTone(550, 0.45, 0.25, 0.4);
                playTone(660, 0.75, 0.35, 0.45);
            } catch(e) {}
        };
        checkDueToday();
        const interval = setInterval(checkDueToday, 60000);
        return () => clearInterval(interval);
    }, [tasks, dismissedDueTodayAlerts, snoozedDueAlerts, taskDuePopup, taskDueQueue, currentUserId]);

    // A crash in a rail or a modal closes every layer and keeps what the reminders
    // remember (state §0.185): the org switch's reset, which the boundary ran, put
    // back the reminders dismissed and snoozed, and the checker above brought every
    // one back with its chime. The due-task reminder open at the crash counts as
    // seen — it may be what crashed, and the checker would open it again.
    const closeLayersAfterCrash = () => {
        if (taskDuePopup) setDismissedDueTodayAlerts(prev => prev.includes(dueKey(taskDuePopup)) ? prev : [...prev, dueKey(taskDuePopup)]);
        modalState.closeLayers();
    };

    const handleLogout = () => signOut();

    // The tab asked for, brought to the one drawn (tabRule.js): a tab this org does not give the member, or a Dispatcher's
    // first landing — once; after it Home is theirs to choose. Decided on this org's role and settings only.
    useEffect(() => {
        if (!orgRead) return;
        // Only over the tab this render was asked for: a link's own move in the same commit stands.
        if (activeTab !== askedTab) setActiveTab(now => (now === askedTab ? activeTab : now));
        if (landsOnDispatch(userRole, settings)) setDispatchLanded(true);
    }, [orgRead, askedTab, activeTab, userRole, settings]);   // eslint-disable-line react-hooks/exhaustive-deps

    // Redirect any user who had 'opportunities' stored in localStorage to 'pipeline'
    useEffect(() => {
        if (activeTab === 'opportunities') {
            setActiveTab('pipeline');
        }
    }, []);

    // Deep link: navigate to Quotes tab pre-filtered to a specific opportunity
    // (state lives in useQuotes, exposed via AppContext)

    // ── Settings nav guard — must be before ALL early returns ──────────────
    // Whether the page holds an unsaved edit: asked from the ref, at the press — a press before App drew again after the
    // edit read the last render's, and left unasked. The state only draws App again (the guard's canSave is read then).
    const settingsDirtyRef = React.useRef(false);
    const [, drawDirty] = React.useState(false);
    const setSettingsDirty = React.useCallback((dirty) => { settingsDirtyRef.current = !!dirty; drawDirty(!!dirty); }, []);
    const [pendingNavTab, setPendingNavTab] = React.useState(null);
    const [showNavGuard, setShowNavGuard]   = React.useState(false);
    const [navGuardSaving, setNavGuardSaving] = React.useState(false);
    const [navGuardFailed, setNavGuardFailed] = React.useState(false);
    const settingsSaveRef = React.useRef(null);
    // Text typed on the page and not added (state §0.411, guide §18b225; useTyped.js writes it): a ref, asked at the press as
    // the one above, whose every change draws App again — an open guard's words follow it.
    const [, drawTyped] = React.useState(false);
    const settingsTypedRef = React.useMemo(() => {
        let typed = false;
        return Object.defineProperty({}, 'current', { get: () => typed, set: (v) => { typed = v || false; drawTyped(typed); } });
    }, []);
    // How a save of the page's own ended behind an open guard (useGuardNote.js): cleared as a guard opens.
    const [guardNote, setGuardNote] = React.useState(null);
    // An org switch ends every unsaved Settings edit (state §0.162). The dirty
    // flag and the open panel's save live here, above the Settings view, and
    // outlived it: three panels hand over their save during render and never
    // take it back, so after the header's switcher changed the org the leave
    // guard's "Save changes and continue" could run the previous org's panel
    // save — its values — with the new org's token.
    useEffect(() => {
        setSettingsDirty(false);
        settingsSaveRef.current = null;
        // …and what was typed, with the dialog that asked about it: left open it read "Your changes were saved" (state §0.411).
        settingsTypedRef.current = false;
        setShowNavGuard(false);
        setNavGuardSaving(false);
        setPendingNavTab(null);
    }, [activeOrgId]);

    // ── Scroll lock — prevent background scroll when any modal/panel is open ──
    // Placed here so ALL state variables it depends on are already initialized.
    useEffect(() => {
        const anyOpen = !!(
            showModal || showActivityModal || showUserModal || showShortcuts || showProfilePanel ||
            showCsvImportModal || showLeadImportModal || showLeadModal ||
            showSpiffClaimModal ||
            confirmModal || coachingNoteModal || blockedDeleteModal || lostReasonModal || wonReasonAsk ||
            viewingActivity ||
            meetingPrepOpen || logFromCalOpen || showCalConfig ||
            quickLogOpen || showNavGuard
        );
        document.body.style.overflow = anyOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [
        showModal, showActivityModal, showUserModal, showShortcuts, showProfilePanel,
        showCsvImportModal, showLeadImportModal, showLeadModal,
        showSpiffClaimModal,
        confirmModal, coachingNoteModal, blockedDeleteModal, lostReasonModal, wonReasonAsk,
        viewingActivity,
        meetingPrepOpen, logFromCalOpen, showCalConfig,
        quickLogOpen, showNavGuard,
    ]);

    // Every way the user leaves a tab goes through here (state §0.170): the top
    // nav, the header's tabs, the keyboard shortcuts and in-app links — the
    // context's setActiveTab IS this. On a page with unsaved edits (a Settings
    // panel, the Sales Manager's incentives, a quote's lines — state §0.441, a Dispatch form — §0.445) it asks first. This guard and its
    // dialog were here before, but nothing called them: leaving Settings by the
    // nav dropped an unsaved edit without a word. Moves made on load (an org
    // switch, a deep link, a Dispatcher's landing) use the raw setter — nothing
    // is unsaved then. Returns whether the tab changed.
    // A move may carry the Viewing slice (§0.368, A1; viewingSlice.js pendingMoveOf / arrivalOf): Sales Manager's
    // "Pipeline" asks for the board with `{ viewing: <the rep's app id> }`, and the slice is set only as the move is taken — at
    // once, or by the guard's Save and continue / Discard and continue; Stay here drops both, and a move pressed in an org
    // since left does nothing. It set the slice before asking, so Stay here left the board's next visit sliced, unsaid.
    const arrive = React.useCallback((move) => {
        const arrival = arrivalOf(move, requestOrg());
        if (!arrival) return;
        if (arrival.setsSlice) setViewingRep(arrival.viewing);
        if (arrival.pipeline) setActivePipelineId(arrival.pipeline);   // a notice's Show (state §0.387), as the move is taken
        setAccountsDeepFilter(arrival.accounts || null);   // on every move taken: a group whose tab never drew is not kept for a later visit (state §0.414)
        setDispatchDeepJob(arrival.job || null);   // …nor a job (state §0.441)
        setActiveTab(arrival.tab);
    }, [setActiveTab, setViewingRep, setActivePipelineId, setAccountsDeepFilter, setDispatchDeepJob]);
    const navigateTo = React.useCallback((tab, opts) => {
        const closed = tabClosedRef.current(tab);
        if (closed) { setPressNotices(list => (list.some(n => n.words === closed) ? list : [...list, pressNoticeOf('Not opened', closed)])); return false; }
        const move = pendingMoveOf(tab, opts, requestOrg());
        if ((activeTab === 'settings' || activeTab === 'salesManager' || activeTab === 'quotes' || activeTab === 'dispatch') && leavesWork(settingsDirtyRef, settingsTypedRef) && tab !== activeTab) {
            setPendingNavTab(move);
            setNavGuardFailed(false);
            setGuardNote(null);
            setShowNavGuard(true);
            return false;
        }
        arrive(move);
        return true;
    }, [activeTab, arrive]);
    navigateToRef.current = navigateTo;
    sliceNowRef.current = { rep: viewingRep, tab: activeTab };

    // Which layers are open, by their names in the Escape order (state §0.186): a layer
    // that takes its own Escape passes it on while one above it is open (escapeBlocked),
    // and App's own Escape closes the one on top (openLayersRef — state §0.189). Here,
    // before the early returns, so the ref always holds this render's.
    // A record's window asked for before the lists it reads were read (state §0.294): ModalLayer's ListsWait stands in for it.
    const recordWait = waitsFor(loads, { showModal, showCsvImportModal, csvImportType, showActivityModal, taskRailId, contactRailId, accountRailId, showDocLinkPicker,
        mergeModal, contactMergeModal, viewingActivity, quickLogOpen, meetingPrepOpen, meetingPrepEvent, showLeadModal, showLeadImportModal, documentRailId, showUploadRail });
    const openLayers = {
        recordWait: recordWait.length > 0,
        coachingNote: !!coachingNoteModal, blockedDelete: !!blockedDeleteModal, confirm: !!confirmModal,
        followUp: !!followUpPrompt, leaveGuard: showNavGuard,
        linkPicker: showDocLinkPicker, uploadRail: showUploadRail, documentRail: !!documentRailId,
        activityDetail: !!viewingActivity, taskRail: !!taskRailId, activityRail: !!showActivityModal,
        accountRail: !!accountRailId, contactRail: !!contactRailId,
        spiffClaim: !!(showSpiffClaimModal && spiffClaimContext), duePopup: !!taskDuePopup, reminderPopup: !!taskReminderPopup,
        draggable: !!(showModal || showUserModal || lostReasonModal || wonReasonAsk || showCsvImportModal || showLeadImportModal),
        shortcuts: showShortcuts, quickLog: quickLogOpen, meetingPrep: !!(meetingPrepOpen && meetingPrepEvent),
        leadModal: showLeadModal, merge: !!(mergeModal || contactMergeModal),
        search: showSearchResults, profile: showProfilePanel, notifications: showNotifications,
        tabPopover: !!tabPlaces.tabPopover, tabLayer: !!tabPlaces.tabLayer, docPicker: !!tabPlaces.docPicker,
    };
    openLayersRef.current = openLayers;
    const escapeBlocked = (name) => layersAbove(name, openLayers);

    // "Save changes and continue": the page's own save (settingsSaveRef — the
    // open panel's, or the Sales Manager's), which throws when it does not save;
    // the page shows why, and the dialog stays. A save refused as stale has taken
    // the latest (`tookLatest` — state §0.226): the dialog says so (J-B11), and
    // 'stale-partial' when an earlier part of the same save landed (JB3-5).
    const navGuardSave = React.useCallback(async () => {
        const save = settingsSaveRef.current;
        if (!save) return;
        const askedOrg = requestOrg();   // ended after an org switch it changes nothing: the page, its edits and its dialog are the next org's (state §0.411)
        setNavGuardSaving(true);
        setNavGuardFailed(false);
        try {
            await save();
        } catch (e) {
            if (!stillOrg(askedOrg)) return;
            setNavGuardSaving(false);
            setNavGuardFailed(guardFailureOf(e));
            return;
        }
        if (!stillOrg(askedOrg)) return;
        setNavGuardSaving(false);
        setSettingsDirty(false);
        // Saved, with text typed and not added still there (state §0.411): the page stays, and the dialog says so.
        // The save slot is emptied here: the page empties it only after the dialog is drawn.
        if (settingsTypedRef.current) { settingsSaveRef.current = null; setNavGuardFailed('typed-left'); return; }
        setShowNavGuard(false);
        if (pendingNavTab) { arrive(pendingNavTab); setPendingNavTab(null); }
    }, [pendingNavTab, arrive]);

    const navGuardDiscard = React.useCallback(() => {
        setSettingsDirty(false);
        settingsTypedRef.current = false;
        setNavGuardFailed(false);
        setShowNavGuard(false);
        if (pendingNavTab) { arrive(pendingNavTab); setPendingNavTab(null); }
    }, [pendingNavTab, arrive]);

    const navGuardCancel = React.useCallback(() => {
        setShowNavGuard(false);
        setNavGuardFailed(false);
        setPendingNavTab(null);
    }, []);

    if (!clerkLoaded || !orgLoaded) {
        return (
            <div className="login-page">
                <div className="login-card" style={{ textAlign: 'center', padding: '3rem' }}>
                    <div style={{ color: T.inkMuted, fontSize: '0.875rem' }}>Loading…</div>
                </div>
            </div>
        );
    }

    if (!clerkUser) {
        return (
            <div className="login-page">
                {/* The home page a signed-out visitor (and Google's reviewer) sees: it names the
                    app, says what it does and links the privacy policy and terms (state §0.195;
                    Google's branding check, 10 Oct). Positioned so it sits above .login-page's
                    decorative ::before layer and its links take the click. */}
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', minHeight: '100vh', gap: '2rem', position: 'relative', zIndex: 1 }}>
                    <div style={{ textAlign: 'center', marginBottom: '1rem' }}>
                        <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" style={{ width: '56px', height: '56px', display: 'block', margin: '0 auto 0.75rem' }}>
                            <rect width="100" height="100" rx="20" fill={T.ink}/>
                            <path d="M25 65 L25 45 L35 45 L35 65Z M42 65 L42 35 L52 35 L52 65Z M59 65 L59 50 L69 50 L69 65Z" fill={T.surface}/>
                            <path d="M22 40 L45 25 L68 32 L80 20" stroke={T.ok} strokeWidth="4" fill="none" strokeLinecap="round"/>
                            <circle cx="80" cy="20" r="4" fill={T.ok}/>
                        </svg>
                        <h1 style={{ color: T.surface, fontSize: '1.5rem', fontWeight: '700', margin: '0 0 0.5rem' }}>Accelerep</h1>
                        <p style={{ color: T.gold, fontSize: '0.9375rem', lineHeight: 1.6, maxWidth: 460, margin: '0 auto 0.75rem', fontFamily: T.sans }}>CRM and crew-dispatching software for field-service businesses: your sales pipeline, accounts and contacts, quotes, scheduling and dispatch, documents and reports in one place. Connect your Google Calendar to see your meetings beside your deals and tasks.</p>
                        <p style={{ color: T.inkMuted, fontSize: '0.875rem', margin: 0 }}>Sign in to continue</p>
                    </div>
                    <SignIn routing="hash" />
                    <p style={{ color: T.inkMuted, fontSize: '0.8125rem', margin: 0, fontFamily: T.sans }}>
                        <a href="/privacy-policy.html" style={{ color: T.gold }}>Privacy Policy</a>
                        {' · '}
                        <a href="/terms-and-conditions.html" style={{ color: T.gold }}>Terms and Conditions</a>
                    </p>
                </div>
            </div>
        );
    }

    // .login-card is dark in every color scheme (index.css), so text on it is
    // light. Both pages below had a T.ink title on it, which could not be read
    // (the no-access page copied this one; seen in the §0.164 pane check).
    if (!organization) {
        return (
            <div className="login-page">
                <div className="login-card" style={{ textAlign: 'center', padding: '3rem', maxWidth: '420px', margin: '10vh auto' }}>
                    <div style={{ fontSize: '3rem', marginBottom: '1rem' }}>🏢</div>
                    <h2 style={{ color: T.surface, fontSize: '1.25rem', fontWeight: '700', marginBottom: '0.75rem' }}>No Organization Found</h2>
                    <p style={{ color: T.surfaceInkFg, fontSize: '0.875rem', lineHeight: 1.6, marginBottom: '1.5rem' }}>
                        You haven't been added to a company yet. Contact your administrator to be invited to your organization.
                    </p>
                    <button onClick={() => signOut()} style={{ padding: '0.5rem 1.5rem', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: '6px', cursor: 'pointer', fontSize: '0.875rem', color: T.inkMid }}>
                        Sign Out
                    </button>
                </div>
            </div>
        );
    }

    // Deactivated in THIS org (state §0.164 — Jeff: "Deactivated means no
    // access"). The server refuses every request here; the switcher offers the
    // person's other orgs, if they have any.
    if (accessRevokedOrg && accessRevokedOrg === activeOrgId) {
        return (
            <div className="login-page">
                <div className="login-card" style={{ textAlign: 'center', padding: '3rem', maxWidth: '420px', margin: '10vh auto' }}>
                    <h2 style={{ color: T.surface, fontSize: '1.25rem', fontWeight: '700', marginBottom: '0.75rem' }}>No access to {organization.name}</h2>
                    <p style={{ color: T.surfaceInkFg, fontSize: '0.875rem', lineHeight: 1.6, marginBottom: '1.5rem' }}>
                        {(noAccessWords?.org === activeOrgId && noAccessWords.words) || 'Your access to this organization has been turned off. Ask an Admin of the organization to restore it.'}
                    </p>
                    {userMemberships?.data?.length > 1 && (
                        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '1rem' }}>
                            {/* The header's dark-band look (AppHeader.jsx) — Clerk's default trigger is dark text. */}
                            <OrganizationSwitcher appearance={{ elements: { rootBox: { display: 'flex', alignItems: 'center' }, organizationSwitcherTrigger: { padding: '6px 12px', borderRadius: T.r, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.1)', color: T.surface, fontSize: 13, fontWeight: 600 } } }}/>
                        </div>
                    )}
                    <button onClick={() => signOut()} style={{ padding: '0.5rem 1.5rem', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: '6px', cursor: 'pointer', fontSize: '0.875rem', color: T.inkMid }}>
                        Sign Out
                    </button>
                </div>
            </div>
        );
    }


    // A record's rail, opened (state §0.190): the context's setViewingContact and
    // setViewingAccount, and the header's search results. App kept a viewingContact and a
    // viewingAccount of its own, which nothing drew once the rails replaced the panels, and
    // handed the header its own setters of those names — an account or a contact picked in
    // the search opened nothing, and held the body's scroll lock.
    const openContactRail = (c) => { if (c) { setContactRailId(c.id); setContactRailMode('view'); } else { setContactRailId(null); } };
    // A sub-account's parent is stacked for Back only when the list holds it (§0.379): a rep's search reached a sub-account
    // whose parent she cannot open, and Back drew an empty account.
    const openAccountRail = (a) => { if (a) { setRailStack(parentStackOf(a, accounts)); setAccountRailId(a.id); setAccountRailMode('view'); } else { setAccountRailId(null); setRailStack([]); } };

    // Meeting prep for a record (state §0.187): a contact's, an account's or a deal's Prep
    // opens the panel on that deal, over the record it was opened from — the meeting named
    // for the record, today.
    const openMeetingPrep = (title, dealId) => {
        setMeetingPrepEvent({ summary: title, start: { date: todayLocal() }, attendeeCount: 0 });
        setMeetingPrepOppId(dealId);
        setMeetingPrepOpen(true);
    };

    // ── AppContext value ─────────────────────────────────────────────
    const appContextValue = {
        // ── Escape: the layer on top takes it (state §0.186) ──
        escapeBlocked,
        registerLayer, unregisterLayer, localLayerBlocked, anyLayerOpen,   // a tab's layers (state §0.230)
        openMeetingPrep,
        // ── Documents ──
        ...documentsHook,
        documentRailId, setDocumentRailId,
        showUploadRail, setShowUploadRail, uploadRailContext, setUploadRailContext,
        showDocLinkPicker, setShowDocLinkPicker, docLinkPickerContext, setDocLinkPickerContext,
        // Data
        settings, setSettings,
        activeOrgId,   // the signed-in org, or null — a mount-time load keys on it (§0.125; the Settings feed and counts since §0.148)
        settingsDirtyRef, setSettingsDirty, settingsSaveRef,
        settingsTypedRef, guardNote, setGuardNote,   // the leave guards' (state §0.411)
        settingsOrgId,   // whose settings are in state (§0.162)
        opportunities, setOpportunities,
        accounts, setAccounts,
        contacts, setContacts,
        tasks, setTasks,
        activities, setActivities,
        leads, setLeads, loadLeads,
        quotes, setQuotes,
        products, setProducts,
        totalRevenue,
        avgRevenue,
        // Duplicate merge (accounts)
        mergeModal, setMergeModal,
        mergeSaving, mergeError, setMergeError,
        findDuplicates, handleMerge,
        // Duplicate merge (contacts)
        contactMergeModal, setContactMergeModal,
        findContactDuplicates, handleContactMerge,
        // A merge's Undo and the org's past merges (state §0.207): Past merges, below each Find & merge page
        findMerges, undoMerge,
        // Auth
        currentUser,
        currentUserId,
        myProfile,   // the caller's own users row (/users?me) — the contact rail names the owner of a pre-§0.104 row from it
        // The same row, only once it is THIS org's (roleKnown): Home's and Reports' own quota read it —
        // a rep's member list is names only — and never the last org's figures mid-switch (state §0.203).
        myProfileHere: roleKnown ? myProfile : null,
        // My app id, the same check (state §0.350): which records are mine is my owner id in THIS org — never the
        // last org's id mid-switch, null (nothing mine) until my row is this org's (src/utils/recordOwner.js).
        myIdHere: roleKnown ? (myProfile?.id || null) : null,
        setMyProfile, // the pin list on it is edited from the report library (state §0.135)
        userRole,
        clerkUser,
        canSeeAll: userRole === 'Admin' || userRole === 'Manager',
        // Utility functions
        getQuarter,
        getQuarterLabel,
        getStageColor,
        dealScoreOf, isFeatureEnabled, adoptDealScores,
        exportToCSV,
        showConfirm,
        showCoachingNote,
        coachingNotes, coachingNotesError, addCoachingNote, markCoachingNoteRead, deleteCoachingNote,
        softDelete,
        addAudit,
        isRepVisible,
        // Derived
        stages,
        recordWait, loads, retryLoads,   // the lists a window asked for waits for; how each list loaded; the lists named, read again (state §0.294)
        // Hook handlers
        handleDeleteDeals,
        handleSave,
        completeLostSave,
        handleDeleteAccounts,
        handleSaveAccount,
        handleDeleteContacts,
        getSubAccounts,
        handleSaveContact,
        handleDeleteTask,
        handleSaveTask,
        handleAddTask,
        handleEditTask,
        handleCompleteTask,
        handleAddActivity,
        handleDeleteActivity,
        handleLogActivity,
        handleSaveActivity,
        saveDealNote,
        loadOpportunities,
        loadAccounts,
        loadContacts,
        loadTasks,
        loadActivities,
        // Detail panel state
        setViewingContact: openContactRail,
        setViewingAccount: openAccountRail,
        setViewingTask: (t) => { if (t) { setTaskRailId(t.id); setTaskRailMode('view'); } else { setTaskRailId(null); } },
        contactShowAllDeals, setContactShowAllDeals,
        accShowAllClosed, setAccShowAllClosed,
        accShowAllContacts, setAccShowAllContacts,
        // Viewing/filtering (managers)
        accountsDeepFilter, setAccountsDeepFilter,   // the accounts a Settings segment or industry names, for the Accounts tab's next opening (state §0.414)
        dispatchDeepJob, setDispatchDeepJob,   // the job a quote's card names, for Dispatch's next opening (state §0.441)
        viewingRep, setViewingRep,   // a rep's app id: the Pipeline board and the Tasks tab narrow to their records (state §0.354)
        // UI state
        exportingCSV, setExportingCSV,
        getKpiColor,
        // Calendar log-from-cal
        logFromCalOpen, setLogFromCalOpen,
        logFromCalDateFrom, setLogFromCalDateFrom,
        logFromCalDateTo, setLogFromCalDateTo,
        logFromCalEvents, setLogFromCalEvents,
        logFromCalLoading, setLogFromCalLoading,
        logFromCalError, setLogFromCalError,
        loggedCalendarIds, setLoggedCalendarIds,
        logFromCalLinkingId, setLogFromCalLinkingId,
        logFromCalOppMap, setLogFromCalOppMap,
        fetchLogFromCalEvents,
        meetingPrepEvent, setMeetingPrepEvent,
        meetingPrepOpen, setMeetingPrepOpen,
        meetingPrepOppId, setMeetingPrepOppId,
        calendarEvents, setCalendarEvents, calendarConnected, setCalendarConnected, calendarLoading, setCalendarLoading, calendarError, setCalendarError, calendarPartial,
        calConnectResult, setCalConnectResult, settingsOpenPanel, setSettingsOpenPanel,
        profileTabAsk, setProfileTabAsk, setShowProfilePanel,
        fetchCalendarEvents,
        calendarRead, dropCalendarReads,
        // Navigation
        activeTab, setActiveTab: navigateTo,   // the guarded switch (state §0.170)
        activePipelineId, setActivePipelineId,
        // Quotes & Price Book
        loadQuotes, loadProducts,
        handleSaveQuote,
        handleSaveProduct,
        quoteModalError, setQuoteModalError,
        quoteModalSaving,
        quotesDeepLinkOppId, setQuotesDeepLinkOppId,
        // SPIFF
        spiffClaims, setSpiffClaims,
        promptSpiffClaim,
        // Derived/filtered lists
        visibleAllPipelines,    // every pipeline: Home, Reports, Quick log (state §0.328)
        visibleOpportunities,   // the pipeline picked: the Pipeline board alone
        visibleAccounts,
        visibleContacts,
        visibleTasks,
        activePipeline,
        allPipelines,
        // Modal state
        showModal, setShowModal,
        editingOpp, setEditingOpp,
        newDealSeed, setNewDealSeed,
        oppModalError, setOppModalError,
        oppModalSaving, setOppModalSaving,
        accountModalError, setAccountModalError,
        accountModalSaving, setAccountModalSaving,
        lastCreatedRepId, setLastCreatedRepId,
        newContactSeed, setNewContactSeed, madeContact, setMadeContact,
        editingContact, setEditingContact,
        contactModalError, setContactModalError,
        contactModalSaving, setContactModalSaving,
        taskRailId, setTaskRailId,
        taskRailMode, setTaskRailMode,
        contactRailId, setContactRailId,
        contactRailMode, setContactRailMode,
        accountRailId, setAccountRailId,
        accountRailMode, setAccountRailMode,
        railStack, setRailStack,
        editingTask, setEditingTask,
        taskModalError, setTaskModalError,
        taskModalSaving, setTaskModalSaving,
        showUserModal, setShowUserModal,
        userModalError, setUserModalError, userModalErrorField, userModalErrorUnknown,
        userModalSaving, setUserModalSaving,
        handleSaveUser,
        showActivityModal, setShowActivityModal,
        editingActivity, setEditingActivity,
        viewingActivity, setViewingActivity,
        activityInitialContext, setActivityInitialContext,
        activityModalError, setActivityModalError,
        activityModalSaving, setActivityModalSaving,
        showCsvImportModal, setShowCsvImportModal,
        showLeadImportModal, setShowLeadImportModal,
        showLeadModal, setShowLeadModal,
        showSpiffClaimModal, setShowSpiffClaimModal,
        spiffClaimContext, setSpiffClaimContext,
        spiffPairsHeld, setSpiffPairsHeld,
        confirmModal, setConfirmModal,
        coachingNoteModal, setCoachingNoteModal,
        blockedDeleteModal, setBlockedDeleteModal,
        lostReasonModal, setLostReasonModal,
        wonReasonAsk, askWonReason, answerWonReason,   // the Closed Won reason (state §0.386)
        undoToast, setUndoToast,
        pressNotices, setPressNotices,
        showNavGuard,   // a notice's Show is held while the leave guard asks (state §0.387)
        taskReminderPopup, setTaskReminderPopup,
        taskReminderSnoozeH, setTaskReminderSnoozeH,
        taskReminderSnoozeM, setTaskReminderSnoozeM,
        taskDuePopup, setTaskDuePopup,
        taskDueQueue, setTaskDueQueue,
        taskDueSnoozeH, setTaskDueSnoozeH,
        taskDueSnoozeM, setTaskDueSnoozeM,
        dismissedDueTodayAlerts, setDismissedDueTodayAlerts,
        snoozedDueAlerts, setSnoozedDueAlerts,
        taskReminderQueue, setTaskReminderQueue,
        setSnoozedReminders,
        showShortcuts, setShowShortcuts,
        csvImportType, setCsvImportType,
        // QuickLog
        followUpPrompt, setFollowUpPrompt,
        quickLogOpen, setQuickLogOpen,
        quickLogForm, setQuickLogForm,
        quickLogContactResults, setQuickLogContactResults,
        // Tab UI state (persists across tab switches)
        feedFilter, setFeedFilter,
        expandedAccounts, setExpandedAccounts,
        accountsSortDir, setAccountsSortDir,
        accountsViewMode, setAccountsViewMode,
        selectedAccounts, setSelectedAccounts,
        contactsSortBy, setContactsSortBy,
        selectedContacts, setSelectedContacts,
        // Responsive
        isMobile, setIsMobile,
    };

    return (
        <AppProvider value={appContextValue}>
        <div className="app-container">
            {/* The header and its panels — search, notifications, the profile — keep
                the page on a crash (state §0.185): the boundary closes the panels and
                says so. */}
            <LayerBoundary onCrash={() => { setGlobalSearch(''); setShowSearchResults(false); setShowNotifications(false); setShowProfilePanel(false); }}>
            <AppHeader
                globalSearch={globalSearch}
                setGlobalSearch={setGlobalSearch}
                showSearchResults={showSearchResults}
                setShowSearchResults={setShowSearchResults}
                showProfilePanel={showProfilePanel}
                setShowProfilePanel={setShowProfilePanel}
                profileForm={profileForm}
                setProfileForm={setProfileForm}
                myProfile={myProfile}
                setMyProfile={setMyProfile}
                notifications={notifications}
                overdueTaskCount={overdueCount}
                mentionCount={myMentions.length}
                showNotifications={showNotifications}
                setShowNotifications={setShowNotifications}
                showShortcuts={showShortcuts}
                setShowShortcuts={setShowShortcuts}
                handleLogout={handleLogout}
                setShowModal={setShowModal}
                setEditingOpp={setEditingOpp}
                setViewingAccount={openAccountRail}
                setViewingContact={openContactRail}
            />
            </LayerBoundary>

            {/* ── The lists that could not be loaded — up while any list's latest load failed, each leaving it by its own
                next load that lands (state §0.294, listLoads.js loadsBanner); no ✕: what it says stands until it is read. */}
            {loadBanner && (
                <div role="alert" style={{ background: loadBanner.tone === 'auth' ? T.warn : T.danger, color:T.surface, padding:'0.5rem 1.25rem', display:'flex', alignItems:'center', justifyContent:'space-between', fontSize:'0.8125rem', fontWeight:'600', zIndex:9999 }}>
                    <div style={{ display:'flex', alignItems:'center', gap:'0.625rem' }}>
                        <span style={{ fontSize:'1rem' }}>⚠️</span>
                        <span>{loadBanner.text}</span>
                    </div>
                    <button onClick={() => retryLoads(loadBanner.failed)} disabled={loadBanner.trying} style={{ background:'rgba(255,255,255,0.2)', border:'none', color:T.surface, borderRadius:'4px', padding:'2px 10px', cursor: loadBanner.trying ? 'default' : 'pointer', fontSize:'0.75rem', fontWeight:'700', fontFamily:'inherit', whiteSpace:'nowrap', flexShrink:0, marginLeft:'0.75rem' }}>{loadBanner.trying ? 'Trying…' : 'Try again'}</button>
                </div>
            )}

            <nav className="nav-tabs">
                {/* None until whose session this is and their org's settings were read: a Technician has their jobs alone. */}
                {orgRead && isTechnician(userRole) && (
                    <button className="nav-tab active" onClick={() => navigateTo('dispatch')}>MY JOBS</button>
                )}
                {orgRead && !isTechnician(userRole) && (<>
                <button 
                    className={`nav-tab ${activeTab === 'home' ? 'active' : ''}`}
                    onClick={() => navigateTo('home')}
                >
                    HOME
                </button>
                <button 
                    className={`nav-tab ${activeTab === 'pipeline' ? 'active' : ''}`}
                    onClick={() => navigateTo('pipeline')}
                >
                    PIPELINE
                </button>
                <button 
                    className={`nav-tab ${activeTab === 'tasks' ? 'active' : ''}`}
                    onClick={() => navigateTo('tasks')}
                    style={{ position: 'relative' }}
                >
                    TASKS
                    <TasksBadges overdue={overdueCount} mentions={myMentions.length} />
                </button>
                <button 
                    className={`nav-tab ${activeTab === 'accounts' ? 'active' : ''}`}
                    onClick={() => navigateTo('accounts')}
                >
                    ACCOUNTS
                </button>
                <button 
                    className={`nav-tab ${activeTab === 'contacts' ? 'active' : ''}`}
                    onClick={() => navigateTo('contacts')}
                >
                    CONTACTS
                </button>
                <button 
                    className={`nav-tab ${activeTab === 'leads' ? 'active' : ''}`}
                    onClick={() => navigateTo('leads')}
                    style={{ display: settings.leadsEnabled === false ? 'none' : '' }}
                >
                    LEADS
                </button>
                <button
                    className={`nav-tab ${activeTab === 'quotes' ? 'active' : ''}`}
                    onClick={() => navigateTo('quotes')}
                    style={{ display: settings.quotesEnabled === false ? 'none' : '' }}
                >
                    QUOTES
                </button>
                <button
                    className={`nav-tab ${activeTab === 'dispatch' ? 'active' : ''}`}
                    onClick={() => navigateTo('dispatch')}
                    style={{ display: canUseDispatch(userRole, settings) ? '' : 'none' }}
                >
                    DISPATCH
                </button>
                <button
                    className={`nav-tab ${activeTab === 'documents' ? 'active' : ''}`}
                    onClick={() => navigateTo('documents')}
                >
                    DOCUMENTS
                </button>
                <button 
                    className={`nav-tab ${activeTab === 'reports' ? 'active' : ''}`}
                    onClick={() => navigateTo('reports')}
                >
                    REPORTS
                </button>
                {(isAdmin || isManager) && (
                    <button
                        className={`nav-tab ${activeTab === 'salesManager' ? 'active' : ''}`}
                        onClick={() => navigateTo('salesManager')}
                    >
                        SALES MANAGER
                    </button>
                )}
                {isAdmin && (
                    <button 
                        className={`nav-tab ${activeTab === 'settings' ? 'active' : ''}`}
                        onClick={() => navigateTo('settings')}
                    >
                        SETTINGS
                    </button>
                )}
                {(isReadOnly || isDispatcher(userRole)) && (
                    <div style={{ display: 'flex', alignItems: 'center', marginLeft: 'auto', padding: '0 0.75rem', fontSize: '0.6875rem', color: 'rgba(255,255,255,0.6)', fontWeight: '600', fontStyle: 'italic' }}>
                        👁 {isReadOnly ? 'View Only Mode' : 'CRM view only'}
                    </div>
                )}
                </>)}
            </nav>

            {/* Every tab is the active org's (state §0.173): an org switch remounts
                them, so each loads afresh for the new org and keeps nothing of the
                last — Reports' saved list and Leads' requests loaded once and kept
                the last org's rows. */}
            <React.Fragment key={activeOrgId || 'no-org'}>
            {/* Whose session this is and their org's settings first (state §0.296): until both were read the tabs, their roles
                and their switches would be the product's defaults and a Sales Rep's. */}
            {!orgRead ? (
                <ErrorBoundary tabName="This page"><ListsGate {...gate} lists={ORG_LOADS} /></ErrorBoundary>
            ) : (<>
            {activeTab === 'home' && (
                <ErrorBoundary tabName="Home">
                    <ListsGate {...gate} lists={listsOf('home')}><HomeTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'pipeline' && (
                <ErrorBoundary tabName="Pipeline">
                    <ListsGate {...gate} lists={listsOf('pipeline')}><PipelineTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'tasks' && (
                <ErrorBoundary tabName="Tasks">
                    <ListsGate {...gate} lists={listsOf('tasks')}><TasksTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'accounts' && (
                <ErrorBoundary tabName="Accounts">
                    <ListsGate {...gate} lists={listsOf('accounts')}><AccountsTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'contacts' && (
                <ErrorBoundary tabName="Contacts">
                    <ListsGate {...gate} lists={listsOf('contacts')}><ContactsTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'leads' && settings.leadsEnabled !== false && (
                <ErrorBoundary tabName="Leads">
                    <ListsGate {...gate} lists={listsOf('leads')}><LeadsTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'quotes' && settings.quotesEnabled !== false && (
                <ErrorBoundary tabName="Quotes">
                    <ListsGate {...gate} lists={listsOf('quotes')}><QuotesTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'dispatch' && canUseDispatch(userRole, settings) && (
                <ErrorBoundary tabName="Dispatch">
                    <ListsGate {...gate} lists={listsOf('dispatch')}><DispatchTab /></ListsGate>
                </ErrorBoundary>
            )}

            {isTechnician(userRole) && !canUseDispatch(userRole, settings) && (
                <div className="tab-page" style={{ padding: '3rem 1.5rem', textAlign: 'center', color: T.inkMid, fontSize: 14, fontFamily: T.sans }}>{TECH_DISPATCH_OFF}</div>
            )}

            {activeTab === 'documents' && (
                <ErrorBoundary tabName="Documents">
                    <DocumentsTab />
                </ErrorBoundary>
            )}

            {activeTab === 'reports' && (
                <ErrorBoundary tabName="Reports">
                    <ListsGate {...gate} lists={listsOf('reports')}><ReportsTab leadsEnabled={settings.leadsEnabled !== false} /></ListsGate>
                </ErrorBoundary>
            )}

            {/* The roles the nav offers it to (state §0.173). The tab returned early
                inside for any other role — between its hooks — so in the render of
                an org switch, where the role reads as a rep until the new org's
                profile loads, it rendered fewer hooks than before and React threw
                ("Something went wrong", observed). */}
            {activeTab === 'salesManager' && (isAdmin || isManager) && (
                <ErrorBoundary tabName="Sales Manager">
                    <ListsGate {...gate} lists={listsOf('salesManager')}><SalesManagerTab /></ListsGate>
                </ErrorBoundary>
            )}

            {activeTab === 'settings' && isAdmin && (
                <ErrorBoundary tabName="Settings">
                    <SettingsTab />
                </ErrorBoundary>
            )}
            </>)}
            </React.Fragment>



        </div>
        {/* The modals and rails remount on an org switch (state §0.175): eleven
            rails and dialogs stay mounted while hidden, and kept their drafts and
            busy flags — the last org's — to show when next opened. A crash in one
            keeps the page (state §0.184): the boundary closes every layer and keeps
            what the reminders remember (closeLayersAfterCrash, §0.185), and says so. */}
        <LayerBoundary key={activeOrgId || 'no-org'} onCrash={closeLayersAfterCrash}>
        <ModalLayer key={activeOrgId || 'no-org'} />
        </LayerBoundary>
        {/* ════ MEETING PREP PANEL ════ — its own component, below its own boundary (state
            §0.185), and outside .app-container (state §0.187): that container is a stacking
            context at z-index 1, so a panel drawn inside it sits under every rail and modal
            whatever its own z — a Prep pressed in a rail opened the panel behind the rail. */}
        <LayerBoundary onCrash={() => { setMeetingPrepOpen(false); setMeetingPrepOppId(null); }}>
        {recordsRead && <MeetingPrepPanel />}
        </LayerBoundary>
        <LayerBoundary onCrash={() => setQuickLogOpen(false)}>
        {recordsRead && <QuickLogFab />}
        </LayerBoundary>

            {/* A crash in the leave guard is Stay (state §0.185): the page and its
                unsaved changes are kept, and the guard closes. */}
            <LayerBoundary onCrash={navGuardCancel}>
            {showNavGuard && (
                <LeaveGuardModal saving={navGuardSaving} failed={navGuardFailed || (!navGuardSaving && guardNote)}
                    canSave={!!settingsSaveRef.current} unsaved={leavesWork(settingsDirtyRef, settingsTypedRef)} sending={stillSending(settingsTypedRef)} unproven={stillUnproven(settingsTypedRef)}
                    message={`${activeTab === 'salesManager' ? 'The Sales Manager page' : 'Settings'} has changes that have not been saved. Save them, or discard and continue.`}
                    onStay={navGuardCancel} onSave={navGuardSave} onDiscard={navGuardDiscard}/>
            )}
            </LayerBoundary>
        </AppProvider>
    );
}

// CSV Import Modal with Field Mapping

export default App;
// build Wed, Mar  4, 2026  2:57:23 PM
