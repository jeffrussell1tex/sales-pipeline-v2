import React, { useState, useMemo, useEffect, useRef } from 'react';
import { useApp } from '../../AppContext';
import { requestOrg, stillOrg } from '../../utils/storage';
import { T } from '../../tokens.js';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { unarchived } from '../../utils/pickLink.js';
import { contactsByAccount, mergeMoves, mergeWarning, ownerCase, ownerResolved, summaryNames } from '../../utils/mergeWindow.js';
import { rosterById } from '../../utils/recordOwner.js';
import { accountOwnerLineOf } from '../../utils/accountOwner.js';
import { unreadWords } from '../../utils/listLoads.js';
import { levelName } from '../../utils/accountParent.js';

// ── Palette (Accelerep warm-stone, per style guide) ───────────────────────────
const C = {
    surface: '#fbf8f3', white: '#ffffff', stone: '#f0ece4', stone2: '#f5efe3',
    ink: '#1c1917', ink2: T.inkMid, muted: T.inkMuted, faint: T.inkMuted,
    border: '#e5e2db', border2: '#ddd8cf', headerBg: '#1c1917', onDark: '#f5f1eb',
    ok: '#4d6b3d', warn: '#b87333', warnBg: '#fdf4e7', warnBorder: '#f0d9b5',
    r: 8,
};

// Fields offered for conflict resolution (label + account key).
const FIELDS = [
    ['Company name', 'name'], ['Website', 'website'], ['Phone', 'phone'],
    ['Industry', 'industry'], ['Vertical market', 'verticalMarket'],
    ['Segment', 'accountSegment'], ['Owner', 'accountOwner'], ['Assigned rep', 'assignedRep'],
    ['Address', 'address'], ['City', 'city'], ['State', 'state'], ['ZIP', 'zip'],
    ['Country', 'country'], ['Description', 'description'], ['Employees', 'totalEmployees'],
    ['Annual revenue', 'annualRevenue'], ['LinkedIn', 'linkedInUrl'],
];

const norm = (v) => String(v ?? '').trim().toLowerCase();
const has = (v) => String(v ?? '').trim() !== '';

function StatRow({ acc, counts }) {
    return (
        <div style={{ display: 'flex', gap: 14, marginTop: 10, fontSize: 12, color: C.ink2 }}>
            <span><b style={{ fontWeight: 700, color: C.ink }}>{counts.opps}</b> opps</span>
            <span><b style={{ fontWeight: 700, color: C.ink }}>{counts.contacts}</b> contacts</span>
            <span><b style={{ fontWeight: 700, color: C.ink }}>{counts.activities}</b> activities</span>
            {counts.subs > 0 && <span><b style={{ fontWeight: 700, color: C.ink }}>{counts.subs}</b> subs</span>}
        </div>
    );
}

export default function MergeReviewModal() {
    const {
        mergeModal, setMergeModal,
        accounts, opportunities, contacts, activities, tasks,
        handleMerge, mergeSaving, mergeError, setMergeError,
        escapeBlocked, settings, loads,
    } = useApp();
    // Whose each record is, by owner id (§0.368, F-8): the cards' line and the Owner row, never the stored name.
    const roster = useMemo(() => rosterById(settings?.users), [settings?.users]);
    const unread = unreadWords(loads, ['users']);

    // Escape closes it, as its × does — never mid-merge (state §0.186) — while no layer
    // above it is open.
    useEscapeLayer(!!mergeModal, () => { if (!mergeSaving) { setMergeError?.(null); setMergeModal(null); } }, escapeBlocked('merge'));

    const aId = mergeModal?.aId;
    const bId = mergeModal?.bId;

    const accA = useMemo(() => (accounts || []).find(a => a.id === aId) || null, [accounts, aId]);
    const accB = useMemo(() => (accounts || []).find(a => a.id === bId) || null, [accounts, bId]);

    // What each record holds, as the lists show it (state §0.210; Jeff, 18 Oct: "Count what you see"): live contacts
    // and sub-accounts — one merged into another is on no list — and deals by their account link, by name only for
    // a deal with none (the house read rule; the merge moves deals by id). A sub-account is never the pair itself: a site
    // merged with its own parent is lifted, not re-linked (merge.mjs). The live lists worked out once a change. A contact
    // counts on the account an account's rail reads it on (state §0.218 — mergeWindow.js contactsByAccount, railLinks.js
    // linkedAccount): by its accountId, else the one live account its Company names — never by `company === name`,
    // which missed a contact linked by id under another text and counted an id-less one on both twins of a name.
    const countsFor = useMemo(() => {
        const contactsOn = contactsByAccount(contacts, accounts);
        const liveAccounts = unarchived(accounts);
        return (acc) => {
            if (!acc) return { opps: 0, contacts: 0, activities: 0, subs: 0, total: 0 };
            const opps = (opportunities || []).filter(o => (o.accountId ? o.accountId === acc.id : o.account === acc.name)).length;
            const cts = contactsOn.get(acc.id) || 0;
            const acts = (activities || []).filter(x => x.accountId === acc.id).length;
            const subs = liveAccounts.filter(x => (x.parentAccountId) === acc.id && x.id !== aId && x.id !== bId).length;
            const tsk = (tasks || []).filter(t => t.accountId === acc.id).length;
            return { opps, contacts: cts, activities: acts, subs, tasks: tsk, total: opps + cts + acts + subs + tsk };
        };
    }, [opportunities, contacts, activities, accounts, tasks, aId, bId]);

    // Default survivor = the richer record (more linked items), tie-break older.
    const defaultSurvivorId = useMemo(() => {
        if (!accA || !accB) return aId;
        const ta = countsFor(accA).total, tb = countsFor(accB).total;
        if (ta !== tb) return ta >= tb ? accA.id : accB.id;
        return new Date(accA.createdAt || 0) <= new Date(accB.createdAt || 0) ? accA.id : accB.id;
    }, [accA, accB, countsFor, aId]);

    const [survivorId, setSurvivorId] = useState(defaultSurvivorId);
    const [choices, setChoices] = useState({}); // field -> 'survivor' | 'archived'

    // The default survivor is set when the window opens on a pair — never again while it stays open (state §0.207; the
    // review, 17 Oct): a merge's lost answer reads the lists again (Q7), and counts read after a merge that landed could
    // swap the two records — the record merged away offered as the survivor — and the swap would clear the words that
    // say the merge may have been made. A card the user picks stays picked too.
    const openedOn = useRef(null);
    useEffect(() => {
        const pair = accA && accB ? `${accA.id}|${accB.id}` : null;
        if (pair === openedOn.current) return;
        openedOn.current = pair;
        if (pair) setSurvivorId(defaultSurvivorId);
    }, [accA, accB, defaultSurvivorId]);
    useEffect(() => { setChoices({}); setMergeError?.(null); }, [survivorId, aId, bId, setMergeError]);

    if (!mergeModal || !accA || !accB) return null;

    const survivor = survivorId === accB.id ? accB : accA;
    const archived = survivorId === accB.id ? accA : accB;
    const sCounts = countsFor(survivor);
    const aCounts = countsFor(archived);
    // The summary's: what merge.mjs moves by id, and the name it writes (mergeWindow.js mergeMoves; the review of §0.218).
    const moves = mergeMoves(archived, survivor, { opportunities, contacts }, choices);
    // A merge the server would refuse for its place in the hierarchy, said before Merge is pressed — and the other
    // record as the survivor, where that would merge (state §0.219; Jeff, 31 Oct: Q22 "Warn, keep Merge").
    const warning = mergeWarning(accounts, survivor, archived, { roster: unread ? null : roster });   // twins by their owners, as the server's words (§0.380)
    const names = summaryNames(archived, survivor, moves.name);   // a pair of one name tagged as its cards (§0.380)

    // Field analysis relative to the chosen survivor.
    const conflicts = []; // both non-empty + differ -> user picks
    const fills = [];     // survivor empty + archived has value -> auto-applied
    for (const [label, key] of FIELDS) {
        // The Owner by id (mergeWindow.js ownerCase, §0.368): one member's two records no conflict; each side drawn by id.
        if (key === 'accountOwner') {
            const o = ownerCase(survivor, archived, 'account', roster, { unread });
            if (o.kind === 'conflict') conflicts.push({ label, key, sv: o.sv, av: o.av, svShown: o.svShown, avShown: o.avShown });
            else if (o.kind === 'fill') fills.push({ label, key, av: o.avShown });
            continue;
        }
        const sv = survivor[key], av = archived[key];
        if (has(sv) && has(av) && norm(sv) !== norm(av)) conflicts.push({ label, key, sv, av });
        else if (!has(sv) && has(av)) fills.push({ label, key, av });
    }

    const buildResolved = () => {
        const resolved = {};
        for (const f of conflicts) {
            if (f.key !== 'accountOwner' && (choices[f.key] || 'survivor') === 'archived') resolved[f.key] = f.av;
        }
        for (const f of fills) if (f.key !== 'accountOwner') resolved[f.key] = f.av; // fill gaps from the archived record
        // The Owner's name and their id travel together, the picked record's (mergeWindow.js ownerResolved — §0.391).
        return { ...resolved, ...ownerResolved(survivor, archived, 'account', choices.accountOwner || 'survivor') };
    };

    const onMerge = async () => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        const resolved = buildResolved();
        const survivorName = (resolved.name != null && String(resolved.name).trim()) ? resolved.name : survivor.name;
        const result = await handleMerge?.({
            survivorId: survivor.id,
            archivedId: archived.id,
            survivorName,
            archivedName: archived.name,
            resolvedFields: resolved,
            survivorUpdatedAt: survivor.updatedAt,
            archivedUpdatedAt: archived.updatedAt,
        });
        if (result && stillOrg(askedOrg)) setMergeModal(null);
    };

    const close = () => { setMergeError?.(null); setMergeModal(null); };

    const cardStyle = (isSurvivor) => ({
        background: C.white,
        border: isSurvivor ? `2px solid ${C.ink}` : `1px solid ${C.border2}`,
        borderRadius: C.r, padding: '0.8rem 0.9rem', cursor: 'pointer', flex: 1, minWidth: 0,
    });
    const tagStyle = (isSurvivor) => ({
        background: isSurvivor ? C.ink : C.stone, color: isSurvivor ? C.onDark : C.muted,
        fontSize: 9, fontWeight: 700, letterSpacing: '0.06em', textTransform: 'uppercase',
        padding: '2px 7px', borderRadius: 4,
    });
    const radioLabel = (active) => ({
        display: 'flex', alignItems: 'center', gap: 7, fontSize: 13,
        color: active ? C.ink : C.faint, cursor: 'pointer', minWidth: 0,
    });

    return (
        <div style={{ position: 'fixed', inset: 0, zIndex: 4000, background: 'rgba(28,25,23,0.45)', display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '3vh 1rem', overflowY: 'auto', fontFamily: "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" }}>
            <div style={{ width: 640, maxWidth: '100%', background: C.surface, border: `1px solid ${C.border}`, borderRadius: 12, overflow: 'hidden', boxShadow: '0 12px 40px rgba(0,0,0,0.15)' }}>

                {/* Header */}
                <div style={{ background: C.headerBg, color: C.onDark, padding: '0.85rem 1.25rem', display: 'flex', alignItems: 'center', gap: 10 }}>
                    <div style={{ fontSize: '0.95rem', fontWeight: 600 }}>Review &amp; merge accounts</div>
                    <button onClick={close} disabled={mergeSaving} aria-label="Close" style={{ marginLeft: 'auto', background: 'none', border: 'none', color: C.onDark, fontSize: 20, lineHeight: 1, cursor: 'pointer', opacity: 0.85 }}>×</button>
                </div>

                <div style={{ padding: '1.1rem 1.25rem 0.5rem' }}>
                    <div style={{ fontSize: 12, color: C.muted, marginBottom: '0.75rem' }}>
                        Choose the record that survives. The other is archived, and what stands on it moves to the survivor, as said below. You can undo the merge afterward under Past merges on this page.
                    </div>

                    {mergeError && (
                        <div style={{ background: C.warnBg, border: `1px solid ${C.warn}`, borderRadius: C.r, padding: '8px 12px', marginBottom: 12, fontSize: 12, color: '#7a5a2c' }}>
                            {mergeError}
                        </div>
                    )}

                    {/* Survivor / archive cards */}
                    <div style={{ display: 'flex', gap: 12 }}>
                        {[accA, accB].map(acc => {
                            const isSurvivor = acc.id === survivor.id;
                            const c = countsFor(acc);
                            return (
                                <div key={acc.id} style={cardStyle(isSurvivor)} onClick={() => setSurvivorId(acc.id)}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 8 }}>
                                        <span style={tagStyle(isSurvivor)}>{isSurvivor ? 'Survivor' : 'Archive'}</span>
                                        <span style={{ fontSize: 10, color: C.faint }}>{c.total} linked</span>
                                    </div>
                                    <div style={{ fontSize: '0.95rem', fontWeight: 700, color: C.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{acc.name}</div>
                                    <div style={{ fontSize: 12, color: C.muted, marginTop: 2 }}>{levelName(acc.accountTier)} · {accountOwnerLineOf(acc, roster, { unread }).words}{acc.industry ? ` · ${acc.industry}` : ''}</div>
                                    <StatRow acc={acc} counts={c} />
                                </div>
                            );
                        })}
                    </div>

                    {/* Conflicting fields */}
                    {conflicts.length > 0 && (
                        <>
                            <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, letterSpacing: '0.07em', textTransform: 'uppercase', margin: '1rem 0 0.4rem' }}>Resolve conflicting fields</div>
                            <div style={{ border: `1px solid ${C.border}`, borderRadius: C.r, overflow: 'hidden' }}>
                                <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr 1fr', padding: '0.5rem 0.75rem', borderBottom: `1px solid #efe9df`, background: C.stone2 }}>
                                    <span style={{ fontSize: 11, fontWeight: 600, color: C.ink2 }}>Field</span>
                                    <span style={{ fontSize: 11, fontWeight: 600, color: C.ink2 }}>Survivor</span>
                                    <span style={{ fontSize: 11, fontWeight: 600, color: C.ink2 }}>Archive</span>
                                </div>
                                {conflicts.map((f, i) => {
                                    const choice = choices[f.key] || 'survivor';
                                    return (
                                        <div key={f.key} style={{ display: 'grid', gridTemplateColumns: '120px 1fr 1fr', alignItems: 'center', padding: '0.55rem 0.75rem', borderBottom: i < conflicts.length - 1 ? `1px solid #efe9df` : 'none' }}>
                                            <span style={{ fontSize: 12, color: C.muted }}>{f.label}</span>
                                            <label style={radioLabel(choice === 'survivor')} onClick={() => setChoices(p => ({ ...p, [f.key]: 'survivor' }))}>
                                                <input type="radio" readOnly checked={choice === 'survivor'} style={{ accentColor: C.ink }} />
                                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.svShown ?? String(f.sv)}</span>
                                            </label>
                                            <label style={radioLabel(choice === 'archived')} onClick={() => setChoices(p => ({ ...p, [f.key]: 'archived' }))}>
                                                <input type="radio" readOnly checked={choice === 'archived'} style={{ accentColor: C.ink }} />
                                                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{f.avShown ?? String(f.av)}</span>
                                            </label>
                                        </div>
                                    );
                                })}
                            </div>
                        </>
                    )}

                    {fills.length > 0 && (
                        <div style={{ fontSize: 11, color: C.muted, marginTop: 10 }}>
                            {fills.length} empty field{fills.length > 1 ? 's' : ''} on the survivor will be filled from the archived record ({fills.map(f => f.label.toLowerCase()).join(', ')}).
                        </div>
                    )}
                </div>

                {/* What the merge moves (state §0.218: the words say what merge.mjs does) — contacts and deals by their link,
                    each with the survivor's name; the claims on those deals renamed; Dispatch's customers and jobs moved;
                    into a site, the deals moved up to the account above it (D22). Dispatch and the claims are not in the
                    app's context, so they are named without counts. */}
                <div style={{ margin: '0.9rem 1.25rem 0', padding: '0.6rem 0.8rem', background: C.warnBg, border: `1px solid ${C.warnBorder}`, borderRadius: C.r, fontSize: 12, color: '#7a5a2c', lineHeight: 1.45 }}>
                    Merging moves the <b style={{ fontWeight: 700 }}>{moves.opps} opportunities</b> and <b style={{ fontWeight: 700 }}>{moves.contacts} contacts</b> linked to {names.from} to {names.to}, each taking that name, with <b style={{ fontWeight: 700 }}>{aCounts.activities} activities</b>{aCounts.tasks ? <>, <b style={{ fontWeight: 700 }}>{aCounts.tasks} tasks</b></> : null}{aCounts.subs ? <> and <b style={{ fontWeight: 700 }}>{aCounts.subs} sub-accounts</b></> : null}. Those that name {names.from} with no link are renamed too, unless another account has that name. The SPIFF claims on those opportunities take the name their opportunity carries, and its Dispatch customers, jobs and draft invoices move to {names.to} too; an invoice sent, paid or void stays on {names.from}. A Dispatch customer that moves keeps its own name.
                    {survivor.accountTier === 'site' ? <> {names.to} is a site, so the opportunities from {names.from} go up to the account above it when it has one, with “{moves.name}” as their Site Name.</> : null}
                    {' '}Then {names.from} is archived.
                </div>

                {warning && (
                    <div style={{ margin: '0.6rem 1.25rem 0', padding: '0.6rem 0.8rem', background: C.warnBg, border: `1px solid ${C.warn}`, borderRadius: C.r, fontSize: 12, color: '#7a5a2c', lineHeight: 1.45 }}>
                        <b style={{ fontWeight: 700 }}>This merge will be refused as it stands.</b> {warning.words}
                        {warning.swap ? <> Keeping {warning.swap} as the survivor instead would merge them — pick its card above.</> : null}
                    </div>
                )}

                {/* Footer */}
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '1rem 1.25rem 1.2rem' }}>
                    <button onClick={close} disabled={mergeSaving} style={{ marginLeft: 'auto', background: C.stone, color: C.muted, border: `1px solid ${C.border2}`, borderRadius: C.r, padding: '0.5rem 1rem', fontSize: 12, fontWeight: 500, fontFamily: 'inherit', cursor: 'pointer' }}>Cancel</button>
                    <button onClick={onMerge} disabled={mergeSaving} style={{ background: C.ink, color: C.onDark, border: 'none', borderRadius: C.r, padding: '0.5rem 1.1rem', fontSize: 12, fontWeight: 500, fontFamily: 'inherit', cursor: mergeSaving ? 'default' : 'pointer', opacity: mergeSaving ? 0.7 : 1 }}>
                        {mergeSaving ? 'Merging…' : 'Merge accounts'}
                    </button>
                </div>

            </div>
        </div>
    );
}
