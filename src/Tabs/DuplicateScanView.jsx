import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useApp } from '../AppContext';
import { T } from '../tokens.js';
import { isMergeArchived } from '../utils/pickLink.js';
import PastMerges from './PastMerges';
import { failureWords } from '../utils/refusalWords.js';
import { rosterById } from '../utils/recordOwner.js';
import { accountOwnerLineOf } from '../utils/accountOwner.js';
import { unreadWords } from '../utils/listLoads.js';

// ── Theme (mirrors SettingsTab T) ──────────────────────────────────────────

const REL_LABEL = {
    'different-location': 'Looks like different sites / locations',
    // A same-name pair in one hierarchy (state §0.219 — duplicates.mjs, accountParent.js pairHierarchy): still offered,
    // marked, never called safe to merge.
    'parent-child': 'One is under the other',
    'ancestor': 'One is two or more levels under the other',
    'siblings': 'Under the same parent',
    'same-tree': 'In the same hierarchy',
};
const IN_HIERARCHY = new Set(['parent-child', 'ancestor', 'siblings', 'same-tree']);
const LEVEL = { account: 'Account', business_unit: 'Business unit', site: 'Site' };

const fmtLoc = (a) => [a.city, a.state].filter(Boolean).join(', ');
// An account's Owner as the cards draw it (§0.368, F-7/F-11): its owner by id from the app's own copy of the account (the
// scan's pair is the server's copy), in the one line form (accountOwner.js accountOwnerLineOf) — left out with none.
function ownerFactOf(a, { byAccountId, roster, unread } = {}) {
    const line = accountOwnerLineOf((byAccountId && byAccountId.get(a?.id)) || a, roster, { unread });
    return line.none ? '' : line.words;
}

// ── One account's quick facts inside a compare card ─────────────────────────
function AccountFacts({ a, owner }) {
    const rows = [
        ['Level', LEVEL[a.accountTier] || ''],
        ['Parent', a.parentName || ''],
        ['Industry', a.industry],
        ['Owner', owner],
        ['Location', fmtLoc(a)],
        ['Website', a.website],
        ['Phone', a.phone],
    ].filter(([, v]) => v);
    return (
        <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 700, color: T.ink, fontFamily: T.sans, wordBreak: 'break-word' }}>
                {a.name}
            </div>
            <div style={{ marginTop: 6, display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '3px 8px' }}>
                {rows.map(([label, value]) => (
                    <React.Fragment key={label}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontFamily: T.sans, whiteSpace: 'nowrap' }}>{label}</div>
                        <div style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, wordBreak: 'break-word' }}>{value}</div>
                    </React.Fragment>
                ))}
            </div>
        </div>
    );
}

// ── A single duplicate / related pair ───────────────────────────────────────
function PairCard({ pair, tier, onMerge, ownerOf }) {
    const reasons = (pair.reasons || []).join(' · ');
    const relLabel = pair.relationship ? REL_LABEL[pair.relationship] || pair.relationship : null;
    // A pair in one hierarchy is reviewed like a related one: the outlined button, never the dark one.
    const vetted = tier === 'duplicate' && !IN_HIERARCHY.has(pair.relationship);
    return (
        <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 6, padding: 16, marginBottom: 12 }}>
            <div style={{ display: 'flex', alignItems: 'stretch', gap: 16 }}>
                <AccountFacts a={pair.a} owner={ownerOf(pair.a)} />
                <div style={{ width: 1, background: T.border, flexShrink: 0 }} />
                <AccountFacts a={pair.b} owner={ownerOf(pair.b)} />
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 14, paddingTop: 12, borderTop: `1px solid ${T.border}`, flexWrap: 'wrap' }}>
                {reasons && (
                    <span style={{ fontSize: 11, fontWeight: 600, color: T.goldInk, background: 'rgba(200,185,154,0.22)', border: '1px solid rgba(200,185,154,0.5)', borderRadius: 999, padding: '2px 10px', fontFamily: T.sans }}>
                        {reasons}
                    </span>
                )}
                {relLabel && (
                    <span style={{ fontSize: 11, fontWeight: 600, color: T.inkMid, background: T.surface2, border: `1px solid ${T.border}`, borderRadius: 999, padding: '2px 10px', fontFamily: T.sans }}>
                        {relLabel}
                    </span>
                )}
                <div style={{ flex: 1 }} />
                {vetted ? (
                    <button onClick={() => onMerge(pair)}
                        style={{ padding: '7px 16px', background: T.ink, color: '#f5f1eb', border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        Review &amp; merge
                    </button>
                ) : (
                    <button onClick={() => onMerge(pair)}
                        style={{ padding: '7px 16px', background: T.surface, color: T.ink, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        Review &amp; merge
                    </button>
                )}
            </div>
        </div>
    );
}

// ── Main panel ──────────────────────────────────────────────────────────────
export default function DuplicateScanView({ onBack }) {
    const { findDuplicates, setMergeModal, accounts, settings, loads } = useApp();
    // Each card's Owner by id (§0.368): the app's own account by its id, the roster, the team's load words while unread.
    const ownerScope = React.useMemo(() => ({
        byAccountId: new Map((accounts || []).map((a) => [a.id, a])),
        roster: rosterById(settings?.users),
        unread: unreadWords(loads, ['users']),
    }), [accounts, settings?.users, loads]);
    const ownerOf = (a) => ownerFactOf(a, ownerScope);

    const [tier, setTier]       = useState('duplicate'); // 'duplicate' | 'related'
    const [data, setData]       = useState(null);        // { tier, pairs, counts, scanned, truncated }
    const [loading, setLoading] = useState(false);
    const [error, setError]     = useState(null);

    // findDuplicates is recreated each App render; hold it in a ref so the scan
    // effect stays stable and doesn't loop.
    const fdRef = useRef(findDuplicates);
    useEffect(() => { fdRef.current = findDuplicates; });

    const acctCountRef = useRef(null);

    // An answer a later scan overtook is dropped (the review, 17 Oct — as the five list loads drop theirs): a merge's
    // re-scan landing after its Undo's would leave out the pair the Undo gave back, and a scan of the tier toggled from
    // would show its pairs under the other.
    const scanGen = useRef(0);
    const runScan = useCallback(async (t) => {
        const gen = ++scanGen.current;
        setLoading(true); setError(null);
        try {
            const d = await fdRef.current(t);
            if (gen === scanGen.current) setData(d);
        } catch (e) {
            // A failed scan leaves no pairs or counts beside its error (§0.248, the review): a read that failed is never "none".
            if (gen === scanGen.current) setData(null);
            if (gen === scanGen.current) setError(failureWords(e));   // the server's words pass through; never "Failed to fetch" (§0.248)
        } finally {
            if (gen === scanGen.current) setLoading(false);
        }
    }, []);

    // Initial scan + re-scan whenever the tier toggles.
    useEffect(() => { runScan(tier); }, [tier, runScan]);

    // Re-scan after a merge and after its Undo (state §0.207 — Jeff, 17 Oct: "Fix all four now"): a merge drops
    // the archived row, then the list read again holds it merged away; an Undo's list read again holds it live —
    // the length alone stays, so the merged-away count is part of the key. Past merges reads its list again on the
    // same key.
    const scanKey = `${(accounts || []).length}:${(accounts || []).filter(isMergeArchived).length}`;
    useEffect(() => {
        if (acctCountRef.current === null) { acctCountRef.current = scanKey; return; }
        if (scanKey !== acctCountRef.current) { acctCountRef.current = scanKey; runScan(tier); }
    }, [scanKey, tier, runScan]);

    // Only a landed scan of the tier showing is drawn (§0.248, the review): one that failed, or one still out after a
    // toggle, shows no other tier's pairs and no count — "—", never 0 — and never "No likely duplicates found".
    const shown  = data && data.tier === tier ? data : null;
    const counts = shown?.counts;
    const pairs  = shown?.pairs || [];

    const openMerge = (pair) => setMergeModal?.({ aId: pair.a.id, bId: pair.b.id });

    const pill = (value, label, count) => {
        const active = tier === value;
        return (
            <button onClick={() => setTier(value)}
                style={{
                    padding: '6px 14px', borderRadius: 999, cursor: 'pointer', fontFamily: T.sans,
                    fontSize: 12.5, fontWeight: 600,
                    border: `1px solid ${active ? T.ink : T.border}`,
                    background: active ? T.ink : T.surface,
                    color: active ? '#f5f1eb' : T.inkMid,
                }}>
                {label} <span style={{ opacity: 0.7, fontWeight: 700 }}>{count ?? '—'}</span>
            </button>
        );
    };

    return (
        <div>
            {/* Back breadcrumb */}
            <button onClick={onBack}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6, background: 'none', border: 'none', color: T.info, fontSize: 13, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, padding: '0 0 14px' }}>
                ← Back to settings
            </button>

            <div style={{ marginBottom: 14 }}>
                <div style={{ fontSize: 20, fontWeight: 700, color: T.ink, marginBottom: 4, fontFamily: T.sans }}>Find &amp; merge duplicates</div>
                <div style={{ fontSize: 13, color: T.inkMid, fontFamily: T.sans }}>
                    Scan accounts for likely duplicates and merge them into one record. A merge can be undone under Past merges below, unless one of its two records was deleted or merged again since.
                </div>
            </div>

            {/* Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
                {pill('duplicate', 'Likely duplicates', counts?.duplicate)}
                {pill('related', 'Possibly related', counts?.related)}
                <div style={{ flex: 1 }} />
                <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>
                    {shown ? `${shown.scanned} accounts scanned` : ''}
                </span>
                <button onClick={() => runScan(tier)} disabled={loading}
                    style={{ padding: '6px 14px', background: T.surface, color: T.ink, border: `1px solid ${T.borderStrong}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.6 : 1, fontFamily: T.sans }}>
                    {loading ? 'Scanning…' : 'Re-scan'}
                </button>
            </div>

            {/* Tier helper text */}
            <div style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, marginBottom: 14, lineHeight: 1.5 }}>
                {tier === 'duplicate'
                    ? 'Accounts whose names match exactly once normalized (case, punctuation, and Inc/LLC/Corp suffixes ignored). A pair marked as in one hierarchy may be an account and its own sub-account or site — review it in the merge window before confirming.'
                    : 'Accounts that share a domain, phone, or near-identical name — often distinct sites of the same company. Not pre-vetted as duplicates: review each pair in the merge dialog before confirming.'}
            </div>

            {/* Body */}
            {error && (
                <div style={{ background: 'rgba(156,58,46,0.08)', border: `1px solid ${T.danger}`, borderRadius: T.r, padding: '10px 14px', color: T.danger, fontSize: 13, fontFamily: T.sans, marginBottom: 14 }}>
                    {error}
                </div>
            )}

            {shown?.truncated && (
                <div style={{ background: 'rgba(184,115,51,0.08)', border: `1px solid ${T.warn}`, borderRadius: T.r, padding: '10px 14px', color: T.warn, fontSize: 12.5, fontFamily: T.sans, marginBottom: 14 }}>
                    Showing the first {pairs.length} pairs. Merge these and re-scan to see more.
                </div>
            )}

            {loading && !shown && (
                <div style={{ color: T.inkMuted, fontSize: 13, fontStyle: 'italic', fontFamily: T.sans, padding: '20px 0' }}>Scanning accounts…</div>
            )}

            {!loading && shown && pairs.length === 0 && (
                <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 6, padding: 24, textAlign: 'center', color: T.inkMid, fontSize: 13, fontFamily: T.sans }}>
                    {tier === 'duplicate'
                        ? 'No likely duplicates found — your accounts look clean.'
                        : 'No possibly-related accounts flagged.'}
                </div>
            )}

            {pairs.map((pair, i) => (
                <PairCard key={`${pair.a.id}::${pair.b.id}::${i}`} pair={pair} tier={tier} onMerge={openMerge} ownerOf={ownerOf} />
            ))}

            <PastMerges entityType="account" version={scanKey} />
        </div>
    );
}
