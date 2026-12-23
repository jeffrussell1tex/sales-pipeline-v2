import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useApp } from '../../AppContext';
import ActivityRowText from './ActivityRowText';
import RecordDocuments from '../documents/RecordDocuments';
import { T } from '../../tokens.js';
import { webHref } from '../../utils/linkHrefs.js';
import { matchSearch } from '../../utils/searchMatch.js';
import { useListKeys } from '../../hooks/useListKeys';
import { NON_REP_ROLES } from '../../utils/roles.js';
import DealPrepPicker from './DealPrepPicker';
import { parseLocalDate } from '../../utils/dateLocal.js';
import AccountPicker from './AccountPicker';
import HiddenLink from './HiddenLink';
import { parentChoices, parentNote, parentLeftOut, typedParentRefusal } from '../../utils/accountParent.js';
import { resolveLink, linkRefusal, unarchived, HIDDEN_ACCOUNT, renameTwinOf, nameTakenWords } from '../../utils/pickLink.js';
import { mergedRecordOf, mergedSaveWords, nearNameAccounts } from '../../utils/pickLink.js';   // a merged-away account said, near names live (state §0.382)
import { employeesShown } from '../../utils/accountFacts.js';   // its own column (§0.377)
import { accountLinks, belongsToAccount, dealOpen } from '../../utils/accountRecords.js';
import { COLUMN_MAX } from '../../utils/columnFit.js';   // the typed fields' lengths (state §0.335)
import { ownerPickNamesOf, heldOwnerPick, HELD_LABEL_WORDS, ownerOptionsOf, heldOwnerOption, openedOwnerOf, ownerSaveOf, adoptedOwnerOf, ownerBlankOf } from '../../utils/ownerPicks.js';
// The Owner by id (state §0.368, A2; Q16): an account's owner is its owner id, picked here as the contact's is.
import { ownerIdOf, ownerShownOf, ownerWords, rosterById } from '../../utils/recordOwner.js';
import { leaveOut } from '../../utils/leaveOut.js';
import { accountSeedOf, accountSaveOf, untouchedAccountFields, ACCOUNT_GONE_SAVE_WORDS, ACCOUNT_GONE_WORDS } from '../../utils/accountForm.js';   // what an edit sends (§0.379)
import { unreadWords } from '../../utils/listLoads.js';
import OwnerSelect from '../ui/OwnerSelect.jsx';

// A deal's close date as "Nov 30, 2026"; a value that is not a date shows as it is
// written. The row read closeDate, which a deal does not have — its close date is
// forecastedCloseDate — so the date never showed (state §0.187).
const closeLabel = (v) => {
    const d = parseLocalDate(v);
    return d ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : String(v);
};

// ── Design tokens ─────────────────────────────────────────────────────────────

// ── Helpers ───────────────────────────────────────────────────────────────────

const INDUSTRIES = [
    'Accounting','Advertising & Marketing','Aerospace & Defense','Agriculture',
    'Architecture & Engineering','Automotive','Banking','Biotech & Life Sciences',
    'Broadcasting & Media','Chemical','Clothing & Apparel','Construction',
    'Consulting','Consumer Goods','Education','Electronics','Energy & Utilities',
    'Entertainment','Environmental Services','Financial Services','Food & Beverage',
    'Government','Healthcare','Hospitality & Travel','Human Resources',
    'Import & Export','Information Technology','Insurance','Legal Services',
    'Logistics & Transportation','Manufacturing','Non-Profit','Oil & Gas',
    'Pharmaceuticals','Real Estate','Retail','Security','Software',
    'Telecommunications','Wholesale',
];

function avatarBg(name) {
    const colors = ['#5a544c','#7a6a48','#4d6b3d','#3a5a7a','#6b3d4d','#3d4d6b','#6b5a3d'];
    let h = 0;
    for (let i = 0; i < (name || '').length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
    return colors[Math.abs(h) % colors.length];
}

function monogram(name) {
    const parts = (name || '').trim().split(/\s+/);
    if (parts.length >= 2) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    return (name || '?')[0].toUpperCase();
}

// An account's Owner as its read row draws it (§0.368, A2): its owner by id — the member's name now, a former member's
// stored name, a name no member holds said so — and "Unassigned" for none (the Assign Rep is its own row beside it,
// never read as the owner); the team not read yet, said (a roster not read reads every owner as former).
function accountOwnerRowOf(account, roster, loads) {
    if (!account) return '';
    const shown = ownerShownOf(account, rosterById(roster), 'account');
    if (shown.kind === 'former') return unreadWords(loads, ['users']) || ownerWords(shown);
    return ownerWords(shown);
}

function ReadRow({ label, value, wide }) {
    if (!value && value !== 0) return null;
    return (
        <div style={{ gridColumn: wide ? '1 / -1' : undefined, marginBottom: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>{label}</div>
            <div style={{ fontSize: 13, color: T.ink, lineHeight: 1.45, wordBreak: 'break-word' }}>{value}</div>
        </div>
    );
}

function SectionHeading({ label }) {
    return (
        <div style={{ fontSize: 10, fontWeight: 700, color: T.gold, textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10, marginTop: 6, borderBottom: `1px solid ${T.border}`, paddingBottom: 5 }}>
            {label}
        </div>
    );
}

function FieldGroup({ label, wide, children }) {
    return (
        <div style={{ gridColumn: wide ? '1 / -1' : undefined, marginBottom: 10 }}>
            <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>{label}</label>
            {children}
        </div>
    );
}

function TextInput({ value, onChange, placeholder, type = 'text', maxLength }) {
    return (
        <input
            type={type}
            value={value || ''}
            maxLength={maxLength}
            onChange={e => onChange(e.target.value)}
            placeholder={placeholder}
            style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', outline: 'none' }}
        />
    );
}

const DUPS_SHOWN = 3;   // the near names a new account's warning lists, nearest first; the rest are counted

function Typeahead({ value, onChange, suggestions, onSelect, placeholder, dropUp, maxLength }) {
    const [open, setOpen] = useState(false);
    const safeVal = value || '';
    const { shown, more } = open ? matchSearch(suggestions, safeVal) : { shown: [], more: 0 };   // ranked while the list is open, the cut announced (state §0.194)
    const keys = useListKeys({ open: open && shown.length > 0, query: safeVal, onOpen: () => setOpen(true), onClose: () => setOpen(false), host: 'accountRail' });
    return (
        <div style={{ position: 'relative' }}>
            <input
                type="text"
                value={safeVal}
                onKeyDown={keys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!keys.listId} aria-controls={keys.listId} aria-activedescendant={keys.activeId}
                maxLength={maxLength}   // the column's length: a member types no more than it holds (state §0.335)
                onChange={e => { onChange(e.target.value); setOpen(true); }}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 200)}
                placeholder={placeholder}
                style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', outline: 'none' }}
            />
            {open && shown.length > 0 && (
                <div style={{
                    position: 'absolute', [dropUp ? 'bottom' : 'top']: '100%', left: 0, right: 0,
                    background: '#fff', border: `1px solid ${T.border}`, borderRadius: T.r,
                    marginTop: dropUp ? 0 : 2, marginBottom: dropUp ? 2 : 0,
                    maxHeight: 180, overflowY: 'auto', zIndex: 200,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                }} {...keys.list}>
                    {shown.map((s, i) => (
                        <div key={i} {...keys.row(i)}
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => { onSelect(s); setOpen(false); }}
                            style={{ padding: '7px 10px', fontSize: 13, cursor: 'pointer', borderBottom: `1px solid ${T.border}` }}
                            onMouseEnter={e => e.currentTarget.style.background = T.bg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >{s}</div>
                    ))}
                    {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: 'inherit', padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{more} more — keep typing</div>}
                </div>
            )}
        </div>
    );
}

// ── Empty form state ──────────────────────────────────────────────────────────
const EMPTY_ACCOUNT = {
    name: '', verticalMarket: '', industry: '',
    address: '', address2: '', city: '', state: '', zip: '', country: '',
    website: '', phone: '',
    doNotContact: false, customerTypes: [], accountSegment: '',
    description: '', totalEmployees: '', annualRevenue: '',
    fiscalYearEnd: '', foundedYear: '', linkedInUrl: '',
    sicCode: '', naicsCode: '',
    assignedRep: '', assignedTerritory: '',
    parentAccountId: null,
};

// ── Main component ────────────────────────────────────────────────────────────

export default function AccountRail() {
    const {
        accounts, contacts, setContacts, settings, opportunities, setOpportunities, activities,
        accountRailId, setAccountRailId,
        accountRailMode, setAccountRailMode,
        contactRailId, setContactRailId,
        contactRailMode, setContactRailMode,
        railStack, setRailStack,
        showActivityModal, setShowActivityModal, setActivityInitialContext, setViewingActivity,
        handleSaveAccount,
        accountModalError, setAccountModalError,
        accountModalSaving,
        taskRailId: _taskRailId, setTaskRailId, taskRailMode: _taskRailMode, setTaskRailMode, setEditingTask,
        handleAddActivity,
        escapeBlocked,
        openMeetingPrep,
        getSubAccounts,
        myIdHere, activeOrgId, canSeeAll, loads,
    } = useApp();

    const isNew    = accountRailId === 'new';
    const account  = isNew ? null : (accounts || []).find(a => a.id === accountRailId) || null;
    const isOpen   = !!accountRailId;
    const isEditing = accountRailMode === 'edit' || accountRailMode === 'new';
    // An account the list does not hold (§0.379): deleted, given to another member, or a parent this member cannot open —
    // said in words, never drawn as a blank account, and an edit of it never sent.
    const gone = !isNew && !account;
    // A merged-away account (§0.382; Jeff, 18 Oct, D10: "Approve; fix the list"): said, leading to the account it was merged
    // into — never drawn as live, its counts the survivor's, nor edited onto a row no list shows. `held`: either.
    const merged = mergedRecordOf(account, accounts, { noun: 'account' });
    const held = gone || !!merged;

    // ── Form state ────────────────────────────────────────────────────────────
    const [formData,          setFormData]          = useState(EMPTY_ACCOUNT);
    const [verticalSearch,    setVerticalSearch]    = useState('');
    const [repSearch,         setRepSearch]         = useState('');
    const [territorySearch,   setTerritorySearch]   = useState('');
    const [parentSearch,      setParentSearch]      = useState('');
    const [customerTypeInput, setCustomerTypeInput] = useState('');
    const [activeTab,         setActiveTab]         = useState('general');
    const [dupWarning,        setDupWarning]        = useState(null);
    const [dirty,             setDirty]             = useState(false);
    const [saveError,         sayError]         = useState(null);
    // The words stand at the top of the rail, its Save and its fields below: each refusal, the same words again too, brings them
    // into view, as the task and activity rails do (state §0.412).
    const errorRef = useRef(null);
    const [refusals, setRefusals] = useState(0);
    const setSaveError = useCallback((words) => { sayError(words); if (words) setRefusals(n => n + 1); }, []);
    useEffect(() => {
        if (refusals || accountModalError) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
    }, [refusals, accountModalError]);
    // The Owner picked, by app id (§0.368, A2): '' none; the held value a name no member holds. `openedOwner`: the owner the
    // rail opened on, sent as `fromOwnerId` with a pick — a stale refusal adopts who has it now (Q1 "Keep edits, name owner").
    const [ownerPick, setOwnerPick] = useState('');
    const openedOwner = useRef(null);
    // What an edit sends (§0.379; Jeff, Q9: "A"): the save as the rail opened — a field holding it is left out, so a save
    // never puts back what another member saved since — and the fields sent once on an answer that proved nothing, sent
    // again even when typed back.
    const openedSave = useRef(null);
    const wentOut = useRef(new Set());
    // Prep's list of open deals (state §0.187) — closed again when the rail shows another account.
    const [showPrepPick,      setShowPrepPick]      = useState(false);
    useEffect(() => { setShowPrepPick(false); }, [accountRailId]);

    // Holds the in-progress NEW account while the user peeks at an existing
    // dup via "Open existing", so "← Back" can restore it intact.
    const restoreNewRef = useRef(null);
    // The parent as the rail opened with it — the stored link and the text the field showed —
    // taken when the rail seeds the form, never worked out again from the live row: a Save
    // that never touched the field keeps the link exactly as stored (state §0.198; D1).
    const seededParentRef = useRef({ id: '', text: '' });

    // Seed form when rail opens
    useEffect(() => {
        if (!isOpen) return;
        // Returning to an in-progress new account (Back from "Open existing")
        if (accountRailId === 'new' && restoreNewRef.current) {
            const snap = restoreNewRef.current;
            restoreNewRef.current = null;
            setFormData(snap.formData);
            setOwnerPick(snap.ownerPick);
            openedOwner.current = null;
            setVerticalSearch(snap.verticalSearch);
            setRepSearch(snap.repSearch);
            setTerritorySearch(snap.territorySearch);
            setParentSearch(snap.parentSearch);
            seededParentRef.current = { id: '', text: '' };   // a new account: nothing stored
            setCustomerTypeInput(snap.customerTypeInput);
            setActiveTab(snap.activeTab || 'general');
            setDupWarning(null);
            setDirty(true);
            setSaveError(null);
            setAccountModalError?.(null);
            return;
        }
        const src = account || EMPTY_ACCOUNT;
        const seed = accountSeedOf(src, EMPTY_ACCOUNT);
        // A new account's id is given here, once per open (state §0.261, the unknown-save rule's Part 6): a second Save after
        // an answer that proved nothing sends the same account, so a first that landed is never made twice. Only a new one:
        // a rail on an id the list lacks is that account, never another (§0.379).
        setFormData(accountRailId === 'new' ? { ...seed.form, id: 'id_' + crypto.randomUUID() } : seed.form);
        setVerticalSearch(seed.verticalSearch);
        setRepSearch(seed.repSearch);
        setTerritorySearch(seed.territorySearch);
        openedSave.current = account ? accountSaveOf(seed.form, seed) : null;
        wentOut.current = new Set();
        // A new account opens on the viewer — what a create naming no one is (the server's); an edit on its owner (§0.368).
        setOwnerPick(account ? openedOwnerOf(account, 'account') : (ownerIdOf({ ownerId: myIdHere }) || ''));
        openedOwner.current = account ? openedOwnerOf(account, 'account') : null;
        const parentAcct = src.parentAccountId
            ? (accounts || []).find(a => a.id === src.parentAccountId)
            : null;
        setParentSearch(parentAcct?.name || '');
        seededParentRef.current = { id: src.parentAccountId || '', text: parentAcct?.name || '' };
        setActiveTab('general');
        setDupWarning(null);
        setDirty(false);
        setSaveError(null);
        setAccountModalError?.(null);
        setCustomerTypeInput('');
    }, [accountRailId, accountRailMode]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Derived lists ─────────────────────────────────────────────────────────
    // The reps offered (state §0.365's review; src/utils/ownerPicks.js): active members who have joined, no manager roles;
    // the rep the account holds that they leave out stays in the box as itself, said beside it (§0.320).
    const allRepNames = ownerPickNamesOf(settings?.users, { keep: u => !NON_REP_ROLES.includes(u.userType) });
    const heldRep = account ? heldOwnerPick(account.assignedRep, allRepNames) : null;
    // The members an account may be given (§0.368, A2; Q16 A, as the contact rail's): an Admin or a Manager Pipeline's rule +
    // you, counted over the org's live accounts (unarchived); a Sales Rep herself alone and no Unassigned (Jeff, 18 Dec:
    // "Screen only, file it" — the server still takes any active member: filed). The owner the account holds that they
    // leave out is drawn as itself, disabled (§0.320); while the team was not read, the picker is held, said (F-10).
    const ownerOpts = ownerOptionsOf(settings?.users, unarchived(accounts), { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });
    const teamUnread = unreadWords(loads, ['users']);
    const heldOwner = account ? heldOwnerOption(account, 'account', ownerOpts, settings?.users, { unread: teamUnread }) : null;

    const allTerritories = [...new Set([
        ...((settings?.territories || []).map(t => typeof t === 'string' ? t : t.name).filter(Boolean)),
    ])].sort();

    const industryList = (() => {
        // settings.industries is the Industries panel's taxonomy, [{ k, subs, hidden }]:
        // the primary is `k`. Reading `name` mapped every saved row to '' and left an
        // org that had saved its own taxonomy with NO industry suggestions (state §0.89).
        const raw = settings?.industries || settings?.verticalMarkets || [];
        if (raw.length === 0) return INDUSTRIES;
        return raw.filter(m => !(m && m.hidden)).map(m => typeof m === 'string' ? m : m.k || m.name || '').filter(Boolean).sort();
    })();

    const allCustomerTypes = (() => {
        const tiers = settings?.customerTypeTiers;
        if (Array.isArray(tiers) && tiers.length) return [...new Set(tiers.map(t => typeof t === 'object' ? t.tier : t).filter(Boolean))];
        return [...new Set((settings?.customerTypes || []).filter(Boolean))].sort();
    })();

    // Its sub-accounts by the hook's one rule (state §0.206 — Jeff: "Hide them"): one merged away is not listed. The
    // rail's own copy listed Evonik - Lafayette's merged-away twin.
    const subAccounts = getSubAccounts(accountRailId);

    // The accounts this one may stand under (state §0.198; Jeff, 11 Oct — D3: "No self, no
    // loops, no sites"; D12; D21): not itself, not one of its own sub-accounts or sites, not a
    // site, not one merged away, not one its own branch would sit below a site under — the
    // rule accounts.mjs refuses the rest by. Worked out once a list, not on each keystroke.
    // selfId: the account edited; a new one has none.
    const selfId = isNew ? null : accountRailId;
    const accountsById = useMemo(() => new Map((accounts || []).map(a => [a.id, a])), [accounts]);
    const parentIds = useMemo(() => parentChoices(accounts, selfId, accountsById), [accounts, accountsById, selfId]);

    // What belongs to the account is accountRecords.js's one rule (state §0.339; Jeff, 7 Dec: "Account, deals,
    // contacts"), the Accounts tab's and Reports' too, read for this account alone (no sub-accounts — they have
    // their own section). The links are worked out once over the app's whole lists: an id merged into another stands
    // for the one it was merged into (state §0.209) — a merge renames contacts' company, not their accountId
    // (OPEN_ITEMS §4.7).
    const links = useMemo(() => accountLinks({ accounts, deals: opportunities, contacts }), [accounts, opportunities, contacts]);
    const liveId = account ? links.liveOf(account.id) : '';
    // People: each contact on the account its link names, else the ONE live account its company names (railLinks.js
    // linkedAccount) — never twins. It read the company text as typed, so both twins listed a contact of their name.
    // The People list and its count (state §0.206 — "Hide contacts too"): a contact merged away is not listed. The
    // Activity History below still finds an activity naming one (belongsToAccount reads every contact's link —
    // OPEN_ITEMS §4.7).
    const shownContacts = unarchived(contacts).filter(c => !!liveId && links.contactAccountOf(c.id) === liveId);

    // Its open deals: by the deal's link (a deal on an account merged into this one, this one's), an unlinked deal on
    // the ONE live account of its name; open unless Closed Won or Closed Lost — the Accounts tab's count. It kept a
    // closed list of its own and took an unlinked deal by its name as typed, twins both.
    const openOpps = (opportunities || []).filter(o => !!liveId && dealOpen(o) && links.dealAccountOf(o.id) === liveId);

    // Activity History: an activity logged on the account (or one merged into it), on one of its deals (open or
    // closed), or naming one of its contacts — merged-away ones too.
    const accountActivities = (() => {
        if (!account) return [];
        return (activities || []).filter(a => belongsToAccount(a, account.id, links))
            .sort((a, b) => new Date(b.date || '2000') - new Date(a.date || '2000'));
    })();

    // ── Handlers ──────────────────────────────────────────────────────────────
    const hc = useCallback((field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        setDirty(true);
    }, []);

    // Live accounts only (§0.382): a merged-away one of a near name is offered as the account it was merged into, and Open
    // existing never opens a merged-away rail; the new account's own row is never its own near name.
    const checkDuplicate = (name) => nearNameAccounts(name, accounts, isNew ? formData.id : account?.id);

    const handleSave = async () => {
        setSaveError(null);
        setAccountModalError?.(null); // the last save's server error never hides this Save's own refusal (§0.198)
        if (gone) { setSaveError(ACCOUNT_GONE_SAVE_WORDS); return; }   // never sent: a create of its id read as saved (§0.379)
        if (merged) { setSaveError(mergedSaveWords(merged)); return; }   // never sent onto a row no list shows (§0.382)
        // The owner by id (§0.368): a pick and the owner it opened on; a create's name blank; an edit whose Owner nobody touched
        // names neither owner key — the account's owner stands as stored (a rail opened before another's reassignment never
        // writes it back; F-13).
        const own = ownerSaveOf({ picked: ownerPick, opened: openedOwner.current, create: isNew, entity: 'account', again: wentOut.current.has('ownerId') });
        const body = accountSaveOf(formData, { verticalSearch, repSearch, territorySearch });
        const saveData = { ...body, ...own.set };

        if (!saveData.name?.trim()) { setSaveError('Account name is required.'); return; }

        // The parent (state §0.198; Jeff, 11 Oct — D1: "One match saves, two refuse"; D3): the
        // row picked; a name typed in full that exactly one account this one may stand under
        // has, as that account; none when the field is cleared; and a field nobody touched keeps
        // its stored link — one to an account outside a rep's list, or merged away, too (D12,
        // D16). Anything else is refused here, saying why: a name typed and not picked was
        // dropped without a word, and the account saved with no parent.
        const parentLink = resolveLink({
            text: parentSearch,
            heldId: formData.parentAccountId || '',
            storedId: seededParentRef.current.id,
            seededText: seededParentRef.current.text,
            records: accounts || [],
            eligible: (a) => parentIds.has(a.id),
        });
        if (parentLink.refusal) {
            setSaveError(linkRefusal(parentLink, {
                field: 'Parent Account',
                why: () => typedParentRefusal(parentSearch, accounts, selfId, accountsById, saveData.name),
            }));
            return;
        }
        // A Parent field nobody touched sends no parent at all, so the server keeps the one it
        // stores: it compares a parent sent with the STORED row, and a rail opened before another
        // session's move would move the account back — or be refused over a parent merged away
        // since — on a save that only changed Notes (state §0.198; the server critic, 12 Oct).
        // Sent again after an answer that proved nothing, as every field is (§0.379): picked back to the parent the rail
        // opened on, it would read untouched and leave the one that may have landed.
        if (parentLink.how === 'untouched' && !wentOut.current.has('parentAccountId')) delete saveData.parentAccountId;
        else saveData.parentAccountId = parentLink.id || null;

        // One account of a name (state §0.378; Jeff, 15 Dec, Q22: "A"): a new name, or one changed from the stored, that a live account
        // of the list has is refused here, nothing sent — before the near-name warning, so "Create anyway" never passes it. One the
        // list lacks (another rep's) is the server's refusal, said in the same bar. A new account's twin is shown in the warning box,
        // with Open existing and no Create anyway; a rename's is said in the bar.
        // Asked only of a name the save sends (§0.379): an edit leaves an untouched name out, so a rename by another member
        // since never makes the name the rail opened on read as a rename back.
        const nameSent = isNew || wentOut.current.has('name') || untouchedAccountFields(openedSave.current, { name: body.name }).length === 0;
        const nameTwin = nameSent ? renameTwinOf({ accounts: unarchived(accounts || []), name: saveData.name, selfId: isNew ? formData.id : account?.id, storedName: account?.name, isNew }) : null;
        if (nameTwin && isNew) { setDupWarning([{ ...nameTwin, taken: true }]); return; }
        if (nameTwin) { setSaveError(nameTakenWords({ name: nameTwin.name, canOpen: true })); return; }

        if (isNew && !dupWarning) {
            const dups = checkDuplicate(saveData.name);
            if (dups) { setDupWarning(dups); return; }
        }

        // An edit sends only what changed (§0.379): the fields holding what the rail opened with are left out, but one sent
        // on an answer that proved nothing.
        const left = isNew ? [] : [...own.leave, ...untouchedAccountFields(openedSave.current, body).filter((k) => !wentOut.current.has(k))];
        const answered = await handleSaveAccount(leaveOut(saveData, left), {
            editingAccount:   isNew ? null : account,
            editingSubAccount: null,
            parentAccountForSub: saveData.parentAccountId
                ? (accounts || []).find(a => a.id === saveData.parentAccountId) || null
                : null,
            setOpportunities,
            setContacts,
            setShowAccountModal: (open) => {
                if (!open) {
                    if (isNew) {
                        setAccountRailId(null);
                        setAccountRailMode('view');
                    } else {
                        setAccountRailMode('view');
                        setDirty(false);
                    }
                }
            },
        });
        // Changed by someone else after the rail opened (Q1): the rail keeps the pick and every edit, the words kept; the owner
        // it opened on is now theirs — a second Save gives the account to the pick.
        if (answered && answered.current) openedOwner.current = adoptedOwnerOf(answered.current);
        if (answered && answered.unproven) Object.keys(saveData).filter((k) => !left.includes(k)).forEach((k) => wentOut.current.add(k));
    };

    // Nothing while the save is out (state §0.252; guide §18b80 rule 4): a Discard then closed a new record's rail, or
    // put an edit back to view, under a save that then landed.
    const handleDiscard = () => {
        if (accountModalSaving) return;
        if (isNew) {
            closeRail();
        } else {
            const src = account || EMPTY_ACCOUNT;
            const seed = accountSeedOf(src, EMPTY_ACCOUNT);   // the open's own seed (§0.379); the next Edit seeds afresh, and compares from there
            setFormData(seed.form);
            setVerticalSearch(seed.verticalSearch);
            setRepSearch(seed.repSearch);
            setTerritorySearch(seed.territorySearch);
            setOwnerPick(openedOwnerOf(src, 'account'));
            openedOwner.current = openedOwnerOf(src, 'account');
            const parentAcct = src.parentAccountId
                ? (accounts || []).find(a => a.id === src.parentAccountId)
                : null;
            setParentSearch(parentAcct?.name || '');
            setAccountRailMode('view');
            setDirty(false);
            setDupWarning(null);
            setSaveError(null);
        }
    };

    // The ×, as a member asks for it: nothing while the save is out (state §0.252); a save that lands closes through closeRail.
    // A documents batch sending from the rail's Documents tab (RecordDocuments' onBusy, state §0.252), counted here: the
    // rail holds its closes and its moves while one is out, as while its save is — its words are said in that tab.
    const [docsOut, setDocsOut] = useState(0);
    const onDocsBusy = useCallback((b) => setDocsOut((n) => n + (b ? 1 : -1)), []);
    const railHeld = () => accountModalSaving || docsOut > 0;
    const leaveRail = () => { if (!railHeld()) closeRail(); };
    const closeRail = () => {
        if (railStack.length > 0) {
            const prev = railStack[railStack.length - 1];
            setRailStack(s => s.slice(0, -1));
            if (prev.type === 'account') {
                setAccountRailId(prev.id);
                setAccountRailMode(prev.mode);
            } else {
                setAccountRailId(null);
                setAccountRailMode('view');
                if (prev.type === 'contact') {
                    setContactRailId(prev.id);
                    setContactRailMode(prev.mode);
                }
            }
        } else {
            restoreNewRef.current = null;
            setAccountRailId(null);
            setAccountRailMode('view');
            setRailStack([]);
        }
    };

    // Back, too, never while the save is out (state §0.252): the rail moved on, and the save's answer landed on the
    // record moved to.
    const handleBack = () => {
        if (railHeld()) return;
        const prev = railStack[railStack.length - 1];
        if (!prev) return;
        setRailStack(s => s.slice(0, -1));
        if (prev.type === 'account') {
            setAccountRailId(prev.id);
            setAccountRailMode(prev.mode);
        } else {
            setAccountRailId(null);
            setAccountRailMode('view');
            if (prev.type === 'contact') {
                setContactRailId(prev.id);
                setContactRailMode(prev.mode);
            }
        }
    };

    // ESC key — the rail's Escape while no layer above it is open (state §0.189): the one
    // order (escapeBlocked), not a list of its own — the activity viewer and the app's
    // confirm and prompt were on it (§0.93, §0.178), the coaching note was not. It marks the
    // Escape it takes, so nothing under the rail acts on it too: App closed the shortcuts or
    // a header panel under it on the same keypress. Editing, the rail keeps its draft, as its
    // backdrop does — the Escape is still the rail's.
    // An Escape a layer above took — marked, as a document's is (§0.180) — is left alone.
    const escapeHeld = escapeBlocked('accountRail');
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || escapeHeld) return;
            e.preventDefault();
            if (!isEditing) leaveRail();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, isEditing, escapeHeld, accountModalSaving, docsOut, railStack]); // eslint-disable-line react-hooks/exhaustive-deps   // a sub-account opened: Escape goes back to it (§0.379)

    // Open contact from the account rail
    const handleOpenContactRail = (contactId) => {
        if (railHeld()) return;   // never while the save or a documents batch is out (state §0.252)
        setRailStack(prev => [...prev, { type: 'account', id: accountRailId, mode: accountRailMode }]);
        setAccountRailId(null);
        setContactRailId(contactId);
        setContactRailMode('view');
    };

    // Open a sub-account from the parent's rail (stacked, so ← Back returns here)
    const handleOpenSubAccount = (subId) => {
        if (railHeld()) return;   // never while the save or a documents batch is out (state §0.252)
        setRailStack(prev => [...prev, { type: 'account', id: accountRailId, mode: accountRailMode }]);
        setAccountRailId(subId);
        setAccountRailMode('view');
    };

    if (!isOpen) return null;

    const bg = avatarBg(account?.name || '');
    const grid2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' };

    // A tab is changed only while no documents batch is out: the Documents tab stays, its words with it (state §0.252).
    const tabBtn = (id, label) => (
        <button
            onClick={() => { if (docsOut > 0) return; setActiveTab(id); }}
            style={{
                background: 'none', border: 'none',
                borderBottom: activeTab === id ? `2px solid ${T.ink}` : '2px solid transparent',
                color: activeTab === id ? T.ink : T.inkMuted,
                fontWeight: activeTab === id ? 700 : 500,
                fontSize: 12, padding: '8px 14px', cursor: 'pointer', fontFamily: T.sans,
            }}
        >{label}</button>
    );

    const tierLabel = account?.accountTier === 'site' ? 'Site'
        : account?.accountTier === 'business_unit' ? 'Business Unit'
        : 'Account';

    return (
        <>
        {/* Click-catcher */}
        <div
            onClick={!isEditing ? leaveRail : undefined}
            style={{ position: 'fixed', inset: 0, zIndex: 10998, background: 'rgba(42,38,34,0.25)' }}
        />

        {/* Rail panel */}
        <div style={{
            position: 'fixed', top: 0, right: 0, bottom: 0, width: 480,
            background: T.surface, borderLeft: `1px solid ${T.border}`,
            display: 'flex', flexDirection: 'column',
            zIndex: 10999, boxShadow: '-8px 0 32px rgba(42,38,34,0.12)',
            fontFamily: T.sans,
        }}>

            {/* ── Header ────────────────────────────────────────────────────── */}
            <div style={{ background: T.ink, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                {railStack.length > 0 && (
                    <button onClick={handleBack} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#f5f1eb', borderRadius: T.r, padding: '4px 8px', cursor: 'pointer', fontSize: 12, fontFamily: T.sans, flexShrink: 0 }}>
                        ← Back
                    </button>
                )}

                {!isNew && account && (
                    <div style={{ width: 36, height: 36, borderRadius: T.r + 1, background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                        {monogram(account?.name)}
                    </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#f5f1eb', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {isNew ? 'New Account' : (account?.name || HIDDEN_ACCOUNT)}
                    </div>
                    {!isNew && (account?.verticalMarket || account?.industry) && (
                        <div style={{ fontSize: 11, color: 'rgba(245,241,235,0.55)', marginTop: 1 }}>
                            {account.verticalMarket || account.industry} {account.accountTier && account.accountTier !== 'account' ? `· ${tierLabel}` : ''}
                        </div>
                    )}
                </div>

                {isEditing && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: T.gold, background: 'rgba(200,185,154,0.15)', border: `1px solid rgba(200,185,154,0.3)`, borderRadius: 3, padding: '2px 7px', letterSpacing: '0.06em', textTransform: 'uppercase', flexShrink: 0 }}>
                        {isNew ? 'New' : 'Editing'}
                    </span>
                )}

                <button onClick={leaveRail} style={{ background: 'none', border: 'none', color: 'rgba(245,241,235,0.5)', fontSize: 18, cursor: 'pointer', padding: '2px 4px', lineHeight: 1, flexShrink: 0 }}>×</button>
            </div>

            {/* ── Quick stats bar (view mode only) ──────────────────────────── */}
            {!isEditing && account && !merged && (
                <div style={{ display: 'flex', background: T.surface2, borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                    {[
                        { label: 'CONTACTS',    value: shownContacts.length },
                        { label: 'OPEN PIPE',   value: openOpps.length },
                        { label: 'SUB-ACCTS',   value: subAccounts.length },
                    ].map(({ label, value }) => (
                        <div key={label} style={{ flex: 1, padding: '8px 0', textAlign: 'center', borderRight: `1px solid ${T.border}` }}>
                            <div style={{ fontSize: 16, fontWeight: 700, color: T.ink }}>{value}</div>
                            <div style={{ fontSize: 9, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em' }}>{label}</div>
                        </div>
                    ))}
                    {/* The actions take the width they need, the counts share the rest: with Prep
                        beside it, Edit had overflowed the rail's edge (state §0.187). */}
                    <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6, padding: '0 12px' }}>
                        {/* Meeting prep on this account's open deal (state §0.187) */}
                        {openOpps.length > 0 && (
                            <button onClick={() => {
                                    if (openOpps.length > 1) { setShowPrepPick(v => !v); return; }
                                    if (openMeetingPrep) openMeetingPrep(`Meeting with ${account.name}`, openOpps[0].id);
                                }}
                                aria-expanded={openOpps.length > 1 ? showPrepPick : undefined}
                                title={openOpps.length > 1 ? `Meeting prep — choose one of ${openOpps.length} open deals` : `Meeting prep — ${openOpps[0].opportunityName || account.name}`}
                                style={{ padding: '6px 10px', background: showPrepPick ? T.ink : T.surface, color: showPrepPick ? '#f5f1eb' : T.inkMid, border: `1px solid ${showPrepPick ? T.ink : T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                                📋 Prep{openOpps.length > 1 ? ' ▾' : ''}
                            </button>
                        )}
                        <button onClick={() => { if (docsOut > 0) return; setAccountRailMode('edit'); }} disabled={docsOut > 0}
                            style={{ padding: '6px 14px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                            Edit
                        </button>
                    </div>
                </div>
            )}

            {!isEditing && account && !merged && showPrepPick && openOpps.length > 1 && (
                <DealPrepPicker deals={openOpps}
                    onPick={(d) => { setShowPrepPick(false); if (openMeetingPrep) openMeetingPrep(`Meeting with ${account.name}`, d.id); }}/>
            )}

            {/* ── Sub-tabs ───────────────────────────────────────────────────── */}
            {!(held && !isEditing) && <div style={{ display: 'flex', borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0 }}>
                {tabBtn('general', 'General')}
                {tabBtn('details', 'Details')}
                {!isNew && tabBtn('people', 'People')}
                {!isNew && tabBtn('activity', 'Activity')}
                {!isNew && tabBtn('documents', 'Documents')}
            </div>}

            {/* ── Scrollable body ────────────────────────────────────────────── */}
            <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '14px 18px' }}>

                {/* Error / save error */}
                {(accountModalError || saveError) && (
                    <div ref={errorRef} style={{ background: `${T.danger}14`, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: T.danger, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>{accountModalError || saveError}</span>
                        <button onClick={() => { setAccountModalError?.(null); setSaveError(null); }} style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, padding: 0 }}>×</button>
                    </div>
                )}

                {/* An account the list does not hold (§0.379): its words in place of the tabs; editing, above the form, Save held. */}
                {gone && (
                    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>
                        {isEditing ? ACCOUNT_GONE_SAVE_WORDS : ACCOUNT_GONE_WORDS}
                    </div>
                )}
                {/* A merged-away account (§0.382): its words and the account it was merged into, in place of the tabs; editing,
                    above the form, Save held. */}
                {merged && (
                    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>
                        {isEditing ? mergedSaveWords(merged) : merged.words}
                        {!isEditing && merged.survivor && (
                            <div><button onClick={() => { if (railHeld()) return; setAccountRailId(merged.survivor.id); setAccountRailMode('view'); }} style={{ marginTop: 8, padding: '4px 10px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans }}>
                                Open “{merged.survivor.name}”
                            </button></div>
                        )}
                    </div>
                )}
                {!(held && !isEditing) && (<>

                {/* Duplicate warning */}
                {dupWarning && (
                    <div style={{ background: `${T.warn}18`, border: `1px solid ${T.warn}40`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12 }}>
                        <div style={{ fontWeight: 700, color: T.warn, fontSize: 12, marginBottom: 4 }}>{dupWarning.some((d) => d.taken) ? `⚠ ${nameTakenWords({ name: dupWarning[0].name, canOpen: true })}` : `⚠ Similar account${dupWarning.length > 1 ? 's' : ''} found`}</div>
                        {dupWarning.slice(0, DUPS_SHOWN).map(d => (
                            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.warn, marginBottom: 4 }}>
                                <span style={{ flex: 1, minWidth: 0 }}><strong>{d.name}</strong>{d.mergedName ? ` — “${d.mergedName}” was merged into it` : ''}{d.verticalMarket ? ` · ${d.verticalMarket}` : ''}</span>
                                <button aria-label={`Open existing: ${d.name}`} onClick={() => { restoreNewRef.current = { formData, ownerPick, verticalSearch, repSearch, territorySearch, parentSearch, customerTypeInput, activeTab }; setDupWarning(null); setRailStack(prev => [...prev, { type: 'account', id: accountRailId, mode: accountRailMode }]); setAccountRailId(d.id); setAccountRailMode('view'); }}
                                    style={{ padding: '4px 10px', background: '#fff', color: T.warn, border: `1px solid ${T.warn}40`, borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans, flexShrink: 0 }}>
                                    Open existing
                                </button>
                            </div>
                        ))}
                        {dupWarning.length > DUPS_SHOWN && <div style={{ fontSize: 12, color: T.warn }}>{dupWarning.length - DUPS_SHOWN} more like it, not shown</div>}
                        <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                            {!dupWarning.some((d) => d.taken) && <button onClick={() => { setDupWarning(null); handleSave(); }}
                                style={{ padding: '4px 10px', background: T.warn, color: '#fff', border: 'none', borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans }}>
                                Create anyway
                            </button>}
                            <button onClick={() => setDupWarning(null)}
                                style={{ padding: '4px 10px', background: '#fff', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans }}>
                                Cancel
                            </button>
                        </div>
                    </div>
                )}

                {/* ════════ TAB: General ════════ */}
                {activeTab === 'general' && (
                    <>
                        <SectionHeading label="Account Info" />
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Account Name *" wide>
                                    <TextInput maxLength={COLUMN_MAX['accounts.name']} value={formData.name} onChange={v => { hc('name', v); if (dupWarning) setDupWarning(null); }} />
                                </FieldGroup>
                                {/* Parent Account (state §0.198; Jeff, 11 Oct — D3, D16): the account picked, as a
                                    chip naming its own parent; a parent the user can't open, said so, with an ×
                                    that removes it; else the shared picker, holding the row clicked by its id —
                                    only an account this one may stand under is listed, a name it leaves out says
                                    why, and there is no Create: a parent is an account that exists. */}
                                <FieldGroup label="Parent Account" wide>
                                    {(() => {
                                        if (!formData.parentAccountId) return (
                                            <AccountPicker
                                            host="accountRail"
                                                value={parentSearch}
                                                onChange={v => { setParentSearch(v); setDirty(true); }}
                                                onSelectAccount={acc => hc('parentAccountId', acc.id)}
                                                filterFn={a => parentIds.has(a.id)}
                                                allowCreate={false}
                                                leftOut={a => parentLeftOut(a, accounts, selfId, accountsById, formData.name)}
                                                placeholder="Search accounts…"
                                            />
                                        );
                                        const parent = accountsById.get(formData.parentAccountId);
                                        if (!parent) return (
                                            <HiddenLink hidden={HIDDEN_ACCOUNT} title="Remove the parent account"
                                                onRemove={() => { hc('parentAccountId', null); setParentSearch(''); }} />
                                        );
                                        return (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '5px 8px 5px 10px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 999, fontSize: 12, fontWeight: 500, color: T.ink, width: 'fit-content' }}>
                                                <span>{parent.name}<span style={{ color: T.inkMuted }}>{parentNote(parent, accountsById)}</span></span>
                                                <button type="button"
                                                    onClick={() => { hc('parentAccountId', null); setParentSearch(''); }}
                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, lineHeight: 1, padding: '0 0 0 2px' }}>×</button>
                                            </div>
                                        );
                                    })()}
                                </FieldGroup>
                                <FieldGroup label="Phone">
                                    <TextInput value={formData.phone} onChange={v => hc('phone', v)} type="tel" />
                                </FieldGroup>
                                <FieldGroup label="Website">
                                    <TextInput value={formData.website} onChange={v => hc('website', v)} placeholder="https://…" />
                                </FieldGroup>
                                <FieldGroup label="Industry" wide>
                                    <Typeahead
                                        value={verticalSearch}
                                        onChange={v => setVerticalSearch(v)}
                                        suggestions={industryList}
                                        onSelect={v => setVerticalSearch(v)}
                                        placeholder="Type or select…"
                                        maxLength={COLUMN_MAX['accounts.industry']}
                                    />
                                </FieldGroup>
                                <FieldGroup label="Owner">
                                    {/* By id (§0.368): an Admin's or a Manager's edit may clear it (Unassigned); a Sales Rep is
                                        offered herself alone — an unassigned account she opens shows the placeholder. */}
                                    <OwnerSelect options={ownerOpts} value={ownerPick} held={heldOwner} ariaLabel="Owner"
                                        blank={ownerBlankOf({ entity: 'account', create: isNew, wholeOrg: canSeeAll, options: ownerOpts, me: myIdHere })}
                                        style={{ padding: '6px 8px', fontSize: 13 }} disabled={!!teamUnread}
                                        onChange={(v) => { setOwnerPick(v); setDirty(true); }}/>
                                    {teamUnread && <div role="note" style={{ fontSize: 11, color: T.inkMuted, marginTop: 3, fontFamily: T.sans }}>{teamUnread}</div>}
                                </FieldGroup>
                                <FieldGroup label="Assign Rep">
                                    <Typeahead value={repSearch} onChange={setRepSearch} suggestions={allRepNames} onSelect={setRepSearch} placeholder="Select rep…" dropUp maxLength={COLUMN_MAX['accounts.assigned_rep']} />
                                    {heldRep && repSearch.trim() === heldRep && <div role="note" style={{ fontSize: 11, color: T.inkMuted, marginTop: 3, fontFamily: T.sans }}>{heldRep} — {HELD_LABEL_WORDS}</div>}
                                </FieldGroup>
                                <FieldGroup label="Territory">
                                    <Typeahead value={territorySearch} onChange={setTerritorySearch} suggestions={allTerritories} onSelect={setTerritorySearch} placeholder="Select territory…" dropUp maxLength={COLUMN_MAX['accounts.assigned_territory']} />
                                </FieldGroup>
                                <FieldGroup label="Segment" wide>
                                    <select value={formData.accountSegment || ''} onChange={e => hc('accountSegment', e.target.value)}
                                        style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans }}>
                                        <option value="">— Not set —</option>
                                        {(settings?.accountSegmentTiers?.length > 0
                                            ? settings.accountSegmentTiers.map(t => typeof t === 'object' ? t.tier : t)
                                            : ['Enterprise','Mid-Market','Partner','SMB','Strategic']
                                        ).map(t => <option key={t} value={t}>{t}</option>)}
                                    </select>
                                </FieldGroup>
                                <FieldGroup label="Customer type" wide>
                                    {(formData.customerTypes || []).length > 0 && (
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 6 }}>
                                            {(formData.customerTypes || []).map(ct => (
                                                <span key={ct} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 6px 3px 10px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 999, fontSize: 12, fontWeight: 500, color: T.ink }}>
                                                    {ct}
                                                    <button type="button" onClick={() => hc('customerTypes', (formData.customerTypes || []).filter(x => x !== ct))}
                                                        style={{ background: 'none', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: 14, lineHeight: 1, padding: 0 }}>×</button>
                                                </span>
                                            ))}
                                        </div>
                                    )}
                                    <Typeahead
                                        value={customerTypeInput}
                                        onChange={setCustomerTypeInput}
                                        suggestions={allCustomerTypes.filter(t => !(formData.customerTypes || []).includes(t))}
                                        onSelect={(v) => { if (v && !(formData.customerTypes || []).includes(v)) hc('customerTypes', [...(formData.customerTypes || []), v]); setCustomerTypeInput(''); }}
                                        placeholder="Add customer type…"
                                        dropUp
                                    />
                                </FieldGroup>
                            </div>
                        ) : (
                            <div style={grid2}>
                                <ReadRow label="Phone" value={account?.phone} />
                                {account?.website && (
                                    <div style={{ marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Website</div>
                                        {webHref(account.website)
                                            ? <a href={webHref(account.website)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: '#3a5a7a', textDecoration: 'none' }}>{account.website}</a>
                                            : <span style={{ fontSize: 13, color: T.ink }}>{account.website}</span>}
                                    </div>
                                )}
                                <ReadRow label="Industry" value={account?.verticalMarket || account?.industry} />
                                <ReadRow label="Segment" value={account?.accountSegment} />
                                <ReadRow label="Customer type" value={(account?.customerTypes || []).join(', ')} />
                                <ReadRow label="Owner" value={accountOwnerRowOf(account, settings?.users, loads)} />
                                <ReadRow label="Assigned Rep" value={account?.assignedRep} />
                                <ReadRow label="Territory" value={account?.assignedTerritory} />
                                {account?.parentAccountId && (() => {
                                    // Its parent, named as the edit chip names it; one the user can't open, said
                                    // so (D16) — the row was left out, as if the account had no parent.
                                    const parent = accountsById.get(account.parentAccountId);
                                    return <ReadRow label="Parent Account" wide value={parent
                                        ? <>{parent.name}<span style={{ color: T.inkMuted }}>{parentNote(parent, accountsById)}</span></>
                                        : <span style={{ color: T.inkMuted }}>{HIDDEN_ACCOUNT}</span>} />;
                                })()}
                                {account?.doNotContact && (
                                    <div style={{ gridColumn: '1 / -1', marginBottom: 10, background: `${T.danger}14`, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '6px 10px', fontSize: 12, fontWeight: 600, color: T.danger }}>
                                        🚫 Do Not Contact — flagged
                                    </div>
                                )}
                            </div>
                        )}

                        <SectionHeading label="Address" />
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Street" wide>
                                    <TextInput value={formData.address} onChange={v => hc('address', v)} placeholder="123 Main St" />
                                </FieldGroup>
                                <FieldGroup label="Address Line 2" wide>
                                    <TextInput maxLength={COLUMN_MAX['accounts.address2']} value={formData.address2} onChange={v => hc('address2', v)} placeholder="Suite, floor…" />
                                </FieldGroup>
                                <FieldGroup label="City">
                                    <TextInput maxLength={COLUMN_MAX['accounts.city']} value={formData.city} onChange={v => hc('city', v)} />
                                </FieldGroup>
                                <FieldGroup label="State">
                                    <TextInput maxLength={COLUMN_MAX['accounts.state']} value={formData.state} onChange={v => hc('state', v)} />
                                </FieldGroup>
                                <FieldGroup label="ZIP">
                                    <TextInput value={formData.zip} onChange={v => hc('zip', v)} />
                                </FieldGroup>
                                <FieldGroup label="Country">
                                    <TextInput maxLength={COLUMN_MAX['accounts.country']} value={formData.country} onChange={v => hc('country', v)} />
                                </FieldGroup>
                            </div>
                        ) : (
                            (account?.address || account?.city) ? (
                                <div style={{ fontSize: 13, color: T.ink, lineHeight: 1.6, marginBottom: 10 }}>
                                    {account.address && <div>{account.address}</div>}
                                    {account.address2 && <div>{account.address2}</div>}
                                    {(account.city || account.state || account.zip) && (
                                        <div>{[account.city, account.state, account.zip].filter(Boolean).join(', ')}</div>
                                    )}
                                    {account.country && <div>{account.country}</div>}
                                </div>
                            ) : (
                                <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', marginBottom: 10 }}>No address on file</div>
                            )
                        )}

                        {/* Sub-accounts (view only) */}
                        {!isEditing && subAccounts.length > 0 && (
                            <>
                                <SectionHeading label={`Sub-Accounts (${subAccounts.length})`} />
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                                    {subAccounts.map(s => (
                                        <button key={s.id}
                                            onClick={() => handleOpenSubAccount(s.id)}
                                            style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '7px 10px', cursor: 'pointer', textAlign: 'left', fontFamily: T.sans, width: '100%' }}>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <div style={{ fontSize: 12, fontWeight: 600, color: T.ink }}>{s.name}</div>
                                                {s.verticalMarket && <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1 }}>{s.verticalMarket}</div>}
                                            </div>
                                            <span style={{ fontSize: 11, color: T.inkMuted }}>→</span>
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </>
                )}

                {/* ════════ TAB: Details ════════ */}
                {activeTab === 'details' && (
                    <>
                        <SectionHeading label="Account Details" />
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Total Employees">
                                    <TextInput value={formData.totalEmployees} onChange={v => hc('totalEmployees', v)} type="number" />
                                </FieldGroup>
                                <FieldGroup label="Annual Revenue">
                                    <TextInput value={formData.annualRevenue} onChange={v => hc('annualRevenue', v)} placeholder="$" />
                                </FieldGroup>
                                <FieldGroup label="Founded Year">
                                    <TextInput value={formData.foundedYear} onChange={v => hc('foundedYear', v)} />
                                </FieldGroup>
                                <FieldGroup label="Fiscal Year End">
                                    <select value={formData.fiscalYearEnd || ''} onChange={e => hc('fiscalYearEnd', e.target.value)}
                                        style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans }}>
                                        <option value="">— Not set —</option>
                                        {['January','February','March','April','May','June','July','August','September','October','November','December'].map((m, i) => (
                                            <option key={m} value={String(i + 1).padStart(2, '0')}>{m}</option>
                                        ))}
                                    </select>
                                </FieldGroup>
                                <FieldGroup label="LinkedIn URL" wide>
                                    <TextInput value={formData.linkedInUrl} onChange={v => hc('linkedInUrl', v)} placeholder="https://linkedin.com/company/…" />
                                </FieldGroup>
                                <FieldGroup label="SIC Code">
                                    <TextInput value={formData.sicCode} onChange={v => hc('sicCode', v)} />
                                </FieldGroup>
                                <FieldGroup label="NAICS Code">
                                    <TextInput value={formData.naicsCode} onChange={v => hc('naicsCode', v)} />
                                </FieldGroup>
                                <FieldGroup label="Description" wide>
                                    <textarea value={formData.description || ''} onChange={e => hc('description', e.target.value)} rows={4}
                                        style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', resize: 'vertical' }} />
                                </FieldGroup>
                                {/* Do Not Contact */}
                                <div style={{ gridColumn: '1 / -1', marginBottom: 10 }}>
                                    <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 6 }}>Do Not Contact</label>
                                    <div onClick={() => hc('doNotContact', !formData.doNotContact)}
                                        style={{ display: 'inline-flex', alignItems: 'center', gap: 10, cursor: 'pointer', padding: '6px 10px', borderRadius: T.r, border: formData.doNotContact ? `1px solid ${T.danger}` : `1px solid ${T.border}`, background: formData.doNotContact ? `${T.danger}14` : T.bg }}>
                                        <div style={{ width: 32, height: 18, borderRadius: 999, background: formData.doNotContact ? T.danger : '#d6d3ce', position: 'relative', flexShrink: 0, transition: 'background 0.2s' }}>
                                            <div style={{ position: 'absolute', width: 12, height: 12, background: '#fff', borderRadius: '50%', top: 3, left: formData.doNotContact ? 17 : 3, transition: 'left 0.2s' }} />
                                        </div>
                                        <span style={{ fontSize: 12, fontWeight: 600, color: formData.doNotContact ? T.danger : T.inkMid }}>
                                            {formData.doNotContact ? '🚫 Do Not Contact — flagged' : 'Not flagged'}
                                        </span>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <div style={grid2}>
                                <ReadRow label="Total Employees" value={employeesShown(account) ?? undefined} />
                                <ReadRow label="Annual Revenue" value={account?.annualRevenue ? '$' + Number(String(account.annualRevenue).replace(/[^0-9.]/g,'')).toLocaleString() : undefined} />
                                <ReadRow label="Founded" value={account?.foundedYear} />
                                <ReadRow label="Fiscal Year End" value={account?.fiscalYearEnd ? (['January','February','March','April','May','June','July','August','September','October','November','December'][parseInt(account.fiscalYearEnd, 10) - 1] || account.fiscalYearEnd) : undefined} />
                                <ReadRow label="SIC Code" value={account?.sicCode} />
                                <ReadRow label="NAICS Code" value={account?.naicsCode} />
                                {account?.linkedInUrl && (
                                    <div style={{ gridColumn: '1 / -1', marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>LinkedIn</div>
                                        {webHref(account.linkedInUrl)
                                            ? <a href={webHref(account.linkedInUrl)} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, color: '#3a5a7a', textDecoration: 'none' }}>{account.linkedInUrl}</a>
                                            : <span style={{ fontSize: 13, color: T.ink }}>{account.linkedInUrl}</span>}
                                    </div>
                                )}
                                <ReadRow label="Description" value={account?.description} wide />
                            </div>
                        )}

                        {/* Custom fields */}
                        {(settings?.customFieldsByObject?.Accounts || []).filter(f => (f.visibility || '').includes('Detail')).length > 0 && (
                            <div style={{ marginTop: 10 }}>
                                <SectionHeading label="Custom Fields" />
                                <div style={grid2}>
                                    {(settings.customFieldsByObject.Accounts).filter(f => (f.visibility || '').includes('Detail')).map(f => {
                                        const key = f.api.replace(/^[^.]+\./, '');
                                        const val = formData[key] ?? formData[f.api] ?? '';
                                        if (!isEditing) return <ReadRow key={f.api} label={f.label} value={val || undefined} />;
                                        return (
                                            <FieldGroup key={f.api} label={f.label}>
                                                {f.type === 'Toggle' ? (
                                                    <input type="checkbox" checked={!!val} onChange={e => hc(key, e.target.checked)} style={{ width: 16, height: 16 }} />
                                                ) : f.type === 'Date' ? (
                                                    <input type="date" value={val} onChange={e => hc(key, e.target.value)} style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, fontFamily: T.sans }} />
                                                ) : (
                                                    <TextInput value={val} onChange={v => hc(key, v)} type={f.type === 'Number' ? 'number' : 'text'} />
                                                )}
                                            </FieldGroup>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* ════════ TAB: People ════════ */}
                {activeTab === 'people' && !isNew && (
                    <>
                        <SectionHeading label={`Contacts (${shownContacts.length})`} />
                        {shownContacts.length === 0 ? (
                            <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic' }}>No contacts linked to this account</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                {shownContacts.map(c => (
                                    <button key={c.id}
                                        onClick={() => handleOpenContactRail(c.id)}
                                        style={{ display: 'flex', alignItems: 'center', gap: 10, background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '8px 10px', cursor: 'pointer', textAlign: 'left', fontFamily: T.sans, width: '100%' }}>
                                        <div style={{ width: 30, height: 30, borderRadius: '50%', background: avatarBg(c.firstName + c.lastName), display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                                            {((c.firstName?.[0] || '') + (c.lastName?.[0] || '')).toUpperCase()}
                                        </div>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>{c.firstName} {c.lastName}</div>
                                            {c.title && <div style={{ fontSize: 11, color: T.inkMuted }}>{c.title}</div>}
                                        </div>
                                        <span style={{ fontSize: 11, color: T.inkMuted }}>→</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </>
                )}

                {/* ════════ TAB: Activity ════════ */}
                {activeTab === 'documents' && !isNew && account && (
                    <RecordDocuments onBusy={onDocsBusy} recordType="account" recordId={account.id} recordName={account.name} recordSub={account?.verticalMarket || account?.industry} />
                )}

                {activeTab === 'activity' && !isNew && (
                    <>
                        <SectionHeading label={`Open Opportunities (${openOpps.length})`} />
                        {openOpps.length === 0 ? (
                            <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', marginBottom: 14 }}>No open opportunities</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 14 }}>
                                {openOpps.map(o => (
                                    <div key={o.id} style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '8px 10px' }}>
                                        <div style={{ fontSize: 12, fontWeight: 600, color: T.ink }}>{o.opportunityName || o.account}</div>
                                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2 }}>
                                            {o.stage}{o.arr ? ` · $${Number(o.arr).toLocaleString()}` : ''}
                                            {o.forecastedCloseDate ? ` · Close ${closeLabel(o.forecastedCloseDate)}` : ''}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        <SectionHeading label={`Activity History (${accountActivities.length})`} />
                        {accountActivities.length === 0 ? (
                            <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', marginBottom: 14 }}>No activity history</div>
                        ) : (
                            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden', marginBottom: 14 }}>
                                {accountActivities.map((a, idx) => {
                                    const relOpp = a.opportunityId ? (opportunities || []).find(o => o.id === a.opportunityId) : null;
                                    return (
                                        <div key={idx} onClick={() => setViewingActivity(a)} title="Open" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', cursor: 'pointer', borderBottom: idx < accountActivities.length - 1 ? `1px solid ${T.border}` : 'none', background: idx % 2 === 0 ? '#fff' : T.surface }}>
                                            <span style={{ fontSize: 11, color: T.inkMuted, flexShrink: 0, width: 52, paddingTop: 1 }}>
                                                {a.date ? new Date(a.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                                            </span>
                                            <span style={{ background: 'rgba(58,90,122,0.1)', color: T.ink, padding: '1px 5px', borderRadius: 3, fontSize: 10, fontWeight: 700, flexShrink: 0 }}>{a.type || 'Note'}</span>
                                            <div style={{ flex: 1, minWidth: 0 }}>
                                                <ActivityRowText activity={a} />
                                                {relOpp && <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2 }}>{relOpp.opportunityName || relOpp.account}</div>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: 8 }}>
                            <button
                                onClick={() => { setActivityInitialContext && setActivityInitialContext({ opportunityId: '', accountId: account?.id || '' }); setShowActivityModal(true); }}
                                style={{ flex: 1, padding: '8px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                + Log Activity
                            </button>
                            <button
                                onClick={() => { setEditingTask && setEditingTask({ accountId: account?.id || '' }); setTaskRailId('new'); setTaskRailMode('new'); }}
                                style={{ flex: 1, padding: '8px', background: T.surface2, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                + Add Task
                            </button>
                        </div>
                    </>
                )}
                </>)}
            </div>

            {/* ── Footer: Save/Discard (edit mode) ─────────────────────────── */}
            {isEditing && (
                <div style={{ flexShrink: 0, borderTop: `1px solid ${T.border}`, padding: '12px 16px', background: T.surface, display: 'flex', gap: 8, alignItems: 'center' }}>
                    {dirty && <span style={{ fontSize: 11, color: T.inkMuted, flex: 1 }}>Unsaved changes</span>}
                    <button onClick={handleDiscard} disabled={accountModalSaving}
                        style={{ padding: '8px 16px', background: T.surface2, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, marginLeft: 'auto' }}>
                        Discard
                    </button>
                    <button onClick={handleSave} disabled={accountModalSaving || held}
                        style={{ padding: '8px 20px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 700, cursor: accountModalSaving || held ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: held ? 0.5 : accountModalSaving ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {accountModalSaving && <span style={{ width: 12, height: 12, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} />}
                        {accountModalSaving ? 'Saving…' : isNew ? 'Create Account' : 'Save Changes'}
                    </button>
                </div>
            )}
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </>
    );
}
