import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useApp } from '../../AppContext';
import ActivityRowText from './ActivityRowText';
import AttachmentsStrip from '../documents/AttachmentsStrip';
import TimeDropdown from '../ui/TimeDropdown';
import { T } from '../../tokens.js';
import { matchSearch } from '../../utils/searchMatch.js';
import { canEditCrm } from '../../utils/roles.js';
import AccountPicker from './AccountPicker';
import { useListKeys } from '../../hooks/useListKeys';
import HiddenLink from './HiddenLink';
import { saveDroppingRefused } from '../../utils/linkIds.js';
import { requestOrg, stillOrg } from '../../utils/storage';
import { dealText, dealSubline, isMergeArchived, keptRecord, HIDDEN_ACCOUNT, HIDDEN_DEAL } from '../../utils/pickLink.js';
import { logContactIds, contactsNamed } from '../../utils/accountRecords.js';
import { contactLogs } from '../../utils/historyFeed.js';
import { outOfList } from '../../utils/railLinks.js';
import { NO_TASK_SEED, taskSeed, taskLinks, contactChip, chipLabel, contactName } from '../../utils/taskLinks.js';
import { taskSaveOf, untouchedTaskFields, reminderRefusal, TASK_GONE_SAVE_WORDS, TASK_GONE_WORDS } from '../../utils/taskForm.js';   // send only what changed (§0.397)
import { leaveOut } from '../../utils/leaveOut.js';
import { todayLocal, latestFirst } from '../../utils/dateLocal.js';
// Assigned To by id (state §0.366; Q17 A): every member who may own a task, the held one drawn as itself; a save sends the
// member's id and the owner the rail opened on, never a name.
import { taskOwnerOptionsOf, heldOwnerOption, openedOwnerOf, ownerSaveOf, adoptedOwnerOf, ownerBlankOf, seedOwnerOf } from '../../utils/ownerPicks.js';
import { sliceSeedNoteOf } from '../../utils/viewingSlice.js';
import { unreadWords } from '../../utils/listLoads.js';
import { ownerShownOf, ownerWords, rosterById } from '../../utils/recordOwner.js';
import { pressNoticeOf, notesEdited } from '../../utils/pressNotice.js';
import OwnerSelect from '../ui/OwnerSelect.jsx';
import HeldSelect from '../ui/HeldSelect.jsx';
import { COLUMN_MAX } from '../../utils/columnFit.js';

// ── Design tokens ─────────────────────────────────────────────────────────────

// ── Helpers ───────────────────────────────────────────────────────────────────

// A refusal's words to end a sentence with: the server's own, or the connection when nothing answered — the
// full stop the sentence's (state §0.199). Nothing answered — the house words (§0.249, docs/design/refusal-sweep Q4), never
// "check your connection and try again".
const said = (words) => { const s = String(words || 'The server could not be reached.'); return s.endsWith('.') ? s.slice(0, -1) : s; };
// The completion's words: refused, not completed; an answer that proved nothing, maybe — the task left ticked (state §0.261).
const doneWords = (unknown, words) => (unknown
    ? `The task may have been completed — reload the page to see whether it was: ${said(words)}.`
    : `The task was not completed: ${said(words)}.`);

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

function ReadRow({ label, value, wide }) {
    if (!value && value !== 0) return null;
    return (
        <div style={{ gridColumn: wide ? '1 / -1' : undefined, marginBottom: 10 }}>
            <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>{label}</div>
            <div style={{ fontSize: 13, color: T.ink, lineHeight: 1.45 }}>{value}</div>
        </div>
    );
}

function TextInput({ value, onChange, placeholder, type = 'text', onFocus, onBlur, inputRef, keys, maxLength }) {
    return (
        <input
            ref={inputRef}
            type={type}
            value={value || ''}
            maxLength={maxLength}
            onChange={e => onChange(e.target.value)}
            onFocus={onFocus}
            onBlur={onBlur}
            placeholder={placeholder}
            onKeyDown={keys?.onKey}
            role={keys ? 'combobox' : undefined} autoComplete={keys ? 'off' : undefined} aria-autocomplete={keys ? 'list' : undefined} aria-expanded={keys ? !!keys.listId : undefined} aria-controls={keys?.listId} aria-activedescendant={keys?.activeId}
            style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', outline: 'none' }}
        />
    );
}

// A type-ahead over names (Assigned To) or over records (Opportunity's deals): textOf(row) is
// what a row is called and what the search reads, lineOf(row) its grey line, and a pick hands
// back the row itself, so the record picked is the record saved (state §0.198, D9).
function Typeahead({ value, onChange, suggestions, onSelect, placeholder, dropUp, textOf = (s) => s, lineOf = null }) {
    const [open, setOpen] = useState(false);
    const { shown, more } = open ? matchSearch(suggestions, value, { text: textOf }) : { shown: [], more: 0 };   // ranked while the list is open, the cut announced (state §0.194)
    const keys = useListKeys({ open: open && shown.length > 0, query: value || '', onOpen: () => setOpen(true), onClose: () => setOpen(false), host: 'taskRail' });
    return (
        <div style={{ position: 'relative' }}>
            <TextInput
                value={value}
                onChange={v => { onChange(v); setOpen(true); }}
                placeholder={placeholder}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 200)}
                keys={keys}
            />
            {open && shown.length > 0 && (
                <div style={{
                    position: 'absolute', [dropUp ? 'bottom' : 'top']: '100%', left: 0, right: 0,
                    background: '#fff', border: `1px solid ${T.border}`, borderRadius: T.r,
                    marginTop: dropUp ? 0 : 2, marginBottom: dropUp ? 2 : 0,
                    maxHeight: 180, overflowY: 'auto', zIndex: 300,
                    boxShadow: '0 4px 12px rgba(0,0,0,0.1)',
                }} {...keys.list}>
                    {shown.map((s, i) => (
                        <div key={s?.id || i}
                            onMouseDown={e => e.preventDefault()}
                            onClick={() => { onSelect(s); setOpen(false); }}
                            style={{ padding: '7px 10px', fontSize: 13, cursor: 'pointer', borderBottom: `1px solid ${T.border}` }}
                            onMouseEnter={e => e.currentTarget.style.background = T.bg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                            {...keys.row(s?.id || i)}
                        >{textOf(s)}{lineOf && lineOf(s) ? <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1 }}>{lineOf(s)}</div> : null}</div>
                    ))}
                    {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: 'inherit', padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{more} more — keep typing</div>}
                </div>
            )}
        </div>
    );
}

const STATUS_COLORS = {
    // `background`, the CSS property the pill spreads (`bg` drew none; §0.366's rider).
    // Light words: the pill stands on the header's ink, where these were dark on dark (state §0.410; Jeff, 22 Dec).
    'Open':       { background: 'rgba(200,185,154,0.18)', color: '#f0ece4' },
    'In-Process': { background: 'rgba(184,115,51,0.35)',  color: '#f6dcc0' },
    'Completed':  { background: 'rgba(77,107,61,0.45)',   color: '#dcebd2' },
};

const PRIORITY_COLORS = {
    'High':   { color: T.danger, icon: '🔴' },
    'Medium': { color: T.warn,   icon: '🟡' },
    'Low':    { color: T.ok,     icon: '🟢' },
};

const EMPTY_TASK = {
    title: '', description: '', type: '',
    dueDate: '', dueTime: '', reminderDate: '', reminderTime: '',
    priority: 'Medium', status: 'Open',
    assignedTo: '', opportunityId: '', contactId: '', accountId: '',
};

// ── Main component ────────────────────────────────────────────────────────────

export default function TaskRail() {
    const {
        tasks, opportunities, accounts, contacts, activities, settings, currentUser,
        taskRailId, setTaskRailId,
        taskRailMode, setTaskRailMode,
        railStack, setRailStack,
        contactRailId, setContactRailId, contactRailMode, setContactRailMode,
        accountRailId, setAccountRailId, accountRailMode, setAccountRailMode,
        editingTask, setEditingTask,
        handleSaveTask,
        handleDeleteTask,
        handleCompleteTask,
        handleSaveActivity,
        setShowActivityModal, setEditingActivity, setActivityInitialContext, setViewingActivity,
        setFollowUpPrompt, setPressNotices,
        taskModalError, setTaskModalError,
        taskModalSaving,
        userRole,
        escapeBlocked,
        myIdHere, loads,
    } = useApp();

    const isNew     = taskRailId === 'new';
    const task      = isNew ? (editingTask || null) : (tasks || []).find(t => t.id === taskRailId) || null;
    const isOpen    = !!taskRailId;
    const gone      = isOpen && !isNew && !task;   // a task the member's list does not hold (§0.397): said, never sent as a new one
    const isEditing = taskRailMode === 'edit' || taskRailMode === 'new';

    // ── Form state ────────────────────────────────────────────────────────────
    const [formData,      setFormData]      = useState(EMPTY_TASK);
    const [oppSearch,     setOppSearch]     = useState('');
    const [contactSearch, setContactSearch] = useState('');
    const [showContactSugg, setShowContactSugg] = useState(false);
    const [selectedContacts, setSelectedContacts] = useState([]);
    const contactInputRef = useRef(null);
    const contactKeys = useListKeys({ open: isOpen && showContactSugg, query: contactSearch, onOpen: () => setShowContactSugg(true), onClose: () => setShowContactSugg(false), host: 'taskRail' });
    const [accountSearch, setAccountSearch] = useState('');
    // The id each link field holds — the row picked, or the link it opened with — and the
    // links it opened with, taken once when the rail opens (state §0.198).
    const [accountHeldId, setAccountHeldId] = useState('');
    const [oppHeldId,     setOppHeldId]     = useState('');
    const seedRef = useRef(NO_TASK_SEED);
    // The member picked, by app id (state §0.366): '' none; the held value a name no member holds. `openedOwner`: the owner
    // the rail opened on, sent as `fromOwnerId` with a pick — a stale refusal adopts who has it now (Q1).
    const [ownerPick, setOwnerPick] = useState('');
    const openedOwner = useRef(null);
    // The task as the rail opened on it (§0.397): each field still holding it is left out of an edit. `wentOut`: the fields sent on
    // an answer that proved nothing — they go again on the next Save.
    const openedForm = useRef(null);
    const wentOut = useRef(new Set());
    // Why a new task's seed member is not who it opens on (§0.368 — a slice's rep the rail does not offer), until a pick.
    const [ownerNote, setOwnerNote] = useState(null);
    const [dirty,         setDirty]         = useState(false);
    const [saveError,     setSaveError]     = useState(null);
    // A refused Save says why in the banner at the top of the body, out of sight once the rail
    // is scrolled down to Account, the last field: each refusal, and the server's, scrolls it
    // into view — the same words twice too (refusals counts them; state §0.198).
    const errorRef = useRef(null);
    const [refusals, setRefusals] = useState(0);
    const refuse = (why) => { setSaveError(why); setRefusals(n => n + 1); };
    const [newTaskId,     setNewTaskId]     = useState(null);
    const [completionPrompt, setCompletionPrompt] = useState(false); // show notes prompt on complete
    const [completionNotes,  setCompletionNotes]  = useState('');
    // The completion notes' activity id (state §0.261, the unknown-save rule's Part 6): given at a press, kept while the
    // prompt holds the same notes — a second press after an answer that proved nothing is the same activity — and let go
    // with the notes (saved, cancelled, another prompt or rail).
    const notesIdRef = useRef(null);
    const [completionError,  setCompletionError]  = useState('');   // the completion or its notes' activity refused: the prompt stays
    const [completionType,   setCompletionType]   = useState('');
    const [completing,       setCompleting]       = useState(false);   // a press is out: the prompt's buttons wait
    const completingRef = useRef(false);   // the same, read at the press — before React has drawn the wait
    const pressGen = useRef(0);   // the rail's opens: a press touches only the one it began on (§0.199's third re-check)
    // Notes this rail's prompt holds refused, with their words and links as last sent (§0.366's rider): its close hands them on.
    const leftNotes = useRef(null);

    // Seed form when rail opens
    useEffect(() => {
        if (!isOpen) return;
        // A new task's seed is split (§0.368, F-1; ownerPicks.js seedOwnerOf): its member is read once, for the picker, and
        // the form holds none of the seed's owner keys — a create sends the picker's owner alone.
        const seeded = isNew ? seedOwnerOf(editingTask, 'task') : null;
        const src = isNew ? { ...EMPTY_TASK, ...seeded.form } : { ...EMPTY_TASK, ...(task || {}) };
        setFormData(src);
        openedForm.current = src;
        wentOut.current = new Set();
        // The links the rail opens with, taken once (state §0.198): a saved task's stored ids,
        // or a new task's prefilled ones — an account's own rail (D10), a contact's (D19), a
        // deal. A field left as it opened keeps its link exactly, even one the user can't open
        // (D16: the field says so). The contacts: task.contacts[], else a task's one legacy
        // contactId as its Primary chip. utils/taskLinks.js taskSeed.
        const opened = taskSeed(src, { editing: !isNew, accounts, opportunities, contacts });
        seedRef.current = opened.seed;
        setOppSearch(opened.deal.text);
        setOppHeldId(opened.deal.id);
        setContactSearch('');
        setShowContactSugg(false);
        setSelectedContacts(opened.chips);
        setAccountSearch(opened.account.text);
        setAccountHeldId(opened.account.id);
        // A new task opens on its seed's member when they may own it, else the viewer — what a create naming no one is
        // (the server's); an edit on its owner (§0.366).
        const opts = taskOwnerOptionsOf(settings?.users);
        const startNew = [seeded?.ownerId, myIdHere].find((id) => id && opts.some((o) => o.value === id)) || '';
        setOwnerPick(isNew ? startNew : openedOwnerOf(src, 'task'));
        // A seed member it cannot offer is said, once the team was read (F-2): the task is the viewer's unless they pick.
        setOwnerNote(isNew && !unreadWords(loads, ['users']) ? sliceSeedNoteOf('task', { ownerId: seeded?.ownerId }, opts, { users: settings?.users }) : null);
        openedOwner.current = isNew ? null : openedOwnerOf(src, 'task');
        setDirty(false);
        setSaveError(null);
        setTaskModalError?.(null);
        // A completion prompt left by the last task (a refused notes save, then Escape) never opens on this one.
        setCompletionPrompt(false);
        setCompletionNotes('');
        notesIdRef.current = null;
        setCompletionError('');
        // Pre-generate the id for a brand-new task so documents can be linked to it in
        // the create form before save (handleSaveTask honors this id). Regenerated per open.
        setNewTaskId(isNew ? ('id_' + crypto.randomUUID()) : null);
    }, [taskRailId, taskRailMode]); // eslint-disable-line react-hooks/exhaustive-deps

    // Each open of the rail — another task, a new one, its close — is another rail (state §0.199's third
    // re-check): a press begun on the last one ends without touching it (confirmComplete's `here`), and the wait
    // it took is let go here, for the rail now shown. So is the rail's unmount (the fourth re-check): an org switch
    // remounts it, and so does a crash's recovery — a press begun on this one never reads the new one as its own.
    useEffect(() => {
        pressGen.current += 1;
        completingRef.current = false;
        setCompleting(false);
        return () => {
            pressGen.current += 1;
            // Notes refused on this rail's prompt, left there as the rail closes or moves on (state §0.366's rider; OPEN_ITEMS
            // 4.2): they go to a notice of the press's shape — the words, and the notes with a way to log them — never lost
            // with the prompt. In the org they were refused in alone.
            const left = leftNotes.current;
            leftNotes.current = null;
            if (left && stillOrg(left.org)) setPressNotices?.((list) => [...list, pressNoticeOf(left.title, left.words, left.refused)]);
        };
    }, [taskRailId, taskRailMode]);   // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (refusals || taskModalError) errorRef.current?.scrollIntoView?.({ block: 'nearest' });
    }, [refusals, taskModalError]);

    // ── Derived lists ─────────────────────────────────────────────────────────
    const taskTypes  = settings?.taskTypes || ['Call', 'Meeting', 'Email', 'Demo', 'Follow-up'];
    // The members a task may be given (state §0.366; Q17 A): every active joined member, namesakes told apart — the server
    // refuses any other named anew. The owner the task holds that they leave out is drawn as itself, disabled (§0.320); an
    // untouched save keeps it.
    const ownerOpts = taskOwnerOptionsOf(settings?.users);
    // While the team was not read (§0.368, F-10): the picker held, the load's words beside it and as the held owner.
    const teamUnread = unreadWords(loads, ['users']);
    const heldOwner = !isNew && task ? heldOwnerOption(task, 'task', ownerOpts, settings?.users, { unread: teamUnread }) : null;
    // Who has it, drawn by id: the member's name now (ownerWords).
    const ownerShown = task ? ownerShownOf(task, rosterById(settings?.users), 'task') : null;
    const dealOptions = (opportunities || []).filter(o => !!dealText(o));   // each deal its own row, told apart by "<account> · <stage>" (D9)

    // Activities related to this task: on its deal, or with anyone it names — each of its contacts, wherever the activity
    // lists them, one merged into them too (state §0.390; it read the first contact of each alone).
    const withThem = task ? logContactIds(task).map((id) => contactLogs(id, { contacts })) : [];
    const taskActivities = (activities || []).filter(a => {
        if (!task) return false;
        if (a.opportunityId && task.opportunityId && a.opportunityId === task.opportunityId) return true;
        if (withThem.some((of) => of(a))) return true;
        return false;
    }).sort((a, b) => latestFirst(a.date, b.date));

    // Related records
    const relOpp     = task?.opportunityId ? (opportunities || []).find(o => o.id === task.opportunityId) : null;
    // Everyone it names, each once by name now (§0.397: the view named the first alone); one merged into another since reads
    // as the record kept (§0.390).
    const relContacts = task ? contactsNamed(task, contacts) : '';
    const relAccount = task?.accountId     ? keptRecord(task.accountId, accounts)                        : null;
    // A link the caller's list does not hold — another rep's record, or one since deleted: the
    // view says so (state §0.198, D16: "Say so, allow removing"); Edit offers its ×.
    const dealHidden    = outOfList(task?.opportunityId, opportunities);
    const accountHidden = outOfList(task?.accountId, accounts);

    // ── Handlers ──────────────────────────────────────────────────────────────
    const hc = useCallback((field, value) => {
        setFormData(prev => ({ ...prev, [field]: value }));
        setDirty(true);
    }, []);

    const handleSave = async () => {
        setSaveError(null);
        setTaskModalError?.(null); // the last save's server error never hides this Save's own refusal (§0.198)
        if (gone) { refuse(TASK_GONE_SAVE_WORDS); return; }
        if (!formData.title?.trim()) { refuse('Task title is required.'); return; }
        const noReminder = reminderRefusal(openedForm.current, formData);
        if (noReminder) { refuse(noReminder); return; }

        // A pick is saved as the record picked (state §0.198). Each link field saves what it
        // shows: the link it opened with when nobody touched it — exactly, even one the user
        // can't open; the record it holds while its text still reads as it; nothing when it is
        // empty; a name typed in full only when one record has it — two refuse, none refuse
        // (the Account offers no Create, D6). The contact follows the chips: every one removed
        // is no contact. utils/taskLinks.js taskLinks, over resolveLink. An edit's Save leaves out
        // each link nobody touched — Account, Opportunity, the chips — so the task's links stand as
        // stored: a chip with no name was stored for a contact the list does not hold, and a
        // merge's moved links went back (the pre-ship round; utils/leaveOut.js).
        const links = taskLinks({
            account: { text: accountSearch, id: accountHeldId },
            deal:    { text: oppSearch,     id: oppHeldId },
            seed: seedRef.current, contactText: contactSearch, chips: selectedContacts,
            accounts, opportunities, contacts,
        });
        if (links.error) { refuse(links.error); return; }

        const again = (k) => wentOut.current.has(k);
        const own = ownerSaveOf({ picked: ownerPick, opened: openedOwner.current, create: isNew, entity: 'task', again: again('ownerId') });
        // The Status select moves the completed flag and the day it was done with it (taskStatus.js, state §0.339):
        // it wrote the Status alone — no task.completed rule ran, and the account read the due day as the touch.
        const body = taskSaveOf(isNew ? null : openedForm.current, formData, todayLocal());
        // Only what changed (§0.397): a field holding what the rail opened with is left out, unless it went out on an answer
        // that proved nothing — then it goes again.
        const left = isNew ? [] : [
            ...own.leave,
            ...(links.untouched.account && !again('accountId') ? ['accountId'] : []),
            ...(links.untouched.deal && !again('opportunityId') ? ['opportunityId'] : []),
            ...(links.untouched.contacts && !again('contacts') ? ['contacts', 'contactId'] : []),
            ...untouchedTaskFields(openedForm.current, body).filter((k) => !again(k)),
        ];
        const saveData = leaveOut({
            ...body,
            id:            isNew ? newTaskId : formData.id,
            ...own.set,   // the owner by id (§0.366): a pick and the owner it opened on; a create's name blank (A3)
            opportunityId: links.opportunityId,
            contacts:      links.contacts,
            contactId:     links.contactId,
            accountId:     links.accountId,
        }, left);

        const editingTaskForSave = isNew ? null : task;

        const answered = await handleSaveTask(saveData, {
            editingTask: editingTaskForSave,
            setShowTaskModal: (open) => {
                if (!open) {
                    if (isNew) {
                        // Land on the just-created task (view mode) so its documents and
                        // record stay available right after creating it.
                        setTaskRailId(newTaskId);
                        setTaskRailMode('view');
                        setEditingTask(null);
                    } else {
                        setTaskRailMode('view');
                        setDirty(false);
                    }
                }
            },
            opportunities,
        });
        // Changed by someone else after the rail opened (Q1 "Keep edits, name owner"): the rail stays in edit with every edit
        // and the pick, the words kept, and the owner it opened on is now theirs — a second Save gives it to the pick.
        if (answered && answered.current) openedOwner.current = adoptedOwnerOf(answered.current);
        // An answer that proved nothing (§0.397): what was sent goes again on the next Save.
        if (answered && answered.unproven) Object.keys(saveData).filter((k) => !left.includes(k)).forEach((k) => wentOut.current.add(k));
    };

    // Nothing while the save is out (state §0.252; guide §18b80 rule 4): a Discard then closed a new record's rail, or
    // put an edit back to view, under a save that then landed.
    const handleDiscard = () => {
        if (taskModalSaving) return;
        if (isNew) {
            closeRail();
        } else {
            const src = { ...EMPTY_TASK, ...(task || {}) };
            setFormData(src);
            setOwnerPick(openedOwnerOf(src, 'task'));
            openedOwner.current = openedOwnerOf(src, 'task');
            setTaskRailMode('view');
            setDirty(false);
            setSaveError(null);
        }
    };

    // The ×, as a member asks for it: nothing while the save is out (state §0.252); a save that lands closes through closeRail.
    const leaveRail = () => { if (!taskModalSaving) closeRail(); };
    const closeRail = () => {
        setTaskRailId(null);
        setTaskRailMode('view');
        setEditingTask(null);
        // If we were stacked, pop back
        if (railStack.length > 0) {
            const prev = railStack[railStack.length - 1];
            setRailStack(s => s.slice(0, -1));
            if (prev.type === 'contact') { setContactRailId(prev.id); setContactRailMode(prev.mode); }
            if (prev.type === 'account') { setAccountRailId(prev.id); setAccountRailMode(prev.mode); }
        }
    };

    const handleComplete = () => {
        if (!task) return;
        // Show inline notes prompt — notes optional
        setCompletionType(task.type || (settings?.taskTypes?.[0]) || 'Call');
        setCompletionNotes('');
        notesIdRef.current = null;
        setCompletionError('');
        setCompletionPrompt(true);
    };

    const confirmComplete = async (mine) => {
        if (!task) return;
        // The org the press began in: an org switch mid-way stops it — nothing more is sent, and the notes are
        // never saved in the org switched to (state §0.175; §0.199's fix review).
        const askedOrg = requestOrg();
        // The rail's open the press began on (`mine`, handleConfirmComplete's). The rail may move on while a press
        // is out — Escape, the backdrop, its T key, a follow-up's "+ Add Task", an org switch and back: the press
        // never touches the task rail then. It ends on its own writes and says only what did not land; a landed
        // one says nothing and offers no follow-up (state §0.199's third and fourth re-checks).
        const here = () => pressGen.current === mine;
        // Said on the prompt the press began on — or, the rail moved on, in a notice of the press's own, kept until
        // its ✕ or an org switch, with the notes refused and a way to log them: the app's one toast slot is shared,
        // and a later toast replaced the words, a delete's Undo with them (state §0.199's fifth re-check).
        const say = (words, refused) => {
            if (!here()) { setPressNotices?.((list) => [...list, pressNoticeOf(task.title || 'A task', words, refused)]); return; }
            setCompletionError(words);
            // Kept for the notice the rail's close hands them to, while they stand in the prompt (§0.366's rider).
            leftNotes.current = refused ? { title: task.title || 'A task', words, refused, org: askedOrg } : null;
        };
        if (here()) leftNotes.current = null;   // a press sends the prompt's notes again: none left until it says so
        // 1. Mark task complete — MUST await: this persists to the DB, and
        // closeRail() below unmounts the rail and triggers a task reload. Not
        // awaiting races the PUT against the reload, so the completion is lost.
        // Completed, not toggled — and once, by what the bar above reads (`completed`, not the Status: a task set
        // to Completed in its edit form is completed here): a task already completed — its notes refused below,
        // then a second press — saves the notes alone. A completion that does not land is said, and the notes
        // are saved all the same: they record the call, whatever the task's state (Jeff, 13 Oct: "Save them
        // anyway"; state §0.199's second re-check). Saved, they leave the prompt: a second press completes the
        // task alone.
        setCompletionError('');
        let notDone = null;        // the completion's refusal: its words, '' when nothing answered; null when it landed
        let doneUnknown = false;   // its answer proved nothing: it may have landed (state §0.261), the task left ticked
        let notesSaved = false;
        if (handleCompleteTask && !task.completed) {
            const done = await handleCompleteTask(task.id, 'Completed');
            if (!done?.ok) { notDone = done?.error || ''; doneUnknown = !!done?.unknown; }
        }
        if (!stillOrg(askedOrg)) return;
        // 2. Auto-create activity record if notes provided
        if (completionNotes.trim()) {
            const today = new Date();
            const dateStr = [today.getFullYear(), String(today.getMonth()+1).padStart(2,'0'), String(today.getDate()).padStart(2,'0')].join('-');
            const activityData = {
                id:            notesIdRef.current || (notesIdRef.current = 'id_' + crypto.randomUUID()),   // one per notes (§0.261)
                type:          completionType || task.type || 'Call',
                date:          dateStr,
                notes:         completionNotes.trim(),
                opportunityId: task.opportunityId || '',
                contactIds:    logContactIds(task),        // everyone it names, the Primary one first (state §0.397): the notes named that one alone
                contactId:     task.contactId     || '',
                accountId:     task.accountId     || '',   // by id: activities keep no company name (activities.mjs sanitize), so the name sent here was dropped and the activity logged no account
            };
            if (handleSaveActivity) {
                // The task's links are copied onto the activity: one the server refuses — its record deleted
                // since (a create asks every link it names, state §0.199) — is left off and the notes are saved
                // without it. Anything else keeps the prompt, its notes and the error — or, the rail moved on,
                // is said in the press's notice with the notes.
                const { answer, sent } = await saveDroppingRefused((body) => (stillOrg(askedOrg) ? handleSaveActivity(body, {
                    editingActivity: null,
                    currentUser,
                    opportunities,
                    setShowActivityModal: () => {},
                    // A follow-up is offered for a task completed, on the rail it was completed on: one not
                    // completed has no next step yet, and its prompt stays up for another press.
                    setFollowUpPrompt: (prompt) => { if (notDone === null && here()) setFollowUpPrompt(prompt); },
                    // The Activity rail's wait and banner are that rail's own — quiet (state §0.199's fifth re-check).
                    quiet: true,
                }) : undefined), activityData, ['opportunityId', 'contactIds', 'contactId', 'accountId']);
                if (!stillOrg(askedOrg)) return;
                if (!answer?.ok) {
                    // On the rail it began on, the prompt keeps the notes for another press; on one moved on since,
                    // the press's notice carries them, with their links as last sent, to log from it (Jeff, 13 Oct:
                    // "Show them in the toast"). Notes whose answer proved nothing may be in (state §0.261): said so,
                    // and the notice offers no second log of them — the prompt's own press sends the same activity.
                    const notesWords = answer?.unknown
                        ? `Its notes may have been saved — reload the page to see whether they were: ${said(answer?.why || answer?.error)}.`
                        : `Its notes were not saved: ${said(answer?.error)}.`;
                    say(notDone !== null
                        ? `${doneWords(doneUnknown, notDone)} ${notesWords}`
                        : `The task is completed — ${notesWords.charAt(0).toLowerCase()}${notesWords.slice(1)}`,
                        answer?.unknown ? null : { type: sent.type, notes: sent.notes, opportunityId: sent.opportunityId || '', contactIds: sent.contactIds || [], contactId: sent.contactId || '', accountId: sent.accountId || '' });
                    return;
                }
                notesSaved = true;
            }
        }
        if (notDone !== null) {
            // Not completed: said, and the prompt stays for another press — without the notes, once saved.
            if (notesSaved && here()) { setCompletionNotes(''); notesIdRef.current = null; }
            say(notesSaved
                ? (doneUnknown ? `Its notes were saved. ${doneWords(true, notDone)}` : `Its notes were saved, but the task was not completed: ${said(notDone)}.`)
                : doneWords(doneUnknown, notDone));
            return;
        }
        // The rail moved on: the task is completed and its notes saved — nothing to close, nothing to say.
        if (!here()) return;
        setCompletionPrompt(false);
        setCompletionNotes('');
        notesIdRef.current = null;
        closeRail();
    };
    // One press at a time (state §0.199's second re-check): a press marks the task completed before its write is
    // answered, so a second press while it was out read the task as completed, skipped the completion and sent
    // the notes — and a completion then refused was never said. The prompt waits — its buttons, its type and its
    // notes (what a press clears is then what it sent) — as the Tasks tab's and Home's Complete and the Closed
    // Lost dialog (§0.193) wait; the rail still closes on Escape and the backdrop (Jeff, 13 Oct: "Let it close"),
    // and the press then says only what did not land, in a notice of its own (a landed one says nothing). A press
    // lets go of the wait it took, unless another open of the rail let go of it first (the effect above).
    const handleConfirmComplete = async () => {
        if (completingRef.current) return;
        completingRef.current = true;
        setCompleting(true);
        const mine = pressGen.current;
        try { await confirmComplete(mine); } finally { if (pressGen.current === mine) { completingRef.current = false; setCompleting(false); } }
    };

    // ESC to close — the rail's Escape while no layer above it is open (state §0.189): the
    // one order (escapeBlocked), not a list of its own — the activity viewer and the app's
    // confirm and prompt were on it (§0.93, §0.178; the task's Delete asks over this rail),
    // the coaching note was not. It marks the Escape it takes, so nothing under the rail acts
    // on it too. Editing, the rail keeps its draft, as its backdrop does — App's own list
    // named this rail too, and once its handler had re-bound with the rail open (another of
    // App's layers opened or closed), its Escape closed the rail editing or not: a task being
    // written was lost (seen in §0.189's pane check).
    // An Escape a layer above took — marked, as a document's is (§0.180) — is left alone.
    const escapeHeld = escapeBlocked('taskRail');
    useEffect(() => {
        if (!isOpen) return;
        const onKey = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented || escapeHeld) return;
            e.preventDefault();
            if (!isEditing) closeRail();
        };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, [isOpen, isEditing, escapeHeld]); // eslint-disable-line react-hooks/exhaustive-deps

    if (!isOpen) return null;

    const status   = task?.status || (task?.completed ? 'Completed' : 'Open') || 'Open';
    const sc       = STATUS_COLORS[status] || STATUS_COLORS['Open'];
    const priority = task?.priority || 'Medium';
    const pc       = PRIORITY_COLORS[priority] || PRIORITY_COLORS['Medium'];

    const grid2 = { display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0 12px' };

    // ── RENDER ────────────────────────────────────────────────────────────────
    return (
        <>
        {/* Click-catcher — slightly offset right so stacked rails are visible */}
        <div
            onClick={!isEditing ? closeRail : undefined}
            style={{ position: 'fixed', inset: 0, zIndex: 11002, background: 'rgba(42,38,34,0.2)' }}
        />

        {/* Task rail — offset left of contact/account rail so both are visible */}
        <div style={{
            position: 'fixed', top: 0, right: 0, bottom: 0, width: 440,
            background: T.surface, borderLeft: `1px solid ${T.border}`,
            display: 'flex', flexDirection: 'column',
            zIndex: 11003, boxShadow: '-8px 0 32px rgba(42,38,34,0.14)',
            fontFamily: T.sans,
        }}>

            {/* ── Header ────────────────────────────────────────────────────── */}
            <div style={{ background: T.ink, padding: '14px 18px', display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 15, fontWeight: 700, color: '#f5f1eb', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {isNew ? 'New Task' : (task?.title || '—')}
                    </div>
                    {!isNew && !isEditing && !gone && (
                        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
                            <span style={{ ...sc, padding: '2px 7px', borderRadius: 999, fontSize: 10, fontWeight: 700 }}>{status}</span>
                            {task?.type && <span style={{ background: 'rgba(58,90,122,0.2)', color: '#c8d8e8', padding: '2px 7px', borderRadius: 999, fontSize: 10, fontWeight: 700 }}>{task.type}</span>}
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

            {/* ── Quick-action bar (view mode) ──────────────────────────────── */}
            {/* A role that may not edit (ReadOnly, Dispatcher) is offered neither (state §0.191; §0.366's rider). */}
            {!isEditing && task && !task.completed && canEditCrm(userRole) && (
                <div style={{ display: 'flex', gap: 8, padding: '10px 16px', background: T.surface2, borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                    <button onClick={handleComplete}
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, color: T.ok, cursor: 'pointer', fontFamily: T.sans }}>
                        ✓ Complete
                    </button>
                    <button onClick={() => setTaskRailMode('edit')}
                        style={{ flex: 1, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5, padding: '7px 6px', background: T.ink, border: 'none', borderRadius: T.r, fontSize: 12, fontWeight: 600, color: '#f5f1eb', cursor: 'pointer', fontFamily: T.sans }}>
                        Edit
                    </button>
                </div>
            )}

            {/* ── Completion notes prompt (inline overlay) ─────────────────── */}
            {completionPrompt && (
                <div style={{ position: 'absolute', inset: 0, zIndex: 10, background: 'rgba(42,38,34,0.55)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
                    <div style={{ background: T.surface, borderRadius: T.r + 2, padding: 20, width: '100%', maxWidth: 400, boxShadow: '0 8px 32px rgba(0,0,0,0.2)' }}>
                        <div style={{ fontSize: 14, fontWeight: 700, color: T.ink, marginBottom: 4 }}>Complete task</div>
                        <div style={{ fontSize: 12, color: T.inkMuted, marginBottom: 14 }}>Add completion notes? (optional)</div>

                        <div style={{ marginBottom: 10 }}>
                            <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>Activity Type</label>
                            <select value={completionType} onChange={e => setCompletionType(e.target.value)} disabled={completing}
                                style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans }}>
                                {/* The task's own type, when the org's list lacks it (a 'Follow-up' an automation made): drawn as
                                    itself, disabled (state §0.321, §0.320) — it showed the first type while the notes logged this one. */}
                                {completionType && !taskTypes.includes(completionType) && (
                                    <option value={completionType} disabled>{completionType} (not in your task types)</option>
                                )}
                                {taskTypes.map(tt => <option key={tt} value={tt}>{tt}</option>)}
                            </select>
                        </div>

                        <div style={{ marginBottom: 14 }}>
                            <label style={{ display: 'block', fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 4 }}>Notes <span style={{ fontWeight: 400, textTransform: 'none', color: T.inkMuted }}>(optional)</span></label>
                            <textarea value={completionNotes} onChange={e => { setCompletionNotes(e.target.value); leftNotes.current = notesEdited(leftNotes.current, e.target.value); }} readOnly={completing}
                                rows={4} placeholder="What was discussed? Any next steps?"
                                autoFocus
                                style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', resize: 'vertical' }}
                            />
                        </div>

                        {completionError && (
                            <div style={{ background: `${T.danger}14`, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: T.danger }}>
                                {completionError}
                            </div>
                        )}

                        <div style={{ display: 'flex', gap: 8 }}>
                            <button onClick={() => { setCompletionPrompt(false); setCompletionNotes(''); notesIdRef.current = null; setCompletionError(''); leftNotes.current = null; }} disabled={completing}
                                style={{ padding: '8px 14px', background: T.surface2, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontWeight: 600, cursor: completing ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: completing ? 0.7 : 1 }}>
                                {completionError && completionNotes.trim() ? 'Discard notes' : 'Cancel'}
                            </button>
                            <button onClick={handleConfirmComplete} disabled={completing}
                                style={{ flex: 1, padding: '8px 14px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 700, cursor: completing ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: completing ? 0.7 : 1 }}>
                                {completing ? 'Saving…' : completionError && task?.completed ? 'Save notes' : '✓ Mark Complete'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* ── Scrollable body ────────────────────────────────────────────── */}
            <div style={{ flex: 1, overflowY: 'auto', minHeight: 0, padding: '14px 18px' }}>

                {/* Error */}
                {(taskModalError || saveError) && (
                    <div ref={errorRef} style={{ background: `${T.danger}14`, border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: T.danger, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span>{taskModalError || saveError}</span>
                        <button onClick={() => { setTaskModalError?.(null); setSaveError(null); }} style={{ background: 'none', border: 'none', color: T.danger, cursor: 'pointer', fontSize: 14, padding: 0 }}>×</button>
                    </div>
                )}

                {gone && (
                    <div style={{ background: T.surface2, border: `1px solid ${T.border}`, borderRadius: T.r, padding: '10px 12px', marginBottom: 12, fontSize: 12, color: T.inkMid }}>
                        {isEditing ? TASK_GONE_SAVE_WORDS : TASK_GONE_WORDS}
                    </div>
                )}
                {isEditing ? (
                    // ── EDIT / NEW mode ───────────────────────────────────────
                    <div>
                        <SectionHeading label="Task Details" />
                        <div style={grid2}>
                            <FieldGroup label="Title *" wide>
                                <TextInput maxLength={COLUMN_MAX['tasks.title']} value={formData.title} onChange={v => hc('title', v)} placeholder="e.g. Follow up with client" />
                            </FieldGroup>
                            <FieldGroup label="Type">
                                <select value={formData.type || ''} onChange={e => hc('type', e.target.value)}
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: formData.type ? T.ink : T.inkMuted, fontFamily: T.sans }}>
                                    <option value="">— Select type —</option>
                                    {/* A type the task holds that the org's list lacks — QuickLogFab's + Add Task opens one as
                                        'Follow-up': drawn as itself, disabled (state §0.321) — it showed "— Select type —" while
                                        Save wrote the type. */}
                                    {formData.type && !taskTypes.includes(formData.type) && (
                                        <option value={formData.type} disabled>{formData.type} (not in your task types)</option>
                                    )}
                                    {taskTypes.map(tt => <option key={tt} value={tt}>{tt}</option>)}
                                </select>
                            </FieldGroup>
                            <FieldGroup label="Status">
                                <HeldSelect value={formData.status || 'Open'} held="not a task status" onChange={e => hc('status', e.target.value)}
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans }}>
                                    {['Open','In-Process','Completed'].map(s => <option key={s} value={s}>{s}</option>)}
                                </HeldSelect>
                            </FieldGroup>
                            <FieldGroup label="Priority">
                                <HeldSelect value={formData.priority} held="not a task priority" none="— No priority —" onChange={e => hc('priority', e.target.value)}
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans }}>
                                    {['High','Medium','Low'].map(p => <option key={p} value={p}>{p}</option>)}
                                </HeldSelect>
                            </FieldGroup>
                            <FieldGroup label="Due Date">
                                <input type="date" value={formData.dueDate || ''} onChange={e => hc('dueDate', e.target.value)}
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box' }} />
                            </FieldGroup>
                            <FieldGroup label="Due Time">
                                <TimeDropdown value={formData.dueTime || ''} onChange={v => hc('dueTime', v)} ariaLabel="Due time"/>
                            </FieldGroup>
                            <FieldGroup label="Reminder Date">
                                <input type="date" value={formData.reminderDate || ''} onChange={e => hc('reminderDate', e.target.value)} aria-label="Reminder date"
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box' }} />
                            </FieldGroup>
                            <FieldGroup label="Reminder Time">
                                <TimeDropdown value={formData.reminderTime || ''} onChange={v => hc('reminderTime', v)} stepMinutes={15} ariaLabel="Reminder time"/>
                            </FieldGroup>
                            {(formData.reminderDate || formData.reminderTime) && <div role="note" style={{ gridColumn: '1 / -1', fontSize: 11, color: T.inkMuted, marginTop: -4, fontFamily: T.sans }}>Pops up at that time for whoever the task is assigned to (everyone who sees it, if nobody is) — only if they have the app open then.</div>}
                            <FieldGroup label="Assigned To" wide>
                                {/* By id (§0.366): an edit may clear it (Unassigned); a create opens on the viewer — "Me" only
                                    where the viewer is no member here. */}
                                <OwnerSelect options={ownerOpts} value={ownerPick} held={heldOwner} ariaLabel="Assigned To"
                                    blank={ownerBlankOf({ entity: 'task', create: isNew, options: ownerOpts, me: myIdHere })}
                                    style={{ padding: '6px 8px', fontSize: 13 }} disabled={!!teamUnread}
                                    onChange={(v) => { setOwnerPick(v); setOwnerNote(null); setDirty(true); }}/>
                                {(teamUnread || ownerNote) && <div role="note" style={{ fontSize: 11, color: T.inkMuted, marginTop: 3, fontFamily: T.sans }}>{teamUnread || ownerNote}</div>}
                            </FieldGroup>
                            <FieldGroup label="Description" wide>
                                <textarea value={formData.description || ''} onChange={e => hc('description', e.target.value)} rows={3}
                                    placeholder="Optional notes or context…"
                                    style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', resize: 'vertical' }} />
                            </FieldGroup>
                        </div>

                        <SectionHeading label="Related To" />
                        <div style={grid2}>
                            <FieldGroup label="Opportunity" wide>
                                {/* A link the user can't open: said so, and an × removes it; untouched, a Save keeps
                                    it (state §0.198, D16). A deal picked is held by its id; each row names its
                                    account and stage, so two deals of one name are told apart (D9). */}
                                {outOfList(oppHeldId, opportunities)
                                    ? <HiddenLink hidden={HIDDEN_DEAL} title="Remove the deal" onRemove={() => { setOppHeldId(''); setDirty(true); }} />
                                    : <Typeahead value={oppSearch} onChange={v => { setOppSearch(v); setDirty(true); }} suggestions={dealOptions} textOf={dealText} lineOf={dealSubline} onSelect={o => { setOppSearch(dealText(o)); setOppHeldId(o.id); setDirty(true); }} placeholder="Search opportunities…" />}
                            </FieldGroup>
                            {/* Contact — multi-select with chips */}
                            <FieldGroup label="Contact" wide>
                                {/* Selected chips */}
                                {selectedContacts.length > 0 && (
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginBottom: 6 }}>
                                        {selectedContacts.map((c, i) => (
                                            <div key={c.id || i} style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '3px 7px 3px 9px', background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 999, fontSize: 12, fontWeight: 500, color: T.ink, fontFamily: T.sans }}>
                                                {c.primary && (
                                                    <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: 0.5, textTransform: 'uppercase', color: T.warn, background: 'rgba(184,115,51,0.12)', padding: '1px 4px', borderRadius: 2, flexShrink: 0 }}>Primary</span>
                                                )}
                                                <span>{chipLabel(c, contacts)}</span>
                                                <button type="button" aria-label={'Remove ' + chipLabel(c, contacts)}
                                                    onClick={() => {
                                                        const next = selectedContacts.filter((_, j) => j !== i);
                                                        const hasPrimary = next.some(x => x.primary);
                                                        setSelectedContacts(!hasPrimary && next.length > 0 ? next.map((x, j) => j === 0 ? { ...x, primary: true } : x) : next);
                                                        setDirty(true);
                                                    }}
                                                    style={{ background: 'none', border: 'none', cursor: 'pointer', color: T.inkMuted, fontSize: 14, lineHeight: 1, padding: '0 0 0 2px', flexShrink: 0 }}>×</button>
                                            </div>
                                        ))}
                                    </div>
                                )}
                                {/* Search input */}
                                <div style={{ position: 'relative' }}>
                                    <input
                                        ref={contactInputRef}
                                        type="text"
                                        value={contactSearch}
                                        onChange={e => { setContactSearch(e.target.value); setShowContactSugg(true); setDirty(true); }}
                                        onFocus={() => setShowContactSugg(true)}
                                        onBlur={() => setTimeout(() => setShowContactSugg(false), 200)}
                                        placeholder={selectedContacts.length > 0 ? 'Add another contact…' : 'Search contacts…'}
                                        onKeyDown={contactKeys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!contactKeys.listId} aria-controls={contactKeys.listId} aria-activedescendant={contactKeys.activeId}
                                        style={{ width: '100%', padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, background: T.surface, color: T.ink, fontFamily: T.sans, boxSizing: 'border-box', outline: 'none' }}
                                    />
                                    {showContactSugg && (() => {
                                        // A contact merged into another is not offered (state §0.198, D12: "Yes, hide
                                        // them"); a chip already on the task still names it.
                                        const alreadyIds = new Set(selectedContacts.map(c => c.id));
                                        const { shown: matched, more } = matchSearch((contacts || []).filter(c => !alreadyIds.has(c.id) && !isMergeArchived(c)), contactSearch, { text: c => `${c.firstName || ''} ${c.lastName || ''}`, also: c => [c.company] });
                                        return (
                                            <div style={{ position: 'absolute', bottom: '100%', left: 0, right: 0, background: '#fff', border: `1px solid ${T.border}`, borderRadius: T.r, marginBottom: 2, maxHeight: 200, overflowY: 'auto', zIndex: 300, boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }} {...contactKeys.list}>
                                                {matched.map(c => (
                                                    <div key={c.id}
                                                        onMouseDown={e => e.preventDefault()}
                                                        onClick={() => {
                                                            const newEntry = contactChip(c, selectedContacts.length === 0);
                                                            setSelectedContacts(prev => [...prev, newEntry]);
                                                            setContactSearch('');
                                                            setDirty(true);
                                                            setTimeout(() => contactInputRef.current?.focus(), 0);
                                                        }}
                                                        style={{ padding: '7px 10px', fontSize: 13, cursor: 'pointer', borderBottom: `1px solid ${T.border}` }}
                                                        onMouseEnter={e => e.currentTarget.style.background = T.bg}
                                                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                        {...contactKeys.row(c.id)}>
                                                        <div style={{ fontWeight: 600, color: T.ink }}>{contactName(c)}</div>
                                                        {(c.title || c.company) && <div style={{ fontSize: 11, color: T.inkMuted }}>{[c.title, c.company].filter(Boolean).join(' · ')}</div>}
                                                    </div>
                                                ))}
                                                {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position: 'sticky', bottom: 0, background: 'inherit', padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{more} more — keep typing</div>}
                                                {matched.length === 0 && (
                                                    <div style={{ padding: '10px', fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>
                                                        {contactSearch ? 'No matches found' : 'No contacts available'}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })()}
                                </div>
                            </FieldGroup>
                            <FieldGroup label="Account" wide>
                                {/* The shared account picker (D6: "No Create on tasks"): a unit's and a site's row
                                    names its parent, and a parent's name finds them; a name no account has is
                                    refused at Save. A row picked is held by its id. A link the user can't open: said
                                    so, and an × removes it (D16). */}
                                {outOfList(accountHeldId, accounts)
                                    ? <HiddenLink hidden={HIDDEN_ACCOUNT} title="Remove the account" onRemove={() => { setAccountHeldId(''); setDirty(true); }} />
                                    : <AccountPicker value={accountSearch} onChange={v => { setAccountSearch(v); setDirty(true); }} onSelectAccount={a => setAccountHeldId(a.id)} allowCreate={false} dropUp placeholder="Search accounts…" host="taskRail" />}
                            </FieldGroup>
                        </div>
                    </div>
                ) : gone ? null : (
                    // ── VIEW mode ─────────────────────────────────────────────
                    <div>
                        <SectionHeading label="Task Details" />
                        <div style={grid2}>
                            {task?.description && (
                                <div style={{ gridColumn: '1 / -1', marginBottom: 10, padding: '8px 10px', background: T.surface2, borderRadius: T.r, fontSize: 13, color: T.inkMid, lineHeight: 1.5 }}>
                                    {task.description}
                                </div>
                            )}
                            {task?.dueDate && (
                                <div style={{ marginBottom: 10 }}>
                                    <div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: '0.07em', marginBottom: 2 }}>Due</div>
                                    <div style={{ fontSize: 13, color: T.ink, fontWeight: 600 }}>
                                        {new Date(task.dueDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
                                        {task.dueTime ? ` · ${task.dueTime}` : ''}
                                    </div>
                                </div>
                            )}
                            <ReadRow label="Reminder" value={task?.reminderDate && task.reminderTime ? `${new Date(task.reminderDate + 'T12:00:00').toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} · ${task.reminderTime}` : undefined} />
                            <ReadRow label="Priority" value={task?.priority ? `${pc.icon} ${task.priority}` : undefined} />
                            <ReadRow label="Assigned To" value={ownerShown && ownerShown.kind !== 'none' ? ownerWords(ownerShown) : undefined} />
                        </div>

                        {(relOpp || relContacts || relAccount || dealHidden || accountHidden) && (
                            <>
                                <SectionHeading label="Related To" />
                                <div style={grid2}>
                                    {relOpp && <ReadRow label="Opportunity" value={relOpp.opportunityName || relOpp.account} wide />}
                                    {dealHidden && <ReadRow label="Opportunity" value={<span style={{ color: T.inkMuted }}>{HIDDEN_DEAL}</span>} wide />}
                                    {relContacts && <ReadRow label="Contact" value={relContacts} />}
                                    {relAccount && <ReadRow label="Account" value={relAccount.name} />}
                                    {accountHidden && <ReadRow label="Account" value={<span style={{ color: T.inkMuted }}>{HIDDEN_ACCOUNT}</span>} />}
                                </div>
                            </>
                        )}

                        {taskActivities.length > 0 && (
                            <>
                                <SectionHeading label={`Activity History (${taskActivities.length})`} />
                                <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                                    {taskActivities.map((a, idx) => (
                                        <div key={idx} onClick={() => setViewingActivity(a)} title="Open" style={{ display: 'flex', alignItems: 'flex-start', gap: 8, padding: '8px 10px', cursor: 'pointer', borderBottom: idx < taskActivities.length - 1 ? `1px solid ${T.border}` : 'none', background: idx % 2 === 0 ? '#fff' : T.surface }}>
                                            <span style={{ fontSize: 11, color: T.inkMuted, flexShrink: 0, width: 52, paddingTop: 1 }}>
                                                {a.date ? new Date(a.date + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—'}
                                            </span>
                                            <span style={{ background: 'rgba(58,90,122,0.1)', color: T.ink, padding: '1px 5px', borderRadius: 3, fontSize: 10, fontWeight: 700, flexShrink: 0 }}>{a.type || 'Note'}</span>
                                            <div style={{ flex: 1, minWidth: 0 }}><ActivityRowText activity={a} /></div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        )}

                        {task?.completed && (
                            <div style={{ marginTop: 14, padding: '8px 12px', background: 'rgba(77,107,61,0.08)', border: `1px solid rgba(77,107,61,0.2)`, borderRadius: T.r, fontSize: 12, color: T.ok, fontWeight: 600 }}>
                                ✓ Completed{task.completedDate ? ` on ${new Date(task.completedDate + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}` : ''}
                            </div>
                        )}
                    </div>
                )}

                {/* Documents — attach files related to this task. An existing task links
                    immediately; a brand-new task has no id yet, so it can attach once saved. */}
                {!gone && <div style={{ marginTop: 14 }}>
                    <SectionHeading label="Documents" />
                    {!isNew && task ? (
                        <AttachmentsStrip recordType="task" recordId={task.id} recordName={task.title} recordSub={task.dueDate ? `Due ${task.dueDate}` : ''} />
                    ) : isNew && newTaskId ? (
                        <AttachmentsStrip recordType="task" recordId={newTaskId} recordName={formData.title || 'New task'} recordSub={formData.dueDate ? `Due ${formData.dueDate}` : ''} />
                    ) : (
                        <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', padding: '2px 0 4px' }}>
                            You can attach related documents once the task is created.
                        </div>
                    )}
                </div>}
            </div>

            {/* ── Footer: Delete (view mode) — the task's one delete path (state §0.178) ──
                A writer's: tasks.mjs lets a rep delete their own or an unassigned task and
                refuses the rest, which the hook puts back and says why. */}
            {!isEditing && !isNew && task && canEditCrm(userRole) && (
                <div style={{ flexShrink: 0, borderTop: `1px solid ${T.border}`, padding: '10px 16px', background: T.surface, display: 'flex', justifyContent: 'flex-end' }}>
                    <button onClick={() => handleDeleteTask(task.id, { onConfirm: closeRail })}
                        style={{ padding: '6px 12px', background: 'none', color: T.danger, border: `1px solid ${T.danger}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        Delete task
                    </button>
                </div>
            )}

            {/* ── Footer: Save/Discard (edit mode) ─────────────────────────── */}
            {isEditing && (
                <div style={{ flexShrink: 0, borderTop: `1px solid ${T.border}`, padding: '12px 16px', background: T.surface, display: 'flex', gap: 8, alignItems: 'center' }}>
                    {dirty && <span style={{ fontSize: 11, color: T.inkMuted, flex: 1 }}>Unsaved changes</span>}
                    <button onClick={handleDiscard} disabled={taskModalSaving}
                        style={{ padding: '8px 16px', background: T.surface2, color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, marginLeft: 'auto' }}>
                        Discard
                    </button>
                    <button onClick={handleSave} disabled={taskModalSaving}
                        style={{ padding: '8px 20px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 700, cursor: taskModalSaving ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: taskModalSaving ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: 6 }}>
                        {taskModalSaving && <span style={{ width: 12, height: 12, border: '2px solid rgba(255,255,255,0.4)', borderTopColor: '#fff', borderRadius: '50%', display: 'inline-block', animation: 'spin 0.7s linear infinite' }} />}
                        {taskModalSaving ? 'Saving…' : isNew ? 'Create Task' : 'Save Changes'}
                    </button>
                </div>
            )}
        </div>
        <style>{`@keyframes spin { to { transform: rotate(360deg); } }`}</style>
        </>
    );
}
