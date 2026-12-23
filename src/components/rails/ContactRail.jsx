import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../../AppContext';
import ActivityRowText from './ActivityRowText';
import { dbFetch, requestOrg, stillOrg } from '../../utils/storage';
import RecordDocuments from '../documents/RecordDocuments';
import AccountPicker from './AccountPicker';
import { cleanEmailTemplates, mergeContext, renderForContact } from '../../utils/emailTemplates.js';
import { mailtoHref, telHref } from '../../utils/linkHrefs.js';
import { T } from '../../tokens.js';
import { matchSearch } from '../../utils/searchMatch.js';
import { useListKeys } from '../../hooks/useListKeys';
import { activeDealsOf } from '../../utils/contactDeals.js';
import DealPrepPicker from './DealPrepPicker';
import HiddenLink from './HiddenLink';
import { HIDDEN_ACCOUNT } from '../../utils/pickLink.js';
import { unreadWords } from '../../utils/listLoads.js';
import { standsFor } from '../../utils/pickLink.js';
import { mergedRecordOf, mergedSaveWords } from '../../utils/pickLink.js';   // a merged-away contact said (state §0.382)
import { NO_LINK, contactSeed, contactCompany, linkedAccount, contactLogContext, outOfList } from '../../utils/railLinks.js';
import { leaveOut } from '../../utils/leaveOut.js';
import { readRefusal, failureWords } from '../../utils/refusalWords.js';
import { pressNoticeOf } from '../../utils/pressNotice.js';
import { personaWords } from '../../utils/personas.js';
import HeldSelect from '../ui/HeldSelect.jsx';
import { contactSeedOf, contactSaveOf, untouchedContactFields, CONTACT_GONE_SAVE_WORDS, CONTACT_GONE_WORDS, HIDDEN_CONTACT } from '../../utils/contactForm.js';   // send only what changed (§0.381)
import { COLUMN_MAX } from '../../utils/columnFit.js';   // the typed persona's length (state §0.335)
// Assign Rep by id (state §0.366; Q16 A): Pipeline's rule + you over the org's live contacts, a Sales Rep herself alone
// (Q6 "Screen only"); a save sends the member's id and the owner the rail opened on, never a name.
import { ownerOptionsOf, heldOwnerOption, openedOwnerOf, ownerSaveOf, adoptedOwnerOf, ownerBlankOf } from '../../utils/ownerPicks.js';
import { ownerIdOf, ownerShownOf, ownerWords, rosterById } from '../../utils/recordOwner.js';
import { unarchived } from '../../utils/pickLink.js';
import OwnerSelect from '../ui/OwnerSelect.jsx';
import { latestFirst } from '../../utils/dateLocal.js';

// ── Design tokens ─────────────────────────────────────────────────────────────

// ── Helpers ───────────────────────────────────────────────────────────────────

// A contact's name as the merged-away words say it (§0.382): first and last, either alone.
const contactNameOf = (c) => [c?.firstName, c?.lastName].filter(Boolean).join(' ');

function initials(first, last) {
    return ((first?.[0] || '') + (last?.[0] || '')).toUpperCase() || '?';
}

function avatarBg(name) {
    const colors = ['#5a544c','#7a6a48','#4d6b3d','#3a5a7a','#6b3d4d','#3d4d6b','#6b5a3d'];
    let h = 0;
    for (let i = 0; i < (name || '').length; i++) h = (h * 31 + name.charCodeAt(i)) & 0xffffffff;
    return colors[Math.abs(h) % colors.length];
}

// Who a contact is with, drawn by its owner id (state §0.366; it drew the stored Assign Rep first — item 28, §0.104 —
// and found the roster row by hand): the member's name now, a former member's stored name, a name no member holds said
// so; the team not read yet, said (state §0.295).
function ownerLineOf(row, roster, loads) {
    const shown = ownerShownOf(row, rosterById(roster), 'contact');
    if (shown.kind === 'none') return '';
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

const DUPS_SHOWN = 3;   // the possible duplicates a new contact's warning lists, the server's best first; the rest are counted

function Typeahead({ value, onChange, suggestions, onSelect, placeholder, dropUp, maxLength }) {
    const [open, setOpen] = useState(false);
    const safeVal = value || '';
    const { shown, more } = open ? matchSearch(suggestions, safeVal) : { shown: [], more: 0 };   // ranked while the list is open, the cut announced (state §0.194)
    const keys = useListKeys({ open: open && shown.length > 0, query: safeVal, onOpen: () => setOpen(true), onClose: () => setOpen(false), host: 'contactRail' });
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
const EMPTY_CONTACT = {
    prefix: '', firstName: '', middleName: '', lastName: '', suffix: '', nickName: '',
    title: '', company: '', department: '', workLocation: '',
    email: '', personalEmail: '', phone: '', mobile: '',
    address: '', address2: '', city: '', state: '', zip: '', country: '',
    managers: [], directReports: [], assistantName: '',
    homeAddress: '', notes: '', doNotContact: false, buyerPersona: '',
    assignedRep: '',
};


// The org's email templates, offered under ✉ Email (state §0.122). A DROPDOWN
// (Jeff, 12 Sep: "with one or two just showing them works fine but if someone
// has a lot that will be a lot of screen real estate"): choosing an entry
// renders the template for this contact and opens the mailto: — the browser
// hands it to the rep's own mail client; NOTHING is sent by the app, and the
// hint under the list says so — then the choice logs the Email activity naming
// the template. The select stays on its placeholder so the same template can
// be chosen again. Module scope, data as props.
const BLANK_EMAIL = '__blank__';
const TemplatePicker = ({ contact, templates, ctx, onPick, onBlank }) => {
    const choose = (value) => {
        if (!value) return;
        if (value === BLANK_EMAIL) {
            window.location.href = mailtoHref(contact.email);
            onBlank();
            return;
        }
        const t = templates.find(x => x.id === value);
        if (!t) return;
        const r = renderForContact(t, ctx);
        window.location.href = mailtoHref(contact.email, r.subject, r.body);
        onPick(t, r);
    };
    return (
        <div style={{ padding: '8px 16px 10px', background: T.surface2, borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
            <label style={{ display: 'block', fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 6 }} htmlFor="contact-email-template">
                Email {contact.firstName || contact.email} with…
            </label>
            <select id="contact-email-template" value="" onChange={e => choose(e.target.value)} aria-label="Email template"
                style={{ width: '100%', padding: '8px 10px', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, color: T.ink, fontFamily: T.sans }}>
                <option value="">Choose a template…</option>
                <option value={BLANK_EMAIL}>Blank email</option>
                {templates.map(t => {
                    const subject = renderForContact(t, ctx).subject;
                    return <option key={t.id} value={t.id}>{t.name}{subject ? ` — ${subject}` : ''}</option>;
                })}
            </select>
            <div style={{ marginTop: 6, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                Opens in your own mail client with the fields filled in — nothing is sent until you press Send there.
            </div>
        </div>
    );
};

// ── Main component ────────────────────────────────────────────────────────────

export default function ContactRail() {
    const {
        contacts, accounts, settings, opportunities, activities,
        contactRailId, setContactRailId,
        contactRailMode, setContactRailMode,
        newContactSeed, setNewContactSeed, setMadeContact,   // the deal window's '+ New Contact' (state §0.372)
        accountRailId, setAccountRailId,
        accountRailMode, setAccountRailMode,
        railStack, setRailStack,
        showActivityModal, setShowActivityModal, setActivityInitialContext, setViewingActivity, setEditingActivity,
        handleSaveContact,
        myProfile,   // the sender an email template names
        myIdHere, activeOrgId, canSeeAll,
        contactModalError, setContactModalError,
        contactModalSaving,
        taskRailId: _taskRailId, setTaskRailId, taskRailMode: _taskRailMode, setTaskRailMode, setEditingTask,
        escapeBlocked,
        openMeetingPrep,
        loads,   // an owner is named from the team, once it was read (state §0.295)
        setPressNotices,
    } = useApp();

    // ── Resolve the contact being viewed/edited ───────────────────────────────
    const isNew     = contactRailId === 'new';
    const contact   = isNew ? null : (contacts || []).find(c => c.id === contactRailId) || null;
    const isOpen    = !!contactRailId;
    const isEditing = contactRailMode === 'edit' || contactRailMode === 'new';
    // A contact the list does not hold — deleted, given to another member, or never this member's (§0.381). A merged-away
    // contact stays in the list (its survivor's links read through it): `merged`, below (§0.382).
    const gone = !isNew && !contact;
    // A merged-away contact (§0.382; D10): said, leading to the contact it was merged into — never drawn as live, its Log
    // buttons and + Add Task never prefilled with it, nor edited onto a row no list shows. `held`: either.
    const merged = mergedRecordOf(contact, contacts, { noun: 'contact', labelOf: contactNameOf });
    const held = gone || !!merged;

    // ── Form state ────────────────────────────────────────────────────────────
    const [formData,        setFormData]        = useState(EMPTY_CONTACT);
    const [companySearch,   setCompanySearch]   = useState('');
    // The member picked, by app id (state §0.366); `openedOwner`: the owner the rail opened on, sent with a pick — a stale
    // refusal adopts who has it now (Q1).
    const [ownerPick,       setOwnerPick]       = useState('');
    const openedOwner = useRef(null);
    const [personaSearch,   setPersonaSearch]   = useState('');
    const openedSeed = useRef(null);   // as the rail opened: a persona box nobody changed is the value as stored (§0.443)
    const [activeTab,       setActiveTab]       = useState('primary');
    const [dupWarning,      setDupWarning]      = useState(null);
    // A new contact's save begins with its duplicate check, before the app's save flag is set (state §0.252): the
    // rail holds through it too — its ×, Discard and Back closed it while the check was out and the contact was made
    // after, and a second Create sent a second one. The ref holds two presses in one tick; the state draws the wait.
    const [checkingDup,     setCheckingDup]     = useState(false);
    const checkingDupRef = useRef(false);
    const [dirty,           setDirty]           = useState(false);
    const [saveError,       sayError]       = useState(null);
    // The words stand at the top of the rail, its Save and its fields below: each refusal, the same words again too, brings them
    // into view, as the task and activity rails do (state §0.412).
    const errorRef = useRef(null);
    const [refusals, setRefusals] = useState(0);
    const setSaveError = useCallback((words) => { sayError(words); if (words) setRefusals(n => n + 1); }, []);
    useEffect(() => {
        if (refusals || contactModalError) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
    }, [refusals, contactModalError]);
    // Snapshot of an in-progress NEW contact, stashed when the user jumps to an
    // existing match via "Open existing" so "← Back" can restore the draft intact.
    const restoreNewRef = useRef(null);
    // The link the Company field opened with — the contact's stored company and account —
    // taken when the rail opens or changes mode, never again from the live row (state
    // §0.198): a Save with the field as it opened keeps it exactly (D1). utils/railLinks.js.
    const companySeed = useRef(NO_LINK);
    // The save as the rail opened (§0.381): each field still holding it is left out of an edit. `wentOut`: the fields sent on
    // an answer that proved nothing — sent again on the next Save, even typed back, as the owner pick is.
    const openedSave = useRef(null);
    const wentOut = useRef(new Set());

    // Seed form when rail opens or contact changes
    useEffect(() => {
        // Closed: the name typed in a deal goes, and the draft "Open existing" kept for its ← Back — the next new contact opened
        // on it, over the name typed for another deal (state §0.372).
        if (!isOpen) { restoreNewRef.current = null; if (newContactSeed) setNewContactSeed(null); return; }
        // Returning to an in-progress new contact via "← Back" after "Open existing".
        if (contactRailId === 'new' && restoreNewRef.current) {
            const snap = restoreNewRef.current;
            restoreNewRef.current = null;
            setFormData(snap.formData);
            setCompanySearch(snap.companySearch || '');
            companySeed.current = NO_LINK;
            setOwnerPick(snap.ownerPick || '');
            openedOwner.current = null;
            setPersonaSearch(snap.personaSearch || '');
            openedSeed.current = contactSeedOf(EMPTY_CONTACT);
            setActiveTab(snap.activeTab || 'primary');
            setDupWarning(null);
            setDirty(true);
            setSaveError(null);
            setContactModalError?.(null);
            return;
        }
        const src = contact || { ...EMPTY_CONTACT, ...(isNew && newContactSeed ? { firstName: newContactSeed.firstName || '', lastName: newContactSeed.lastName || '' } : {}) };
        // A new contact's id is given here, once per open (state §0.261, the unknown-save rule's Part 6): a second Save after
        // an answer that proved nothing sends the same contact, so a first that landed is never made twice.
        const seed = contactSeedOf(src, EMPTY_CONTACT, settings?.buyerPersonas);
        openedSeed.current = seed;
        // A rail on a contact the list lacks keeps its own id, never a fresh one: a fresh one was a new contact on Save (§0.381).
        setFormData(isNew ? { ...seed.form, id: 'id_' + crypto.randomUUID() } : seed.form);
        setCompanySearch(seed.companySearch);
        openedSave.current = contact ? contactSaveOf(seed.form, seed) : null;
        wentOut.current = new Set();
        companySeed.current = contactSeed(contact);
        // A new contact opens on the viewer — what a create naming no one is (the server's); an edit on its owner (§0.366).
        setOwnerPick(contact ? openedOwnerOf(contact, 'contact') : (ownerIdOf({ ownerId: myIdHere }) || ''));
        openedOwner.current = contact ? openedOwnerOf(contact, 'contact') : null;
        setPersonaSearch(seed.personaSearch);
        setActiveTab('primary');
        setDupWarning(null);
        setDirty(false);
        setSaveError(null);
        setContactModalError?.(null);
    }, [contactRailId, contactRailMode]); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Derived lists ─────────────────────────────────────────────────────────
    // The members a contact may be given (state §0.366; Q16 A): an Admin or a Manager Pipeline's rule + you, counted over the
    // org's live contacts (unarchived — a merged-away one is no one's record here, guide §18b101); a Sales Rep herself
    // alone and no Unassigned (Q6 "Screen only" — the server still takes any active member: filed). Each may own records
    // named anew; the owner the contact holds that they leave out is drawn as itself, disabled (§0.320).
    const ownerOpts = ownerOptionsOf(settings?.users, unarchived(contacts), { me: myIdHere, orgId: activeOrgId, wholeOrg: canSeeAll });
    // While the team was not read (§0.368, F-10): the picker held, the load's words beside it and as the held owner.
    const teamUnread = unreadWords(loads, ['users']);
    const heldOwner = contact ? heldOwnerOption(contact, 'contact', ownerOpts, settings?.users, { unread: teamUnread }) : null;


    const buyerPersonas = (settings?.buyerPersonas || []).filter(p => p.active !== false);

    // The contact's open deals (state §0.176) — the Contacts tab's badge counts the same list.
    const openOpps = activeDealsOf(contact, opportunities);

    // Activities linked to this contact — by direct contactId or via involved opportunities — or to a contact merged
    // into it (state §0.209): a contact merge moves an activity's contactId, not its contactIds (OPEN_ITEMS §4.7), so
    // one naming the merged-away contact further down its list is listed here; an Undo, the lists read again, takes
    // it off.
    const ownIds = standsFor(contact, contacts);
    const contactActivities = (activities || []).filter(a => {
        if (!contact) return false;
        if (a.contactId && ownIds.has(a.contactId)) return true;
        if (Array.isArray(a.contactIds) && a.contactIds.some(id => ownIds.has(id))) return true;
        const involvedOppIds = openOpps.map(o => o.id);
        return a.opportunityId && involvedOppIds.includes(a.opportunityId);
    }).sort((a, b) => latestFirst(a.date, b.date));

    // ── Handlers ──────────────────────────────────────────────────────────────
    const hc = useCallback((field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        setDirty(true);
        setDupWarning(null);
    }, []);

    const handleSelectCompany = (acc) => {
        if (!acc) return;
        setFormData(prev => ({
            ...prev,
            company:   acc.name,
            accountId: acc.id,
            address:  prev.address  || acc?.address  || '',
            address2: prev.address2 || acc?.address2 || '',
            city:     prev.city     || acc?.city     || '',
            state:    prev.state    || acc?.state    || '',
            zip:      prev.zip      || acc?.zip      || '',
            country:  prev.country  || acc?.country  || '',
        }));
        setCompanySearch(acc.name);
        setDirty(true);
    };

    // On-create duplicate check — uses the authoritative backend probe
    // (/duplicates mode=create), the same detector the Settings scan uses, so it
    // reflects the live DB rather than the in-memory contacts list. Returns an
    // array of candidate contacts (duplicates first, then looser matches), or null, as `matches` — with `unread`,
    // why, when the check could not be made.
    const checkDuplicate = async (data) => {
        const params = new URLSearchParams({
            entityType: 'contact', mode: 'create',
            firstName: data.firstName || '', lastName: data.lastName || '',
            email:     data.email     || '', company:  data.company  || '',
            phone:     data.phone     || '', mobile:   data.mobile   || '',
        });
        if (contact?.id) params.set('excludeId', contact.id);
        try {
            const res = await dbFetch('/.netlify/functions/duplicates?' + params.toString());
            if (!res.ok) throw new Error(await readRefusal(res));
            const d = await res.json();
            const matches = [...(d.duplicates || []), ...(d.related || [])];
            return { matches: matches.length > 0 ? matches : null };
        } catch (e) {
            // Never blocks the create; said once the contact is saved (state §0.421) — it passed for "no duplicates".
            return { matches: null, unread: failureWords(e) };
        }
    };

    const handleSave = async () => {
        if (contactModalSaving || checkingDupRef.current) return;
        setSaveError(null);
        setContactModalError?.(null); // the last save's server error never hides this Save's own refusal (§0.198)
        // A contact the list no longer holds is never sent: it went as a new contact of its own id (§0.381).
        if (gone) { setSaveError(CONTACT_GONE_SAVE_WORDS); return; }
        if (merged) { setSaveError(mergedSaveWords(merged)); return; }   // never sent onto a row no list shows (§0.382)
        // A pick is saved as the record picked (state §0.198). Company saves what it shows: the
        // contact's stored company and link, exactly, when nobody touched it (a legacy company
        // no account has, a link outside a rep's list); the account it holds while its text
        // still reads as it; a name typed in full only when one account has it — two refuse,
        // none refuse (no free-text companies; the field offers Create); nothing when empty.
        // utils/railLinks.js contactCompany, over resolveLink. A Company nobody touched is left
        // out of an edit's Save, so the contact's company and link stand as stored — whatever
        // this rail's lists say of them (the pre-ship round; utils/leaveOut.js).
        const link = contactCompany({ text: companySearch, heldId: formData.accountId, seed: companySeed.current, accounts });
        if (link.error) { setSaveError(link.error); return; }
        const own = ownerSaveOf({ picked: ownerPick, opened: openedOwner.current, create: isNew, entity: 'contact', again: wentOut.current.has('ownerId') });
        // Only what changed (§0.381): a field holding what the rail opened with is left out, unless it went out on an answer
        // that proved nothing — then it goes again, the Company too.
        const body = contactSaveOf(formData, { personaSearch }, openedSeed.current);
        const left = isNew ? [] : [
            ...(link.untouched && !wentOut.current.has('accountId') ? ['company', 'accountId'] : []),
            ...own.leave,
            ...untouchedContactFields(openedSave.current, body).filter((k) => !wentOut.current.has(k)),
        ];
        const saveData = leaveOut({
            ...body,
            company:   link.company,
            accountId: link.accountId,
            ...own.set,   // the owner by id (§0.366): a pick and the owner it opened on; a create's name blank (A3)
        }, left);

        // The org this Save began in (state §0.284): handleSaveContact takes the org at its own start, so called after a
        // switch it wrote this rail's contact in the org switched to.
        const askedOrg = requestOrg();
        // Duplicate check for new contacts — email match or same / near name.
        let unchecked = '';
        if (isNew && !dupWarning) {
            checkingDupRef.current = true; setCheckingDup(true);
            let dups;
            try { ({ matches: dups, unread: unchecked = '' } = await checkDuplicate(saveData)); } finally { checkingDupRef.current = false; setCheckingDup(false); }
            if (!stillOrg(askedOrg)) return;   // switched while the check was out: the save would go to the new org
            if (dups) { setDupWarning(dups); return; }
        }

        const answered = await handleSaveContact(saveData, {
            editingContact: isNew ? null : contact,
            setShowContactModal: (open) => {
                if (!open) {
                    // On success: return to view mode (rail stays open for existing, closes for new)
                    if (isNew) {
                        setContactRailId(null);
                        setContactRailMode('view');
                    } else {
                        setContactRailMode('view');
                        setDirty(false);
                    }
                }
            },
        });
        // Changed by someone else after the rail opened (Q1): the rail keeps the pick and every edit, the words kept; the owner
        // it opened on is now theirs — a second Save gives the contact to the pick.
        if (answered && answered.current) openedOwner.current = adoptedOwnerOf(answered.current);
        // An answer that proved nothing (§0.381): what was sent goes again on the next Save.
        if (answered && answered.unproven) Object.keys(saveData).filter((k) => !left.includes(k)).forEach((k) => wentOut.current.add(k));
        // The check that could not be made, once there is a contact to look for doubles of (state §0.421).
        if (answered && answered.made && unchecked && stillOrg(askedOrg)) setPressNotices?.((list) => [...list, pressNoticeOf(`${saveData.firstName || ''} ${saveData.lastName || ''}`.trim() || 'The contact', `Saved, but it was not checked for duplicates — ${unchecked}`)]);
        if (answered && answered.made && newContactSeed?.forDeal && stillOrg(askedOrg)) setMadeContact({ contact: answered.made, forDeal: newContactSeed.forDeal });
    };

    // Nothing while the save is out (state §0.252; guide §18b80 rule 4): a Discard then closed a new record's rail, or
    // put an edit back to view, under a save that then landed.
    const handleDiscard = () => {
        if (contactModalSaving || checkingDupRef.current) return;
        if (isNew) {
            closeRail();
        } else {
            const src = contact || EMPTY_CONTACT;
            const seed = contactSeedOf(src, EMPTY_CONTACT, settings?.buyerPersonas);
            openedSeed.current = seed;
            setFormData(seed.form);
            setCompanySearch(seed.companySearch);
            setOwnerPick(openedOwnerOf(src, 'contact'));
            openedOwner.current = openedOwnerOf(src, 'contact');
            setPersonaSearch(seed.personaSearch);
            setContactRailMode('view');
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
    const railHeld = () => contactModalSaving || checkingDupRef.current || docsOut > 0;
    const leaveRail = () => { if (!railHeld()) closeRail(); };
    const closeRail = () => {
        setContactRailId(null);
        setContactRailMode('view');
        setRailStack([]);
    };

    // Clicking the company chip pushes current to stack and opens the Account rail: the
    // account the contact is linked to, by id; a contact with no link, the one account its
    // company names — never the first of two (state §0.198, utils/railLinks.js).
    const handleOpenAccountRail = () => {
        if (railHeld()) return;   // never while the save or a documents batch is out (state §0.252)
        const acc = linkedAccount(formData, accounts);
        if (!acc) return;
        setRailStack(prev => [...prev, { type: 'contact', id: contactRailId, mode: contactRailMode }]);
        setAccountRailId(acc.id);
        setAccountRailMode('view');
    };

    // Back: pop the stack, restore previous rail
    // Back, too, never while the save is out (state §0.252): the rail moved on, and the save's answer landed on the
    // record moved to.
    const handleBack = () => {
        if (railHeld()) return;
        const prev = railStack[railStack.length - 1];
        if (!prev) return;
        setRailStack(s => s.slice(0, -1));
        if (prev.type === 'contact') {
            setContactRailId(prev.id);
            setContactRailMode(prev.mode);
            setAccountRailId(null);
        } else if (prev.type === 'account') {
            // Back to the account this contact was opened from, as the account rail's own Back returns to a contact: the
            // account's rail again, this one closed. It only emptied the stack, the account never coming back (§0.381's review).
            setContactRailId(null);
            setContactRailMode('view');
            setAccountRailId(prev.id);
            setAccountRailMode(prev.mode);
        }
    };

    // Log a communication (Email/Call): the anchor's href still fires the native
    // mail/phone handoff; this pre-opens the Activity rail prefilled with what we
    // know (type + contact + account + sole open opp) so the user only adds notes
    // and Saves. Nothing persists until they save in the rail (confirm-to-log).
    // The org's templates (state §0.122) and the values they render with for
    // THIS contact: the rep is the roster profile, the org the settings.
    const emailTemplates = cleanEmailTemplates(settings?.emailTemplates);
    const mergeCtx = mergeContext({ contact, rep: myProfile, org: settings });
    const [showTemplates, setShowTemplates] = useState(false);
    useEffect(() => { setShowTemplates(false); }, [contactRailId]);
    // Prep's list of open deals (state §0.187) — closed again when the rail shows another contact.
    const [showPrepPick, setShowPrepPick] = useState(false);
    useEffect(() => { setShowPrepPick(false); }, [contactRailId]);

    // Every Log button on this rail — ✉ Email, ☎ Call, a template, ✎ Log, + Log Activity —
    // opens Log Activity the same way (state §0.198, D19 — Jeff, 11 Oct: "Yes, all the
    // same"): a new activity with the contact, its account by id (never the first account
    // of its company's name) and its one open deal (utils/railLinks.js contactLogContext).
    const openCommLog = (type, extra = {}) => {
        if (!contact) return;
        setEditingActivity && setEditingActivity(null);
        setActivityInitialContext && setActivityInitialContext({
            ...contactLogContext(contact, openOpps),
            ...(type ? { type } : {}),
            ...extra,
        });
        setShowActivityModal(true);
    };

    // ESC key closes — the rail's Escape while no layer above it is open (state §0.189): the
    // one order (escapeBlocked), not a list of its own — the activity viewer and the app's
    // confirm and prompt were on it (§0.93, §0.178), the coaching note was not. It marks the
    // Escape it takes, so nothing under the rail acts on it too: App closed the shortcuts or
    // a header panel under it on the same keypress. Editing, the rail keeps its draft, as its
    // backdrop does — the Escape is still the rail's.
    // An Escape a layer above took — marked, as a document's is (§0.180) — is left alone.
    const escapeHeld = escapeBlocked('contactRail');
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || escapeHeld) return;
            e.preventDefault();
            if (!isEditing) leaveRail();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, isEditing, escapeHeld, contactModalSaving, docsOut]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!isOpen) return null;

    const fullName = ((formData.firstName || '') + ' ' + (formData.lastName || '')).trim() || 'New Contact';
    const bg = avatarBg(fullName);
    // The account the Company chip opens: the contact's link, by id; a contact with no link,
    // the one account its company names — never the first of two (state §0.198).
    const chipAccount = linkedAccount(formData, accounts);

    // ── Shared field styles ───────────────────────────────────────────────────
    const grid2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' };

    // ── Tab button ────────────────────────────────────────────────────────────
    // A tab is changed only while no documents batch is out: the Documents tab stays, its words with it (state §0.252).
    const tabBtn = (id, label) => (
        <button
            onClick={() => { if (docsOut > 0) return; setActiveTab(id); }}
            style={{
                background: 'none', border: 'none', borderBottom: activeTab === id ? `2px solid ${T.ink}` : '2px solid transparent',
                color: activeTab === id ? T.ink : T.inkMuted, fontWeight: activeTab === id ? 700 : 500,
                fontSize: 12, padding: '8px 14px', cursor: 'pointer', fontFamily: T.sans,
                transition: 'all 0.15s',
            }}
        >{label}</button>
    );

    // ── RENDER ────────────────────────────────────────────────────────────────
    return (
        <>
        {/* Click-catcher: blocks background interaction */}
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
            transform: 'translateX(0)',
        }}>

            {/* ── Header ────────────────────────────────────────────────────── */}
            <div style={{ background: T.ink, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 12, flexShrink: 0 }}>
                {/* Back button (only when stack has entries) */}
                {railStack.length > 0 && (
                    <button onClick={handleBack} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#f5f1eb', borderRadius: T.r, padding: '4px 8px', cursor: 'pointer', fontSize: 12, fontFamily: T.sans, flexShrink: 0 }}>
                        ← Back
                    </button>
                )}

                {/* Avatar */}
                {!isNew && contact && (
                    <div style={{ width: 36, height: 36, borderRadius: '50%', background: bg, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 13, fontWeight: 700, color: '#fff', flexShrink: 0 }}>
                        {initials(contact?.firstName, contact?.lastName)}
                    </div>
                )}

                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#f5f1eb', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {isNew ? 'New Contact' : contact ? fullName : HIDDEN_CONTACT}
                    </div>
                    {!isNew && contact?.title && (
                        <div style={{ fontSize: 11, color: 'rgba(245,241,235,0.55)', marginTop: 1 }}>{contact.title}</div>
                    )}
                </div>

                {/* Mode badge */}
                {isEditing && (
                    <span style={{ fontSize: 10, fontWeight: 700, color: T.gold, background: 'rgba(200,185,154,0.15)', border: `1px solid rgba(200,185,154,0.3)`, borderRadius: 3, padding: '2px 7px', letterSpacing: '0.06em', textTransform: 'uppercase', flexShrink: 0 }}>
                        {isNew ? 'New' : 'Editing'}
                    </span>
                )}

                <button onClick={leaveRail} style={{ background: 'none', border: 'none', color: 'rgba(245,241,235,0.5)', fontSize: 18, cursor: 'pointer', padding: '2px 4px', lineHeight: 1, flexShrink: 0 }}>×</button>
            </div>

            {/* ── Quick-action bar (view mode only) ─────────────────────────── */}
            {!isEditing && contact && !merged && (
                <div style={{ display: 'flex', gap: 8, padding: '10px 16px', background: T.surface2, borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                    {contact.email && emailTemplates.length === 0 && (
                        <a href={mailtoHref(contact.email)} onClick={() => openCommLog('Email')}
                           style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, color: T.inkMid, textDecoration: 'none', cursor: 'pointer' }}>
                            ✉ Email
                        </a>
                    )}
                    {contact.email && emailTemplates.length > 0 && (
                        <button type="button" onClick={() => { setShowTemplates(v => !v); setShowPrepPick(false); }} aria-expanded={showTemplates} title="Email with a template, or a blank email"
                           style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: showTemplates ? T.ink : T.surface, border: `1px solid ${showTemplates ? T.ink : T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, color: showTemplates ? '#f5f1eb' : T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                            ✉ Email ▾
                        </button>
                    )}
                    {contact.phone && (
                        <a href={telHref(contact.phone)} onClick={() => openCommLog('Call')}
                           style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, color: T.inkMid, textDecoration: 'none' }}>
                            ☎ Call
                        </a>
                    )}
                    <button
                        onClick={() => openCommLog()}
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                        ✎ Log
                    </button>
                    {/* Meeting prep on this contact's open deal — one opens it, more offer the list (state §0.187) */}
                    {openOpps.length > 0 && (
                        <button
                            onClick={() => {
                                if (openOpps.length > 1) { setShowPrepPick(v => !v); setShowTemplates(false); return; }
                                if (openMeetingPrep) openMeetingPrep(`Meeting with ${fullName}`, openOpps[0].id);
                            }}
                            aria-expanded={openOpps.length > 1 ? showPrepPick : undefined}
                            title={openOpps.length > 1 ? `Meeting prep — choose one of ${openOpps.length} open deals` : `Meeting prep — ${openOpps[0].opportunityName || openOpps[0].account || 'their open deal'}`}
                            style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: showPrepPick ? T.ink : T.surface, border: `1px solid ${showPrepPick ? T.ink : T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, color: showPrepPick ? '#f5f1eb' : T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                            📋 Prep{openOpps.length > 1 ? ' ▾' : ''}
                        </button>
                    )}
                    <button
                        onClick={() => { if (docsOut > 0) return; setContactRailMode('edit'); }} disabled={docsOut > 0}
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: T.ink, border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 600, color: '#f5f1eb', cursor: 'pointer', fontFamily: T.sans }}>
                        Edit
                    </button>
                </div>
            )}
            {!isEditing && contact && !merged && contact.email && showTemplates && emailTemplates.length > 0 && (
                <TemplatePicker contact={contact} templates={emailTemplates} ctx={mergeCtx}
                    onBlank={() => { setShowTemplates(false); openCommLog('Email'); }}
                    onPick={(t, r) => {
                        setShowTemplates(false);
                        openCommLog('Email', { notes: `Template: ${t.name}${r.subject ? ` — ${r.subject}` : ''}` });
                    }}/>
            )}
            {!isEditing && contact && !merged && showPrepPick && openOpps.length > 1 && (
                <DealPrepPicker deals={openOpps}
                    onPick={(d) => { setShowPrepPick(false); if (openMeetingPrep) openMeetingPrep(`Meeting with ${fullName}`, d.id); }}/>
            )}

            {/* ── Sub-tabs ───────────────────────────────────────────────────── */}
            {!(held && !isEditing) && <div style={{ display: 'flex', borderBottom: `1px solid ${T.border}`, background: T.surface, flexShrink: 0 }}>
                {tabBtn('primary', 'Primary Info')}
                {tabBtn('additional', 'Additional Info')}
                {!isNew && tabBtn('activity', 'Activity')}
                {!isNew && tabBtn('documents', 'Documents')}
            </div>}

            {/* ── Scrollable body ────────────────────────────────────────────── */}
            <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '14px 18px' }}>

                {/* ── Error banner ─────────────────────────────────────────── */}
                {(contactModalError || saveError) && (
                    <div ref={errorRef} style={{ background: `${T.danger}14`, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: T.danger, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>{contactModalError || saveError}</span>
                        <button onClick={() => { setContactModalError?.(null); setSaveError(null); }} style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, padding: 0 }}>×</button>
                    </div>
                )}

                {gone && (
                    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: T.inkMid }}>
                        {isEditing ? CONTACT_GONE_SAVE_WORDS : CONTACT_GONE_WORDS}
                    </div>
                )}
                {merged && (
                    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>
                        {isEditing ? mergedSaveWords(merged) : merged.words}
                        {!isEditing && merged.survivor && (
                            <div><button onClick={() => { if (railHeld()) return; setContactRailId(merged.survivor.id); setContactRailMode('view'); }} style={{ marginTop: 8, padding: '4px 10px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans }}>
                                Open “{contactNameOf(merged.survivor)}”
                            </button></div>
                        )}
                    </div>
                )}
                {!(held && !isEditing) && (<>
                {/* ── Duplicate warning ─────────────────────────────────────── */}
                {dupWarning && (
                    <div style={{ background: `${T.warn}18`, border: `1px solid ${T.warn}40`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12 }}>
                        <div style={{ fontWeight: 700, color: T.warn, fontSize: 12, marginBottom: 4 }}>⚠ Possible duplicate{dupWarning.length > 1 ? 's' : ''} found</div>
                        {dupWarning.slice(0, DUPS_SHOWN).map(d => (
                            <div key={d.id} style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: T.warn, marginBottom: 4 }}>
                                <span style={{ flex: 1, minWidth: 0 }}><strong>{[d.firstName, d.lastName].filter(Boolean).join(' ') || d.name || d.email}</strong>{d.company ? ` · ${d.company}` : ''}{d.email ? ` · ${d.email}` : ''}{d.reasons?.length ? ` · ${d.reasons.join(', ')}` : ''}</span>
                                <button aria-label={`Open existing: ${[d.firstName, d.lastName].filter(Boolean).join(' ') || d.name || d.email}`} onClick={() => { restoreNewRef.current = { formData, companySearch, ownerPick, personaSearch, activeTab }; setDupWarning(null); setRailStack(prev => [...prev, { type: 'contact', id: contactRailId, mode: contactRailMode }]); setContactRailId(d.id); setContactRailMode('view'); }}
                                    style={{ padding: '4px 10px', background: '#fff', color: T.warn, border: `1px solid ${T.warn}40`, borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans, flexShrink: 0 }}>
                                    Open existing
                                </button>
                            </div>
                        ))}
                        {dupWarning.length > DUPS_SHOWN && <div style={{ fontSize: 12, color: T.warn }}>{dupWarning.length - DUPS_SHOWN} more, not shown</div>}
                        <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                            <button onClick={() => { setDupWarning(null); handleSave(); }}
                                style={{ padding: '4px 10px', background: T.warn, color: '#fff', border: 'none', borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans }}>
                                Create anyway
                            </button>
                            <button onClick={() => setDupWarning(null)}
                                style={{ padding: '4px 10px', background: '#fff', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontWeight: 600, cursor: 'pointer', fontSize: 12, fontFamily: T.sans }}>
                                Cancel
                            </button>
                        </div>
                    </div>
                )}

                {/* ════════ TAB: Primary Info ════════ */}
                {activeTab === 'primary' && (
                    <>
                        <SectionHeading label="Name" />
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Prefix">
                                    <HeldSelect value={formData.prefix} held="not a prefix" onChange={e => hc('prefix', e.target.value)}
                                        style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans }}>
                                        {['—','Mr.','Ms.','Mrs.','Dr.','Prof.'].map(p => <option key={p} value={p === '—' ? '' : p}>{p}</option>)}
                                    </HeldSelect>
                                </FieldGroup>
                                <FieldGroup label="First Name *">
                                    <TextInput maxLength={COLUMN_MAX['contacts.first_name']} value={formData.firstName} onChange={v => hc('firstName', v)} />
                                </FieldGroup>
                                <FieldGroup label="Middle Name">
                                    <TextInput maxLength={COLUMN_MAX['contacts.middle_name']} value={formData.middleName} onChange={v => hc('middleName', v)} />
                                </FieldGroup>
                                <FieldGroup label="Last Name *">
                                    <TextInput maxLength={COLUMN_MAX['contacts.last_name']} value={formData.lastName} onChange={v => hc('lastName', v)} />
                                </FieldGroup>
                                <FieldGroup label="Suffix">
                                    <TextInput maxLength={COLUMN_MAX['contacts.suffix']} value={formData.suffix} onChange={v => hc('suffix', v)} placeholder="Jr., III…" />
                                </FieldGroup>
                                <FieldGroup label="Nick Name">
                                    <TextInput maxLength={COLUMN_MAX['contacts.nick_name']} value={formData.nickName} onChange={v => hc('nickName', v)} />
                                </FieldGroup>
                            </div>
                        ) : (
                            <div style={grid2}>
                                <ReadRow label="Full Name" value={[formData.prefix, formData.firstName, formData.middleName, formData.lastName, formData.suffix].filter(Boolean).join(' ')} wide />
                                {formData.nickName && <ReadRow label="Nick Name" value={formData.nickName} />}
                            </div>
                        )}

                        <SectionHeading label="Role at Company" />
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Title" wide>
                                    <TextInput maxLength={COLUMN_MAX['contacts.title']} value={formData.title} onChange={v => hc('title', v)} placeholder="e.g. Plant Manager" />
                                </FieldGroup>
                                <FieldGroup label="Company" wide>
                                    {/* A link the user can't open: the name the contact stores, said so; the ×
                                        removes it and the picker returns. Untouched, a Save keeps it (state
                                        §0.198, D16). */}
                                    {outOfList(formData.accountId, accounts) ? (
                                        <HiddenLink name={companySearch} hidden={HIDDEN_ACCOUNT} title="Remove the account"
                                            onRemove={() => { setCompanySearch(''); hc('company', ''); hc('accountId', ''); }} />
                                    ) : (
                                        <AccountPicker
                                            host="contactRail"
                                            value={companySearch}
                                            onChange={v => { setCompanySearch(v); hc('company', v); }}
                                            onSelectAccount={handleSelectCompany}
                                            onError={setSaveError}
                                            placeholder="Type to search accounts…"
                                        />
                                    )}
                                </FieldGroup>
                                <FieldGroup label="Department">
                                    <TextInput maxLength={COLUMN_MAX['contacts.department']} value={formData.department} onChange={v => hc('department', v)} />
                                </FieldGroup>
                                <FieldGroup label="Work Location">
                                    <TextInput maxLength={COLUMN_MAX['contacts.work_location']} value={formData.workLocation} onChange={v => hc('workLocation', v)} />
                                </FieldGroup>
                            </div>
                        ) : (
                            <div style={grid2}>
                                <ReadRow label="Title" value={formData.title} />
                                {/* Company chip — opens the account the contact is linked to (stack); a link the
                                    user can't open says so (D16); a company no one account has, as written */}
                                {(formData.company || formData.accountId) && (
                                    <div style={{ marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Company</div>
                                        {outOfList(formData.accountId, accounts) ? (
                                            <HiddenLink name={formData.company} hidden={HIDDEN_ACCOUNT} />
                                        ) : chipAccount ? (
                                            <button
                                                onClick={() => handleOpenAccountRail()}
                                                style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '3px 10px', fontSize: 12, fontWeight: 600, color: T.ink, cursor: 'pointer', fontFamily: T.sans }}
                                            >
                                                {formData.company || chipAccount.name} →
                                            </button>
                                        ) : (
                                            <div style={{ fontSize: 13, color: T.ink, lineHeight: 1.45, wordBreak: 'break-word' }}>{formData.company}</div>
                                        )}
                                    </div>
                                )}
                                <ReadRow label="Department" value={formData.department} />
                                <ReadRow label="Work Location" value={formData.workLocation} />
                            </div>
                        )}

                        <SectionHeading label="Contact Methods" />
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Work Email">
                                    <TextInput value={formData.email} onChange={v => hc('email', v)} type="email" />
                                </FieldGroup>
                                <FieldGroup label="Personal Email">
                                    <TextInput value={formData.personalEmail} onChange={v => hc('personalEmail', v)} type="email" />
                                </FieldGroup>
                                <FieldGroup label="Work Phone">
                                    <TextInput value={formData.phone} onChange={v => hc('phone', v)} type="tel" />
                                </FieldGroup>
                                <FieldGroup label="Mobile">
                                    <TextInput value={formData.mobile} onChange={v => hc('mobile', v)} type="tel" />
                                </FieldGroup>
                            </div>
                        ) : (
                            <div style={grid2}>
                                {formData.email && (
                                    <div style={{ marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Work Email</div>
                                        <a href={mailtoHref(formData.email)} style={{ fontSize: 13, color: '#3a5a7a', textDecoration: 'none' }}>{formData.email}</a>
                                    </div>
                                )}
                                {formData.personalEmail && (
                                    <div style={{ marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Personal Email</div>
                                        <a href={mailtoHref(formData.personalEmail)} style={{ fontSize: 13, color: '#3a5a7a', textDecoration: 'none' }}>{formData.personalEmail}</a>
                                    </div>
                                )}
                                {formData.phone && (
                                    <div style={{ marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Work Phone</div>
                                        <a href={telHref(formData.phone)} style={{ fontSize: 13, color: '#3a5a7a', textDecoration: 'none' }}>{formData.phone}</a>
                                    </div>
                                )}
                                {formData.mobile && (
                                    <div style={{ marginBottom: 10 }}>
                                        <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Mobile</div>
                                        <a href={telHref(formData.mobile)} style={{ fontSize: 13, color: '#3a5a7a', textDecoration: 'none' }}>{formData.mobile}</a>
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
                                    <TextInput maxLength={COLUMN_MAX['contacts.address2']} value={formData.address2} onChange={v => hc('address2', v)} placeholder="Suite, floor, unit…" />
                                </FieldGroup>
                                <FieldGroup label="City">
                                    <TextInput maxLength={COLUMN_MAX['contacts.city']} value={formData.city} onChange={v => hc('city', v)} />
                                </FieldGroup>
                                <FieldGroup label="State">
                                    <TextInput maxLength={COLUMN_MAX['contacts.state']} value={formData.state} onChange={v => hc('state', v)} />
                                </FieldGroup>
                                <FieldGroup label="ZIP">
                                    <TextInput value={formData.zip} onChange={v => hc('zip', v)} />
                                </FieldGroup>
                                <FieldGroup label="Country">
                                    <TextInput maxLength={COLUMN_MAX['contacts.country']} value={formData.country} onChange={v => hc('country', v)} />
                                </FieldGroup>
                            </div>
                        ) : (
                            <div>
                                {(formData.address || formData.city || formData.state) ? (
                                    <div style={{ fontSize: 13, color: T.ink, lineHeight: 1.6 }}>
                                        {formData.address && <div>{formData.address}</div>}
                                        {formData.address2 && <div>{formData.address2}</div>}
                                        {(formData.city || formData.state || formData.zip) && (
                                            <div>{[formData.city, formData.state, formData.zip].filter(Boolean).join(', ')}</div>
                                        )}
                                        {formData.country && <div>{formData.country}</div>}
                                    </div>
                                ) : (
                                    <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic' }}>No address on file</div>
                                )}
                            </div>
                        )}

                        <div style={{ marginTop: 14 }}>
                            <SectionHeading label="CRM" />
                        </div>
                        {isEditing ? (
                            <div style={grid2}>
                                <FieldGroup label="Assign Rep">
                                    {/* By id (§0.366): an Admin's or a Manager's edit may clear it (Unassigned); a Sales Rep
                                        is offered herself alone (G6) — an unassigned contact she opens shows the placeholder. */}
                                    <OwnerSelect options={ownerOpts} value={ownerPick} held={heldOwner} ariaLabel="Assign Rep"
                                        blank={ownerBlankOf({ entity: 'contact', create: isNew, wholeOrg: canSeeAll, options: ownerOpts, me: myIdHere })}
                                        style={{ padding: '6px 8px', fontSize: 13 }} disabled={!!teamUnread}
                                        onChange={(v) => { setOwnerPick(v); setDirty(true); }}/>
                                    {teamUnread && <div role="note" style={{ fontSize: 11, color: T.inkMuted, marginTop: 3, fontFamily: T.sans }}>{teamUnread}</div>}
                                </FieldGroup>
                                <FieldGroup label="Buyer Persona">
                                    <Typeahead
                                        value={personaSearch}
                                        onChange={v => { setPersonaSearch(v); hc('buyerPersona', v); }}
                                        suggestions={buyerPersonas.map(p => typeof p === 'string' ? p : p.name)}
                                        onSelect={v => { setPersonaSearch(v); hc('buyerPersona', v); }}
                                        placeholder="Type to search…"
                                        dropUp
                                        maxLength={COLUMN_MAX['contacts.buyer_persona']}
                                    />
                                </FieldGroup>
                                {/* Do Not Contact toggle */}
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
                                <ReadRow label="Assigned Rep" value={ownerLineOf(formData, settings?.users, loads)} />
                                <ReadRow label="Buyer Persona" value={personaWords(formData.buyerPersona, settings?.buyerPersonas)} />
                                {formData.doNotContact && (
                                    <div style={{ gridColumn: '1 / -1', marginBottom: 10, background: `${T.danger}14`, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '6px 10px', fontSize: 12, fontWeight: 600, color: T.danger }}>
                                        🚫 Do Not Contact — flagged
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Open pipeline summary (view only) — a deal's amount is its arr; a deal has no
                            value, so the amount never showed (state §0.187) */}
                        {!isEditing && openOpps.length > 0 && (
                            <div style={{ marginTop: 6 }}>
                                <SectionHeading label="Open Pipeline" />
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                                    {openOpps.slice(0, 5).map(o => (
                                        <div key={o.id} style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '7px 10px', fontSize: 12 }}>
                                            <div style={{ fontWeight: 600, color: T.ink }}>{o.opportunityName || o.account}</div>
                                            <div style={{ color: T.inkMuted, marginTop: 2 }}>{o.stage} {o.arr ? `· $${Number(o.arr).toLocaleString()}` : ''}</div>
                                        </div>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* ════════ TAB: Additional Info ════════ */}
                {activeTab === 'additional' && (
                    <>
                        {isEditing ? (
                            <div>
                                <FieldGroup label="Assistant's Name" wide>
                                    <TextInput maxLength={COLUMN_MAX['contacts.assistant_name']} value={formData.assistantName} onChange={v => hc('assistantName', v)} />
                                </FieldGroup>
                                <FieldGroup label="Home Address" wide>
                                    <TextInput value={formData.homeAddress} onChange={v => hc('homeAddress', v)} />
                                </FieldGroup>
                                <FieldGroup label="Notes" wide>
                                    <textarea
                                        value={formData.notes || ''}
                                        onChange={e => hc('notes', e.target.value)}
                                        rows={5}
                                        style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', resize: 'vertical' }}
                                    />
                                </FieldGroup>
                            </div>
                        ) : (
                            <div>
                                <ReadRow label="Assistant" value={formData.assistantName} wide />
                                <ReadRow label="Home Address" value={formData.homeAddress} wide />
                                {formData.notes ? (
                                    <>
                                        <SectionHeading label="Notes" />
                                        <div style={{ fontSize: 13, color: T.ink, lineHeight: 1.6, whiteSpace: 'pre-wrap' }}>{formData.notes}</div>
                                    </>
                                ) : (
                                    <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic' }}>No additional info on file</div>
                                )}
                            </div>
                        )}

                        {/* Custom fields from settings */}
                        {(settings?.customFieldsByObject?.Contacts || []).filter(f => (f.visibility || '').includes('Detail')).length > 0 && (
                            <div style={{ marginTop: 14 }}>
                                <SectionHeading label="Custom Fields" />
                                <div style={grid2}>
                                    {(settings.customFieldsByObject.Contacts).filter(f => (f.visibility || '').includes('Detail')).map(f => {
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
                                                    <TextInput value={val} onChange={v => hc(key, v)} type={f.type === 'Number' ? 'number' : f.type === 'Email' ? 'email' : 'text'} />
                                                )}
                                            </FieldGroup>
                                        );
                                    })}
                                </div>
                            </div>
                        )}
                    </>
                )}

                {/* ════════ TAB: Activity (view only) ════════ */}
                {activeTab === 'documents' && !isNew && contact && (
                    <RecordDocuments onBusy={onDocsBusy} recordType="contact" recordId={contact.id} recordName={fullName} recordSub={contact?.title} />
                )}

                {activeTab === 'activity' && !isNew && (
                    <div>
                        {/* Open Opportunities */}
                        <SectionHeading label="Open Opportunities" />
                        {openOpps.length === 0 ? (
                            <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', marginBottom: 16 }}>No open opportunities</div>
                        ) : (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 16 }}>
                                {openOpps.map(o => (
                                    <div key={o.id} style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '8px 10px' }}>
                                        <div style={{ fontSize: 12, fontWeight: 600, color: T.ink }}>{o.opportunityName || o.account}</div>
                                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 2 }}>
                                            {o.stage}{o.arr ? ` · $${Number(o.arr).toLocaleString()}` : ''}
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}

                        {/* Activity History */}
                        <SectionHeading label={`Activity History (${contactActivities.length})`} />
                        {contactActivities.length === 0 ? (
                            <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', marginBottom: 16 }}>No activity history</div>
                        ) : (
                            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden', marginBottom: 16 }}>
                                {contactActivities.map((a, idx) => {
                                    const relOpp = a.opportunityId ? (opportunities || []).find(o => o.id === a.opportunityId) : null;
                                    return (
                                        <div key={idx} onClick={() => setViewingActivity(a)} title="Open" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', cursor: 'pointer', borderBottom: idx < contactActivities.length - 1 ? `1px solid ${T.border}` : 'none', background: idx % 2 === 0 ? '#fff' : T.surface }}>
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
                                onClick={() => openCommLog()}
                                style={{ flex: 1, padding: '8px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                + Log Activity
                            </button>
                            <button
                                onClick={() => { setEditingTask && setEditingTask({ contactId: contact?.id || '' }); setTaskRailId('new'); setTaskRailMode('new'); }}
                                style={{ flex: 1, padding: '8px', background: T.surface2, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                + Add Task
                            </button>
                        </div>
                    </div>
                )}
                </>)}
            </div>

            {/* ── Footer: Save/Discard (edit mode only) ─────────────────────── */}
            {isEditing && (
                <div style={{ flexShrink: 0, borderTop: `1px solid ${T.border}`, padding: '12px 16px', background: T.surface, display: 'flex', gap: 8, alignItems: 'center' }}>
                    {dirty && (
                        <span style={{ fontSize: 11, color: T.inkMuted, flex: 1 }}>Unsaved changes</span>
                    )}
                    <button onClick={handleDiscard} disabled={contactModalSaving || checkingDup}
                        style={{ padding: '8px 16px', background: T.surface2, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, marginLeft: 'auto' }}>
                        Discard
                    </button>
                    <button onClick={handleSave} disabled={contactModalSaving || checkingDup || held}
                        style={{ padding: '8px 20px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 700, cursor: (contactModalSaving || checkingDup) || held ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: held ? 0.5 : (contactModalSaving || checkingDup) ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {(contactModalSaving || checkingDup) && <span style={{ width: 12, height: 12, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} />}
                        {contactModalSaving ? 'Saving…' : checkingDup ? 'Checking…' : isNew ? 'Create Contact' : 'Save Changes'}
                    </button>
                </div>
            )}
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </>
    );
}
