import React, { useState, useEffect, useRef } from 'react';
import { OrganizationSwitcher, useOrganizationList, useClerk } from '@clerk/clerk-react';
import { useListKeys } from '../../hooks/useListKeys';
import { useApp } from '../../AppContext';
import { unreadWords, areRead, ORG_LOADS } from '../../utils/listLoads.js';
import { rosterById } from '../../utils/recordOwner.js';
import { emailOrNull } from '../../utils/orgIdentity.js';
import { accountOwnerLineOf } from '../../utils/accountOwner.js';
import { dbFetch, requestOrg, stillOrg } from '../../utils/storage';
import { readRefusal, failureWords, maybeSaid, writeRefusal, landedBefore } from '../../utils/refusalWords.js';
import { profileShown, profileSaveOf, stillTyped, keptOnClose } from '../../utils/profileForm.js';
import TimeDropdown from '../ui/TimeDropdown.jsx';
import HeldSelect from '../ui/HeldSelect.jsx';
import TasksBadges from '../ui/TasksBadges.jsx';
import { Unread } from '../ui/ListsGate.jsx';
import { calendarReturnMessage, calendarReturnSurface, calendarOutcomeAfter } from '../../utils/calendarReturn.js';
import { useCalendarConnect } from '../../hooks/useCalendarConnect.js';
import { isDispatcher, canUseDispatch, canEditCrm } from '../../utils/roles.js';
import { T } from '../../tokens.js';
import { matchSearch, searchKey } from '../../utils/searchMatch.js';
import { unarchived, mergedInto, mergedSearchWords, openDealsByAccount, parentLabel } from '../../utils/pickLink.js';

// ── Design tokens ────────────────────────────────────────────

const Icon = ({ name, size = 16, color = 'currentColor', sw = 1.5 }) => {
    const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color, strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round' };
    switch (name) {
        case 'search':    return <svg {...p}><circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/></svg>;
        case 'x':         return <svg {...p}><path d="M6 6l12 12M18 6L6 18"/></svg>;
        case 'bell':      return <svg {...p}><path d="M6 16V10a6 6 0 1112 0v6l2 2H4l2-2z"/><path d="M10 20a2 2 0 004 0"/></svg>;
        case 'logout':    return <svg {...p}><path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/></svg>;
        case 'flash':     return <svg {...p}><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>;
        default: return null;
    }
};

const _avatarBg = (name) => {
    const p = ['#9c6b4a','#7a5a3c','#5a6e5a','#6b5a7a','#8a5a5a','#5a7a8a','#7a6b5a','#4a6b5a'];
    let h = 0; for (let i = 0; i < (name||'').length; i++) h = (h * 31 + (name||'').charCodeAt(i)) | 0;
    return p[Math.abs(h) % p.length];
};

// The header search's group heading and row (module scope: declared inside AppHeader's render, each was a new
// component on every render).
const SearchGroup = ({ label }) => <div style={{ padding: '6px 12px', fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', background: T.bg, borderBottom: `1px solid ${T.border}`, fontFamily: T.sans }}>{label}</div>;
const SearchRow = ({ primary, secondary, meta, onClick, row }) => (
    <div {...row} style={{ padding: '7px 12px', cursor: 'pointer', borderBottom: `1px solid ${T.border}`, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}
        onClick={onClick} onMouseEnter={e => e.currentTarget.style.background = T.surface2} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}>
        <div>
            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{primary}</div>
            {secondary && <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>{secondary}</div>}
        </div>
        {meta && <span style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans, flexShrink: 0, marginLeft: 8 }}>{meta}</span>}
    </div>
);
// A name typed in full that only a record merged into another has (state §0.209; Jeff, 18 Oct: "One row to the
// survivor"): one row naming the record it was merged into, which opens it — or, when the caller's list does not
// hold that record (a rep's scope), the words alone, with no click.
const MergedSearchLine = ({ line, noun, meta, onOpen, row }) => (line.into
    ? <SearchRow primary={noun === 'contact' ? `${line.into.firstName || ''} ${line.into.lastName || ''}`.trim() : line.into.name} secondary={mergedSearchWords(line, noun)} meta={meta} onClick={onOpen} row={row}/>
    : <div style={{ padding: '7px 12px', borderBottom: `1px solid ${T.border}`, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{mergedSearchWords(line, noun)}</div>);

// One SMS switch of the Notifications tab (module scope: declared inside AppHeader's render, it was a new component on
// every render).
const SmsSwitch = ({ label, desc, on, enabled, onToggle }) => (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, padding: '0.5rem 0', borderBottom: `1px solid ${T.border}` }}>
        <div style={{ flex: 1 }}>
            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: enabled ? T.ink : T.inkMuted, fontFamily: T.sans }}>{label}</div>
            {desc && <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>{desc}</div>}
        </div>
        <button onClick={() => enabled && onToggle()} style={{ width: 36, height: 20, borderRadius: '999px', border: 'none', cursor: enabled ? 'pointer' : 'not-allowed', background: on && enabled ? T.ink : T.border, position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
            <span style={{ position: 'absolute', top: 2, left: on && enabled ? 18 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', display: 'block' }}/>
        </button>
    </div>
);

export default function AppHeader({
    globalSearch, setGlobalSearch,
    showSearchResults, setShowSearchResults,
    showProfilePanel, setShowProfilePanel,
    profileForm, setProfileForm,
    myProfile, setMyProfile,
    showShortcuts, setShowShortcuts,
    handleLogout,
    setShowModal, setEditingOpp,
    setViewingAccount, setViewingContact,
    notifications,
    showNotifications, setShowNotifications,
    // The Tasks tab's two counts (App.jsx)
    overdueTaskCount,
    mentionCount,
}) {
    const {
        settings, setSettings, currentUser, userRole, clerkUser, isMobile,
        accounts, contacts, opportunities, tasks, loads, retryLoads, myProfileHere,
        activeTab, setActiveTab, setTaskRailId, setTaskRailMode,
        getQuarter, getQuarterLabel,
        exportToCSV, exportingCSV,
        setCsvImportType, setShowCsvImportModal,
        quickLogOpen, setQuickLogOpen,
        calendarPartial, calendarConnected, calendarEvents, calendarLoading, calendarError, fetchCalendarEvents,
        setCalendarConnected, setCalendarEvents,
        calendarRead, dropCalendarReads,
        calConnectResult, setCalConnectResult,
        profileTabAsk, setProfileTabAsk,
        activeOrgId,
        escapeBlocked,
        anyLayerOpen,
    } = useApp();

    const bellUnread = unreadWords(loads, ['profile', 'opportunities', 'tasks', 'activities']);   // what its entries are worked out from (state §0.294; whose they are, §0.296)
    const isAdmin    = userRole === 'Admin';
    const isManager  = userRole === 'Manager';
    const isReadOnly = userRole === 'ReadOnly';
    const isTechnician = userRole === 'Technician';
    // The search's account rows (state §0.214): each account's open deals, every deal counted once on the account it
    // stands on — by its link (one merged away on the account it was merged into); a deal with no account id on the
    // one live account of its name, on neither of two (it counted on both twins) — and each account's parent by id.
    const openDealsOf = React.useMemo(() => openDealsByAccount(opportunities, accounts), [opportunities, accounts]);
    const accountsById = React.useMemo(() => new Map((accounts || []).map(a => [a.id, a])), [accounts]);
    // An account row's owner by id, in the one line form (accountOwner.js accountOwnerLineOf, §0.368, F-7); none, left out.
    const roster = React.useMemo(() => rosterById(settings?.users), [settings?.users]);
    const accountOwnerLine = (a) => { const line = accountOwnerLineOf(a, roster, { unread: unreadWords(loads, ['users']) }); return line.none ? '' : line.words; };
    const searchKeys = useListKeys({ open: showSearchResults && !!searchKey(globalSearch), query: globalSearch });   // its Escape is the field's own

    // ⌘K / Ctrl-K opens search palette from anywhere — not over a layer (state §0.230), as no
    // shortcut does: the palette, drawn in the header, opened under a tab's dialog, and the next
    // Escape closed the dialog and then the palette.
    useEffect(() => {
        const onKey = (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
                e.preventDefault();
                if (anyLayerOpen && anyLayerOpen()) return;
                setShowSearchResults(true);
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    // The notifications list closes on a mousedown outside the bell and its list (state §0.230).
    const bellRef = useRef(null);
    useEffect(() => {
        if (!showNotifications) return undefined;
        const onDown = (e) => { if (bellRef.current && !bellRef.current.contains(e.target)) setShowNotifications(false); };
        document.addEventListener('mousedown', onDown);
        return () => document.removeEventListener('mousedown', onDown);
    }, [showNotifications, setShowNotifications]);

    // An entry opens what it names (state §0.405): its task, its deal — or Home, where a manager's note is read and marked read.
    const openEntry = (n) => {
        setShowNotifications(false);
        const deal = n.opportunityId && opportunities.find(o => o.id === n.opportunityId);
        if (n.taskId) { setTaskRailId(n.taskId); setTaskRailMode('view'); }
        else if (deal) { setEditingOpp(deal); setShowModal(true); }
        else setActiveTab('home');
    };

    const { userMemberships } = useOrganizationList({ userMemberships: { infinite: true } });
    // Clerk's own profile screen, opened in the app (state §0.168): the password
    // link went to a fixed https://accounts.clerk.dev — not this app's account
    // page on either instance (deep-yak-16.accounts.dev on dev,
    // accounts.salespipelinetracker.com on prod).
    const { openUserProfile } = useClerk();
    const [profilePanelTab, setProfilePanelTab] = useState('profile');
    const [profileSaving, setProfileSaving]     = useState(false);
    const [profileError, setProfileError]       = useState('');

    const userInitials = (currentUser || 'A').split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2);

    const panelInput = { width: '100%', padding: '0.5rem 0.75rem', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.875rem', fontFamily: T.sans, boxSizing: 'border-box', background: T.bg, color: T.ink, outline: 'none' };
    const panelLabel = { fontSize: '0.75rem', fontWeight: 600, color: T.inkMid, display: 'block', marginBottom: 4, fontFamily: T.sans };

    // ── Tab definitions (conditional visibility) ─────────────
    // A Technician is a field user: the server refuses every CRM endpoint for
    // them, so showing those tabs would only surface errors. Dispatch is the one
    // surface they need, scoped to their own jobs.
    // None until whose session this is and their org's settings were read: before that these are the defaults and a Sales Rep's.
    const tabs = !areRead(loads, ORG_LOADS) ? [] : isTechnician ? [
        { id: 'dispatch', label: 'My Jobs' },
    ] : [
        { id: 'home',         label: 'Home'         },
        { id: 'pipeline',     label: 'Pipeline'     },
        { id: 'accounts',     label: 'Accounts'     },
        { id: 'tasks',        label: 'Tasks'        },
        { id: 'contacts',     label: 'Contacts'     },
        ...(settings.leadsEnabled  !== false ? [{ id: 'leads',        label: 'Leads'        }] : []),
        ...(settings.quotesEnabled !== false ? [{ id: 'quotes',       label: 'Quotes'       }] : []),
        // The module on AND a role that runs it (canUseDispatch, §0.152) — not every
        // role whenever the module is on: a sales rep only where the org opens it.
        ...(canUseDispatch(userRole, settings) ? [{ id: 'dispatch',     label: 'Dispatch'     }] : []),
        { id: 'documents',    label: 'Documents'    },
        { id: 'reports',      label: 'Reports'      },
        ...((isAdmin || isManager) ? [{ id: 'salesManager', label: 'Sales Manager' }] : []),
        ...(isAdmin             ? [{ id: 'settings',     label: 'Settings'     }] : []),
    ];

    // ── Profile panel logic ──────────────────────────────────
    const DEFAULT_PREFS = {
        stageChanged:       { enabled: true,  mode: 'instant' },
        dealAssigned:       { enabled: true,  mode: 'instant' },
        opportunityCreated: { enabled: true,  mode: 'instant' },
        opportunityUpdated: { enabled: false, mode: 'digest'  },
        dealClosed:         { enabled: true,  mode: 'instant' },
        commentAdded:       { enabled: true,  mode: 'instant' },
        taskDigest:         { enabled: true,  mode: 'digest'  },
        overdueTaskNudge:   { enabled: true,  mode: 'digest'  },
        dealSilent:         { enabled: true,  mode: 'instant' },
        dealStuck:          { enabled: true,  mode: 'instant' },
        closeLapsed:        { enabled: true,  mode: 'instant' },
        dealMomentum:       { enabled: true,  mode: 'instant' },
        // A rep's own switch for the win-chance alert (AI scoring batch 2C — Jeff, 17 Nov, Q3): on by default, as the
        // server's DEFAULT_PREFS (pipeline-alerts.mjs) has always had it.
        scoreDropAlert:     { enabled: true,  mode: 'instant' },
        managerAlerts:      { enabled: true,  mode: 'instant' },
        quoteApproved:      { enabled: true,  mode: 'instant' },
        quoteRejected:      { enabled: true,  mode: 'instant' },
        quotePending:       { enabled: true,  mode: 'instant' },
        agreementRenewal:   { enabled: true,  mode: 'instant' },
    };
    const ALERT_LABELS = {
        stageChanged: 'Deal stage changed', dealAssigned: 'Deal assigned to me',
        opportunityCreated: 'New opportunity created', opportunityUpdated: 'Opportunity updated',
        dealClosed: 'Deal closed (Won or Lost)', commentAdded: 'Comment added to deal',
        taskDigest: 'Daily task digest', overdueTaskNudge: 'Overdue task reminder',
        dealSilent: 'Deal gone silent (no activity 14d)', dealStuck: 'Deal stuck in stage too long',
        closeLapsed: 'Close date lapsed', dealMomentum: 'Deal momentum (stage advance)',
        scoreDropAlert: 'Win chance fell to Critical',
        managerAlerts: 'Manager escalation alerts', quoteApproved: 'Quote approved',
        // The stored key stays 'quoteRejected'; the step is a send-back since §0.156.
        // "Quote accepted by customer" is gone: nothing ever sent it (guide §18b50).
        quoteRejected: 'Quote sent back', quotePending: 'Quote waiting for my approval',
        agreementRenewal: 'Maintenance agreement expiring (Dispatch)',
    };
    // The heading above the first switch of its group: every role's first quote switch is "Quote approved" (§0.158).
    const ALERT_HEADS = { dealSilent: 'Pipeline health alerts', quoteApproved: 'Quote alerts', agreementRenewal: 'Dispatch alerts' };

    const prefs        = myProfile?.notificationPrefs || DEFAULT_PREFS;
    const digestTime   = myProfile?.digestTime || '08:00';
    const browserZone  = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const userTimezone = myProfile?.timezone || browserZone;

    // The member's own row, partial (state §0.196): the server merges what is not sent
    // (mergeForUpdate), so only what changed goes — the whole cached row re-sent a stale
    // First and Last on every toggle, undoing a rename made elsewhere. A refusal is shown
    // and undone, not only logged. The stored row is adopted (the shape of ReportsTab's
    // pinned-report save), and its name goes into the roster on screen too (UsersDetail's
    // map): currentUser is the profile's name, and Home, Reports and a Manager's reps list
    // find "me" in settings.users by it, so a First/Last rename reaches the header and the
    // roster at once. Records keep the name they were saved with (a deal's salesRep).
    // The member's own saves go one after the other: the server merges the fields each names (state §0.406), so two
    // presses of one field — the alert switches are one value — land in the order they were made.
    const turnRef = useRef(Promise.resolve());
    const takeTurn = () => {
        const before = turnRef.current;
        let over;
        turnRef.current = new Promise((r) => { over = r; });
        return before.then(() => over);
    };
    // Answers true when it landed, false when nothing was written, nothing when that is not known.
    const saveProfile = async (updates) => {
        if (!myProfile?.id) { setProfileError('Your profile has not loaded yet — try again in a moment.'); return false; }
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        const undo = Object.fromEntries(Object.keys(updates).map((k) => [k, myProfile[k]]));
        setProfileError('');
        setProfileSaving(true);
        setMyProfile(prev => ({ ...(prev||{}), ...updates }));
        const over = await takeTurn();
        try {
            if (!stillOrg(askedOrg)) return false;
            const res = await dbFetch('/.netlify/functions/users?me=true', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: myProfile.id, ...updates }),
            });
            // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a refusal in the server's words with
            // their ref, else "The server returned N."; a landed answer that cannot be read keeps the change as sent.
            // Only a 4xx in the server's words wrote nothing — put back; any other answer may have saved: kept as typed,
            // said as maybe (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe).
            if (!res.ok) {
                const body = await res.json().catch(() => null);
                if (!stillOrg(askedOrg)) return;
                const w = writeRefusal(res, body, 'Your profile');
                if (w.unknown) { setProfileError(w.words); return; }
                setMyProfile(prev => ({ ...(prev||{}), ...undo }));
                setProfileError(`Not saved — ${w.words}`);
                return false;
            }
            const data = await res.json().catch(() => ({}));
            if (!stillOrg(askedOrg)) return;
            if (data.user) {
                setMyProfile(prev => ({ ...(prev||{}), ...data.user }));
                setSettings(prev => ({ ...prev, users: (prev.users||[]).map(u => u.id === data.user.id ? { ...u, name: data.user.name } : u) }));
            }
            return true;
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            setProfileError(maybeSaid('Your profile', 'saved', failureWords(err)));   // a throw proves nothing: kept as typed (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe)
        } finally {
            over();
            setProfileSaving(false);
        }
    };

    const togglePref = (alertType, field, value) => {
        saveProfile({ notificationPrefs: { ...prefs, [alertType]: { ...(prefs[alertType] || DEFAULT_PREFS[alertType]), [field]: value } } });
    };

    // A save the member never made, so nothing is said of it.
    const saveQuietly = async (me, change) => {
        const askedOrg = requestOrg();   // an answer for an org switched away from changes nothing
        const over = await takeTurn();
        try {
            if (!stillOrg(askedOrg)) return;
            const res = await dbFetch('/.netlify/functions/users?me=true', {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: me.id, ...change }),
            });
            if (!res.ok) throw new Error(await readRefusal(res));
            if (!stillOrg(askedOrg)) return;
            setMyProfile(prev => (prev && prev.id === me.id ? { ...prev, ...change } : prev));
        } catch (err) { console.error(`Your ${Object.keys(change)} was not saved:`, failureWords(err)); } finally { over(); }
    };
    // The browser's time zone, kept with the member's row as the panel opens (the digest's hour is theirs): until it lands the
    // Notifications tab names the zone stored, and it is asked once a page load for an org and a zone, never again at each open.
    const zoneAskedRef = useRef('');
    useEffect(() => {
        if (!showProfilePanel || !myProfileHere?.id || !browserZone || myProfileHere.timezone === browserZone) return;
        const ask = `${activeOrgId} ${browserZone}`;
        if (zoneAskedRef.current === ask) return;
        zoneAskedRef.current = ask;
        saveQuietly(myProfileHere, { timezone: browserZone });
    }, [showProfilePanel, myProfileHere?.id, activeOrgId]);   // eslint-disable-line react-hooks/exhaustive-deps

    // The address they sign in with is changed in Clerk (state §0.407; Jeff, 15 Dec, Q52: "A"), and their row here follows it:
    // named once a page load for an org and an address — the server asks Clerk itself before it takes it (users.mjs PUT ?me).
    const signInEmail = clerkUser?.primaryEmailAddress?.emailAddress || '';
    const followAskedRef = useRef(new Set());
    useEffect(() => {
        const email = signInEmail.toLowerCase(), ask = `${activeOrgId} ${email}`;
        if (!email || !myProfileHere?.id || String(myProfileHere.email || '').toLowerCase() === email || followAskedRef.current.has(ask)) return;
        followAskedRef.current.add(ask);
        saveQuietly(myProfileHere, { email });
    }, [signInEmail, myProfileHere?.id, myProfileHere?.email, activeOrgId]);   // eslint-disable-line react-hooks/exhaustive-deps

    const workEmail = emailOrNull(myProfileHere?.email) || signInEmail;   // the row's; the sign-in's where it has none

    // The Profile tab's form: the row as stored under what is typed (profileForm.js); typed work goes with the panel.
    const shown  = profileShown(myProfileHere, profileForm);
    const toSave = profileSaveOf(profileForm, shown);
    const nothingToSave = Object.keys(toSave).length === 0;
    const unprovenRef = useRef({});   // what went out and is not known to have landed or been refused
    const panelOpenRef = useRef(showProfilePanel); panelOpenRef.current = showProfilePanel;
    const saveProfileForm = async () => {
        const askedOrg = requestOrg();
        unprovenRef.current = { ...unprovenRef.current, ...toSave };
        const landed = await saveProfile(toSave);
        if (!stillOrg(askedOrg) || landed === undefined) return;
        unprovenRef.current = stillTyped(unprovenRef.current, toSave);
        // Landed: typed no more. Refused once the panel was closed: it goes as typed work does at a close.
        if (landed || !panelOpenRef.current) setProfileForm(p => stillTyped(p, toSave));
    };
    useEffect(() => { if (!showProfilePanel) setProfileForm(p => keptOnClose(p, unprovenRef.current)); }, [showProfilePanel]);   // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => { unprovenRef.current = {}; }, [activeOrgId]);

    // The one Connect every surface uses (calendarConnect.js, state §0.160): the
    // signed-in start answers with the provider's page. Who connects and to which
    // org are the server's to say — nothing here names them.
    const startCalendarConnect = useCalendarConnect();
    const connectCalendar = () => startCalendarConnect({ provider: 'google', scope: 'user', from: 'profile' });

    // The connection RECORD (which account, since when, and its id) as opposed to
    // the derived `calendarConnected` boolean. Fetched only when the tab is opened
    // — this panel is on every screen, so loading it eagerly would cost a request
    // per page load for a tab most users never touch.
    const [calConn, setCalConn] = useState(null);
    const [calConnLoaded, setCalConnLoaded] = useState(false);
    const [disconnecting, setDisconnecting] = useState(false);
    const [calActionErrorKept, setCalActionError] = useState('');
    // A Disconnect that landed is known (state §0.249, review fixes, round 2): the tab says "Disconnected" whatever the
    // re-read after it does — never "Connected · syncing" over a connection just deleted. This org's only.
    const [calDisconnectedKept, setCalDisconnected] = useState(false);
    // The org the two above were kept for (state §0.249, review fixes, round 4). The header is not remounted by a switch,
    // and its effects below forget both only after the switch's own render has painted. Until this names the org on
    // screen, that render draws neither: no "Disconnected" and no "Not disconnected — …" of the last org.
    const [calTabOrg, setCalTabOrg] = useState(activeOrgId);
    const calTabHere = !!activeOrgId && calTabOrg === activeOrgId;
    const calActionError = calTabHere ? calActionErrorKept : '';
    const calDisconnected = calTabHere && calDisconnectedKept;
    // No connection known and none read — the read failed, or one is in flight (state §0.249, review fixes): the tab
    // says it could not be read, or is checking — never "Not connected", OFF or "Connect Google Calendar" — and offers
    // Refresh. A calendar never read in this org is unread too (round 3): "Checking…" until its first read lands.
    const calUnread = !calendarConnected && !calDisconnected && (!!calendarError || calendarLoading || !calendarRead);

    const loadCalConnection = React.useCallback(async () => {
        const askedOrg = requestOrg();   // an answer for an org switched away from is dropped (state §0.173)
        try {
            const res = await dbFetch('/.netlify/functions/calendar-connections');
            if (!stillOrg(askedOrg)) return;
            if (!res.ok) { setCalConnLoaded(true); return; }
            const data = await res.json();
            if (!stillOrg(askedOrg)) return;
            setCalConn((data.userConnections || [])[0] || null);
        } catch (e) { /* status falls back to the derived boolean */ }
        if (stillOrg(askedOrg)) setCalConnLoaded(true);
    }, []);

    useEffect(() => {
        if (showProfilePanel && profilePanelTab === 'calendar' && !calConnLoaded) loadCalConnection();
    }, [showProfilePanel, profilePanelTab, calConnLoaded, loadCalConnection]);
    // A calendar never read in this org (state §0.249, review fixes, round 3): the Calendar tab starts a read when none
    // has landed and none is in flight — Home's effect reads only on Home. A failed one keeps its words until Refresh.
    useEffect(() => {
        if (showProfilePanel && profilePanelTab === 'calendar' && !calendarRead && !calendarLoading && !calendarError && fetchCalendarEvents) fetchCalendarEvents();
    }, [showProfilePanel, profilePanelTab, calendarRead, calendarLoading, calendarError]);

    // Landing back from a calendar Connect that started on Home or in this panel
    // (state §0.97, item 30): App.jsx opens the panel; this selects the Calendar
    // tab so the outcome line is in view, and clears it once the panel closes.
    // A message's "Manage notification preferences" (state §0.237): App opens the panel and asks for its tab.
    useEffect(() => {
        if (showProfilePanel && profileTabAsk) { setProfilePanelTab(profileTabAsk); setProfileTabAsk(null); }
    }, [showProfilePanel, profileTabAsk, setProfileTabAsk]);
    const returnedHere = calendarReturnSurface(calConnectResult, userRole === 'Admin') === 'profile';
    useEffect(() => {
        if (returnedHere && showProfilePanel) setProfilePanelTab('calendar');
    }, [returnedHere, showProfilePanel]);
    useEffect(() => {
        if (returnedHere && !showProfilePanel && calConnLoaded) setCalConnectResult(null);
    }, [returnedHere, showProfilePanel, calConnLoaded, setCalConnectResult]);
    // Read again each time the panel opens (state §0.415): it was read once a page, and a calendar disconnected in Settings since
    // stood here as connected.
    useEffect(() => {
        if (showProfilePanel) { setCalConn(null); setCalConnLoaded(false); }
    }, [showProfilePanel]);

    // The caller's personal email-logging address (state §0.91): BCC it and the
    // email is logged as an activity owned by them. Fetched only when the tab is
    // opened, like the calendar record above. { address, myAddress, configured }.
    const [myBcc, setMyBcc] = useState(null);
    const [myBccLoaded, setMyBccLoaded] = useState(false);
    const [myBccCopied, setMyBccCopied] = useState(false);
    const loadMyBcc = React.useCallback(async () => {
        const askedOrg = requestOrg();   // an answer for an org switched away from is dropped (state §0.173)
        try {
            const res = await dbFetch('/.netlify/functions/email-inbound');
            // The ok check first (state §0.249): the server's words with their ref, else "The server returned N." — an
            // answer that cannot be read said as such, never "Email logging is not available on this site.".
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            if (!stillOrg(askedOrg)) return;
            setMyBcc(data && typeof data === 'object' ? data : { configured: false, myAddress: null, error: 'Its answer could not be read.' });
        } catch (e) { if (!stillOrg(askedOrg)) return; setMyBcc({ configured: false, myAddress: null, error: failureWords(e) }); }
        setMyBccLoaded(true);
    }, []);
    useEffect(() => {
        if (showProfilePanel && profilePanelTab === 'email' && !myBccLoaded) loadMyBcc();
    }, [showProfilePanel, profilePanelTab, myBccLoaded, loadMyBcc]);
    // The panel's calendar record and email-logging addresses are this org's
    // (state §0.173): a switch forgets them, and the tab loads the new org's when
    // it is next shown — at once, if it is open. Both were loaded once and kept:
    // after a switch the Email logging tab showed, and copied, the last org's
    // addresses, and mail BCC'd to them was filed in that org (observed: QA's
    // address under Accelerep Test).
    useEffect(() => {
        setCalConn(null); setCalConnLoaded(false);
        setMyBcc(null); setMyBccLoaded(false); setMyBccCopied(false);
    }, [activeOrgId]);
    // A refusal belongs to the save that drew it: gone when the panel closes, and on an org switch (the header is
    // not remounted). One that came after the close is said when the panel opens (state §0.401).
    useEffect(() => { if (!showProfilePanel) setProfileError(''); }, [showProfilePanel]);
    useEffect(() => { setProfileError(''); }, [activeOrgId]);
    // The calendar Disconnect's refusal likewise (state §0.249, review fixes): one org's words never stand on another
    // org's Calendar tab, nor hide its calendarError.
    useEffect(() => { setCalActionError(''); }, [showProfilePanel, activeOrgId]);
    // A landed Disconnect is the org's it was pressed in: a switch forgets it, as it does calendarConnected.
    useEffect(() => { setCalDisconnected(false); }, [activeOrgId]);
    useEffect(() => { setCalTabOrg(activeOrgId); }, [activeOrgId]);   // the same commit as the two resets above (round 4)
    const copyMyBcc = async () => {
        if (!myBcc?.myAddress) return;
        try { await navigator.clipboard.writeText(myBcc.myAddress); setMyBccCopied(true); setTimeout(() => setMyBccCopied(false), 1800); }
        catch { setMyBccCopied(false); }
    };

    // The ok check first (state §0.249, docs/design/refusal-sweep Part 12): a refusal in the server's words with their
    // ref, else "The server returned N."; a thrown failure in plain words. The header is not remounted by an org switch,
    // so an answer for the org switched away from changes nothing.
    const disconnectCalendar = async () => {
        if (!calConn || calendarLoading) return;   // not while a read is in flight (round 3): its answer would be stale
        const askedOrg = requestOrg();
        setDisconnecting(true);
        setCalActionError('');
        let gone = false;   // the DELETE landed: what fails after it is no reason to say it may not have
        try {
            const res = await dbFetch(
                `/.netlify/functions/calendar-connections?id=${encodeURIComponent(calConn.id)}&scope=user`,
                { method: 'DELETE' });
            // Only a 4xx in the server's words disconnected nothing; any other answer may have (state §0.261, the unknown-save rule — Jeff's Q2: an answer that proves nothing keeps the change, said as maybe).
            if (!res.ok) {
                const body = await res.json().catch(() => null);
                // Gone already (state §0.271): an earlier Disconnect landed — done, below, as one that answered.
                if (!landedBefore(res.status, body)) {
                    const w = writeRefusal(res, body, 'The calendar', 'disconnected');
                    if (stillOrg(askedOrg)) setCalActionError(w.unknown ? w.words : `Not disconnected — ${w.words}`);
                    return;
                }
            }
            if (!stillOrg(askedOrg)) return;
            gone = true;
            setCalConn(null);
            setCalConnectResult((r) => calendarOutcomeAfter(r, { provider: calConn.provider, scope: 'user' }));   // "connected" goes with it, here and on Connected apps (state §0.415)
            // No read sent before the DELETE lands after it (round 3): its answer — connected, the deleted connection's
            // events — is dropped, and the re-read below is the one kept.
            dropCalendarReads();
            // The connection is gone, whatever the re-read does (state §0.249, review fixes, round 2): not connected at
            // once, its events with it, app-wide — a re-read that fails leaves "Disconnected" and its words, never the
            // connection just deleted still "Connected · syncing".
            setCalendarConnected(false);
            setCalendarEvents([]);
            setCalDisconnected(true);
            // Re-fetch rather than assuming, so Home and the status strip read the
            // server's word together.
            if (fetchCalendarEvents) await fetchCalendarEvents();
        } catch (e) {
            if (stillOrg(askedOrg) && !gone) setCalActionError(maybeSaid('The calendar', 'disconnected', failureWords(e)));   // a throw proves nothing (§0.261)
        } finally {
            setDisconnecting(false);
        }
    };

    const panelTabBtn = (tab, label) => (
        <button onClick={() => setProfilePanelTab(tab)} style={{
            padding: '0.5rem 1rem', border: 'none',
            borderBottom: profilePanelTab === tab ? `2px solid ${T.ink}` : '2px solid transparent',
            cursor: 'pointer', fontFamily: T.sans, background: 'transparent',
            fontSize: '0.8125rem', fontWeight: profilePanelTab === tab ? 700 : 500,
            color: profilePanelTab === tab ? T.ink : T.inkMid, transition: 'all 0.15s',
        }}>{label}</button>
    );

    // ─────────────────────────────────────────────────────────
    return (
        <>
        {/* ── Single 48px flat header bar ──────────────────── */}
        <header style={{
            height: 48, background: T.surfaceInk,
            display: 'flex', alignItems: 'center',
            padding: '0 20px', gap: 0, flexShrink: 0,
            fontFamily: T.sans, position: 'sticky', top: 0, zIndex: 150,
        }}>

            {/* LEFT: wordmark */}
            <div style={{ fontSize: 14, fontWeight: 700, letterSpacing: 1.4, color: T.gold, flexShrink: 0, marginRight: 24, userSelect: 'none' }}>
                ACCELEREP
            </div>

            {/* CENTER: nav tabs — overflow:hidden + minWidth:0 prevents tabs from pushing the RIGHT group off screen */}
            <div style={{ display: 'flex', alignItems: 'stretch', flex: 1, height: 48, overflow: 'hidden', minWidth: 0 }}>
                {tabs.map(tab => {
                    const active = activeTab === tab.id;
                    return (
                        <button key={tab.id} onClick={() => setActiveTab(tab.id)}
                            style={{
                                position: 'relative', padding: '0 10px', height: 48,
                                border: 'none',
                                borderBottom: active ? `2px solid ${T.gold}` : '2px solid transparent',
                                background: 'transparent',
                                color: active ? '#fbf8f3' : 'rgba(230,221,208,0.55)',
                                fontSize: 12, fontWeight: active ? 600 : 400,
                                cursor: 'pointer', fontFamily: T.sans,
                                transition: 'color 120ms, border-color 120ms',
                                whiteSpace: 'nowrap', flexShrink: 0,
                            }}
                            onMouseEnter={e => { if (!active) e.currentTarget.style.color = 'rgba(230,221,208,0.85)'; }}
                            onMouseLeave={e => { if (!active) e.currentTarget.style.color = 'rgba(230,221,208,0.55)'; }}>
                            {tab.label}
                            {tab.id === 'tasks' && <TasksBadges overdue={overdueTaskCount} mentions={mentionCount} />}
                        </button>
                    );
                })}
                {(isReadOnly || isDispatcher(userRole)) && (
                    <div style={{ display: 'flex', alignItems: 'center', marginLeft: 8, fontSize: 11, color: 'rgba(255,255,255,0.4)', fontWeight: 600, fontStyle: 'italic' }}>
                        👁 {isReadOnly ? 'View Only' : 'CRM view only'}
                    </div>
                )}
            </div>

            {/* RIGHT: search + bell + avatar */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>

                {/* Search — plain icon button */}
                <button
                    onClick={() => setShowSearchResults(true)}
                    title="Search (⌘K)"
                    aria-label="Search"
                    style={{
                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                        width: 32, height: 32,
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '50%', cursor: 'pointer',
                        color: 'rgba(230,221,208,0.75)',
                        flexShrink: 0, transition: 'background 120ms',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.10)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
                        <circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L13 13" strokeLinecap="round"/>
                    </svg>
                </button>

                {/* Search palette — centered overlay */}
                {showSearchResults && (
                    <>
                    <div onClick={() => { setShowSearchResults(false); setGlobalSearch(''); }}
                        style={{ position: 'fixed', inset: 0, zIndex: 1199, background: 'rgba(28,25,23,0.45)', backdropFilter: 'blur(2px)' }}/>
                    <div onClick={e => e.stopPropagation()}
                        style={{
                            position: 'fixed', top: '15vh', left: '50%', transform: 'translateX(-50%)',
                            width: 'min(620px, 92vw)', maxHeight: '70vh', overflow: 'hidden',
                            background: T.surface, border: `1px solid ${T.border}`,
                            borderRadius: 12, boxShadow: '0 24px 64px rgba(0,0,0,0.22)',
                            zIndex: 1200, display: 'flex', flexDirection: 'column',
                        }}>
                        {/* Input row */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px', borderBottom: `1px solid ${T.border}` }}>
                            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke={T.inkMuted} strokeWidth="1.5">
                                <circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5L13 13" strokeLinecap="round"/>
                            </svg>
                            <input
                                autoFocus
                                className="global-search-input"
                                type="text"
                                placeholder="Search accounts, contacts, deals…"
                                value={globalSearch}
                                onChange={e => setGlobalSearch(e.target.value)}
                                onKeyDownCapture={searchKeys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!searchKeys.listId} aria-controls={searchKeys.listId} aria-activedescendant={searchKeys.activeId}
                                onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented && !escapeBlocked('search')) { e.preventDefault(); setShowSearchResults(false); setGlobalSearch(''); } }}
                                style={{ flex: 1, border: 'none', background: 'transparent', outline: 'none', fontSize: 15, color: T.ink, padding: 0, fontFamily: T.sans }}
                            />
                            {globalSearch && (
                                <button onClick={() => setGlobalSearch('')}
                                    style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: 18, padding: 0, lineHeight: 1 }}>×</button>
                            )}
                            <span style={{ fontSize: 11, color: T.inkMuted, padding: '2px 6px', borderRadius: 4, border: `1px solid ${T.border}`, background: T.surface2, fontFamily: 'monospace', flexShrink: 0 }}>Esc</span>
                        </div>
                        {/* Results */}
                        <div style={{ overflowY: 'auto', flex: 1 }} {...searchKeys.list}>
                        {/* Only punctuation typed is no search yet: the matcher reads it as nothing (state §0.194). */}
                        {!searchKey(globalSearch) ? (
                            <div style={{ padding: 32, textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>
                                Start typing to search accounts, contacts, and deals…
                            </div>
                        ) : (
                        <div className="spt-search-results">
                            {(() => {
                                // The shared matcher (state §0.194): five a group (Jeff, 9 Oct: "Keep 5 per group"), best first, the rest announced.
                                // A record merged into another is listed nowhere (state §0.209): the live ones only; the app's lists keep every row.
                                const { shown: mA, more: moreA } = matchSearch(unarchived(accounts), globalSearch, { text: a => a.name, also: a => [a.accountOwner], limit: 5 });
                                const { shown: mC, more: moreC } = matchSearch(unarchived(contacts), globalSearch, { text: c => (c.firstName||'')+' '+(c.lastName||''), also: c => [c.company, c.email], limit: 5 });
                                const { shown: mO, more: moreO } = matchSearch(opportunities, globalSearch, { text: o => o.opportunityName || o.account, also: o => [o.account], limit: 5 });
                                // A name typed in full that only a record merged into another has (state §0.209): one line naming the record it was
                                // merged into, which opens it — never the merged-away record (pickLink.js mergedInto; the account picker's rule).
                                const gA = mergedInto(globalSearch, accounts);
                                const gC = mergedInto(globalSearch, contacts, c => `${c.firstName || ''} ${c.lastName || ''}`);
                                const lineA = gA && !mA.some(a => a.id === gA.into?.id) ? gA : null;
                                const lineC = gC && !mC.some(c => c.id === gC.into?.id) ? gC : null;
                                // What decides each group and the empty answer.
                                const noHits = !mA.length && !mC.length && !mO.length && !lineA && !lineC;
                                const showA = mA.length > 0 || !!lineA;
                                const showC = mC.length > 0 || !!lineC;
                                const unread = unreadWords(loads, ['accounts', 'contacts', 'opportunities']);   // what the search could not look in (state §0.294)
                                if (noHits && unread) return <div role="status" style={{ padding: '1.5rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>{unread}</div>;
                                if (noHits) return <div style={{ padding: '1.5rem', textAlign: 'center', color: T.inkMuted, fontSize: 13, fontFamily: T.sans }}>No results found</div>;
                                return (
                                    <>
                                        {unread && <div role="status" style={{ padding: '8px 12px', color: T.warn, fontSize: 12, fontFamily: T.sans }}>{unread}</div>}
                                        {showA && <div><SearchGroup label="Accounts"/>{mA.map(a => { const od = openDealsOf.get(a.id) || 0; const sub = [parentLabel(a, accountsById.get(a.parentAccountId)), accountOwnerLine(a), od > 0 ? `${od} open deal${od>1?'s':''}` : ''].filter(Boolean).join(' · '); return <SearchRow key={'sa-'+a.id} row={searchKeys.row('a:'+a.id)} primary={a.name} secondary={sub || undefined} meta="Account" onClick={() => { setGlobalSearch(''); setShowSearchResults(false); setActiveTab('accounts'); { const askedOrg = requestOrg(); setTimeout(() => { if (stillOrg(askedOrg)) setViewingAccount(a); }, 100); } }}/>; })}{lineA && <MergedSearchLine line={lineA} noun="account" meta="Account" onOpen={() => { setGlobalSearch(''); setShowSearchResults(false); setActiveTab('accounts'); { const askedOrg = requestOrg(); setTimeout(() => { if (stillOrg(askedOrg)) setViewingAccount(lineA.into); }, 100); } }} row={searchKeys.row('ma')}/>}{moreA > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 12px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{moreA} more — keep typing</div>}</div>}
                                        {showC && <div><SearchGroup label="Contacts"/>{mC.map(c => <SearchRow key={'sc-'+c.id} row={searchKeys.row('c:'+c.id)} primary={`${c.firstName} ${c.lastName}`} secondary={[c.title,c.company].filter(Boolean).join(' · ')} meta="Contact" onClick={() => { setGlobalSearch(''); setShowSearchResults(false); setActiveTab('contacts'); { const askedOrg = requestOrg(); setTimeout(() => { if (stillOrg(askedOrg)) setViewingContact(c); }, 100); } }}/>)}{lineC && <MergedSearchLine line={lineC} noun="contact" meta="Contact" onOpen={() => { setGlobalSearch(''); setShowSearchResults(false); setActiveTab('contacts'); { const askedOrg = requestOrg(); setTimeout(() => { if (stillOrg(askedOrg)) setViewingContact(lineC.into); }, 100); } }} row={searchKeys.row('mc')}/>}{moreC > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 12px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{moreC} more — keep typing</div>}</div>}
                                        {mO.length > 0 && <div><SearchGroup label="Opportunities"/>{mO.map(o => <SearchRow key={'so-'+o.id} row={searchKeys.row('o:'+o.id)} primary={o.opportunityName || o.account || 'Unnamed'} secondary={`${o.account} · ${o.stage}`} meta={`$${(o.arr||0).toLocaleString()}`} onClick={() => { setGlobalSearch(''); setShowSearchResults(false); setActiveTab('pipeline'); { const askedOrg = requestOrg(); setTimeout(() => { if (!stillOrg(askedOrg)) return; setEditingOpp(o); setShowModal(true); }, 150); } }}/>)}{moreO > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 12px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{moreO} more — keep typing</div>}</div>}
                                    </>
                                );
                            })()}
                        </div>
                        )}
                        </div>
                    </div>
                    </>
                )}

                {/* Bell — its list closes on a click outside it (state §0.230; Jeff, 4 Nov: "Close on
                    outside click"): it never closed by itself, and with it open no shortcut fires. */}
                <div ref={bellRef} style={{ position: 'relative' }}>
                    <button onClick={() => setShowNotifications(!showNotifications)}
                        style={{ background: notifications.length > 0 ? T.danger : 'transparent', color: T.surfaceInkFg, border: 'none', borderRadius: T.r, width: 32, height: 32, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, position: 'relative', transition: 'background 150ms' }}
                        onMouseEnter={e => { if (!notifications.length) e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
                        onMouseLeave={e => { if (!notifications.length) e.currentTarget.style.background = 'transparent'; }}>
                        <Icon name="bell" size={16} color="rgba(230,221,208,0.75)"/>
                        {notifications.length > 0 && (
                            <span style={{ position: 'absolute', top: -3, right: -3, background: T.warn, color: '#fff', borderRadius: '50%', width: 14, height: 14, fontSize: 8, fontWeight: 700, display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: T.sans }}>
                                {notifications.length}
                            </span>
                        )}
                    </button>
                    {showNotifications && (
                        <div style={{ position: isMobile ? 'fixed' : 'absolute', top: isMobile ? 0 : 40, right: 0, left: isMobile ? 0 : 'auto', bottom: isMobile ? 0 : 'auto', background: T.surface, border: `1px solid ${T.border}`, borderRadius: 6, boxShadow: '0 8px 24px rgba(42,38,34,0.14)', minWidth: isMobile ? 'unset' : 350, maxWidth: isMobile ? 'unset' : 400, maxHeight: isMobile ? '100%' : 500, overflow: 'hidden', display: 'flex', flexDirection: 'column', zIndex: 1000, fontFamily: T.sans }}>
                            {/* The dropdown clips and this box scrolls, so the scrollbar keeps the rounded corners (state §0.213). */}
                            <div style={{ overflowY: 'auto', flex: '1 1 auto', minHeight: 0 }}>
                            <div style={{ padding: '0.875rem 1rem', borderBottom: `1px solid ${T.border}`, fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 13, color: T.ink }}>
                                <span>Notifications ({notifications.length})</span>
                                <button onClick={() => setShowNotifications(false)} style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 18, padding: 0, lineHeight: 1 }}>×</button>
                            </div>
                            {bellUnread && notifications.length > 0 && <div role="status" style={{ padding: '0.625rem 1rem', color: T.warn, fontSize: 12, borderBottom: `1px solid ${T.border}` }}>{bellUnread}</div>}
                            {notifications.length === 0
                                ? <div style={{ padding: '2rem', textAlign: 'center', color: T.inkMuted, fontSize: 13 }}>{bellUnread || 'No notifications'}</div>
                                : notifications.map(n => (
                                    <div key={n.id} style={{ padding: '0.875rem 1rem', borderBottom: `1px solid ${T.border}`, cursor: 'pointer', transition: 'background 0.15s' }}
                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2} onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                        onClick={() => openEntry(n)}>
                                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                                            <span style={{ fontSize: 14 }}>{n.type === 'danger' ? '🔴' : n.type === 'warning' ? '⚠️' : 'ℹ️'}</span>
                                            <div style={{ flex: 1, fontSize: 13, color: T.ink, lineHeight: 1.5 }}>{n.message}</div>
                                        </div>
                                    </div>
                                ))
                            }
                            </div>
                        </div>
                    )}
                </div>

                {/* Avatar → profile panel */}
                <div style={{ position: 'relative' }}>
                    <div onClick={() => { setShowProfilePanel(v => !v); setProfilePanelTab('profile'); }}
                        title={`${currentUser} · click for profile`}
                        style={{ width: 30, height: 30, borderRadius: '50%', background: _avatarBg(currentUser), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, cursor: 'pointer', userSelect: 'none', flexShrink: 0, border: showProfilePanel ? `2px solid ${T.gold}` : '2px solid transparent', transition: 'border-color 150ms' }}>
                        {userInitials}
                    </div>

                    {/* Profile panel */}
                    {showProfilePanel && (
                        <>
                        <div style={{ position: 'fixed', inset: 0, zIndex: 1099 }} onClick={() => setShowProfilePanel(false)}/>
                        <div className="spt-profile-panel" style={{ position: isMobile ? 'fixed' : 'fixed', top: isMobile ? 0 : 56, right: isMobile ? 0 : 16, left: isMobile ? 0 : 'auto', bottom: isMobile ? 0 : 'auto', width: isMobile ? '100%' : 420, background: T.surface, borderRadius: isMobile ? 0 : 6, border: `1px solid ${T.border}`, boxShadow: '0 12px 40px rgba(42,38,34,0.18)', zIndex: 1100, maxHeight: isMobile ? 'none' : 'calc(100vh - 72px)', display: 'flex', flexDirection: 'column', overflow: 'hidden', fontFamily: T.sans }} onClick={e => e.stopPropagation()}>

                            {/* Panel header */}
                            {/* flexWrap: with two orgs the Clerk switcher renders the full org
                                name, and one chip wider than the space beside the identity block
                                overflowed the 420px panel — Sign out scrolled off behind a
                                horizontal scrollbar (Jeff, prod, "Dispatch Demo Group"). Now the
                                action group drops to its own line when it does not fit (0.62). */}
                            <div style={{ background: T.surfaceInk, padding: '1.25rem 1.5rem', display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                                <div style={{ width: 44, height: 44, borderRadius: '50%', background: _avatarBg(currentUser), color: '#fef4e6', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18, fontWeight: 700, flexShrink: 0 }}>{userInitials}</div>
                                <div style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                                    <div style={{ color: T.surfaceInkFg, fontWeight: 700, fontSize: 15, fontFamily: T.sans }}>{currentUser}</div>
                                    <div style={{ color: T.inkMuted, fontSize: 12, marginTop: 2, fontFamily: T.sans }}>{signInEmail}</div>
                                    <div style={{ marginTop: 4 }}>
                                        {myProfileHere && <span style={{ background: 'rgba(200,185,154,0.18)', color: T.gold, fontSize: 9.5, fontWeight: 700, padding: '2px 8px', borderRadius: T.r, textTransform: 'uppercase', letterSpacing: '0.05em', fontFamily: T.sans, border: '1px solid rgba(200,185,154,0.3)' }}>
                                            {userRole === 'User' ? 'Sales Rep' : userRole}
                                        </span>}
                                    </div>
                                </div>
                                <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                    <button onClick={() => { setQuickLogOpen(v => !v); setShowProfilePanel(false); }} title="Quick-log" style={{ background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.18)', color: T.surfaceInkFg, cursor: 'pointer', padding: '4px 10px', borderRadius: T.r, fontSize: 11, fontWeight: 600, fontFamily: T.sans, display: 'flex', alignItems: 'center', gap: 4 }}>
                                        <Icon name="flash" size={11} color={T.gold}/> Log
                                    </button>
                                    {userMemberships?.data?.length > 1 && (
                                        <OrganizationSwitcher appearance={{ elements: { rootBox: { display: 'flex', alignItems: 'center' }, organizationSwitcherTrigger: { padding: '3px 8px', borderRadius: T.r, border: '1px solid rgba(255,255,255,0.18)', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: 11, fontWeight: 600 } }}}/>
                                    )}
                                    <button onClick={handleLogout} title="Sign out" style={{ background: 'none', border: '1px solid rgba(255,255,255,0.18)', color: 'rgba(230,221,208,0.6)', cursor: 'pointer', padding: '4px 10px', borderRadius: T.r, fontSize: 11, fontWeight: 600, fontFamily: T.sans, display: 'flex', alignItems: 'center', gap: 4, transition: 'all 0.15s' }}
                                        onMouseEnter={e => { e.currentTarget.style.background = T.danger; e.currentTarget.style.color = '#fff'; e.currentTarget.style.borderColor = T.danger; }}
                                        onMouseLeave={e => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'rgba(230,221,208,0.6)'; e.currentTarget.style.borderColor = 'rgba(255,255,255,0.18)'; }}>
                                        <Icon name="logout" size={12} color="currentColor"/> Sign out
                                    </button>
                                </div>
                            </div>

                            {/* Panel tabs */}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 0, padding: '0.5rem 1rem 0', borderBottom: `1px solid ${T.border}`, background: T.surface }}>
                                {panelTabBtn('profile','👤 Profile')}
                                {panelTabBtn('notifications','🔔 Notifications')}
                                {panelTabBtn('calendar','📅 Calendar')}
                                {canEditCrm(userRole) && panelTabBtn('email','✉️ Email logging')}
                            </div>

                            <div style={{ padding: '1.25rem 1.5rem', maxHeight: 560, flex: '1 1 auto', minHeight: 0, overflowY: 'auto', background: T.surface }}>

                                {/* The two tabs drawn from the member's own row wait for it: before, a Sales Rep's defaults stood in. */}
                                {!myProfileHere && (profilePanelTab === 'profile' || profilePanelTab === 'notifications') && (unreadWords(loads, ['profile'])
                                    ? <Unread loads={loads} lists={['profile']} onRetry={retryLoads}/>
                                    : <div style={{ fontSize: '0.8125rem', color: T.inkMuted, fontFamily: T.sans }}>You have no member record in this organization, so there is no profile to show — ask an Admin of the organization.</div>)}

                                {/* Profile Tab */}
                                {myProfileHere && profilePanelTab === 'profile' && (
                                    <div>
                                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.875rem', marginBottom: '0.875rem' }}>
                                            <div><label style={panelLabel}>First Name</label><input style={panelInput} value={shown.firstName} onChange={e => setProfileForm(p => ({ ...p, firstName: e.target.value }))}/></div>
                                            <div><label style={panelLabel}>Last Name</label><input style={panelInput} value={shown.lastName} onChange={e => setProfileForm(p => ({ ...p, lastName: e.target.value }))}/></div>
                                        </div>
                                        <div style={{ marginBottom: '0.875rem' }}><label style={panelLabel}>Work Email</label><input style={{ ...panelInput, color: T.inkMid }} type="email" readOnly value={workEmail}/>
                                            <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: 4, lineHeight: 1.5, fontFamily: T.sans }}>
                                                {!signInEmail ? 'Your sign-in has no email address.'
                                                    : workEmail.toLowerCase() !== signInEmail.toLowerCase()
                                                    ? `You sign in with ${signInEmail}, but this organization still has the address above. If it stays so, ask an Admin.`
                                                    : 'This is the address you sign in with.'}{' '}
                                                <button type="button" onClick={() => { setShowProfilePanel(false); openUserProfile(); }}
                                                    style={{ background: 'none', border: 'none', padding: 0, color: T.goldInk, cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>
                                                    Change sign-in email →
                                                </button>
                                            </div>
                                        </div>
                                        <div style={{ marginBottom: '0.875rem' }}><label style={panelLabel}>Phone</label><input style={panelInput} type="tel" value={shown.phone} onChange={e => setProfileForm(p => ({ ...p, phone: e.target.value }))}/></div>
                                        <div style={{ marginBottom: '0.875rem' }}><label style={panelLabel}>Mobile <span style={{ fontWeight: 400, color: T.inkMuted }}>(SMS notifications)</span></label><input style={panelInput} type="tel" placeholder="+1 (555) 000-0000" value={shown.mobile} onChange={e => setProfileForm(p => ({ ...p, mobile: e.target.value }))}/></div>
                                        <div style={{ marginBottom: '1.25rem' }}><label style={panelLabel}>Title</label><input style={panelInput} value={shown.title} onChange={e => setProfileForm(p => ({ ...p, title: e.target.value }))}/></div>

                                        {/* Email signature. Plain text on purpose — this is appended
                                            to mail sent to customers, and the server HTML-escapes it
                                            before rendering. A rich-text field here would be an
                                            injection path into every recipient's inbox. */}
                                        <div style={{ marginBottom: '1.25rem' }}>
                                            <label style={panelLabel}>Email signature</label>
                                            <textarea
                                                style={{ ...panelInput, minHeight: 96, resize: 'vertical', lineHeight: 1.5, fontFamily: T.sans }}
                                                placeholder={'Jeff Russell\nAccount Executive · Accelerep\n(214) 555-0134'}
                                                value={shown.emailSignature}
                                                onChange={e => setProfileForm(p => ({ ...p, emailSignature: e.target.value }))}/>
                                            <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: 4, lineHeight: 1.5, fontFamily: T.sans }}>
                                                Added to quotes you email to customers. Line breaks are kept; formatting and links are not.
                                            </div>
                                        </div>
                                        <div style={{ padding: '0.75rem', background: T.bg, borderRadius: T.r, fontSize: 12, color: T.inkMid, marginBottom: '1rem', border: `1px solid ${T.border}`, fontFamily: T.sans }}>
                                            🔑 Password managed via Clerk.{' '}
                                            <button type="button" onClick={() => { setShowProfilePanel(false); openUserProfile(); }}
                                                style={{ background: 'none', border: 'none', padding: 0, color: T.goldInk, cursor: 'pointer', font: 'inherit', textDecoration: 'underline' }}>
                                                Change password →
                                            </button>
                                        </div>
                                        <button onClick={saveProfileForm} disabled={profileSaving || nothingToSave}
                                            style={{ width: '100%', padding: '0.625rem', background: T.ink, color: T.surfaceInkFg, border: 'none', borderRadius: T.r, fontWeight: 600, fontSize: '0.875rem', cursor: nothingToSave ? 'default' : 'pointer', opacity: nothingToSave ? 0.5 : 1, fontFamily: T.sans }}>
                                            {profileSaving ? 'Saving…' : 'Save Profile'}
                                        </button>
                                    </div>
                                )}

                                {/* Notifications Tab */}
                                {myProfileHere && profilePanelTab === 'notifications' && (
                                    <div>
                                        <p style={{ fontSize: '0.8125rem', color: T.inkMid, margin: '0 0 1rem', lineHeight: 1.5, fontFamily: T.sans }}>Choose which alerts you receive and whether they're sent immediately or bundled into a daily digest.</p>
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '0.75rem', background: T.bg, borderRadius: T.r, border: `1px solid ${T.border}`, marginBottom: '1rem' }}>
                                            <div>
                                                <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: T.ink, fontFamily: T.sans }}>Daily digest time</div>
                                                <div style={{ fontSize: '0.75rem', color: T.inkMid, marginTop: 2, fontFamily: T.sans }}>Your local time — <span style={{ fontWeight: 600, color: T.ink }}>{userTimezone}</span></div>
                                            </div>
                                            {/* On the hour. A minute stored before is drawn as itself, and kept to since §0.424 (localHour.js). */}
                                            <div style={{ width: 140, flexShrink: 0 }}>
                                                <TimeDropdown value={digestTime} onChange={v => { if (v && v !== digestTime) saveProfile({ digestTime: v, timezone: browserZone }); }} stepMinutes={60} clearable={false} ariaLabel="Daily digest time"/>
                                            </div>
                                        </div>
                                        {Object.entries(ALERT_LABELS).map(([alertType, label]) => {
                                            if (alertType === 'managerAlerts' && !isManager && !isAdmin) return null;
                                            if (alertType === 'quotePending' && !isManager && !isAdmin) return null;
                                            // Renewal alerts go to the org's Admins and Managers (state §0.110).
                                            if (alertType === 'agreementRenewal' && !isManager && !isAdmin) return null;
                                            // "Quote approved" and "Quote sent back" reach whoever submitted the quote, and any
                                            // role may: a discount that needs approval waits for it, an Admin's or a Manager's
                                            // too. So every role has the two switches (§0.158).
                                            const pref = prefs[alertType] || DEFAULT_PREFS[alertType] || { enabled: true, mode: 'instant' };
                                            const isDigestOnly = alertType === 'taskDigest' || alertType === 'overdueTaskNudge';
                                            // The approval notices are instant — never digested (Jeff, 2 Oct; §0.158).
                                            const isInstantOnly = alertType === 'quotePending' || alertType === 'quoteApproved' || alertType === 'quoteRejected';
                                            return (
                                                <React.Fragment key={alertType}>
                                                    {ALERT_HEADS[alertType] && <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginTop: '1rem', paddingTop: '0.75rem', borderTop: `1px solid ${T.border}`, marginBottom: '0.375rem', fontFamily: T.sans }}>{ALERT_HEADS[alertType]}</div>}
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.625rem 0', borderBottom: `1px solid ${T.border}` }}>
                                                        <div style={{ flex: 1 }}>
                                                            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: T.ink, fontFamily: T.sans }}>
                                                                {label}
                                                                {(alertType === 'managerAlerts' || alertType === 'quotePending') && <span style={{ fontSize: 9.5, fontWeight: 700, background: 'rgba(122,90,60,0.12)', color: T.goldInk, padding: '1px 6px', borderRadius: T.r, marginLeft: 6, fontFamily: T.sans }}>Manager</span>}
                                                            </div>
                                                            {isDigestOnly && <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>Digest only</div>}
                                                        </div>
                                                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                                                            <button onClick={() => togglePref(alertType, 'enabled', !pref.enabled)} style={{ width: 36, height: 20, borderRadius: '999px', border: 'none', cursor: 'pointer', background: pref.enabled ? T.ink : T.border, position: 'relative', transition: 'background 0.2s', flexShrink: 0 }} title={pref.enabled ? 'Disable' : 'Enable'}>
                                                                <span style={{ position: 'absolute', top: 2, left: pref.enabled ? 18 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', display: 'block' }}/>
                                                            </button>
                                                            {isInstantOnly && pref.enabled && <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>Instant</span>}
                                                            {!isDigestOnly && !isInstantOnly && pref.enabled && (
                                                                <HeldSelect value={pref.mode} held="not a way to be told" onChange={e => togglePref(alertType, 'mode', e.target.value)} style={{ fontSize: 12, padding: '3px 6px', border: `1px solid ${T.border}`, borderRadius: T.r, fontFamily: T.sans, background: T.surface, cursor: 'pointer' }}>
                                                                    <option value="instant">Instant</option>
                                                                    <option value="digest">Digest</option>
                                                                </HeldSelect>
                                                            )}
                                                        </div>
                                                    </div>
                                                </React.Fragment>
                                            );
                                        })}
                                        {/* SMS */}
                                        {(() => {
                                            const sms = myProfile?.smsNotifications || {};
                                            const smsEnabled = !!sms.enabled;
                                            const setSms = (k, v) => saveProfile({ smsNotifications: { ...sms, [k]: v } });
                                            return (
                                                <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: `1px solid ${T.border}` }}>
                                                    <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.06em', marginBottom: '0.625rem', fontFamily: T.sans }}>💬 SMS Notifications</div>
                                                    {!(myProfile?.mobile || myProfile?.phone) && <div style={{ fontSize: 12, color: T.warn, background: 'rgba(184,115,51,0.08)', border: '1px solid rgba(184,115,51,0.3)', borderRadius: T.r, padding: '0.5rem 0.75rem', marginBottom: '0.75rem', lineHeight: 1.5, fontFamily: T.sans }}>Add a mobile number in the Profile tab to enable SMS.</div>}
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.5rem 0', borderBottom: `1px solid ${T.border}` }}>
                                                        <div>
                                                            <div style={{ fontSize: '0.8125rem', fontWeight: 600, color: T.ink, fontFamily: T.sans }}>Enable SMS</div>
                                                            <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>{myProfile?.mobile || myProfile?.phone ? `Texts to ${myProfile?.mobile || myProfile?.phone}` : 'Set a mobile number in Profile first'}</div>
                                                        </div>
                                                        <button onClick={() => setSms('enabled', !smsEnabled)} style={{ width: 36, height: 20, borderRadius: '999px', border: 'none', cursor: 'pointer', background: smsEnabled ? T.ink : T.border, position: 'relative', transition: 'background 0.2s', flexShrink: 0 }}>
                                                            <span style={{ position: 'absolute', top: 2, left: smsEnabled ? 18 : 2, width: 16, height: 16, borderRadius: '50%', background: '#fff', transition: 'left 0.2s', display: 'block' }}/>
                                                        </button>
                                                    </div>
                                                    <div style={{ opacity: smsEnabled ? 1 : 0.45, transition: 'opacity 0.2s' }}>
                                                        <SmsSwitch label="Pipeline Alerts" desc="Once daily · Silent deals, stuck stages, lapsed dates" on={!!sms.pipelineAlerts} enabled={smsEnabled} onToggle={() => setSms('pipelineAlerts', !sms.pipelineAlerts)}/>
                                                        <SmsSwitch label="Task Reminders" desc="At due time · Text when a task comes due" on={!!sms.taskReminders} enabled={smsEnabled} onToggle={() => setSms('taskReminders', !sms.taskReminders)}/>
                                                        <SmsSwitch label="Daily Digest" desc="Once daily · Morning summary of tasks & pipeline" on={!!sms.digest} enabled={smsEnabled} onToggle={() => setSms('digest', !sms.digest)}/>
                                                        <SmsSwitch label="Mentions & Assignments" desc="On occurrence · When a deal or task is assigned to you" on={!!sms.mentions} enabled={smsEnabled} onToggle={() => setSms('mentions', !sms.mentions)}/>
                                                    </div>
                                                </div>
                                            );
                                        })()}
                                        <button onClick={() => saveProfile({ notificationPrefs: prefs, digestTime, timezone: browserZone, smsNotifications: myProfile?.smsNotifications })} disabled={profileSaving}
                                            style={{ width: '100%', padding: '0.625rem', background: T.ink, color: T.surfaceInkFg, border: 'none', borderRadius: T.r, fontWeight: 600, fontSize: '0.875rem', cursor: 'pointer', fontFamily: T.sans, marginTop: '1rem' }}>
                                            {profileSaving ? 'Saving…' : 'Save Notification Settings'}
                                        </button>
                                    </div>
                                )}

                                {/* Calendar Tab
                                    Until now the ONLY calendar control in the app was the
                                    "Connect your calendar" prompt on Home, which is gated on
                                    `!calendarConnected` — so the moment a user connected, every
                                    trace of the calendar vanished. With no events in the current
                                    week there was nothing on Home either, and no way to confirm
                                    the connection, reconnect after revoking access in Google, or
                                    even tell whether sync was on.

                                    Deliberately status + reconnect only. The retired
                                    Settings → Calendar sync panel showed four sync-option
                                    toggles that were local state, saved nowhere and read by
                                    nothing; controls that do not do anything are worse than
                                    absent ones. */}
                                {profilePanelTab === 'email' && (
                                    <div>
                                        <p style={{ fontSize: '0.8125rem', color: T.inkMid, margin: '0 0 1rem', lineHeight: 1.5, fontFamily: T.sans }}>
                                            BCC your personal address on any email you send. It is logged as an Email activity on the matching contact, their account and their open deal when they have exactly one, owned by you — so it shows for you, your manager and admins, and for no other rep. Works from any mail client; nothing to install.
                                        </p>
                                        {!myBccLoaded ? (
                                            <div style={{ fontSize: '0.8125rem', color: T.inkMuted, fontFamily: T.sans }}>Loading…</div>
                                        ) : myBcc?.configured && myBcc.myAddress ? (
                                            <>
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.75rem 0.875rem',
                                                    background: T.bg, borderRadius: T.r, border: `1px solid ${T.border}`, marginBottom: '0.75rem' }}>
                                                    <code style={{ flex: 1, minWidth: 0, fontSize: '0.75rem', color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{myBcc.myAddress}</code>
                                                    <button onClick={copyMyBcc}
                                                        style={{ padding: '0.375rem 0.75rem', background: T.ink, color: '#fbf8f3', border: 'none', borderRadius: T.r,
                                                            fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                                                        {myBccCopied ? 'Copied' : 'Copy'}
                                                    </button>
                                                </div>
                                                <div style={{ fontSize: '0.6875rem', color: T.inkMuted, lineHeight: 1.5, fontFamily: T.sans }}>
                                                    Treat this address like a password: anyone who has it can log email into your account. It stops working if your account is deactivated.
                                                </div>
                                            </>
                                        ) : myBcc?.configured && !myBcc.myAddress && !myBcc.myAddressUnread ? (
                                            <div style={{ fontSize: '0.8125rem', color: T.inkMuted, fontFamily: T.sans }}>Your account has no roster row in this workspace yet, so it has no address. An Admin can add you under Settings → Team.</div>
                                        ) : (
                                            <div style={{ fontSize: '0.8125rem', color: T.inkMuted, fontFamily: T.sans }}>{myBcc?.myAddressUnread ? 'Your address could not be read just now.' : myBcc?.error ? `Could not load your address — ${myBcc.error}` : 'Email logging is not available on this site.'}
                                                {/* A read that failed is asked again here (state §0.421): it stood until a reload. */}
                                                {(myBcc?.myAddressUnread || myBcc?.error) && (
                                                    <button onClick={() => setMyBccLoaded(false)}
                                                        style={{ display: 'block', marginTop: '0.625rem', padding: '0.375rem 0.75rem', background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`,
                                                            borderRadius: T.r, fontSize: '0.75rem', fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                        Try again
                                                    </button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                )}

                                {profilePanelTab === 'calendar' && (
                                    <div>
                                        <p style={{ fontSize: '0.8125rem', color: T.inkMid, margin: '0 0 1rem', lineHeight: 1.5, fontFamily: T.sans }}>
                                            Connect Google Calendar to see your meetings on Home and log them against deals.
                                        </p>

                                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.875rem',
                                            background: T.bg, borderRadius: T.r, border: `1px solid ${T.border}`, marginBottom: '0.875rem' }}>
                                            <div style={{ width: 36, height: 36, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 14, fontWeight: 700, color: '#4285f4' }}>G</div>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontWeight: 600, fontSize: '0.8125rem', color: T.ink, fontFamily: T.sans }}>Google Calendar</div>
                                                <div style={{ fontSize: '0.75rem', marginTop: 2, fontFamily: T.sans,
                                                    overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap',
                                                    color: calendarLoading ? T.inkMid : calendarConnected && !calendarError ? T.ok : T.inkMuted }}>
                                                    {calendarLoading
                                                        ? 'Checking…'
                                                        : calUnread
                                                            ? (calendarError ? 'Could not be read' : 'Checking…')
                                                        : calendarConnected
                                                            ? (calendarError ? 'Connected — the latest read failed' : (calConn?.calendarEmail || 'Connected · syncing'))
                                                        : calDisconnected
                                                            ? 'Disconnected'
                                                            : 'Not connected'}
                                                </div>
                                                {calendarConnected && calConn?.connectedAt && (
                                                    <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>
                                                        Connected {new Date(calConn.connectedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                                                    </div>
                                                )}
                                            </div>
                                            <span style={{ fontSize: '0.6875rem', fontWeight: 700, padding: '2px 8px', borderRadius: 999, fontFamily: T.sans,
                                                background: calendarConnected ? `${T.ok}1a` : `${T.inkMuted}1a`,
                                                color: calendarConnected ? T.ok : T.inkMuted }}>
                                                {calendarConnected ? 'ON' : calUnread ? '—' : 'OFF'}
                                            </span>
                                        </div>

                                        {calendarConnected && !calendarError && (
                                            <div style={{ fontSize: '0.75rem', color: T.inkMid, marginBottom: '0.875rem', fontFamily: T.sans }}>
                                                {(calendarEvents || []).length > 0
                                                    ? `${calendarEvents.length} event${calendarEvents.length === 1 ? '' : 's'} in the next 7 days${calendarPartial ? ' in the calendars that were read' : ''}.`
                                                    : calendarPartial ? 'No events in the next 7 days in the calendars that were read.'
                                                    : 'No events in the next 7 days — nothing will appear on Home until there are.'}
                                            </div>
                                        )}

                                        {calendarPartial && (
                                            <div role="alert" style={{ fontSize: '0.75rem', color: T.danger, marginBottom: '0.875rem', fontWeight: 600, fontFamily: T.sans }}>
                                                {calendarPartial}
                                            </div>
                                        )}

                                        {(calendarError || calActionError) && (
                                            <div style={{ fontSize: '0.75rem', color: T.danger, marginBottom: '0.875rem', fontWeight: 600, fontFamily: T.sans }}>
                                                {calActionError || calendarError}
                                            </div>
                                        )}
                                        {returnedHere && (
                                            <div style={{ fontSize: '0.75rem', color: calConnectResult.status === 'success' ? T.ok : T.danger, marginBottom: '0.875rem', fontWeight: 600, fontFamily: T.sans }}>
                                                {calendarReturnMessage(calConnectResult)}
                                            </div>
                                        )}

                                        <div style={{ display: 'flex', gap: '0.5rem' }}>
                                            {!calUnread && (
                                            <button onClick={connectCalendar}
                                                style={{ flex: 1, padding: '0.5rem 0.875rem', background: calendarConnected ? 'transparent' : T.ink,
                                                    color: calendarConnected ? T.inkMid : '#fbf8f3',
                                                    border: calendarConnected ? `1px solid ${T.border}` : 'none',
                                                    borderRadius: T.r, fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                {calendarConnected ? 'Reconnect' : 'Connect Google Calendar'}
                                            </button>
                                            )}
                                            {(calendarConnected || calUnread) && (
                                                <button onClick={() => fetchCalendarEvents && fetchCalendarEvents()} disabled={calendarLoading}
                                                    style={{ padding: '0.5rem 0.875rem', background: 'transparent', color: T.inkMid,
                                                        border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: '0.8125rem',
                                                        fontWeight: 600, cursor: calendarLoading ? 'default' : 'pointer',
                                                        opacity: calendarLoading ? 0.6 : 1, fontFamily: T.sans }}>
                                                    {calendarLoading ? 'Refreshing…' : 'Refresh'}
                                                </button>
                                            )}
                                        </div>

                                        {calendarConnected && (
                                            <button onClick={disconnectCalendar}
                                                disabled={disconnecting || !calConn || calendarLoading}
                                                title={!calConn ? (calConnLoaded ? 'No stored connection found to disconnect' : 'Loading connection…')
                                                    : calendarLoading && !disconnecting ? 'The calendar is being read — Disconnect is offered once that read answers.' : undefined}
                                                style={{ width: '100%', marginTop: '0.5rem', padding: '0.5rem 0.875rem',
                                                    background: 'transparent', color: T.danger, border: `1px solid ${T.border}`,
                                                    borderRadius: T.r, fontSize: '0.8125rem', fontWeight: 600, fontFamily: T.sans,
                                                    cursor: (disconnecting || !calConn || calendarLoading) ? 'default' : 'pointer',
                                                    opacity: (disconnecting || !calConn || calendarLoading) ? 0.5 : 1 }}>
                                                {disconnecting ? 'Disconnecting…' : 'Disconnect calendar'}
                                            </button>
                                        )}

                                        <div style={{ fontSize: '0.6875rem', color: T.inkMuted, marginTop: '0.75rem', lineHeight: 1.5, fontFamily: T.sans }}>
                                            {/* Deleting the stored connection stops Accelerep reading the
                                                calendar, but does not revoke the grant on Google's side —
                                                saying otherwise would overstate what this button does. */}
                                            Disconnecting removes the stored connection and stops syncing. To revoke Accelerep&rsquo;s
                                            access on Google&rsquo;s side as well, remove it from your Google account permissions.
                                        </div>
                                    </div>
                                )}

                            </div>
                            {profileSaving && <div style={{ padding: '0.5rem 1.5rem', background: T.bg, borderTop: `1px solid ${T.border}`, fontSize: 12, color: T.inkMid, fontWeight: 600, fontFamily: T.sans }}>✓ Saving preferences…</div>}
                            {profileError && <div role="alert" style={{ padding: '0.5rem 1.5rem', background: 'rgba(156,58,46,0.10)', borderTop: '1px solid rgba(156,58,46,0.25)', fontSize: 12, lineHeight: 1.5, color: T.danger, fontWeight: 600, fontFamily: T.sans }}>{profileError}</div>}
                        </div>
                        </>
                    )}
                </div>

            </div>{/* end RIGHT */}
        </header>
        </>
    );
}
