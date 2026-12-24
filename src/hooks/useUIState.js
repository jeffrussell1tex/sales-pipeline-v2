import { useState } from 'react';
import { useOrgBoundState, resetAllOf } from './useOrgBoundState';

export function useUIState() {
    // The values below that hold a record, an id, a name or a form belong to the
    // org on screen (state §0.174): registered with useOrgBoundState, and put
    // back by resetOnOrgSwitch when the org switches. The tab, the device and the
    // contacts' sort stay plain useState.
    const resets = [];
    const [activeTab, setActiveTab] = useState('home');
    const [activePipelineId, setActivePipelineId] = useOrgBoundState(resets, null);   // null: the org's default (state §0.297)
    const [isMobile, setIsMobile] = useState(() => window.innerWidth < 640);

    // QuickLog
    const [quickLogOpen, setQuickLogOpen] = useOrgBoundState(resets, false);
    const [quickLogForm, setQuickLogForm] = useOrgBoundState(resets, { type: 'Call', notes: '', opportunityId: '', contactId: '', contactSearch: '' });
    const [quickLogContactResults, setQuickLogContactResults] = useOrgBoundState(resets, []);
    const [followUpPrompt, setFollowUpPrompt] = useOrgBoundState(resets, null);

    // Header
    const [notifications, setNotifications] = useOrgBoundState(resets, []);
    const [showNotifications, setShowNotifications] = useOrgBoundState(resets, false);
    const [globalSearch, setGlobalSearch] = useOrgBoundState(resets, '');
    const [showSearchResults, setShowSearchResults] = useOrgBoundState(resets, false);
    const [showProfilePanel, setShowProfilePanel] = useState(false);
    const [myProfile, setMyProfile] = useOrgBoundState(resets, null);
    const [profileForm, setProfileForm] = useOrgBoundState(resets, {});   // what is typed in the profile panel, by field (src/utils/profileForm.js)

    // The Viewing slice (managers): a rep's app id, set by Sales Manager's Pipeline / Their pipeline — the Pipeline board
    // and the Tasks tab narrow to that rep's records (state §0.354, src/utils/viewingSlice.js). The org's: a switch clears it.
    const [viewingRep, setViewingRep] = useOrgBoundState(resets, null);

    // Tab UI state
    const [contactsSortBy, setContactsSortBy] = useState('lastName');
    const [mentionsRead, setMentionsRead] = useOrgBoundState(resets, {});   // { [dealId]: the latest of its notes read } (src/utils/mentions.js)

    // Cross-tab deep link filters
    const [accountsDeepFilter, setAccountsDeepFilter] = useOrgBoundState(resets, null); // e.g. { accountType: 'Enterprise' }
    const [dispatchDeepJob, setDispatchDeepJob] = useOrgBoundState(resets, null); // the job Dispatch opens on (state §0.441)

    // Export/import
    const [exportingCSV, setExportingCSV] = useState(null);

    return {
        resetOnOrgSwitch: resetAllOf(resets),
        activeTab, setActiveTab,
        activePipelineId, setActivePipelineId,
        isMobile, setIsMobile,
        quickLogOpen, setQuickLogOpen,
        quickLogForm, setQuickLogForm,
        quickLogContactResults, setQuickLogContactResults,
        followUpPrompt, setFollowUpPrompt,
        notifications, setNotifications,
        showNotifications, setShowNotifications,
        globalSearch, setGlobalSearch,
        showSearchResults, setShowSearchResults,
        showProfilePanel, setShowProfilePanel,
        myProfile, setMyProfile,
        profileForm, setProfileForm,
        viewingRep, setViewingRep,
        contactsSortBy, setContactsSortBy,
        mentionsRead, setMentionsRead,
        accountsDeepFilter, setAccountsDeepFilter,
        dispatchDeepJob, setDispatchDeepJob,
        exportingCSV, setExportingCSV,
    };
}
