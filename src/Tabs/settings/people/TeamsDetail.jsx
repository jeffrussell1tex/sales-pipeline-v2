// settings/people/TeamsDetail.jsx
import React, { useState, useEffect, useRef } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useApp } from '../../../AppContext';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../../../utils/storage';
import { putSettings, writeSettings, takeLatestSettings, settingsSaid, listToSend } from '../shared/saveSettings.js';
// Only the server's own refusal is "not"; any other answer may have written (state §0.264, the unknown-save rule, Part 5).
import { maybeSaid, thrownSaid, failureWords } from '../../../utils/refusalWords.js';
// A teams save names the token its list was read with, and a stale refusal takes the latest (state §0.225).
import { revsAfter, listChanged } from '../../../utils/settingsRevs.js';
// A stale refusal whose latest list already holds what was sent is an earlier press that landed (state §0.265).
import { listHolds } from '../../../utils/settingsRevs.js';
import { T } from '../shared/tokens.js';
import { UserAvatar } from '../shared/ui.jsx';
import HeldSelect from '../../../components/ui/HeldSelect.jsx';
// A team is one record (state §0.222): a list's entries read as the members they name, a save sends only what it
// changes, and no new team takes a name another has.
import { holdsMember, namesMember, withoutMember, teamNameRefused, teamSaveMembers, rosterAfterTeamSave, rosterNamed } from '../../../utils/teamMembership.js';
// Assign lists a member once, by app id, on the team picked and on no other (state §0.225 — JB2-8).
import { teamsWithMemberOn, teamMemberIds } from '../../../utils/teamMembership.js';
// A member of a team saved in its window comes off every other list (state §0.408).
import { joinedOnce } from '../../../utils/teamMembership.js';
import { memberStatus } from './memberStatus.js';
import { ROLE_OPTIONS } from '../../../utils/roles.js';
import { quarterFigures, usd } from '../../../utils/quarterFigures.js';
import { paceWords, paceTone } from '../../../utils/quotaPace.js';
import { areRead, unreadWords } from '../../../utils/listLoads.js';

// Drawn in its pace's colour, as Sales Manager's (guide §18b184 rule 3): by the percent alone every team reads red for half a quarter.
const AttainBar = ({ pct, color }) => {
    return (
        <div style={{ display:'flex', alignItems:'center', gap:6 }}>
            <div style={{ width:60, height:5, background:T.border, borderRadius:3, overflow:'hidden', flexShrink:0 }}>
                <div style={{ width:`${Math.min(pct,100)}%`, height:'100%', background:color, borderRadius:3 }}/>
            </div>
            <span style={{ fontSize:11.5, fontWeight:700, color, fontFamily:'ui-monospace,Menlo,monospace', minWidth:28 }}>{pct}%</span>
        </div>
    );
};

// A member loop's words (state §0.264, the unknown-save rule, Part 5): the rows the server refused apart from the rows
// whose answer proved nothing — those may have been updated, never "did not update" (guide §18b134 rule 11).
const sentence = (s) => (/[.!?)]$/.test(s) ? s : `${s}.`);
const memberRowsWords = (lead, refused, maybe) => {
    const parts = [];
    // The refused alone keep their words as they were; a full stop only before the may-have sentence.
    if (refused.length) { const w = `${lead}, but ${refused.length} member record(s) did not update: ${refused.join('; ')}`; parts.push(maybe.length ? sentence(w) : w); }
    if (maybe.length) parts.push(`${refused.length ? '' : `${lead}, but `}${maybeSaid(`${maybe.length} member record(s)`, 'updated', maybe.join('; '), true)}`);
    return parts.join(' ');
};

const TEAM_COLORS = ['#2a2622','#4d6b3d','#3a5a7a','#7a6a48','#9c5a3a','#5e4e7a','#3a6a6a','#6b2a22','#3a5530','#7a4a6a'];

const TeamModal = ({ team, settings, setSettings, onSave, onStale, onClose }) => {
    // An invited member too (state §0.408): the Invite page sends an Admin here to add one. A manager is one with access.
    const allUsers  = (settings.users || []).filter(u => u.name && memberStatus(u) !== 'Deactivated');
    const managers  = allUsers.filter(u => {
        const r = (u.userType || u.role || '').toLowerCase();
        return u.active !== false && (r.includes('manager') || r.includes('admin'));
    });
    const territories = (settings.territories || []).map(t => t.name || t).filter(Boolean);
    const verticals   = (settings.verticalMarkets || settings.verticals || []).map(v => v.name || v).filter(Boolean);
    // The list and its token as the window opened (state §0.225 — J-B8): a save sends this list with this token, never a
    // newer copy's; it is re-based on the list it landed, or on the latest when a new team was refused as stale.
    const [base, setBase] = useState(() => ({ list: settings.teams || [], rev: settings.revs?.teams ?? null }));
    const teams       = base.list;

    const isEdit = !!team;
    // A new team keeps one id for this opening of the window (state §0.264, the unknown-save rule, Part 5): a press after
    // an answer that proved nothing sends the same entry again — it minted `team_${Date.now()}` on every press.
    const newTeamId = useRef(null);
    if (!isEdit && !newTeamId.current) newTeamId.current = `team_${Date.now()}`;
    // The team as a press whose answer proved nothing sent it (state §0.265): a later press refused as stale finds it on
    // the latest list when that press landed.
    const maybeSent = useRef(null);
    // What this window's landed saves left (state §0.408), and whose row's answer proved nothing: a save made again undoes both.
    const landed = useRef([]), unsure = useRef(new Set());
    const [name,       setName]       = useState(team?.name       || '');
    const [territory,  setTerritory]  = useState(team?.territory  || '');
    const [vertical,   setVertical]   = useState(team?.vertical   || '');
    const [managerId,  setManagerId]  = useState(team?.managerId  || '');
    // Whom the id names over every member: one made a Sales Rep or deactivated since is drawn by name, not offered (state §0.443).
    const heldManager = (settings.users || []).find(u => namesMember(managerId, u));
    const [repIds,     setRepIds]     = useState(team?.repIds     || []);
    // Who the grid offers: everyone but Managers and Admins, and one of those the list held as the window opened or holds now.
    const reps = allUsers.filter(u => {
        const r = (u.userType || u.role || '').toLowerCase();
        return (!r.includes('manager') && !r.includes('admin')) || holdsMember(team?.repIds, u) || holdsMember(repIds, u);
    });
    const [color,      setColor]      = useState(team?.color      || TEAM_COLORS[0]);
    const [saving,     setSaving]     = useState(false);
    const [err,        setErr]        = useState('');
    // One close for Escape, the backdrop, × and Cancel (state §0.232): a team changed since it opened asks "Discard
    // changes?"; nothing while its save is out — the window closed mid-save and lost a member's refusal.
    const [opened] = useState(() => JSON.stringify([team?.name || '', team?.territory || '', team?.vertical || '', team?.managerId || '', team?.repIds || [], team?.color || TEAM_COLORS[0]]));
    const requestClose = useLocalLayer(true, { onClose, dirty: JSON.stringify([name, territory, vertical, managerId, repIds, color]) !== opened, busy: saving });

    // A tick adds the member's app id; an untick takes them off by either id (state §0.222 — a list may hold a member by
    // the Clerk id it held before members had app ids; it is never written so).
    const toggleRep = (u) => setRepIds(prev => holdsMember(prev, u) ? withoutMember(prev, u) : [...prev, u.id]);

    const handleSave = async () => {
        if (!name.trim()) { setErr('Team name is required.'); return; }
        const id = isEdit ? team.id : newTeamId.current;
        const saved = { id, name: name.trim(), territory, vertical, managerId, repIds, color };
        // A new team the list already holds — this window's earlier press landed (its list re-based after a member's
        // failure, or the latest taken after a stale refusal) — is that entry, never a second one (state §0.264).
        const withSaved = (list) => joinedOnce(isEdit || list.some(t => t.id === id) ? list.map(t => t.id === id ? saved : t) : [...list, saved], { saved, users: allUsers });
        let updatedTeams = withSaved(teams);
        // No new team of a name another has (state §0.222 — Q8): the server's rule and words, checked here first.
        const nameRefused = teamNameRefused(updatedTeams, teams);
        if (nameRefused) { setErr(nameRefused.error); return; }
        setSaving(true); setErr('');
        try {
            // The member saves this save sends (state §0.222 — teamMembership.js teamSaveMembers): a member the list now
            // holds who is on another team joins; one the Admin took off, on this team, leaves; a changed territory or
            // vertical goes to the team's members. A holder of the team the list does not hold is left as they are — before
            // §0.222 every holder the list did not hold by app id was cleared — and a rename is the server's: it renames
            // every holder by id, an inactive one too.
            const sends = teamSaveMembers({ opened: isEdit ? team : null, landed: landed.current, unsure: unsure.current, saved, users: allUsers });

            // Persist to settings (teams + users). The list goes with the token the window opened with (state §0.225): a
            // save another landed first is refused — nothing written, no one renamed.
            const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
            let w = await writeSettings({ teams: updatedTeams }, { teams: base.rev });
            if (!stillOrg(askedOrg)) return;
            let latest, took = false;
            if (w.stale) {
                // A press before this one landed though its answer proved nothing (state §0.265): the refusal is the token
                // that press moved. The latest list holds this team as this press sends it — the save is in: on to the
                // member rows, nothing written again — or as that press sent it, changed in the window since: this team
                // is saved once more on the latest list, with its token. A rename was the server's when the list landed.
                latest = await takeLatestSettings(setSettings); took = true;
                const held = latest?.teams || [];
                if (latest && listHolds(held, saved)) { updatedTeams = held; w = { ok: true, revs: { teams: latest.revs?.teams ?? null } }; }
                else if (latest && listHolds(held, maybeSent.current)) {
                    // The latest list with this team on it, and that list's token: one set, as the window's own base is.
                    const onLatest = { list: withSaved(held), rev: latest.revs?.teams ?? null };
                    updatedTeams = onLatest.list;
                    w = await writeSettings({ teams: onLatest.list }, { teams: onLatest.rev });
                    if (!stillOrg(askedOrg)) return;
                    if (w.stale) took = false;   // refused again: the latest is read once more
                }
            }
            if (w.stale) {
                // The page takes the latest and says so (J-B8), and no member is sent anything: an edit closes, its words
                // on the page; a new team stays open on the latest list, so Save again sends it with that list's token.
                if (!took) latest = await takeLatestSettings(setSettings);
                const words = latest ? listChanged('team') : w.error;
                if (isEdit) { onStale(words); onClose(); return; }
                if (latest) setBase({ list: latest.teams || [], rev: latest.revs?.teams ?? null });
                setErr(words);
                return;
            }
            if (!w.ok) {
                // An answer that proves nothing may have saved the team (state §0.264, the unknown-save rule, Part 5): the
                // window stays open with what was typed and its kept id, no member sent; the server's own refusal as before.
                if (w.unknown) maybeSent.current = saved;   // a later press refused as stale looks for it (state §0.265)
                setErr(w.unknown ? maybeSaid('The team', 'saved', w.error) : (w.error || 'Save failed.'));
                return;
            }
            // The list landed: the window holds it with its new token, so a Save after a member's failure sends both.
            setBase({ list: updatedTeams, rev: w.revs.teams ?? null });
            landed.current.push(saved);

            // A member whose row did not update is reported by name; one that did is kept as the server answered it.
            // One whose answer proved nothing may have updated (state §0.264): said apart from the refused.
            const failed = [], maybe = [];
            const answered = new Map();
            for (const { u, body } of sends) {
                if (!stillOrg(askedOrg)) return;   // the next PUT would carry the new org's token
                const r = await dbWrite(`/.netlify/functions/users`, { method:'PUT', body: JSON.stringify(body) });
                if (r.unknown) unsure.current.add(u.id); else if (r.ok) unsure.current.delete(u.id);
                if (!r.ok) (r.unknown ? maybe : failed).push(`${u.name || u.id}: ${r.error}`);
                else answered.set(u.id, r.data?.user || { ...u, ...body });
            }
            if (!stillOrg(askedOrg)) return;

            setSettings(prev => ({ ...prev, teams: updatedTeams, revs: revsAfter(prev.revs, w.revs), users: rosterNamed(rosterAfterTeamSave(prev.users, answered, null), updatedTeams) }));
            if (failed.length || maybe.length) {
                setErr(memberRowsWords('Team saved', failed, maybe));
                return;                                  // stay open so the message is read
            }
            onSave(updatedTeams);
            onClose();
        } catch(e) {
            setErr(thrownSaid(e, 'The team'));
        } finally {
            setSaving(false);
        }
    };

    const inp = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, background:T.surface, fontFamily:T.sans, outline:'none', boxSizing:'border-box' };
    const sel = { ...inp, cursor:'pointer' };
    const lbl = { display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 };

    return (
        <div style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center' }}
            onClick={requestClose}>
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, width:520, maxHeight:'90vh', overflow:'hidden', display:'flex', flexDirection:'column', boxShadow:'0 8px 32px rgba(42,38,34,0.18)', fontFamily:T.sans }}
                onClick={e=>e.stopPropagation()}>
                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:`1px solid ${T.border}`, flexShrink:0, background:T.surface }}>
                    <div style={{ fontSize:15, fontWeight:700, color:T.ink }}>{isEdit ? 'Edit team' : 'New team'}</div>
                    <button onClick={requestClose} style={{ background:'none', border:'none', fontSize:18, color:T.inkMuted, cursor:'pointer', lineHeight:1 }}>×</button>
                </div>
                {/* The box clips and only the body scrolls, so the scrollbar keeps the rounded corners (state §0.213). */}
                <div style={{ padding:'20px', display:'flex', flexDirection:'column', gap:14, flex:'1 1 auto', minHeight:0, overflowY:'auto' }}>
                    <div>
                        <label style={lbl}>Team name *</label>
                        <input value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. SMB West" style={inp} autoFocus/>
                    </div>
                    <div>
                        <label style={lbl}>Manager</label>
                        <HeldSelect value={managers.find(u => namesMember(managerId, u))?.id ?? managerId} onChange={e=>setManagerId(e.target.value)} style={sel}
                            label={heldManager ? heldManager.name || 'A member' : 'Unknown member'} held={heldManager ? 'not an active Admin or Manager' : 'no longer a member'}>
                            <option value="">— Select manager —</option>
                            {managers.map(u => <option key={u.id} value={u.id}>{u.name} · {u.userType || u.role}</option>)}
                        </HeldSelect>
                        {managers.length === 0 && <div style={{ fontSize:11.5, color:T.warn, marginTop:4 }}>No Manager/Admin users found.</div>}
                    </div>
                    <div>
                        <label style={lbl}>Territory</label>
                        {territories.length > 0 ? (
                            <HeldSelect value={territory} onChange={e=>setTerritory(e.target.value)} style={sel} held="not in your territories">
                                <option value="">— None —</option>
                                {territories.map(t => <option key={t} value={t}>{t}</option>)}
                            </HeldSelect>
                        ) : (
                            <input value={territory} onChange={e=>setTerritory(e.target.value)} placeholder="e.g. NAM-West" style={inp}/>
                        )}
                    </div>
                    <div>
                        <label style={lbl}>Vertical</label>
                        {verticals.length > 0 ? (
                            <HeldSelect value={vertical} onChange={e=>setVertical(e.target.value)} style={sel} held="not in your verticals">
                                <option value="">— None —</option>
                                {verticals.map(v => <option key={v} value={v}>{v}</option>)}
                            </HeldSelect>
                        ) : (
                            <input value={vertical} onChange={e=>setVertical(e.target.value)} placeholder="e.g. Healthcare" style={inp}/>
                        )}
                    </div>
                    <div>
                        <label style={lbl}>Team color</label>
                        <div style={{ display:'flex', gap:8, flexWrap:'wrap', alignItems:'center' }}>
                            {TEAM_COLORS.map(c => (
                                <button key={c} onClick={()=>setColor(c)} style={{ width:24, height:24, borderRadius:'50%', background:c, border: color===c ? `3px solid ${T.ink}` : '2px solid transparent', cursor:'pointer', outline:'none', boxSizing:'border-box' }}/>
                            ))}
                            <div style={{ display:'flex', alignItems:'center', gap:6, marginLeft:4 }}>
                                <span style={{ width:4, height:18, borderRadius:2, background:color }}/>
                                <span style={{ fontSize:12, fontWeight:700, color:T.ink }}>{name || 'Preview'}</span>
                            </div>
                        </div>
                    </div>
                    <div>
                        <label style={lbl}>Members ({reps.filter(u => holdsMember(repIds, u)).length} selected)</label>
                        {reps.length === 0 ? (
                            <div style={{ fontSize:12, color:T.inkMuted }}>No members to add.</div>
                        ) : (
                            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:6, maxHeight:180, overflowY:'auto', padding:8, border:`1px solid ${T.border}`, borderRadius:T.r, background:T.surface }}>
                                {reps.map(u => {
                                    const selected   = holdsMember(repIds, u);
                                    const otherTeam  = (settings.teams||[]).find(t => t.id !== team?.id && holdsMember(t.repIds, u));
                                    const about      = [u.role !== 'User' && ROLE_OPTIONS.find(o => o.value === u.role)?.label, memberStatus(u) === 'Invited' && 'Invited'].filter(Boolean).join(' · ');
                                    return (
                                        <div key={u.id} onClick={() => toggleRep(u)}
                                            style={{ display:'flex', alignItems:'center', gap:7, padding:'6px 8px', borderRadius:4, cursor:'pointer', background: selected ? 'rgba(58,90,122,0.08)' : T.surface2, border: selected ? `1px solid rgba(58,90,122,0.25)` : `1px solid ${T.border}`, userSelect:'none' }}>
                                            <span style={{ width:14, height:14, borderRadius:3, border: selected ? 'none' : `1.5px solid ${T.border}`, background: selected ? T.info : 'transparent', display:'inline-flex', alignItems:'center', justifyContent:'center', flexShrink:0 }}>
                                                {selected && <span style={{ color:'#fff', fontSize:9, fontWeight:700 }}>✓</span>}
                                            </span>
                                            <div>
                                                <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{u.name}</div>
                                                {about && <div style={{ fontSize:10.5, color:T.inkMuted }}>{about}</div>}
                                                {otherTeam && <div style={{ fontSize:10.5, color:T.warn }}>In: {otherTeam.name}</div>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </div>
                    {err && <div style={{ fontSize:12, color:T.danger, fontWeight:600 }}>{err}</div>}
                </div>
                <div style={{ display:'flex', justifyContent:'flex-end', gap:8, padding:'14px 20px', borderTop:`1px solid ${T.border}`, flexShrink:0, background:T.surface }}>
                    <button onClick={requestClose} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                    <button onClick={handleSave} disabled={saving} style={{ padding:'7px 16px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:T.sans, opacity:saving?0.7:1 }}>
                        {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create team'}
                    </button>
                </div>
            </div>
        </div>
    );
};

const OrgChartView = ({ teams, allUsers }) => {
    const connector = (
        <div style={{ width:2, height:20, background:T.border, margin:'0 auto' }}/>
    );
    const hLine = (count) => count <= 1 ? null : (
        <div style={{ position:'relative', height:20, display:'flex', alignItems:'flex-start', justifyContent:'center' }}>
            <div style={{ position:'absolute', top:0, left:'10%', right:'10%', height:2, background:T.border }}/>
        </div>
    );

    return (
        <div style={{ overflowX:'auto', paddingBottom:8 }}>
            {teams.length === 0
                ? <div style={{ color:T.inkMuted, fontSize:13, padding:16 }}>No teams yet.</div>
                : teams.map(team => {
                    const manager = allUsers.find(u => namesMember(team.managerId, u) && u.active !== false);
                    // Reps = repIds excluding the manager (prevent double-display); an entry by app or Clerk id (state §0.222)
                    const reps = allUsers.filter(u =>
                        holdsMember(team.repIds, u) &&
                        !namesMember(team.managerId, u) &&
                        u.active !== false
                    );

                    return (
                        <div key={team.id} style={{ display:'flex', flexDirection:'column', alignItems:'center', marginBottom:40 }}>

                            {/* Level 1 — Team node */}
                            <div style={{
                                background:T.surface, border:`1px solid ${T.border}`,
                                borderLeft:`4px solid ${team.color||T.inkMuted}`,
                                borderRadius:6, padding:'10px 20px', textAlign:'left', minWidth:220,
                            }}>
                                <div style={{ fontSize:14, fontWeight:700, color:T.ink }}>{team.name}</div>
                                {(team.territory || team.vertical) && (
                                    <div style={{ fontSize:11, color:T.inkMuted, marginTop:2 }}>
                                        {team.territory && `📍 ${team.territory}`}
                                        {team.territory && team.vertical && ' · '}
                                        {team.vertical && `🏭 ${team.vertical}`}
                                    </div>
                                )}
                                <div style={{ fontSize:11.5, color:T.inkMid, marginTop:4 }}>
                                    {reps.length} rep{reps.length !== 1 ? 's' : ''}
                                    {manager ? ` · mgr: ${manager.name}` : ''}
                                </div>
                            </div>

                            {/* Connector: Team → Manager */}
                            {manager && connector}

                            {/* Level 2 — Manager node */}
                            {manager && (
                                <>
                                    <div style={{
                                        background:T.surface, border:`1px solid ${T.border}`,
                                        borderTop:`3px solid ${team.color||T.inkMuted}`,
                                        borderRadius:6, padding:'10px 16px', textAlign:'center', minWidth:140,
                                    }}>
                                        <UserAvatar name={manager.name} size={32}/>
                                        <div style={{ fontSize:12.5, fontWeight:700, color:T.ink, marginTop:6 }}>{manager.name}</div>
                                        <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:2 }}>Manager</div>
                                    </div>

                                    {/* Connector: Manager → Reps */}
                                    {reps.length > 0 && connector}

                                    {/* Horizontal bar spanning reps */}
                                    {reps.length > 1 && (
                                        <div style={{ width: `${Math.min(reps.length * 130, 700)}px`, height:2, background:T.border }}/>
                                    )}

                                    {/* Level 3 — Rep nodes */}
                                    {reps.length > 0 && (
                                        <div style={{ display:'flex', gap:12, flexWrap:'wrap', justifyContent:'center', marginTop: reps.length > 1 ? 0 : 0 }}>
                                            {reps.map(u => (
                                                <div key={u.id} style={{
                                                    background:T.surface2, border:`1px solid ${T.border}`,
                                                    borderRadius:6, padding:'10px 14px', textAlign:'center', minWidth:110,
                                                    display:'flex', flexDirection:'column', alignItems:'center',
                                                }}>
                                                    {reps.length > 1 && (
                                                        <div style={{ width:2, height:12, background:T.border, marginBottom:6 }}/>
                                                    )}
                                                    <UserAvatar name={u.name} size={26}/>
                                                    <div style={{ fontSize:11.5, fontWeight:600, color:T.ink, marginTop:5 }}>{u.name}</div>
                                                    <div style={{ fontSize:10, color:T.inkMuted, marginTop:2 }}>{u.userType||'Rep'}</div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </>
                            )}

                            {/* If no manager but has reps — show reps directly under team */}
                            {!manager && reps.length > 0 && (
                                <>
                                    {connector}
                                    <div style={{ display:'flex', gap:12, flexWrap:'wrap', justifyContent:'center' }}>
                                        {reps.map(u => (
                                            <div key={u.id} style={{
                                                background:T.surface2, border:`1px solid ${T.border}`,
                                                borderRadius:6, padding:'10px 14px', textAlign:'center', minWidth:110,
                                                display:'flex', flexDirection:'column', alignItems:'center',
                                            }}>
                                                <UserAvatar name={u.name} size={26}/>
                                                <div style={{ fontSize:11.5, fontWeight:600, color:T.ink, marginTop:5 }}>{u.name}</div>
                                                <div style={{ fontSize:10, color:T.inkMuted, marginTop:2 }}>{u.userType||'Rep'}</div>
                                            </div>
                                        ))}
                                    </div>
                                </>
                            )}
                        </div>
                    );
                })
            }
        </div>
    );
};

// The table's columns, its header's and every row's (state §0.407): each row is a grid of its own, so the column that
// gives way starts from 0 — from its words, a long name moves its row out of line with the header.
const TEAM_COLS = '24px minmax(0, 1fr) minmax(0, 140px) 66px 96px 84px 112px minmax(0, 88px) 28px';
export const TeamsDetail = ({ settings, setSettings, onBack }) => {
    const { showConfirm, opportunities, activeOrgId, loads } = useApp();

    const allUsers = (settings.users || []).filter(u => u.name);
    const teams    = settings.teams || [];

    const [openKebab,    setOpenKebab]    = useState(null);
    const [editingTeam,  setEditingTeam]  = useState(null); // null | 'new' | team obj
    const [viewMode,     setViewMode]     = useState('table');
    const [assigningUser,setAssigningUser]= useState(null); // user obj being assigned to a team
    // The assign popover had no error surface at all: its settings PUT was checked
    // with `if (res.ok)` and simply did nothing on failure, and the /users cascade
    // was a bare await. Both are now reported here.
    const [assignErr,    setAssignErr]    = useState('');
    // A refused delete had no surface at all: its settings PUT was checked with
    // `if (res.ok)` and did nothing on failure, and the member cascade was only
    // console.error'd (state §0.109). Both are reported here, above the table.
    const [deleteErr,    setDeleteErr]    = useState('');
    // A team window's save refused because another landed first, said on the page once the window has closed (state
    // §0.225 — J-B8); opening a window or a Delete clears it.
    const [listNote,     setListNote]     = useState('');
    // An Assign in flight: the team buttons wait for its answer, so a second click never sends the same token again.
    const [assigning,    setAssigning]    = useState(false);
    // Assign to team: one close for Escape, the backdrop, × and Cancel, never while an assignment is out — they were live
    // then — and its error cleared, so a reopened window shows none of the last one's (state §0.232).
    const requestAssignClose = useLocalLayer(!!assigningUser, { onClose: () => { setAssigningUser(null); setAssignErr(''); }, busy: assigning });
    // Escape closes a team's ⋯ menu, the one on top only.
    useLocalLayer(openKebab !== null, { onClose: () => setOpenKebab(null) });

    React.useEffect(() => {
        if (openKebab === null) return;
        const h = () => setOpenKebab(null);
        document.addEventListener('click', h);
        return () => document.removeEventListener('click', h);
    }, [openKebab]);

    // Unassigned: members, invited ones too, with no teamId, or whose team is gone or does not hold them (state §0.408) — by id,
    // never by name. Assign puts the row and the list right; without it such a member was nowhere on the page.
    const teamById = new Map(teams.filter(t => t?.id).map(t => [t.id, t]));
    const onTheirTeam = (u) => { const t = teamById.get(u.teamId); return !!t && (holdsMember(t.repIds, u) || namesMember(t.managerId, u)); };
    const offTeam = allUsers.filter(u => !onTheirTeam(u) && memberStatus(u) !== 'Deactivated' && (u.userType !== 'Admin' || u.teamId));
    // "Their team does not hold them" is said only of a roster and a list read together, now: this tab's two can be of different
    // times (a refusal takes the latest list alone), and Assign then undid another tab's move. Nothing is read with none to check.
    const claims = offTeam.filter(u => u.teamId).map(u => `${u.id}:${u.teamId}`).sort().join('|');
    const teamsRev = settings.revs?.teams ?? null;   // a list taken since makes the check out of date
    const [claimsRead, setClaimsRead] = useState({ of: '', rev: null, failed: false });
    const claimsOwn = claimsRead.of === claims && claimsRead.rev === teamsRev;
    useEffect(() => {
        if (!claims || (claimsOwn && !claimsRead.failed)) return;
        let over = false;   // the copy changed while this read was out: its answer may be older, so it is dropped and asked again
        const askedOrg = requestOrg();
        (async () => {
            let d = null;
            try { const r = await dbFetch('/.netlify/functions/users'); d = r.ok ? await r.json() : null; } catch { d = null; }
            if (!stillOrg(askedOrg)) return;
            const latest = Array.isArray(d?.users) && await takeLatestSettings((put) => { if (!over) { setClaimsRead({ of: claims, rev: put({}).revs?.teams ?? null, failed: false }); setSettings(prev => ({ ...put(prev), users: d.users })); } });
            if (!over && !latest) setClaimsRead({ of: claims, rev: teamsRev, failed: true });
        })();
        return () => { over = true; };
    }, [claims, settings]);   // eslint-disable-line react-hooks/exhaustive-deps
    const claimsStand = claimsOwn && !claimsRead.failed;
    const unassigned = offTeam.filter(u => !u.teamId || claimsStand);

    // Member count from repIds — the active members the list holds, by app or Clerk id (state §0.222), and its manager
    const activeUsers = allUsers.filter(u => u.active !== false);
    // — a manager who is on the list too is one member (state §0.407).
    const memberCount = (team) => activeUsers.filter(u => holdsMember(team.repIds, u) || namesMember(team.managerId, u)).length;
    // The invited on its list, who have no access yet (state §0.408): drawn beside the count, never in it.
    const invitedCount = (team) => allUsers.filter(u => u.active === false && memberStatus(u) === 'Invited' && holdsMember(team.repIds, u)).length;
    // A team's figures are its members' by team id, as Sales Manager and the Monday digest list them; none until the deals were read.
    const dealsRead = areRead(loads, ['opportunities']);
    const figuresOf = (team) => {
        const ids = teamMemberIds(team.id, allUsers, teams);
        return dealsRead ? quarterFigures(allUsers.filter(u => ids.has(u.id)), opportunities, { orgId: activeOrgId, settings }) : null;
    };

    const handleTeamSaved = (updatedTeams) => { /* setSettings already called inside TeamModal */ };
    const openTeam = (t) => { setListNote(''); setEditingTeam(t); };

    const handleDelete = (team) => {
        setOpenKebab(null);
        showConfirm(`Delete team "${team.name}"? Its members are taken off it, and the territory and vertical on their profiles are cleared. This cannot be undone.`, async () => {
            const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
            const updatedTeams = teams.filter(t => t.id !== team.id);
            const teamsRev = settings.revs?.teams ?? null;   // the token of the list this delete is built from (state §0.225)
            const members = allUsers.filter(u => u.teamId === team.id);
            setDeleteErr(''); setListNote('');
            let answer, gone = false;
            try {
                answer = await putSettings({ teams: updatedTeams }, { teams: teamsRev });   // throws on non-2xx
            } catch (e) {
                // Another save landed first (state §0.225): nothing was deleted; the page takes the latest and says so.
                // When the latest cannot be read, the refusal's own words.
                if (e.stale) {
                    const latest = await takeLatestSettings(setSettings);
                    // The team no longer on the latest list (state §0.265): a Delete before this one landed though its answer
                    // proved nothing — the refusal is the token it moved — or another's. The team is gone: its members are
                    // cleared as a landed Delete clears them, the copy already the latest.
                    if (latest && !(latest.teams || []).some(t => t.id === team.id)) gone = true;
                    else if (latest) { setDeleteErr(listChanged('team')); return; }
                }
                // Only the server's own refusal is "not deleted"; any other answer is putSettings' may-have sentence, the team
                // left on the list and no member sent (state §0.264, the unknown-save rule, Part 5).
                if (!gone) { setDeleteErr(settingsSaid(e, (x) => `Team not deleted — ${failureWords(x)}`)); return; }
            }
            // The list landed: the copy takes it and its token now, before the member rows — a save made while they go
            // out sends the list as it stands, with its token.
            if (!gone) setSettings(prev => ({ ...prev, teams: updatedTeams, revs: revsAfter(prev.revs, answer?.revs) }));
            // The team is gone; now the member rows. One that did not update is
            // reported by name, not logged — it still points at a team the
            // roster no longer has.
            const cleared = new Set(), failed = [], maybe = [];
            for (const u of members) {
                if (!stillOrg(askedOrg)) return;
                const r = await dbWrite('/.netlify/functions/users', { method:'PUT', body: JSON.stringify({ id: u.id, team:'', teamId:'', territory:'', vertical:'' }) });
                // An answer that proves nothing may have cleared the row (state §0.264): said apart from the refused.
                if (r.ok) cleared.add(u.id); else (r.unknown ? maybe : failed).push(`${u.name || u.id}: ${r.error}`);
            }
            if (!stillOrg(askedOrg)) return;
            setSettings(prev => ({
                ...prev,
                users: (prev.users || []).map(u => cleared.has(u.id) ? { ...u, team:'', teamId:'', territory:'', vertical:'' } : u),
            }));
            if (failed.length || maybe.length) setDeleteErr(memberRowsWords('Team deleted', failed, maybe));
        });
    };

    // Assign a member to a team (state §0.225 — JB2-5, JB2-7, JB2-8). The member is listed once: on the team picked and
    // off any other list that holds them, by app or Clerk id (teamsWithMemberOn); a list that already has it so is not
    // sent, once the latest says so too (listToSend, state §0.408 — a team gone from it is no team to be on). The list goes
    // with the token of the copy that built it; a stale
    // refusal takes the latest and says so, the window staying open on it, and the member is sent nothing. The landed
    // list and its token reach the copy before the member's save, so a member save that fails leaves no old token
    // behind; the roster keeps every member, the one assigned as the server answered it.
    const assignTo = async (t) => {
        if (assigning) return;
        const on = (list) => teamsWithMemberOn(list, assigningUser, t.id);
        setAssignErr('');
        try {
            setAssigning(true);
            const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
            const to = await listToSend('teams', on, { list: teams, rev: settings.revs?.teams ?? null, setSettings });
            if (!stillOrg(askedOrg)) return;
            if (to.unread) { setAssignErr('Not assigned — the team list could not be read. Try again.'); return; }
            if (to.made.missing) { setAssignErr(listChanged('team')); return; }   // judged on the latest: the buttons are the copy's own teams
            let latest = to.latest, wrote = false;   // wrote: this press's list, or an earlier press's, is in
            if (to.made.changed) {
                const updatedTeams = to.made.teams;
                const rt = await writeSettings({ teams: updatedTeams }, { teams: to.rev });
                if (!stillOrg(askedOrg)) return;
                let listed = false;
                if (rt.stale) {
                    latest = await takeLatestSettings(setSettings);
                    // The latest already lists them on this team and on no other (state §0.265): an Assign before this one
                    // landed though its answer proved nothing — on to the member's row, the copy already the latest.
                    const held = latest && on(latest.teams);
                    if (held && !held.changed && !held.missing) listed = true;
                    else if (latest) { setAssignErr(listChanged('team')); return; }
                }
                // An answer that proves nothing may have listed them (state §0.264, the unknown-save rule, Part 5): said so,
                // the member sent nothing; a press again is refused as stale if it landed, and finds them listed (§0.265).
                if (!rt.ok && !listed) { setAssignErr(rt.unknown ? maybeSaid('The team list', 'updated', rt.error) : `Not assigned — ${rt.error}`); return; }
                if (!listed) setSettings(prev => ({ ...prev, teams: updatedTeams, revs: revsAfter(prev.revs, rt.revs) }));
                wrote = true;
            }
            const own = (t.id && latest?.teams?.find(x => x?.id === t.id)) || t;   // the team as last read: its territory and vertical now
            const place = { team: own.name, teamId: own.id, territory: own.territory || '', vertical: own.vertical || '' };
            const ru = await dbWrite('/.netlify/functions/users', { method:'PUT', body: JSON.stringify({ id: assigningUser.id, ...place }) });
            if (!stillOrg(askedOrg)) return;
            if (!ru.ok) {
                // …and the member's row likewise (state §0.264): the server's own refusal "was not", any other answer may have.
                // "Team updated" only where a list went out (state §0.408).
                const who = assigningUser.name || 'the user', record = `${who}'s record`;
                const maybe = maybeSaid(record, 'updated', ru.error);
                setAssignErr(ru.unknown ? (wrote ? `Team updated, but ${maybe}` : maybe)
                    : wrote ? `Team updated, but ${who} was not — ${ru.error}` : `${record} was not updated — ${ru.error}`);
                return;
            }
            setSettings(prev => ({ ...prev, users: (prev.users || []).map(u => u.id === assigningUser.id ? { ...u, ...(ru.data?.user || place) } : u) }));
            setAssigningUser(null);
        } finally {
            setAssigning(false);
        }
    };

    const teamCount  = teams.length;
    const managerSet = new Set(teams.map(t => t.managerId).filter(Boolean));
    const inpSt = { padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans };

    return (
    <div style={{ fontFamily:T.sans }}>
        {editingTeam && (
            <TeamModal
                team={editingTeam === 'new' ? null : editingTeam}
                settings={settings}
                setSettings={setSettings}
                onSave={handleTeamSaved}
                onStale={setListNote}
                onClose={() => setEditingTeam(null)}/>
        )}

        {/* Assign user to existing team modal */}
        {assigningUser && (
            <div style={{ position:'fixed', inset:0, background:'rgba(42,38,34,0.45)', zIndex:1000, display:'flex', alignItems:'center', justifyContent:'center' }}
                onClick={requestAssignClose}>
                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, width:400, boxShadow:'0 8px 32px rgba(42,38,34,0.18)', fontFamily:T.sans }}
                    onClick={e=>e.stopPropagation()}>
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'16px 20px', borderBottom:`1px solid ${T.border}` }}>
                        <div style={{ fontSize:15, fontWeight:700, color:T.ink }}>Assign to team</div>
                        <button onClick={requestAssignClose} style={{ background:'none', border:'none', fontSize:18, color:T.inkMuted, cursor:'pointer' }}>×</button>
                    </div>
                    <div style={{ padding:'16px 20px' }}>
                        <div style={{ fontSize:12.5, color:T.inkMid, marginBottom:12 }}>
                            Assigning <b>{assigningUser.name}</b> to a team will update their team and territory.
                        </div>
                        {assignErr && (
                            <div style={{ padding:'8px 12px', marginBottom:10, background:'rgba(156,58,46,0.08)',
                                border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger, fontSize:12 }}>
                                {assignErr}
                            </div>
                        )}
                        {teams.length === 0 ? (
                            <div style={{ fontSize:13, color:T.inkMuted }}>No teams exist yet. Create a team first.</div>
                        ) : (
                            <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                                {teams.map(t => (
                                    <button key={t.id} onClick={() => assignTo(t)} disabled={assigning} style={{ display:'flex', alignItems:'center', gap:10, padding:'10px 14px', background:T.surface2, border:`1px solid ${T.border}`, borderRadius:6, cursor:'pointer', fontFamily:T.sans, textAlign:'left', opacity:assigning?0.7:1 }}
                                        onMouseEnter={e=>e.currentTarget.style.background='rgba(58,90,122,0.08)'}
                                        onMouseLeave={e=>e.currentTarget.style.background=T.surface2}>
                                        <span style={{ width:4, height:20, borderRadius:2, background:t.color||T.inkMuted, flexShrink:0 }}/>
                                        <div>
                                            <div style={{ fontSize:13, fontWeight:700, color:T.ink }}>{t.name}</div>
                                            {t.territory && <div style={{ fontSize:11, color:T.inkMuted }}>{t.territory}</div>}
                                        </div>
                                        <span style={{ marginLeft:'auto', fontSize:11.5, color:T.inkMuted }}>{memberCount(t)} members</span>
                                    </button>
                                ))}
                            </div>
                        )}
                    </div>
                    <div style={{ padding:'12px 20px', borderTop:`1px solid ${T.border}`, display:'flex', justifyContent:'flex-end' }}>
                        <button onClick={requestAssignClose} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>Cancel</button>
                    </div>
                </div>
            </div>
        )}

        {/* Breadcrumb */}
        <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, color:T.inkMuted, marginBottom:10 }}>
            <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>Settings</button>
            <span>/</span>
            <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>People & Teams</button>
            <span>/</span>
            <span style={{ color:T.ink, fontWeight:600 }}>Teams</span>
        </div>

        {/* Title band */}
        <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:16, borderBottom:`1px solid ${T.border}`, marginBottom:20 }}>
            <div style={{ borderLeft:`3px solid ${T.goldInk}`, paddingLeft:10 }}>
                <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.3 }}>Teams & managers</div>
                <div style={{ fontSize:13, color:T.inkMid, marginTop:3, display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                    <span>Team structure, managers, and reporting hierarchy</span>
                    <span style={{ color:T.inkMuted }}>•</span>
                    <span style={{ color:T.ok, fontWeight:600 }}>✓</span>
                    <span>{teamCount} team{teamCount!==1?'s':''} · {managerSet.size} manager{managerSet.size!==1?'s':''}</span>
                    {unassigned.length > 0 && <>
                        <span style={{ color:T.inkMuted }}>•</span>
                        <span style={{ color:T.warn, fontWeight:600 }}>{unassigned.length} unassigned</span>
                    </>}
                </div>
            </div>
            <div style={{ display:'flex', gap:8 }}>
                <button style={inpSt}
                    onClick={() => setViewMode(v => v === 'table' ? 'org' : 'table')}
                    onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                    onMouseLeave={e=>e.currentTarget.style.background=T.surface}>
                    {viewMode === 'table' ? 'Switch to org chart' : 'Switch to table'}
                </button>
                <button onClick={() => openTeam('new')}
                    style={{ padding:'7px 16px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:T.sans }}>
                    New team
                </button>
            </div>
        </div>

        {deleteErr && (
            <div style={{ padding:'10px 14px', marginBottom:14, background:'rgba(156,58,46,0.08)', border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger, fontSize:12.5 }}>
                {deleteErr}
            </div>
        )}

        {listNote && (
            <div style={{ padding:'10px 14px', marginBottom:14, background:'rgba(156,58,46,0.08)', border:`1px solid ${T.danger}`, borderRadius:T.r, color:T.danger, fontSize:12.5 }}>
                {listNote}
            </div>
        )}

        {/* Org chart view */}
        {viewMode === 'org' && (
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:24, marginBottom:14 }}>
                <div style={{ fontSize:13.5, fontWeight:700, color:T.ink, marginBottom:16 }}>Org chart</div>
                <OrgChartView teams={teams} allUsers={allUsers}/>
            </div>
        )}

        {/* Table view */}
        {viewMode === 'table' && (
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, marginBottom:14 }}>
            <div style={{ padding:'12px 16px 8px', borderBottom:`1px solid ${T.border}` }}>
                <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>All teams</div>
                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>Click any team to edit its members and manager.{dealsRead ? '' : ` ${unreadWords(loads, ['opportunities'])}`}</div>
            </div>
            <div style={{ display:'grid', gridTemplateColumns:TEAM_COLS, gap:8, padding:'8px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}` }}>
                {['','TEAM','MANAGER','MEMBERS','PIPELINE','QUOTA Q','ATTAIN','REGION',''].map((h,i) => (
                    <div key={i} style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', fontFamily:T.sans }}>{h}</div>
                ))}
            </div>
            {teams.length === 0 ? (
                <div style={{ padding:'32px 16px', textAlign:'center', color:T.inkMuted, fontSize:13 }}>
                    No teams yet. Click <b>New team</b> to create your first team.
                </div>
            ) : teams.map((team, i) => {
                const manager = allUsers.find(u => namesMember(team.managerId, u) && u.active !== false);
                const count   = memberCount(team);
                const f       = figuresOf(team);
                return (
                <div key={team.id}
                    style={{ display:'grid', gridTemplateColumns:TEAM_COLS, gap:8, padding:'11px 16px', borderBottom: i<teams.length-1 ? `1px solid ${T.border}` : 'none', alignItems:'center', cursor:'pointer', transition:'background 80ms' }}
                    onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                    onMouseLeave={e=>e.currentTarget.style.background='transparent'}
                    onClick={() => openTeam(team)}>
                    <span style={{ color:T.border, fontSize:14, cursor:'grab' }} onClick={e=>e.stopPropagation()}>⠿</span>
                    <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                        <span style={{ width:4, height:16, borderRadius:2, background:team.color||T.inkMuted, flexShrink:0 }}/>
                        <span style={{ minWidth:0, overflowWrap:'anywhere', fontSize:13.5, fontWeight:700, color:T.ink }}>{team.name}</span>
                    </div>
                    <div style={{ display:'flex', alignItems:'center', gap:6 }}>
                        {manager
                            ? <><UserAvatar name={manager.name} size={20}/><span style={{ fontSize:12.5, color:T.inkMid }}>{manager.name}</span></>
                            : <span style={{ fontSize:12, color:T.border }}>—</span>}
                    </div>
                    <div style={{ fontSize:13, color:T.ink }}>{count}{invitedCount(team) > 0 && <div style={{ fontSize:10.5, color:T.inkMuted }}>+{invitedCount(team)} invited</div>}</div>
                    <div style={{ fontSize:12, color:T.inkMid }}>{f ? usd(f.openArr) : '—'}</div>
                    <div style={{ fontSize:13, fontWeight:600, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{f?.quota > 0 ? usd(f.quota) : '—'}</div>
                    <div>{f && f.attainPct !== null ? <><AttainBar pct={f.attainPct} color={T[paceTone(f)]}/>{f.pacePct !== null && <div style={{ fontSize:10.5, color:T.inkMuted }}>{paceWords(f.pacePct)} of pace</div>}</> : <span style={{ color:T.border }}>—</span>}</div>
                    <div style={{ fontSize:11.5, color:T.inkMuted }}>{team.territory || '—'}</div>
                    <div style={{ position:'relative' }} onClick={e=>e.stopPropagation()}>
                        <button onClick={e => { e.stopPropagation(); setOpenKebab(openKebab === team.id ? null : team.id); }}
                            style={{ background:'none', border:'none', color:T.inkMuted, fontSize:16, cursor:'pointer', padding:'2px 4px', lineHeight:1, borderRadius:T.r }}
                            onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                            onMouseLeave={e=>e.currentTarget.style.background='none'}>⋯</button>
                        {openKebab === team.id && (
                            <div onClick={e=>e.stopPropagation()}
                                style={{ position:'absolute', right:0, bottom:'100%', marginBottom:4, zIndex:400, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', minWidth:160 }}>
                                {[
                                    { label:'Edit team',   action: () => { setOpenKebab(null); openTeam(team); } },
                                    { label:'Delete team', action: () => handleDelete(team), danger: true },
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
        )}

        {/* Unassigned users — live from settings.users, filtered by teamId */}
        <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:16 }}>
            <div style={{ fontSize:13.5, fontWeight:700, color:T.ink, marginBottom:3 }}>Unassigned users</div>
            <div style={{ fontSize:12, color:T.inkMuted, marginBottom:10 }}>Members not currently in a team.</div>
            {claims && !claimsStand && <div style={{ fontSize:12.5, color:T.inkMuted, marginBottom:unassigned.length ? 8 : 0 }}>{claimsOwn && claimsRead.failed ? 'Some members’ teams could not be checked. Reload the page to try again.' : 'Checking the latest member list…'}</div>}
            {unassigned.length === 0 ? (!claims || claimsStand) && (
                <div style={{ fontSize:12.5, color:T.ok }}>None — every member is in a team. ✓</div>
            ) : (
                <div style={{ display:'flex', flexDirection:'column', gap:8 }}>
                    {unassigned.map(u => (
                        <div key={u.id||u.name} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'8px 12px', background:T.surface2, borderRadius:6, border:`1px solid ${T.border}` }}>
                            <div style={{ display:'flex', alignItems:'center', gap:10 }}>
                                <UserAvatar name={u.name} size={28}/>
                                <div>
                                    <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{u.name}</div>
                                    <div style={{ fontSize:11.5, color:T.inkMuted }}>{u.email || ''}{u.userType ? ` · ${u.userType}` : ''}{memberStatus(u) === 'Invited' ? ' · Invited' : ''}</div>
                                    {u.teamId && <div style={{ fontSize:11.5, color:T.warn }}>Their team {u.team ? `“${u.team}” ` : ''}{teamById.has(u.teamId) ? 'does not list them as a member.' : 'is no longer on the team list.'}</div>}
                                </div>
                            </div>
                            <button onClick={() => setAssigningUser(u)}
                                style={{ fontSize:11.5, fontWeight:600, color:T.info, background:'none', border:`1px solid ${T.border}`, borderRadius:T.r, padding:'4px 10px', cursor:'pointer', fontFamily:T.sans }}>
                                Assign to team
                            </button>
                        </div>
                    ))}
                </div>
            )}
        </div>
    </div>
    );
};
