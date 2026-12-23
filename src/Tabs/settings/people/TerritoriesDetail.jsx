// settings/people/TerritoriesDetail.jsx
import React, { useState, useEffect, useRef, useMemo } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useApp } from '../../../AppContext';
import { dbWrite, requestOrg, stillOrg } from '../../../utils/storage';
import { putSettings, writeSettings, takeLatestSettings, settingsSaid } from '../shared/saveSettings.js';
import { revsAfter, listChanged } from '../../../utils/settingsRevs.js';
// A stale refusal whose latest list already holds what was sent is an earlier press that landed (state §0.265).
import { listHolds } from '../../../utils/settingsRevs.js';
// Only the server's own refusal is "not"; any other answer may have written (state §0.264, the unknown-save rule, Part 5).
import { maybeSaid, thrownSaid, failureWords } from '../../../utils/refusalWords.js';
import { T } from '../shared/tokens.js';
import { roleLabelOf } from '../../../utils/roles.js';
import { UserAvatar } from '../shared/ui.jsx';
// The owner a territory holds that the select's list leaves out, drawn as itself and disabled, and what an Assign owner
// press writes — an untouched Save kept the id and wrote 'Unassigned' over its name and status (state §0.321).
import { ownerOf, heldOwnerLabel, ownerPatchOf } from '../../../utils/territoryOwner.js';
import { parseCsv, readCsvFile, NOT_UTF8 } from '../../../utils/csvCells.js';   // the one CSV parser (state §0.332); a file not UTF-8 refused (§0.337)
import { planTerritoryImport, territoryImportWords } from '../../../utils/territoryImport.js';   // each row by its row in the file (state §0.337)
import { asHeld } from '../../../utils/columnFit.js';
import { holdsMember, withoutMember } from '../../../utils/teamMembership.js';
import { heldByTerritory, namesTerritory, territoryFigures } from '../../../utils/territoryFigures.js';
import { usd } from '../../../utils/quarterFigures.js';
import { unarchived } from '../../../utils/pickLink.js';
import { areRead, unreadWords } from '../../../utils/listLoads.js';

// A rep loop's words (state §0.264, the unknown-save rule, Part 5): the rows the server refused apart from the rows
// whose answer proved nothing — those may have been updated, never "did not update" (guide §18b134 rule 11).
const sentence = (s) => (/[.!?)]$/.test(s) ? s : `${s}.`);
const userRowsWords = (lead, refused, maybe) => {
    const parts = [];
    // The refused alone keep their words as they were; a full stop only before the may-have sentence.
    if (refused.length) { const w = `${lead}, but ${refused.length} user record(s) did not update: ${refused.join('; ')}`; parts.push(maybe.length ? sentence(w) : w); }
    if (maybe.length) parts.push(`${refused.length ? '' : `${lead}, but `}${maybeSaid(`${maybe.length} user record(s)`, 'updated', maybe.join('; '), true)}`);
    return parts.join(' ');
};

const TerritoryModal = ({ mode, territory, settings, setSettings, onStale, onClose }) => {
    // mode: 'new' | 'edit' | 'owner' | 'reps' | 'rule'
    const allUsers   = (settings.users || []).filter(u => u.name);
    // The list this window builds from and its token, one matched set taken when it opened (state §0.225): a save
    // another tab landed since is refused, never overwritten. Re-based from this window's own landed save, and from
    // the latest after a refusal.
    const [base, setBase] = useState(() => ({ list: settings.territories || [], rev: settings.revs?.territories ?? null }));
    const territories = base.list;
    // A new territory keeps one id for this opening of the window (state §0.264, the unknown-save rule, Part 5): a press
    // after an answer that proved nothing sends the same entry again — it minted `terr_${Date.now()}` on every press.
    const newTerrId = useRef(null);
    if (mode === 'new' && !newTerrId.current) newTerrId.current = `terr_${Date.now()}`;
    // What a press whose answer proved nothing sent (state §0.265): a later press refused as stale finds it on the latest
    // list when that press landed.
    const maybeSent = useRef(null);
    // Whose rows this window has written, or may have (state §0.408): a save after a member's refusal carries them too.
    const moved = useRef(new Set());
    const unsure = useRef(new Set());   // of those, whose last answer proved nothing: sent again, whatever this copy says

    const [name,    setName]    = useState(territory?.name    || '');
    const [parent,  setParent]  = useState(territory?.parent  || '');
    const [rule,    setRule]    = useState(territory?.rule    || '');
    const [ownerId, setOwnerId] = useState(territory?.ownerId || '');
    const [repIds,  setRepIds]  = useState(territory?.repIds  || []);
    const [saving,  setSaving]  = useState(false);
    const [err,     setErr]     = useState('');
    // One close for Escape, the backdrop, × and Cancel (state §0.232): a territory changed asks "Discard changes?";
    // nothing while its save is out.
    const [opened] = useState(() => JSON.stringify([territory?.name || '', territory?.parent || '', territory?.rule || '', territory?.ownerId || '', territory?.repIds || []]));
    const requestClose = useLocalLayer(true, { onClose, dirty: JSON.stringify([name, parent, rule, ownerId, repIds]) !== opened, busy: saving });

    const owners = allUsers; // any user can own a territory
    const heldOwner = heldOwnerLabel(ownerId, territory, settings.users);   // drawn as itself, disabled (state §0.321)
    const reps   = allUsers;
    // A list may hold a member by the Clerk id of before they had an app id: read as them, never written (guide §18b112 rule 5).
    const toggleRep = (u) => setRepIds(prev => holdsMember(prev, u) ? withoutMember(prev, u) : [...prev, u.id]);

    const save = async () => {
        if ((mode === 'new' || mode === 'edit') && !name.trim()) { setErr('Name is required.'); return; }
        setSaving(true); setErr('');
        try {
            let updatedUsers = [...allUsers];
            // What this press sends, as the entry's id and the keys it changes (state §0.265): built onto a list by `withPress`
            // — this window's list, or the latest after a stale refusal.
            const targetId = mode === 'new' ? newTerrId.current : territory.id;
            let patch = {};
            if (mode === 'new') {
                patch = { id:newTerrId.current, name:name.trim(), parent:parent.trim(), rule:rule.trim(), ownerId, repIds, status: ownerId ? 'Active' : 'Unassigned' };
            } else if (mode === 'edit') {
                patch = { name:name.trim(), parent:parent.trim() };
                // Sync rename onto users
                updatedUsers = allUsers.map(u => heldByTerritory(u, territory, territories) || moved.current.has(u.id) ? { ...u, territory: asHeld(name, 'users.territory') } : u);
            } else if (mode === 'rule') {
                patch = { rule:rule.trim() };
            } else if (mode === 'owner') {
                patch = ownerPatchOf(ownerId, territory, settings.users);
            } else if (mode === 'reps') {
                patch = { repIds };
                // A member's profile names one territory; a list may hold them on several (state §0.408). One added here is
                // given this one's name, one held before only where their profile names no list they are on. One taken off is
                // cleared, unless their profile names another territory on the list.
                const here = asHeld(territory.name, 'users.territory');
                updatedUsers = allUsers.map(u => {
                    const was = holdsMember(territory.repIds, u);
                    if (repIds.includes(u.id)) {
                        const placed = was && territories.some(t => holdsMember(t.repIds, u) && namesTerritory(u, t));
                        return here && !placed ? { ...u, territory: here } : u;
                    }
                    const elsewhere = !namesTerritory(u, territory) && territories.some(t => namesTerritory(u, t));
                    return (was || moved.current.has(u.id)) && !holdsMember(repIds, u) && u.territory && !elsewhere ? { ...u, territory: '' } : u;
                });
            }
            // A new territory the list already holds — this window's earlier press landed and the latest was taken after a
            // stale refusal — is that entry, never a second one (state §0.264); any other press changes its keys on its entry.
            const withPress = (list) => (mode === 'new' && !list.some(t => t.id === targetId) ? [...list, patch]
                : list.map(t => t.id === targetId ? (mode === 'new' ? patch : { ...t, ...patch }) : t));
            const sent = { id: targetId, ...patch };
            let updatedTerritories = withPress(territories);

            const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
            let w = await writeSettings({ territories: updatedTerritories }, { territories: base.rev });
            if (!stillOrg(askedOrg)) return;
            let latest, took = false;
            if (w.stale) {
                // A press before this one landed though its answer proved nothing (state §0.265): the refusal is the token
                // that press moved. The latest list holds the territory as this press sends it — the save is in: on to the
                // rep rows (a rename's among them), nothing written again — or as that press sent it, changed in the window
                // since: this press is made once more on the latest list, with its token.
                latest = await takeLatestSettings(setSettings); took = true;
                const held = latest?.territories || [];
                if (latest && listHolds(held, sent)) { updatedTerritories = held; w = { ok: true, revs: { territories: latest.revs?.territories ?? null } }; }
                else if (latest && listHolds(held, maybeSent.current)) {
                    // The latest list with this press made on it, and that list's token: one set, as the window's own base is.
                    const onLatest = { list: withPress(held), rev: latest.revs?.territories ?? null };
                    updatedTerritories = onLatest.list;
                    w = await writeSettings({ territories: onLatest.list }, { territories: onLatest.rev });
                    if (!stillOrg(askedOrg)) return;
                    if (w.stale) took = false;   // refused again: the latest is read once more
                }
            }
            // Another change landed first (state §0.225 — J-B8): the page takes the latest and no member row is sent. An
            // edit closes and the page says so; a new territory stays open on the latest list, its next Save that list's.
            if (w.stale) {
                if (!took) latest = await takeLatestSettings(setSettings);
                const words = latest ? listChanged('territory') : w.error;
                if (mode !== 'new') { onStale(words); onClose(); return; }
                if (latest) setBase({ list: latest.territories || [], rev: latest.revs?.territories ?? null });
                setErr(words);
                return;
            }
            if (!w.ok) {
                // An answer that proves nothing may have saved the territory (state §0.264, the unknown-save rule, Part 5):
                // the window stays open with what was typed and its kept id, no rep sent; the server's own refusal as before.
                if (w.unknown) maybeSent.current = sent;   // a later press refused as stale looks for it (state §0.265)
                setErr(w.unknown ? maybeSaid('The territory', 'saved', w.error) : (w.error || 'Save failed.'));
                return;
            }
            setBase({ list: updatedTerritories, rev: w.revs.territories ?? null });

            // Persist changed users. A member whose row did not update is reported by name; one that did is kept as
            // the server answered it — the roster is mapped by id, never replaced from this window's copy, which
            // leaves out a member with no name (state §0.225 — JB2-7).
            const changedUsers = updatedUsers.filter((u, i) => allUsers[i] && (u.territory !== allUsers[i].territory || unsure.current.has(u.id)));
            // One whose answer proved nothing may have updated (state §0.264): said apart from the refused.
            const failed = [], maybe = [];
            const answered = new Map();
            for (const u of changedUsers) {
                if (!stillOrg(askedOrg)) return;   // the next PUT would carry the new org's token
                const r = await dbWrite('/.netlify/functions/users', { method:'PUT', body: JSON.stringify({ id: u.id, territory: u.territory ?? '' }) });
                if (r.ok || r.unknown) moved.current.add(u.id);
                if (r.unknown) unsure.current.add(u.id); else if (r.ok) unsure.current.delete(u.id);
                if (!r.ok) (r.unknown ? maybe : failed).push(`${u.name || u.id}: ${r.error}`);
                else answered.set(u.id, r.data?.user || u);
            }
            if (!stillOrg(askedOrg)) return;

            if (failed.length || maybe.length) {
                setErr(userRowsWords('Territory saved', failed, maybe));
                setSettings(prev => ({ ...prev, territories: updatedTerritories, revs: revsAfter(prev.revs, w.revs) }));
                // The rows that did land, in the roster too (state §0.408): the next Save sends only the others.
                setSettings(prev => ({ ...prev, users: (prev.users || []).map(u => answered.get(u.id) ?? u) }));
                return;
            }
            setSettings(prev => ({
                ...prev,
                territories: updatedTerritories,
                revs: revsAfter(prev.revs, w.revs),
                users: (prev.users || []).map(u => answered.has(u.id) ? answered.get(u.id) : u),
            }));
            onClose();
        } catch(e) {
            setErr(thrownSaid(e, 'The territory'));
        } finally { setSaving(false); }
    };

    const title = { new:'New territory', edit:'Edit territory', owner:'Assign owner', reps:'Assign reps', rule:'Edit rule' }[mode];
    const inp = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, background:T.surface, fontFamily:T.sans, outline:'none', boxSizing:'border-box' };
    const lbl = { display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 };
    const sel = { ...inp, cursor:'pointer' };
    const parentOptions = [...new Set(territories.map(t => t.parent).filter(Boolean))];

    return (
        <div style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center' }} onClick={requestClose}>
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, width:460, maxHeight:'88vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 8px 32px rgba(42,38,34,0.18)', fontFamily:T.sans }} onClick={e=>e.stopPropagation()}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:`1px solid ${T.border}`, flexShrink:0, background:T.surface }}>
                    <div style={{ fontSize:15, fontWeight:700, color:T.ink }}>{title}</div>
                    <button onClick={requestClose} style={{ background:'none', border:'none', fontSize:18, color:T.inkMuted, cursor:'pointer' }}>×</button>
                </div>
                {/* The box clips and only the body scrolls, so the scrollbar keeps the rounded corners (state §0.213). */}
                <div style={{ padding:'20px', display:'flex', flexDirection:'column', gap:14, flex:'1 1 auto', minHeight:0, overflowY:'auto' }}>
                    {(mode === 'new' || mode === 'edit') && <>
                        <div>
                            <label style={lbl}>Territory name *</label>
                            <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. NAM West" style={inp} autoFocus/>
                        </div>
                        <div>
                            <label style={lbl}>Parent territory</label>
                            <input value={parent} onChange={e=>setParent(e.target.value)}
                                placeholder={parentOptions.length ? parentOptions.join(', ') : 'e.g. NAM, EMEA'}
                                list="parent-opts" style={inp}/>
                            <datalist id="parent-opts">{parentOptions.map(p=><option key={p} value={p}/>)}</datalist>
                        </div>
                    </>}
                    {mode === 'rule' && (
                        <div>
                            <label style={lbl}>Assignment rule</label>
                            <input value={rule} onChange={e=>setRule(e.target.value)}
                                placeholder='e.g. State ∈ {CA, OR, WA}' style={inp} autoFocus/>
                            <div style={{ fontSize:11, color:T.inkMuted, marginTop:5 }}>Descriptive — used for display and routing reference only.</div>
                        </div>
                    )}
                    {mode === 'owner' && (
                        <div>
                            <label style={lbl}>Territory owner</label>
                            {/* An owner held by their Clerk id shows as their own option (state §0.222, as TeamsDetail's
                                Manager); an untouched Save sends the id as held (state §0.321). */}
                            <select value={ownerOf(ownerId, owners)?.id ?? ownerId} onChange={e=>setOwnerId(e.target.value)} style={sel} autoFocus>
                                <option value="">— Unassigned —</option>
                                {heldOwner && <option value={ownerId} disabled>{heldOwner}</option>}
                                {owners.map(u => <option key={u.id} value={u.id}>{u.name} · {roleLabelOf(u.userType||u.role)}</option>)}
                            </select>
                        </div>
                    )}
                    {mode === 'reps' && (
                        <div>
                            <label style={lbl}>Sales reps ({reps.filter(u => holdsMember(repIds, u)).length} assigned)</label>
                            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, maxHeight:220, overflowY:'auto', padding:8, border:`1px solid ${T.border}`, borderRadius:T.r }}>
                                {reps.map(u => {
                                    const selected = holdsMember(repIds, u);
                                    return (
                                        <div key={u.id} onClick={()=>toggleRep(u)}
                                            style={{ display:'flex', alignItems:'center', gap:7, padding:'6px 8px', borderRadius:4, cursor:'pointer', background: selected ? 'rgba(58,90,122,0.08)' : T.surface2, border: selected ? `1px solid rgba(58,90,122,0.25)` : `1px solid ${T.border}`, userSelect:'none' }}>
                                            <span style={{ width:14, height:14, borderRadius:3, border: selected?'none':`1.5px solid ${T.border}`, background: selected?T.info:'transparent', display:'inline-flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                                {selected && <span style={{ color:'#fff', fontSize:9, fontWeight:700 }}>✓</span>}
                                            </span>
                                            <div>
                                                <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{u.name}</div>
                                                <div style={{ fontSize:10.5, color:T.inkMuted }}>{roleLabelOf(u.userType||u.role)}</div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    {err && <div style={{ fontSize:12, color:T.danger, fontWeight:600 }}>{err}</div>}
                </div>
                <div style={{ display:'flex', justifyContent:'flex-end', gap:8, padding:'14px 20px', borderTop:`1px solid ${T.border}`, flexShrink:0, background:T.surface }}>
                    <button onClick={requestClose} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                    <button onClick={save} disabled={saving} style={{ padding:'7px 16px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:T.sans, opacity:saving?0.7:1 }}>
                        {saving ? 'Saving…' : 'Save'}
                    </button>
                </div>
            </div>
        </div>
    );
};

// The table's columns, its header's and every row's (state §0.408, guide §18b221 rule 7): the name keeps a floor, the rule
// gives way first.
const TERR_COLS = '24px minmax(110px, 1fr) minmax(0, 80px) minmax(0, 1fr) 70px 96px minmax(0, 140px) 40px 88px 28px';
export const TerritoriesDetail = ({ settings, setSettings, onBack }) => {
    const { showConfirm, accounts, opportunities, activeOrgId, loads } = useApp();
    const allUsers    = (settings.users || []).filter(u => u.name);
    const territories = settings.territories || [];

    const [openTerrKebab, setOpenTerrKebab] = useState(null);
    const [modal,         setModal]         = useState(null); // { mode, territory }
    // A refused delete had no surface at all: its settings PUT was checked with
    // `if (res.ok)` and did nothing on failure, and the rep cascade was only
    // console.error'd (state §0.109). Both are reported here, above the table.
    const [deleteErr,     setDeleteErr]     = useState('');
    // An edit window refused because another change landed first closes; its words show here (state §0.225 — J-B8).
    const [listNote,      setListNote]      = useState('');
    // What an import says, until its ✕ (state §0.408): { words, bad }, or null. The button waits while one is out.
    const [importNote,    setImportNote]    = useState(null);
    const [importing,     setImporting]     = useState(false);
    // Escape closes a territory's ⋯ menu, the one on top only (state §0.232).
    useLocalLayer(openTerrKebab !== null, { onClose: () => setOpenTerrKebab(null) });

    React.useEffect(() => {
        if (openTerrKebab === null) return;
        const h = () => setOpenTerrKebab(null);
        document.addEventListener('click', h);
        return () => document.removeEventListener('click', h);
    }, [openTerrKebab]);

    const openModal = (mode, territory = null) => { setOpenTerrKebab(null); setDeleteErr(''); setListNote(''); setImportNote(null); setModal({ mode, territory }); };

    const handleImportCSV = () => {
        // The org whose territories the file is merged into (state §0.175): after a
        // switch the merged list — the last org's — would replace the new org's.
        const askedOrg = requestOrg();
        // The token of that list (state §0.225): an import merged into a list another tab has changed since is refused.
        const listRev = settings.revs?.territories ?? null;
        setDeleteErr(''); setListNote(''); setImportNote(null);
        const refuse = (words) => setImportNote({ words, bad: true });
        const input = document.createElement('input');
        input.type = 'file'; input.accept = '.csv,text/csv';
        input.onchange = async (ev) => {
            const file = ev.target.files?.[0];
            if (!file) return;
            try {
                // A file not UTF-8 is refused, nothing sent (state §0.337; Jeff, 7 Dec: "Refuse in words"), decided by its
                // bytes (readCsvFile).
                const text = await readCsvFile(file);
                if (!stillOrg(askedOrg)) return;
                if (text === null) { refuse(NOT_UTF8); return; }
                // The one CSV parser (state §0.332, src/utils/csvCells.js): cells trimmed, a quoted line break kept in its
                // cell; each row by its row in the file (src/utils/territoryImport.js, state §0.337) — a name too long
                // refused before anything is sent, a row with no name said.
                const plan = planTerritoryImport(parseCsv(text), territories);
                if (plan.error) { refuse(plan.error); return; }
                if (plan.refused.length) { refuse(['Nothing was imported.', ...plan.refused].join(String.fromCharCode(10))); return; }
                if (!plan.added && !plan.updated) { refuse(territoryImportWords(plan)); return; }   // nothing to send
                const updated = plan.list;
                setImporting(true);
                const w = await writeSettings({ territories: updated }, { territories: listRev });
                if (!stillOrg(askedOrg)) return;
                if (w.ok) { setSettings(prev => ({ ...prev, territories: updated, revs: revsAfter(prev.revs, w.revs) })); setImportNote({ words: territoryImportWords(plan), bad: false }); }
                else if (w.stale) {
                    // Not re-applied (state §0.225): the page takes the latest; choosing the file again imports it on that.
                    const latest = await takeLatestSettings(setSettings);
                    refuse(latest ? listChanged('territory') : `Import failed to save — ${w.error}`);
                }
                // An answer that proves nothing may have imported them (state §0.264, the unknown-save rule, Part 5): said so.
                // Choosing the file again after one that landed is refused as stale and the page takes the latest; chosen
                // once more, its rows merge by name onto that list — no second copy of a territory.
                else refuse(w.unknown ? maybeSaid('The territories', 'imported', w.error, true) : `Import failed to save — ${w.error}`);
            } catch (e) {
                console.error('territory CSV import', e);
                if (stillOrg(askedOrg)) refuse('Could not import the CSV. Please check the format.');
            } finally { setImporting(false); }
        };
        input.click();
    };

    const handleDelete = (tr) => {
        setOpenTerrKebab(null);
        showConfirm(`Delete territory "${tr.name}"? Its members are taken out of it. This cannot be undone.`, async () => {
            const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
            const updatedTerritories = territories.filter(t => t.id !== tr.id);
            const terrRev = settings.revs?.territories ?? null;   // the token of the list it is built from (state §0.225)
            const reps = allUsers.filter(u => heldByTerritory(u, tr, territories));
            setDeleteErr(''); setListNote(''); setImportNote(null);
            let answer, gone = false;
            try {
                answer = await putSettings({ territories: updatedTerritories }, { territories: terrRev });   // throws on non-2xx
            } catch (e) {
                // Another change landed first (state §0.225): the page takes the latest and says so.
                if (e.stale) {
                    const latest = await takeLatestSettings(setSettings);
                    // The territory no longer on the latest list (state §0.265): a Delete before this one landed though its
                    // answer proved nothing — the refusal is the token it moved — or another's. It is gone: its reps are
                    // cleared as a landed Delete clears them, the copy already the latest.
                    if (latest && !(latest.territories || []).some(t => t.id === tr.id)) gone = true;
                    else if (latest) { setDeleteErr(listChanged('territory')); return; }
                }
                // Only the server's own refusal is "not deleted"; any other answer is putSettings' may-have sentence, the
                // territory left on the list and no rep sent (state §0.264, the unknown-save rule, Part 5).
                if (!gone) { setDeleteErr(settingsSaid(e, (x) => `Territory not deleted — ${failureWords(x)}`)); return; }
            }
            if (!gone) setSettings(prev => ({ ...prev, territories: updatedTerritories, revs: revsAfter(prev.revs, answer?.revs) }));
            // The territory is gone; now the rep rows. One that did not update is
            // reported by name, not logged.
            const cleared = new Set(), failed = [], maybe = [];
            for (const u of reps) {
                if (!stillOrg(askedOrg)) return;
                const rc = await dbWrite('/.netlify/functions/users', { method:'PUT', body: JSON.stringify({ id: u.id, territory: '' }) });
                // An answer that proves nothing may have cleared the row (state §0.264): said apart from the refused.
                if (rc.ok) cleared.add(u.id); else (rc.unknown ? maybe : failed).push(`${u.name || u.id}: ${rc.error}`);
            }
            if (!stillOrg(askedOrg)) return;
            setSettings(prev => ({
                ...prev,
                users: (prev.users || []).map(u => cleared.has(u.id) ? { ...u, territory: '' } : u),
            }));
            if (failed.length || maybe.length) setDeleteErr(userRowsWords('Territory deleted', failed, maybe));
        });
    };

    // Live stats
    const unassignedCount = territories.filter(t => !t.ownerId && t.status !== 'Active').length;
    const totalCount      = territories.length;

    // Resolve owner display from live users
    const resolveOwner = (tr) => {
        if (tr.ownerId) {
            const u = ownerOf(tr.ownerId, allUsers);   // by app id or Clerk id, as the Assign owner window reads it (state §0.321)
            return u ? { name: u.name, found: true } : { name: tr.owner || 'Unassigned', found: false };
        }
        return { name: tr.owner || 'Unassigned', found: false };
    };

    // The members its list holds, each once, as Assign reps ticks them; an entry with no list, its stored number.
    const repCount = (tr) => Array.isArray(tr.repIds) ? allUsers.filter(u => holdsMember(tr.repIds, u)).length : (tr.reps || 0);

    // Counted, never stored (state §0.408); a column whose list was not read is a dash, and the line above the table says why.
    const figures = useMemo(() => territoryFigures(settings.territories || [], settings.users, unarchived(accounts), opportunities, { orgId: activeOrgId }),
        [settings.territories, settings.users, accounts, opportunities, activeOrgId]);
    const accountsRead = areRead(loads, ['accounts']), dealsRead = areRead(loads, ['opportunities']);
    const unread = unreadWords(loads, ['accounts', 'opportunities']);

    return (
    <div style={{ fontFamily:T.sans }}>
        {modal && (
            <TerritoryModal
                mode={modal.mode}
                territory={modal.territory}
                settings={settings}
                setSettings={setSettings}
                onStale={setListNote}
                onClose={() => setModal(null)}/>
        )}

        {/* Breadcrumb */}
        <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, color:T.inkMuted, marginBottom:10 }}>
            <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>Settings</button>
            <span>/</span>
            <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>People & Teams</button>
            <span>/</span>
            <span style={{ color:T.ink, fontWeight:600 }}>Territories</span>
        </div>

        {/* Title band */}
        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:16, borderBottom:`1px solid ${T.border}`, marginBottom:20 }}>
            <div style={{ borderLeft:`3px solid ${T.goldInk}`, paddingLeft:10 }}>
                <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.3 }}>Territories</div>
                <div style={{ fontSize:13, color:T.inkMid, marginTop:3, display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                    <span>Sales territory definitions and rep assignments</span>
                    <span style={{ color:T.inkMuted }}>•</span>
                    <span style={{ color:T.ok, fontWeight:600 }}>✓</span>
                    <span>
                        {totalCount} territor{totalCount!==1?'ies':'y'}
                        {unassignedCount > 0 && <> · <span style={{ color:T.warn, fontWeight:600 }}>{unassignedCount} unassigned</span></>}
                    </span>
                </div>
            </div>
            <div style={{ display:'flex', gap:8 }}>
                <button onClick={handleImportCSV} disabled={importing} style={{ padding:'7px 14px', opacity:importing?0.7:1, background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                    onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                    onMouseLeave={e=>e.currentTarget.style.background=T.surface}>{importing ? 'Importing…' : 'Import CSV'}</button>
                <button onClick={() => openModal('new')}
                    style={{ padding:'7px 16px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:T.sans }}>
                    New territory
                </button>
            </div>
        </div>

        {deleteErr && (
            <div role="alert" style={{ padding:'10px 14px', marginBottom:14, background:'rgba(156,58,46,0.08)', border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger, fontSize:12.5 }}>
                {deleteErr}
            </div>
        )}
        {listNote && (
            <div role="alert" style={{ padding:'10px 14px', marginBottom:14, background:'rgba(156,58,46,0.08)', border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger, fontSize:12.5 }}>
                {listNote}
            </div>
        )}
        {importNote && (
            <div role={importNote.bad ? 'alert' : 'status'} style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'10px 14px', marginBottom:14, background: importNote.bad ? 'rgba(156,58,46,0.08)' : 'rgba(184,115,51,0.10)', border:`1px solid ${importNote.bad ? T.danger : T.border}`, borderRadius:T.r, color: importNote.bad ? T.danger : T.ink, fontSize:12.5 }}>
                <span style={{ flex:1, whiteSpace:'pre-line' }}>{importNote.words}</span>
                <button onClick={() => setImportNote(null)} aria-label="Close" style={{ background:'none', border:'none', color:T.inkMuted, cursor:'pointer', fontSize:13, padding:0 }}>✕</button>
            </div>
        )}

        {/* Territory table */}
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8 }}>
            <div style={{ padding:'12px 16px 8px', borderBottom:`1px solid ${T.border}` }}>
                <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>All territories</div>
                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>Click any row to edit its rule, owner, and rep assignments.{unread && ` ${unread}`}</div>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:TERR_COLS, gap:8, padding:'8px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}` }}>
                {['','TERRITORY','PARENT','RULE','ACCOUNTS','PIPELINE','OWNER','REPS','STATUS',''].map((h,i) => (
                    <div key={i} style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', fontFamily:T.sans }}>{h}</div>
                ))}
            </div>
            {territories.length === 0 ? (
                <div style={{ padding:'32px 16px', textAlign:'center', color:T.inkMuted, fontSize:13 }}>
                    No territories yet. Click <b>New territory</b> to create your first.
                </div>
            ) : territories.map((tr, i) => {
                const owner    = resolveOwner(tr);
                const isActive = owner.found || tr.status === 'Active';
                return (
                <div key={tr.id}
                    style={{ display:'grid', gridTemplateColumns:TERR_COLS, gap:8, padding:'10px 16px', borderBottom: i<territories.length-1 ? `1px solid ${T.border}` : 'none', alignItems:'center', cursor:'pointer', transition:'background 80ms' }}
                    onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                    onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                    onClick={() => openModal('edit', tr)}>
                    <span style={{ color:T.border, fontSize:14, cursor:'grab' }} onClick={e=>e.stopPropagation()}>⠿</span>
                    <div style={{ minWidth:0, overflowWrap:'anywhere', fontSize:13, fontWeight:700, color:T.ink }}>{tr.name}</div>
                    <div style={{ minWidth:0, overflowWrap:'anywhere', fontSize:12, color:T.inkMuted }}>{tr.parent || '—'}</div>
                    <div style={{ overflow:'hidden' }}>
                        {tr.rule
                            ? <span style={{ display:'inline-block', padding:'2px 6px', background:'rgba(58,90,122,0.08)', border:`1px solid rgba(58,90,122,0.15)`, borderRadius:3, fontFamily:'ui-monospace,Menlo,monospace', fontSize:10.5, color:T.info, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis', maxWidth:'100%' }}>{tr.rule}</span>
                            : <span style={{ fontSize:11.5, color:T.border, fontStyle:'italic' }}>No rule set</span>}
                    </div>
                    <div style={{ fontSize:13, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{accountsRead ? figures[i].accounts : '—'}</div>
                    <div style={{ minWidth:0, overflowWrap:'anywhere', fontSize:13, fontWeight:600, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{dealsRead ? usd(figures[i].openArr) : '—'}</div>
                    <div style={{ display:'flex', alignItems:'center', gap:6, minWidth:0 }}>
                        {owner.found
                            ? <UserAvatar name={owner.name} size={20}/>
                            : <span style={{ width:20, height:20, borderRadius:'50%', background:T.border, display:'inline-block', flexShrink:0 }}/>}
                        <span style={{ fontSize:12, color: isActive ? T.inkMid : T.inkMuted, fontStyle: isActive ? 'normal' : 'italic', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{owner.name}</span>
                    </div>
                    <div style={{ fontSize:13, color:T.ink }}>{repCount(tr)}</div>
                    <span style={{ display:'inline-block', padding:'2px 7px', borderRadius:10, fontSize:11, fontWeight:700,
                        background: isActive ? 'rgba(77,107,61,0.12)' : 'rgba(184,115,51,0.12)',
                        color: isActive ? T.ok : T.warn }}>
                        {isActive ? 'Active' : 'Unassigned'}
                    </span>
                    <div style={{ position:'relative' }} onClick={e=>e.stopPropagation()}>
                        <button onClick={e => { e.stopPropagation(); setOpenTerrKebab(openTerrKebab === tr.id ? null : tr.id); }}
                            style={{ background:'none', border:'none', color:T.inkMuted, fontSize:16, cursor:'pointer', padding:'2px 4px', lineHeight:1, borderRadius:T.r }}
                            onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                            onMouseLeave={e=>e.currentTarget.style.background='none'}>⋯</button>
                        {openTerrKebab === tr.id && (
                            <div onClick={e=>e.stopPropagation()}
                                style={{ position:'absolute', right:0, bottom:'100%', marginBottom:4, zIndex:400, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', minWidth:180 }}>
                                {[
                                    { label:'Edit territory',   action: () => openModal('edit',  tr) },
                                    { label:'Assign owner',     action: () => openModal('owner', tr) },
                                    { label:'Assign reps',      action: () => openModal('reps',  tr) },
                                    { label:'Edit rule',        action: () => openModal('rule',  tr) },
                                    { label:'Delete territory', action: () => handleDelete(tr), danger: true },
                                ].map((item, mi) => (
                                    <button key={mi} onClick={item.action}
                                        style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop: mi>0?`1px solid ${T.border}`:'none', textAlign:'left', fontSize:13, color:item.danger?T.danger:T.ink, cursor:'pointer', fontFamily:T.sans }}
                                        onMouseEnter={e=>e.currentTarget.style.background=item.danger?'rgba(156,58,46,0.06)':T.surface2}
                                        onMouseLeave={e=>e.currentTarget.style.background='none'}>
                                        {item.label}
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                </div>
                );
            })}
        </div>
    </div>
    );
};
