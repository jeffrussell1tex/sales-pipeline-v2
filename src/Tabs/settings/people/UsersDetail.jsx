// settings/people/UsersDetail.jsx
import React, { useState, useEffect } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { createPortal } from 'react-dom';
import { useApp } from '../../../AppContext';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
// The house words (docs/design/refusal-sweep Part 12): a refusal the server's words with their ref, else "The server
// returned N."; a thrown failure in plain words — never "HTTP N" or a raw e.message ("Failed to fetch").
import { readRefusal, refusalWords, failureWords } from '../../../utils/refusalWords.js';
// Only the server's own refusal is "not"; any other answer may have written (state §0.264, the unknown-save rule, Part 5).
import { heardRefusal, maybeSaid, writeRefusalOf, refusalError, unknownOf, landedBefore } from '../../../utils/refusalWords.js';
import { T, eb, STATUS_STYLES } from '../shared/tokens.js';
import { RCheck, UserAvatar } from '../shared/ui.jsx';
// A teams save names the token of the list it read (state §0.225): one sender, the latest taken on a refusal.
import { writeSettings, takeLatestSettings, addToSettingsList, listToSend } from '../shared/saveSettings.js';
import { revsAfter, TEAMS_CHANGED_TWICE, TEAM_MOVE_CHANGED, TEAM_MOVE_CHANGED_UNREAD } from '../../../utils/settingsRevs.js';
import { teamsGoneSaid, TEAM_MOVE_UNREAD, TEAM_MOVE_GONE } from '../../../utils/settingsRevs.js';
import { memberStatus, invitationEntries } from './memberStatus.js';
import { INVITE_EXPIRY_DAYS } from '../../../utils/inviteExpiry.js';
import { teamIdNamed, teamsWithMembers, teamsWithMemberOn } from '../../../utils/teamMembership.js';
// A removal's answer (state §0.222): the member off the roster and the lists as the server wrote them.
import { settingsAfterRemoval, removalNote } from '../../../utils/teamMembership.js';
import { memberChanges, roleChanged, formAfterSave, clause } from '../../../utils/memberSave.js';
import { HELD_TEAM, teamOptions, teamPicked, heldTeam, managerOptions, managerPicked, managerNameOf, heldManager, heldTerritory } from './memberPickers.js';
import { peopleMatching } from '../../../utils/documentPeople.js';
import { searchKey } from '../../../utils/searchMatch.js';
import { popoverPlacement } from '../../../utils/popoverPlacement.js';
import { quarterFigures, usd, attainWords } from '../../../utils/quarterFigures.js';
import { areRead, unreadWords } from '../../../utils/listLoads.js';
import { useRegisterSave } from '../shared/useRegisterSave.js';
import { useTyped } from '../shared/useTyped.js';
import { useGuardNote } from '../shared/useGuardNote.js';
import { guardFailureOf } from '../shared/leaveGuard.js';
// THE ROLE VALUES come from the one list the server checks (src/utils/roles.js,
// re-exported by auth.mjs as APP_ROLES). This file carried its own copy of five,
// which is how a role added on the server went missing here; the server refuses
// anything else on every write path, so a value invented here fails loudly.
//
// 'User' is the STORED value for a sales rep and "Sales Rep" is only its label.
// Confusing the two is the recurring bug in this file: the invite rows below were
// seeded with the label, so an untouched row invited someone as 'Sales Rep' —
// which auth.mjs did not recognise, and used to wave through as a rep anyway.
import { ROLE_OPTIONS } from '../../../utils/roles.js';
import { todayLocal } from '../../../utils/dateLocal';
import { csvText, csvFile } from '../../../utils/csvCells.js';   // the one CSV rule (state §0.332), the file's mark (§0.337)
import { recordExport } from '../../../utils/exportRecord.js';   // an export recorded before its file is saved (state §0.337)
import { clerkMembersOf, mfaOfMember, joinedOfMember } from './clerkMembers.js';   // a member read from Clerk by their id (§0.337)
// One rule for clerk-mfa-status's answer, with the MFA page and the overview's tile (the §0.249 review, round 3).
import { mfaAnswerRead } from '../../../utils/settingsCards.js';
const ROLE_LABEL = ROLE_OPTIONS.reduce((m, o) => { m[o.value] = o.label; return m; }, {});
// A role we do not know is rendered AS ITSELF, never translated and never hidden.
// Legacy rows still hold `member`, `admin` and `Sales Rep`; showing the raw string
// is what makes them findable.
const roleLabel = (role) => ROLE_LABEL[role] || role || '\u2014';
const isKnownRole = (role) => Object.prototype.hasOwnProperty.call(ROLE_LABEL, role);

// A removal that landed with an answer that cannot be read (docs/design/refusal-sweep Part 12): it is taken as landed,
// but the row it took off and the lists the server wrote are the server's, so the page says to reload for them.
const REVOKED_UNREAD = 'The invitation was revoked. Its answer could not be read, so the list here may still show their row — reload the page to see it.';
const REMOVED_UNREAD = 'Removed. Its answer could not be read, so the team and territory lists here may still name them — reload the page to see them.';
// A member action's words (state §0.264, the unknown-save rule, Part 5): the server's own refusal keeps "Could not …"
// and its words; any other answer — a thrown fetch, a 5xx, a page, a wordless 4xx — may have done it.
const actionSaid = (err, notWords, subject, verb) => (unknownOf(err) ? maybeSaid(subject, verb, failureWords(err)) : `${notWords}${failureWords(err)}`);

// A <select> whose value matches none of its options does not render empty — the
// browser falls back to the FIRST option, so a user stored as `member` displayed
// as "Admin" with nothing on screen indicating otherwise. One click on the
// dropdown then submitted that as a deliberate choice.
//
// This renders an explicit, disabled option carrying the real value, so the
// control shows what is actually stored and selecting a real role is an act.
const RoleSelect = ({ value, onChange, style, disabled }) => (
    <select style={style} value={value || ''} onChange={onChange} disabled={disabled}>
        {!isKnownRole(value) && (
            <option value={value || ''} disabled>
                {value ? `${value} \u2014 not an Accelerep role` : '\u2014 select a role \u2014'}
            </option>
        )}
        {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
);

// Colours key on the STORED values. The previous map keyed on labels that this
// application never stores ('Sales Manager', 'CS', 'Finance'), so every role
// except Admin fell through to the grey default — which is why four different
// roles rendered as the same badge.
const RolePill = ({ role }) => {
    const map = {
        'Admin':      { bg:'rgba(42,38,34,0.85)',  fg:'#fbf8f3' },
        'Manager':    { bg:'rgba(58,90,122,0.14)', fg:'#3a5a7a' },
        'User':       { bg:'rgba(77,107,61,0.12)', fg:'#4d6b3d' },
        'Technician': { bg:'rgba(94,78,122,0.12)', fg:'#5e4e7a' },
        'Dispatcher': { bg:'rgba(122,106,72,0.14)',fg:'#7a6a48' },
        'ReadOnly':   { bg:'rgba(184,115,51,0.12)',fg:'#b87333' },
    };
    const known = map[role];
    const c = known || { bg:'rgba(156,58,46,0.10)', fg:'#9c3a2e' };
    return (
        <span
            title={known ? undefined : `"${role}" is not an Accelerep role. This user is treated as a Sales Rep until an Admin sets one.`}
            style={{ display:'inline-block', padding:'2px 8px', borderRadius:3, fontSize:11.5, fontWeight:700, background:c.bg, color:c.fg, fontFamily:T.sans, letterSpacing:0.1, whiteSpace:'nowrap' }}>
            {roleLabel(role)}
        </span>
    );
};

const PeopleCrumb = ({ onBack, onUsers, leaf }) => (
    <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, color:T.inkMuted, marginBottom:14, fontFamily:T.sans }}>
        <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>Settings</button>
        <span>/</span>
        <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>People & Teams</button>
        <span>/</span>
        <button onClick={onUsers} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>Users</button>
        <span>/</span>
        <span style={{ color:T.ink, fontWeight:600 }}>{leaf}</span>
    </div>
);

// The green ✓ stands only over a status that was read (`statusState` 'read'); a read that failed or sent no count
// ('unread') draws a warning mark, and one still loading no mark — never a passing check over a read that failed
// (state §0.247; the §0.249 review, round 2).
const PeoplePageHeader = ({ title, subtitle, statusDetail, statusState, rightActions }) => (
    <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:16, borderBottom:`1px solid ${T.border}`, marginBottom:20 }}>
        <div style={{ borderLeft:`3px solid ${T.goldInk}`, paddingLeft:10 }}>
            <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.3, fontFamily:T.sans }}>{title}</div>
            <div style={{ fontSize:13, color:T.inkMid, marginTop:3, display:'flex', alignItems:'center', gap:8, flexWrap:'wrap', fontFamily:T.sans }}>
                <span>{subtitle}</span>
                {statusDetail && <><span style={{ color:T.inkMuted }}>•</span>{statusState === 'read' ? <span style={{ color:T.ok, fontWeight:600 }}>✓</span> : statusState === 'unread' ? <span title="Not read" style={{ color:T.warn, fontWeight:700 }}>!</span> : null}<span>{statusDetail}</span></>}
            </div>
        </div>
        {rightActions && <div style={{ display:'flex', gap:8 }}>{rightActions}</div>}
    </div>
);

// `disabled`: a press held after an answer that proved nothing (state §0.264 — a Resend's row).
const PeopleSecBtn = ({ children, onClick, disabled }) => (
    <button onClick={onClick} disabled={disabled} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor: disabled ? 'default' : 'pointer', opacity: disabled ? 0.6 : 1, fontFamily:T.sans }}
        onMouseEnter={e=>e.currentTarget.style.background=T.surface2} onMouseLeave={e=>e.currentTarget.style.background=T.surface}>
        {children}
    </button>
);

const PeoplePriBtn = ({ children, onClick, disabled }) => (
    <button onClick={onClick} disabled={disabled} style={{ padding:'7px 16px', background: disabled ? T.border : T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor: disabled ? 'default' : 'pointer', fontFamily:T.sans, opacity: disabled ? 0.7 : 1 }}>
        {children}
    </button>
);

const SectionCard = ({ title, description, headAction, children }) => (
    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:6, marginBottom:16, fontFamily:T.sans }}>
        {(title || headAction) && (
            <div style={{ padding:'14px 18px 10px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'flex-start', justifyContent:'space-between', gap:12 }}>
                <div>
                    {title && <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>{title}</div>}
                    {description && <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>{description}</div>}
                </div>
                {headAction && <div style={{ flexShrink:0 }}>{headAction}</div>}
            </div>
        )}
        <div style={{ padding:'14px 18px' }}>{children}</div>
    </div>
);

const UsersInvitePage = ({ settings, onBack, onUsers: toUsers, askLeave, heldWords = '', onHeld }) => {
    const { setSettings } = useApp();
    const [rows, setRows] = useState([
        { id:1, email:'', role:'User', team:'', territory:'', valid:true, error:'' },
    ]);
    // 'User', not 'Sales Rep'. This held the display label, so every invite row the
    // admin did not touch was sent with a role the server does not recognise — and
    // because the label matched no <option>, the select displayed "Admin".
    const [defaultRole, setDefaultRole] = useState('User');
    // Days the link lasts, sent to Clerk (state §0.165). The note and the "Require
    // MFA" switch that sat here were never sent anywhere: Clerk's invitation email
    // is its own template, and MFA is Clerk's setting, not one invitation's.
    const [expiry, setExpiry] = useState(7);
    const [saving, setSaving] = useState(false);
    const [saved, setSaved] = useState(false);
    const [error, setError] = useState(heldWords);
    // What a send that landed has to say (the §0.249 review): kept until the next Send, never the red box of a failure.
    const [notice, setNotice] = useState('');
    // A notice whose words include a roster read that failed is drawn in the warning tint, never the success green
    // (the §0.249 review, round 3); a clean landed-unread notice keeps the green.
    const [noticeWarn, setNoticeWarn] = useState(false);
    // A send whose answer proved nothing may have emailed every row (state §0.264, the unknown-save rule, Part 5): Send
    // is held from then on — a second press would email each person again — the rows kept as typed; never re-armed here.
    // Held by the People panel (state §0.266): the page opened again keeps it, with its words, until Settings → Users is
    // opened again and reads the roster afresh.
    const [held, setHeldHere] = useState(!!heldWords);
    const noteToGuard = useGuardNote();   // how a send ended, to a leave guard standing over the page (state §0.411)
    const setHeld = (words) => { setHeldHere(true); setError(words); noteToGuard('unknown'); if (onHeld) onHeld(words); };
    // An address typed and not sent is asked about before it is left (state §0.411, guide §18b225), and while Send is out in words
    // of its own: left then, a refusal was seen nowhere. Not once Send is held, nor one on the roster: sent, or refused here. The
    // way back a moment after "Sent!" is this page's alone, and drops nothing typed since.
    const onRoster = new Set((settings.users || []).map(u => (u.email || '').toLowerCase()));
    const typed = !held && rows.some(r => r.email.trim() && !onRoster.has(r.email.trim().toLowerCase()));
    useTyped(saving ? 'sending' : typed);
    const now = React.useRef(null);
    useEffect(() => { now.current = { typed }; return () => { now.current = null; }; });
    const onUsers = () => { if (now.current && !now.current.typed) toUsers(); };

    const allTeams  = [...new Set((settings.teams || []).map(t => typeof t === 'string' ? t : t.name).filter(Boolean))].sort();
    const allTerr   = [...new Set((settings.territories || []).map(t => typeof t === 'string' ? t : t.name).filter(Boolean))].sort();

    const addRow = () => setRows(prev => [...prev, { id:Date.now(), email:'', role:defaultRole, team:'', territory:'', valid:true, error:'' }]);
    const removeRow = (id) => setRows(prev => prev.filter(r => r.id !== id));
    const updateRow = (id, field, val) => setRows(prev => prev.map(r => r.id === id ? { ...r, [field]: val } : r));

    const validateRows = () => {
        const existingEmails = new Set((settings.users || []).map(u => (u.email || '').toLowerCase()));
        return rows.map(r => {
            const email = r.email.trim().toLowerCase();
            if (!email) return { ...r, valid:false, error:'Email required' };
            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return { ...r, valid:false, error:'Invalid email format' };
            if (existingEmails.has(email)) return { ...r, valid:false, error:'Email already in workspace' };
            return { ...r, valid:true, error:'' };
        });
    };

    const readyCount = rows.filter(r => r.email.trim() && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email.trim())).length;
    // Real counts for the seat card (state §0.165) — "Pending today" was a literal 0.
    const activeToday  = (settings.users || []).filter(u => u.name && memberStatus(u) === 'Active').length;
    const pendingToday = (settings.users || []).filter(u => u.name && memberStatus(u) === 'Invited').length;

    const handleSend = async () => {
        if (held) return;
        setNotice('');
        const validated = validateRows();
        setRows(validated);
        const invalid = validated.filter(r => !r.valid);
        if (invalid.length > 0) { setError(`Fix ${invalid.length} error${invalid.length > 1 ? 's' : ''} before sending.`); return; }
        setSaving(true); setError('');
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        let went = false;   // some of them went out
        try {
            const invites = validated.map(r => ({ email:r.email.trim(), role:r.role||defaultRole, team:r.team, teamId: teamIdNamed(settings.teams, r.team), territory:r.territory, expiresInDays: expiry }));
            let resp;
            try { resp = await dbFetch('/.netlify/functions/users', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ action:'invite', invites }) }); }
            catch (e) {
                // No answer: the invitations may have gone out (state §0.264) — said so, Send held, the rows kept.
                if (!stillOrg(askedOrg)) return;
                setHeld(maybeSaid('The invitations', 'sent', failureWords(e), true));
                return;
            }
            const d = await resp.json().catch(() => ({}));
            if (!stillOrg(askedOrg)) return;   // and the last org's team list is never PUT into the new org
            if (!d) { setHeld(maybeSaid('The invitations', 'sent', resp.ok ? 'Its answer could not be read.' : refusalWords(resp, d), true)); return; }   // a body of `null` proves nothing
            // Only the server's own refusal — a 4xx with a top-level `error` — proves none went out (state §0.264, the
            // unknown-save rule, Part 5) — or the 400 users.mjs answers when every row failed, each marked as never gone out
            // (`maybeSent: false`, state §0.406; Jeff, 15 Dec, Q50 A): each row says its reason, Send left usable. Any other
            // answer may have sent some, a row with no mark too: said so, its rows' words with it, Send held, the rows kept as typed.
            const failed = Array.isArray(d.errors) ? d.errors : [];
            const mayHaveGone = failed.filter(f => f.maybeSent !== false);
            const saying = (list) => list.map(f => `${f.email || 'a row'}: ${f.error}`).join('; ');
            if (!resp.ok && !heardRefusal(resp.status, d)) {
                if (failed.length === invites.length && !mayHaveGone.length) {
                    const why = new Map(validated.map((r, i) => [r.id, failed[i].error]));   // one error a row, in the order sent
                    setRows(prev => prev.map(r => (why.has(r.id) ? { ...r, valid: false, error: why.get(r.id) } : r)));   // over the rows as they stand: one added meanwhile stays
                    setError('No invitations were sent — each row below says why.');
                    noteToGuard(true);
                    return;
                }
                const rowsSaid = failed.length ? saying(failed) : refusalWords(resp, d);
                setHeld(maybeSaid('The invitations', 'sent', rowsSaid, true));
                return;
            }
            // A landed answer always holds its `invited` list (users.mjs): one without it could not be read — the
            // invitations went out, and who they are is the server's (docs/design/refusal-sweep Part 12). Taken as landed
            // (the §0.249 review): the batch is emptied, so Send is never left armed over the same rows — a second press
            // would email each person again — the roster is read again for who they are, and it is said as a notice.
            if (resp.ok && !Array.isArray(d.invited)) {
                setRows([{ id: Date.now(), email:'', role: defaultRole, team:'', territory:'', valid:true, error:'' }]);
                // A roster read again that fails is said in the house words, with the server's ref — as runClerkSync says
                // its own (the §0.249 review, round 2): never dropped for a bare "reload".
                let reread = false, why = '';
                try {
                    const rosterRes = await dbFetch('/.netlify/functions/users');
                    if (!rosterRes.ok) throw new Error(await readRefusal(rosterRes));
                    const ud = await rosterRes.json();
                    if (!stillOrg(askedOrg)) return;   // switched away: the last org's roster never reaches the new org's settings
                    if (!Array.isArray(ud?.users)) throw new Error('Its answer could not be read.');
                    setSettings(prev => ({ ...prev, users: ud.users })); reread = true;
                } catch (e) { why = failureWords(e); }
                if (!stillOrg(askedOrg)) return;   // a roster read that failed after an org switch says nothing here
                const teamed = invites.some(i => i.team) ? " They were not added to their teams' lists — add them on the Teams page." : '';
                setNoticeWarn(!reread);
                if (teamed) noteToGuard('partial');
                setNotice(reread
                    ? `The invitations were sent. Its answer could not be read — the list of users was read again to show them.${teamed}`
                    : `The invitations were sent. Its answer could not be read.${teamed} The roster could not be read again — reload the page to see it: ${why}`);
                return;
            }
            // The new rows join the roster on screen — the list showed none of
            // them until a reload (state §0.165).
            const sent = Array.isArray(d.invited) ? d.invited : [];
            went = sent.length > 0;
            if (sent.length) setSettings(prev => {
                const byId = new Map((prev.users || []).map(u => [u.id, u]));
                sent.forEach(u => byId.set(u.id, { ...(byId.get(u.id) || {}), ...u }));
                return { ...prev, users: [...byId.values()] };
            });
            // Each new member joins the list of the team chosen for them (state
            // §0.168): the Teams page reads the team's list, and the invite
            // stored the name alone, so an invited member joined on no team.
            // With the list's token as this page loaded it (state §0.225): a list another tab saved since is read
            // again and the members added to it once more; a second refusal is said (J-B6).
            let teamNote = '';
            const added = await addToSettingsList('teams', (l) => teamsWithMembers(l, sent), { list: settings.teams, rev: settings.revs?.teams ?? null, setSettings });
            if (!stillOrg(askedOrg)) return;
            // An answer that proves nothing may have listed them (state §0.264): said so, never "was not updated".
            if (!added.ok) teamNote = added.twice ? ` ${TEAMS_CHANGED_TWICE}` : added.unknown ? ` ${maybeSaid('The team list', 'updated', added.error)}` : ` The team list was not updated — ${added.error}`;
            else if (added.missing) teamNote = ` ${teamsGoneSaid(added.missing)}`;   // their team gone from the list (state §0.408)
            // Per-invite refusals come back in `errors` — with a 201 when some went
            // out. They were dropped, and the screen said "Sent!".
            if (mayHaveGone.length) {   // one of them may be in an inbox: another Send would email it again
                const notSent = failed.filter(f => f.maybeSent === false);
                setHeld(`${sent.length} sent${notSent.length ? `; not sent — ${saying(notSent)}` : ''}.${teamNote} ${maybeSaid('The others', 'sent', saying(mayHaveGone), true)}`);
                return;
            }
            if (failed.length) throw new Error(`${sent.length} sent; not sent — ${saying(failed)}.${teamNote}`);
            if (!resp.ok) throw new Error(refusalWords(resp, d));
            if (teamNote) throw new Error(`${sent.length} sent.${teamNote}`);
            setSaved(true);
            setTimeout(() => { if (!stillOrg(askedOrg)) return; setSaved(false); onUsers(); }, 1500);
        } catch(err) {
            if (!stillOrg(askedOrg)) return;   // a send that failed after an org switch says nothing here
            noteToGuard(went ? 'partial' : true);
            setError(failureWords(err));
        } finally { setSaving(false); }
    };

    const inp = { width:'100%', padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontFamily:T.sans, background:T.surface, color:T.ink, outline:'none', boxSizing:'border-box' };
    const sel = { ...inp, cursor:'pointer' };

    return (
        <div style={{ fontFamily:T.sans }}>
            <PeopleCrumb onBack={onBack} onUsers={() => askLeave(toUsers)} leaf="Invite" />
            <PeoplePageHeader
                title="Invite users"
                subtitle={`Send invitations to join the workspace. Clerk emails each invitee a link that lasts ${expiry} days.`}
                statusDetail={readyCount > 0 ? `${readyCount} ready to send` : null}
                statusState="read"
                rightActions={<>
                    <PeopleSecBtn onClick={() => (saving ? askLeave(toUsers) : toUsers())}>Cancel</PeopleSecBtn>
                    <PeoplePriBtn onClick={handleSend} disabled={saving || held || readyCount === 0}>
                        {saving ? 'Sending…' : saved ? '✓ Sent!' : `Send ${readyCount > 0 ? readyCount : ''} invite${readyCount !== 1 ? 's' : ''}`}
                    </PeoplePriBtn>
                </>}
            />

            {error && <div style={{ marginBottom:14, padding:'10px 14px', background:'rgba(156,58,46,0.10)', border:`1px solid rgba(156,58,46,0.25)`, borderRadius:T.r, fontSize:12.5, color:T.danger, fontFamily:T.sans }}>{error}</div>}
            {notice && <div style={{ marginBottom:14, padding:'10px 14px', background:`${noticeWarn ? T.warn : T.ok}12`, border:`1px solid ${noticeWarn ? T.warn : T.ok}55`, borderRadius:T.r, fontSize:12.5, color:T.ink, fontFamily:T.sans }}>{notice}</div>}

            <div style={{ display:'grid', gridTemplateColumns:'1fr 300px', gap:18, alignItems:'start' }}>
                <div>
                    <SectionCard title="Recipients" description="Add one email per row. Set role and team inline."
                        headAction={<PeopleSecBtn onClick={addRow}>+ Add row</PeopleSecBtn>}>
                        {/* Table header */}
                        <div style={{ display:'grid', gridTemplateColumns:'1.8fr 130px 130px 130px 24px', gap:8, padding:'0 0 8px', marginBottom:4, borderBottom:`1px solid ${T.border}` }}>
                            {['Email *','Role','Team','Territory',''].map((h,i) => (
                                <div key={i} style={{ ...eb(T.inkMuted), fontSize:9.5 }}>{h}</div>
                            ))}
                        </div>
                        {rows.map((r, idx) => (
                            <div key={r.id} style={{ marginBottom:6 }}>
                                <div style={{ display:'grid', gridTemplateColumns:'1.8fr 130px 130px 130px 24px', gap:8, alignItems:'center' }}>
                                    <div>
                                        <input style={{ ...inp, borderColor: r.error ? T.danger : T.border }} value={r.email} onChange={e=>updateRow(r.id,'email',e.target.value)} placeholder="user@company.com" type="email"/>
                                    </div>
                                    <RoleSelect style={sel} value={r.role} onChange={e=>updateRow(r.id,'role',e.target.value)} />
                                    <select style={sel} value={r.team} onChange={e=>updateRow(r.id,'team',e.target.value)}>
                                        <option value="">— choose —</option>
                                        {allTeams.map(t=><option key={t}>{t}</option>)}
                                    </select>
                                    <select style={sel} value={r.territory} onChange={e=>updateRow(r.id,'territory',e.target.value)}>
                                        <option value="">— choose —</option>
                                        {allTerr.map(t=><option key={t}>{t}</option>)}
                                    </select>
                                    <button onClick={()=>removeRow(r.id)} disabled={rows.length === 1} style={{ background:'none', border:'none', color:T.danger, cursor: rows.length===1?'default':'pointer', fontSize:14, lineHeight:1, opacity:rows.length===1?0.3:1, padding:0 }}>✕</button>
                                </div>
                                {r.error && <div style={{ fontSize:10.5, color:T.danger, marginTop:3, paddingLeft:2 }}>{r.error}</div>}
                            </div>
                        ))}
                        <button onClick={addRow} style={{ marginTop:8, width:'100%', padding:'7px', background:'transparent', border:`1px dashed ${T.borderStrong}`, borderRadius:T.r, fontSize:12, color:T.inkMid, cursor:'pointer', fontFamily:T.sans }}>+ Add another</button>
                    </SectionCard>

                    <SectionCard title="Invite settings" description="Applied to all recipients in this batch.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:12 }}>
                            <div>
                                <div style={{ ...eb(T.inkMuted), marginBottom:5 }}>Default role</div>
                                <RoleSelect style={sel} value={defaultRole} onChange={e=>setDefaultRole(e.target.value)} />
                                <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:3 }}>Used for rows that don't specify one.</div>
                            </div>
                            <div>
                                <div style={{ ...eb(T.inkMuted), marginBottom:5 }}>Invite expiry</div>
                                <select style={sel} value={expiry} onChange={e=>setExpiry(Number(e.target.value))}>
                                    {INVITE_EXPIRY_DAYS.map(n=><option key={n} value={n}>{n} days</option>)}
                                </select>
                            </div>
                        </div>
                    </SectionCard>
                </div>

                {/* Right rail */}
                <div style={{ position:'sticky', top:0 }}>
                    <SectionCard title="Seat impact" description="If you send all valid invites.">
                        {[
                            { label:'Active today', value:activeToday },
                            { label:'Pending today', value:pendingToday },
                            { label:'After this batch', value:activeToday + pendingToday + readyCount, warn: readyCount > 0 },
                        ].map((r,i) => (
                            <div key={i} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', padding:'7px 0', borderTop: i>0 ? `1px solid ${T.border}` : 'none' }}>
                                <span style={{ fontSize:12.5, color:T.inkMid }}>{r.label}</span>
                                <span style={{ fontSize:13.5, fontWeight:700, color: r.warn ? T.warn : T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{r.value}</span>
                            </div>
                        ))}
                    </SectionCard>

                    {/* The preview that sat here was invented — a sender, a subject, a note
                        that was never sent. Clerk writes the email (state §0.165). */}
                    <SectionCard title="The email" description="Sent by Clerk, not by Accelerep.">
                        <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.55 }}>
                            Each invitee gets Clerk's invitation email for this workspace, with a link that lasts {expiry} days.
                            Accepting it signs them in with the role chosen here. Pending invites lists who has not joined
                            yet, and Resend there sends a fresh link.
                        </div>
                    </SectionCard>
                </div>
            </div>
        </div>
    );
};

// The Import CSV page that stood here was a mockup (state §0.167): it read no
// file, said "In production, detected columns will appear", and its "Import
// users" closed the page. Import CSV opens the shared CSV importer for team
// members now — CsvImportModal, with the rules in src/utils/userImport.js — and
// each row it imports is an invitation.

// The export's rows are the list's (state §0.337; "Found by §0.337's map" (13)-(15), (18)): every named member, a
// pending invitation as Invited — filtered by a real Status (the list's one rule, memberStatus) and by Role, which the
// one control labelled "Status filter" did alone. Last active is gone (Jeff, 7 Dec: "Take it off"): nothing in the
// org's data holds it, and Clerk's last sign-in is the person's across every org they belong to. Joined is the day
// their membership of this org began, from Clerk ("Accepted the invite"); MFA by their Clerk id.
const EXPORT_STATUSES = [['All', 'All'], ['Active', 'Active'], ['Invited', 'Pending'], ['Deactivated', 'Deactivated']];
const exportStatusOf = (u) => (u.id?.startsWith('pending_') ? 'Invited' : memberStatus(u));   // as the list draws a pending row
const UsersExportPage = ({ settings, onBack, onUsers, mfaByEmail, clerkById }) => {
    const users = (settings.users || []).filter(u => u.name);   // the list's rows: it draws no row without a name
    const [statusFilter, setStatusFilter] = useState('All');
    const [roleFilter, setRoleFilter] = useState('All');
    const [exporting, setExporting] = useState(false);
    const [exportDone, setExportDone] = useState(false);
    const [exportError, setExportError] = useState('');

    const fieldGroups = [
        { group:'Identity', items:[['Name',true],['Email',true],['Phone',false],['Title',false]] },
        { group:'Access',   items:[['Role',true],['Team',true],['Manager',true],['Territory',true]] },
        { group:'Status',   items:[['Status',true],['MFA',true],['Joined',false]] },
    ];
    const [checked, setChecked] = useState(() => {
        const m = {}; fieldGroups.forEach(g => g.items.forEach(([k,v]) => { m[k] = v; })); return m;
    });

    const filteredUsers = users.filter(u => (statusFilter === 'All' || exportStatusOf(u) === statusFilter) && (roleFilter === 'All' || u.role === roleFilter));
    const checkedFields = Object.entries(checked).filter(([,v])=>v).map(([k])=>k);

    // A member's row: each field picked, as the file and its preview write it.
    const cellsOf = (u) => checkedFields.map(f => {
        if (f === 'Name') return u.name || '';
        if (f === 'Email') return u.email || '';
        if (f === 'Phone') return u.phone || u.mobile || '';   // the profile's own rule (state §0.337): its phone, else its mobile
        if (f === 'Title') return u.title || '';
        if (f === 'Role') return u.role || '';
        if (f === 'Team') return u.team || '';
        if (f === 'Manager') return managerNameOf(u, users) || '';
        if (f === 'Territory') return u.territory || '';
        if (f === 'Status') return exportStatusOf(u);   // was "Active" for everyone (state §0.164)
        // Live from Clerk (§0.59) — was smsNotifications.enabled, a notification preference exported as a security fact;
        // found by the member's Clerk id since §0.337.
        if (f === 'MFA') { const v = mfaOfMember(u, clerkById, mfaByEmail); return v === true ? 'On' : v === false ? 'Off' : 'Unknown'; }
        if (f === 'Joined') return joinedOfMember(u, clerkById) || 'Unknown';
        return '';
    });

    // Built at the press (state §0.337): an 800 ms wait saved the old org's roster after an org switch. Recorded in the
    // audit log first (Jeff, 7 Dec: "Log every export"): no record, no file — said above the page, kept until the next
    // press. After an org switch nothing is saved and nothing said (§0.175).
    const handleExport = async () => {
        if (exporting) return;
        const askedOrg = requestOrg();
        const rows = filteredUsers.map(cellsOf);
        setExporting(true); setExportDone(false); setExportError('');
        try {
            const unrecorded = await recordExport({ kind: 'users', format: 'CSV', rows: rows.length });
            if (!stillOrg(askedOrg)) return;
            if (unrecorded) { setExportError(unrecorded); return; }
            // Every cell by the one rule (state §0.332: a name holding a quote or a formula's start was written raw), the
            // file marked UTF-8 for Excel (§0.337); CSV alone (Jeff, 4 Dec: "CSV only").
            const blob = new Blob([csvFile(checkedFields, rows)], { type:'text/csv' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a'); a.href = url; a.download = `accelerep-users-${todayLocal()}.csv`;
            a.click(); URL.revokeObjectURL(url);
            setExportDone(true);
            setTimeout(() => setExportDone(false), 3000);
        } finally {
            setExporting(false);
        }
    };

    return (
        <div style={{ fontFamily:T.sans }}>
            <PeopleCrumb onBack={onBack} onUsers={onUsers} leaf="Export" />
            <PeoplePageHeader
                title="Export users"
                subtitle="One-time export of your workspace user list."
                statusDetail={`${filteredUsers.length} rows · ${checkedFields.length} fields`}
                statusState="read"
                rightActions={<>
                    <PeopleSecBtn onClick={onUsers}>Cancel</PeopleSecBtn>
                    <PeoplePriBtn onClick={handleExport} disabled={exporting}>
                        {exporting ? 'Exporting…' : exportDone ? '✓ Downloaded' : 'Download CSV'}
                    </PeoplePriBtn>
                </>}
            />

            {exportError && (
                <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:10, padding:'10px 14px', marginBottom:12, background:'rgba(156,58,46,0.08)', border:`1px solid ${T.border}`, borderRadius:T.r, color:T.danger, fontSize:12.5, fontWeight:600 }}>
                    <span style={{ flex:1 }}>{exportError}</span>
                    {/* Kept until closed (guide §18b125 rule 5), never only by another press that records another export. */}
                    <button onClick={() => setExportError('')} aria-label="Close" style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:13, padding:0, fontFamily:T.sans }}>✕</button>
                </div>
            )}
            <div style={{ display:'grid', gridTemplateColumns:'1fr 280px', gap:18, alignItems:'start' }}>
                <div>
                    <SectionCard title="Scope" description="Which users to include.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:12 }}>
                            <div>
                                <div style={{ ...eb(T.inkMuted), marginBottom:5 }}>Status</div>
                                <select value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}
                                    style={{ width:'100%', padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontFamily:T.sans, background:T.surface, color:T.ink, outline:'none' }}>
                                    {/* The list's own statuses (memberStatus.js), "Pending" for an invitation as its chip says. */}
                                    {EXPORT_STATUSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
                                </select>
                            </div>
                            <div>
                                <div style={{ ...eb(T.inkMuted), marginBottom:5 }}>Role</div>
                                <select value={roleFilter} onChange={e=>setRoleFilter(e.target.value)}
                                    style={{ width:'100%', padding:'6px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontFamily:T.sans, background:T.surface, color:T.ink, outline:'none' }}>
                                    <option value="All">All</option>
                                    {/* The one role list (src/utils/roles.js) — this filter carried its own four. */}
                                    {ROLE_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                </select>
                            </div>
                            <div>
                                <div style={{ ...eb(T.inkMuted), marginBottom:5 }}>Format</div>
                                <div style={{ fontSize:12.5, color:T.inkMid, padding:'6px 0' }}>CSV</div>
                            </div>
                        </div>
                    </SectionCard>

                    <SectionCard title="Fields" description="Pick which columns to include.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:16 }}>
                            {fieldGroups.map(g => (
                                <div key={g.group}>
                                    <div style={{ ...eb(T.inkMuted), marginBottom:8 }}>{g.group}</div>
                                    {g.items.map(([k]) => (
                                        <label key={k} style={{ display:'flex', alignItems:'center', gap:8, padding:'5px 0', cursor:'pointer', fontSize:12.5, color:T.ink }}>
                                            <RCheck on={!!checked[k]} onChange={v => setChecked(prev => ({ ...prev, [k]:v }))}/>
                                            {k}
                                        </label>
                                    ))}
                                </div>
                            ))}
                        </div>
                    </SectionCard>
                </div>

                <div style={{ position:'sticky', top:0 }}>
                    <SectionCard title="Preview" description="First row, selected fields.">
                        <div style={{ padding:10, background:T.bg, borderRadius:T.r, fontFamily:'ui-monospace,Menlo,monospace', fontSize:11, color:T.inkMid, wordBreak:'break-all', lineHeight:1.6 }}>
                            {/* The file's first lines as written (state §0.332) — it showed three fields and quotes of its own. */}
                            {csvText(checkedFields, filteredUsers.slice(0,1).map(cellsOf)).split('\r\n').map((line, i) => <div key={i}>{line}</div>)}
                        </div>
                    </SectionCard>
                    <SectionCard title="About exports" description="">
                        <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.6 }}>
                            Each export is recorded in the audit log. The file is saved by your browser; nothing is kept on the server.
                        </div>
                    </SectionCard>
                </div>
            </div>
        </div>
    );
};

// Invitations not yet accepted (state §0.165): the roster's invited rows and
// this org's pending Clerk invitations, with Clerk's own dates. The page read
// rows with a lower-case 'invited' status — the invite path stores 'Invited', so
// it listed none — and printed made-up figures ("Opened email", "Sent Recently",
// "in 7d") beside buttons that did nothing: Revoke only hid the row on screen.
const UsersPendingPage = ({ settings, onBack, onUsers }) => {
    const { showConfirm, setSettings } = useApp();
    // null while reading; false when the read failed — never "read, and empty" (the §0.249 review): a row's link and the
    // invitations made only in Clerk are then unknown, never "No live link" nor "No invitations pending."; else Clerk's list.
    const [clerkInvites, setClerkInvites] = useState(null);
    const invitesUnread = clerkInvites === false;
    const [loadError, setLoadError] = useState('');
    const [actionError, setActionError] = useState('');
    const [busyEmail, setBusyEmail] = useState(null);

    const loadInvites = React.useCallback(async () => {
        setLoadError('');
        try {
            const res = await dbFetch('/.netlify/functions/users?invitations=pending');
            // The ok check before the body (docs/design/refusal-sweep Part 12): it said "HTTP N", the ref dropped.
            if (!res.ok) throw new Error(await readRefusal(res));
            const pending = await res.json();
            if (!Array.isArray(pending?.invitations)) throw new Error('Its answer could not be read.');
            setClerkInvites(pending.invitations);
        } catch (e) {
            setClerkInvites(false);   // unread — the roster's invited rows still draw, their links unknown
            setLoadError(`Clerk's invitations could not be read, so the dates are missing — ${failureWords(e)}`);
        }
    }, []);
    useEffect(() => { loadInvites(); }, [loadInvites]);

    const entries = invitationEntries(settings.users || [], clerkInvites || []);
    const now = Date.now();
    const isExpired = (inv) => !!(inv && inv.expiresAt && inv.expiresAt < now);
    const liveCount = entries.filter(e => e.invite && !isExpired(e.invite)).length;

    // A Resend whose answer proved nothing may have emailed a fresh link (state §0.264, the unknown-save rule, Part 5): its
    // row's Resend is held — a second press would email them again — until the page is opened again.
    const [heldResends, setHeldResends] = useState(() => new Set());
    const doResend = async (e) => {
        if (busyEmail || heldResends.has(e.email)) return;
        setBusyEmail(e.email); setActionError('');
        try { await resendInvite(e.row); await loadInvites(); }
        catch (err) {
            if (unknownOf(err)) setHeldResends(prev => new Set(prev).add(e.email));
            setActionError(actionSaid(err, `Could not resend to ${e.email}: `, `A fresh link to ${e.email}`, 'sent'));
            await loadInvites();   // the earlier link may be gone all the same (state §0.406)
        }
        finally { setBusyEmail(null); }
    };
    const doRevoke = (e) => {
        if (busyEmail) return;
        const who = e.email || e.row.name;
        showConfirm(revokeAsks(e.email, who, !!e.row), async () => {
            setBusyEmail(who); setActionError('');
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.222)
            try {
                const r = await revokeInvite({ email: e.email, id: e.row?.id });
                if (!stillOrg(askedOrg)) return;
                // Only a list that was read loses the row: an unread one (false) stays unread, never "read, and empty".
                setClerkInvites(prev => Array.isArray(prev) ? prev.filter(inv => inv.email !== e.email) : prev);
                // A revoke that landed with an answer that cannot be read: its row and lists are the server's.
                if (!r) { setActionError(e.email ? REVOKED_UNREAD : REMOVED_UNREAD); return; }
                setSettings(prev => settingsAfterRemoval(prev, r.removedRowId, r));   // the Pending page's revoke
                const note = removalNote(r);
                if (note) setActionError(note);
            } catch (err) {
                if (!stillOrg(askedOrg)) return;
                setActionError(revokeSaid(err, e.email, who));   // maybe (state §0.264)
            }
            finally { setBusyEmail(null); }
        }, false);
    };

    return (
        <div style={{ fontFamily:T.sans }}>
            <PeopleCrumb onBack={onBack} onUsers={onUsers} leaf="Pending invites" />
            <PeoplePageHeader
                title="Pending invites"
                subtitle="Invited, not joined yet. Revoke withdraws the invitation in Clerk; Resend sends a fresh link."
                statusDetail={clerkInvites === null ? 'Reading invitations…' : invitesUnread ? `${entries.length} invited in the roster · Clerk's list not read` : `${entries.length} pending · ${liveCount} with a live link`}
                statusState={clerkInvites === null ? 'loading' : invitesUnread ? 'unread' : 'read'}
                rightActions={<PeoplePriBtn onClick={onUsers}>← Back to users</PeoplePriBtn>}
            />
            {loadError && (
                <div style={{ marginBottom:12, padding:'9px 12px', background:`${T.warn}12`, border:`1px solid ${T.warn}55`, borderRadius:T.r, fontSize:12.5, color:T.warn }}>{loadError}</div>
            )}
            {actionError && (
                <div style={{ display:'flex', alignItems:'flex-start', gap:10, marginBottom:12, padding:'9px 12px', background:`${T.danger}12`, border:`1px solid ${T.danger}55`, borderRadius:T.r, fontSize:12.5, color:T.danger }}>
                    <span style={{ flex:1 }}>{actionError}</span>
                    <button onClick={() => setActionError('')} aria-label="Close" style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:13, padding:0, fontFamily:T.sans }}>✕</button>
                </div>
            )}
            <SectionCard title="Invitations" description="Sent and expiry dates are Clerk's.">
                {entries.length === 0 ? (
                    <div style={{ padding:'32px', textAlign:'center', color:T.inkMuted, fontSize:13 }}>
                        {clerkInvites === null ? 'Reading invitations…' : invitesUnread ? "No invited member in the roster. Clerk's invitations could not be read, so any made there are not listed." : 'No invitations pending.'}
                    </div>
                ) : entries.map((e, i) => {
                    const expired = isExpired(e.invite);
                    return (
                        <div key={e.email || e.row.id} style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 0', borderBottom: i < entries.length-1 ? `1px solid ${T.border}` : 'none' }}>
                            <UserAvatar name={e.row?.name || e.email} size={32}/>
                            <div style={{ flex:1, minWidth:0 }}>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{e.row?.name || e.email}</div>
                                <div style={{ fontSize:11, color:T.inkMuted }}>{e.email || 'No email address, so no invitation can reach them. Remove them, then invite them again with one.'}</div>
                            </div>
                            {e.row ? <RolePill role={e.row.role || 'User'}/> : <span style={{ fontSize:11, color:T.inkMuted }}>Not in the roster</span>}
                            <div style={{ fontSize:11, color:T.inkMuted, minWidth:90 }}>Sent {fmtDate(e.invite?.createdAt)}</div>
                            <div style={{ fontSize:11, fontWeight:600, minWidth:110, color: !e.email || (!e.invite && invitesUnread) ? T.inkMuted : !e.invite || expired ? T.warn : T.inkMid }}>
                                {!e.email ? 'No invitation' : !e.invite ? (clerkInvites === null ? '…' : invitesUnread ? 'Link not read' : 'No live link') : expired ? `Expired ${fmtDate(e.invite.expiresAt)}` : `Expires ${fmtDate(e.invite.expiresAt)}`}
                            </div>
                            <div style={{ display:'flex', gap:6, alignItems:'center' }}>
                                {e.row && e.email && <PeopleSecBtn onClick={() => doResend(e)} disabled={heldResends.has(e.email)}>{busyEmail === e.email ? 'Working…' : 'Resend'}</PeopleSecBtn>}
                                <PeopleSecBtn onClick={() => doRevoke(e)}>{e.email ? 'Revoke' : 'Remove'}</PeopleSecBtn>
                            </div>
                        </div>
                    );
                })}
            </SectionCard>
        </div>
    );
};

// The Seat usage page (state §0.168). It printed a "Business plan · billed
// monthly", a $39 per-seat price, a "Soft cap" overage policy and a 50-seat
// cap, with a "Manage plan" and two "Add seats" wired to nothing — there is no
// plan and no billing. The one limit that is real is Clerk's membership limit
// for the organization (users?seats=true): the members Clerk counts against it,
// the invitations pending, and the roster's members by role and by team.
const UsersSeatPage = ({ settings, onBack, onUsers, seats, seatsFailed }) => {
    const users = settings.users || [];
    // The roster's members: everyone but an invitation not yet accepted. A
    // deactivated member is still one in Clerk — deactivating is the app's.
    const members = users.filter(u => u.name && memberStatus(u) !== 'Invited');
    const limit   = Number.isFinite(seats?.limit) ? seats.limit : null;        // 0 is no limit
    const inClerk = Number.isFinite(seats?.members) ? seats.members : null;
    const pending = Number.isFinite(seats?.pendingInvitations) ? seats.pendingInvitations : null;
    const capped  = limit > 0 && inClerk !== null;
    const pct     = capped ? inClerk / limit : null;
    const left    = capped ? Math.max(limit - inClerk, 0) : null;

    // Counted off `role` (the users.role column), not `userType` (a copy in the
    // profile blob that no role change ever updated). The counts were reading the
    // stale copy, which is why this panel could show Admins 0 with an Admin on the
    // screen above it. `Unrecognised` is deliberately visible rather than dropped:
    // those users are treated as reps by the server and someone has to know.
    const countRole = (v) => members.filter(u => u.role === v).length;
    const breakdown = [
        { role:'Admin',         count: countRole('Admin'),      color:'#6b2a22' },
        { role:'Manager',       count: countRole('Manager'),    color:'#b87333' },
        { role:'Sales Rep',     count: countRole('User'),       color:'#4d6b3d' },
        { role:'Dispatcher',    count: countRole('Dispatcher'), color:'#7a6a48' },
        { role:'Technician',    count: countRole('Technician'), color:'#5e4e7a' },
        { role:'ReadOnly',      count: countRole('ReadOnly'),   color:'#3a5a7a' },
        { role:'Unrecognised',  count: members.filter(u => !isKnownRole(u.role)).length, color:'#9c3a2e' },
    ].filter(b => b.count > 0);
    // The bar is out of the limit when there is one, else out of the members.
    const scale = Math.max(capped ? limit : 0, members.length, 1);

    const allTeams = [...new Set(members.map(u => u.team).filter(Boolean))].sort();
    const teamCounts = allTeams.map(t => ({ name:t, count:members.filter(u=>u.team===t).length }));
    const maxTeam = Math.max(...teamCounts.map(t=>t.count), 1);

    const status = !seats ? (seatsFailed ? 'Unknown — could not read Clerk' : 'Loading…')
        : inClerk === null ? 'Unknown — Clerk sent no count'
        : capped ? `${inClerk} of ${limit} members (${Math.round(pct * 100)}%)`
        : limit === 0 ? `${inClerk} members · no limit`
        : `${inClerk} members`;
    // Read only when Clerk's count is in hand: a failed read and an answer with no count are not (the ✓ is a read's).
    const statusState = !seats ? (seatsFailed ? 'unread' : 'loading') : inClerk === null ? 'unread' : 'read';

    return (
        <div style={{ fontFamily:T.sans }}>
            <PeopleCrumb onBack={onBack} onUsers={onUsers} leaf="Seat usage" />
            <PeoplePageHeader
                title="Seat usage"
                subtitle="Members of this organization against Clerk's membership limit — the one limit there is."
                statusDetail={status}
                statusState={statusState}
                rightActions={
                    <PeopleSecBtn onClick={() => window.open('https://dashboard.clerk.com', '_blank', 'noopener')}>
                        Membership limit — set in Clerk ↗
                    </PeopleSecBtn>
                }
            />

            <SectionCard title="Members" description="Counted by Clerk, which holds the limit.">
                <div style={{ display:'flex', alignItems:'baseline', gap:12, marginBottom:14 }}>
                    <span style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:700, fontSize:52, color:T.ink, lineHeight:1 }}>{inClerk ?? '—'}</span>
                    <span style={{ fontSize:16, color:T.inkMid }}>{capped ? `of ${limit} allowed` : limit === 0 ? 'members · no limit set' : 'members'}</span>
                    <span style={{ flex:1 }}/>
                    {capped && <span style={{ fontSize:11.5, color:T.inkMuted }}>{left} remaining</span>}
                </div>
                {/* The roster's members by role */}
                <div style={{ display:'flex', height:20, borderRadius:T.r, overflow:'hidden', border:`1px solid ${T.border}`, marginBottom:10 }}>
                    {breakdown.map(b => (
                        <div key={b.role} title={`${b.role}: ${b.count}`} style={{ width:`${(b.count/scale)*100}%`, background:b.color }}/>
                    ))}
                    <div style={{ flex:1, background:T.surface2 }}/>
                </div>
                <div style={{ display:'flex', flexWrap:'wrap', gap:12 }}>
                    {breakdown.map(b => (
                        <div key={b.role} style={{ display:'flex', alignItems:'center', gap:6, fontSize:11.5, color:T.inkMid }}>
                            <span style={{ width:8, height:8, background:b.color, borderRadius:2 }}/>
                            <span>{b.role}</span>
                            <span style={{ fontFamily:'ui-monospace,Menlo,monospace', color:T.ink, fontWeight:700 }}>{b.count}</span>
                        </div>
                    ))}
                    {capped && (
                        <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:11.5, color:T.inkMuted }}>
                            <span style={{ width:8, height:8, background:T.surface2, borderRadius:2, border:`1px solid ${T.borderStrong}` }}/>
                            <span>Available</span>
                            <span style={{ fontFamily:'ui-monospace,Menlo,monospace', fontWeight:700 }}>{left}</span>
                        </div>
                    )}
                </div>
                <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:10, lineHeight:1.5 }}>
                    The bar is the roster's members by role.
                    {pending !== null && ` ${pending} invitation${pending === 1 ? '' : 's'} pending in Clerk.`}
                </div>
            </SectionCard>

            <div style={{ display:'grid', gridTemplateColumns:'1fr 280px', gap:18, alignItems:'start' }}>
                <SectionCard title="By team" description="Members per team.">
                    {teamCounts.length === 0
                        ? <div style={{ color:T.inkMuted, fontSize:13, textAlign:'center', padding:24 }}>No teams configured.</div>
                        : teamCounts.map(t => (
                            <div key={t.name} style={{ marginBottom:12 }}>
                                <div style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                                    <span style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{t.name}</span>
                                    <span style={{ fontSize:12, fontFamily:'ui-monospace,Menlo,monospace', fontWeight:700, color:T.ink }}>{t.count}</span>
                                </div>
                                <div style={{ height:4, background:T.surface2, borderRadius:2 }}>
                                    <div style={{ width:`${(t.count/maxTeam)*100}%`, height:'100%', background:T.goldInk, borderRadius:2 }}/>
                                </div>
                            </div>
                        ))
                    }
                </SectionCard>

                <div style={{ position:'sticky', top:0 }}>
                    <SectionCard title="Membership limit" description="Clerk's, for this organization.">
                        {[
                            ['Limit',               limit === null ? '—' : limit === 0 ? 'None' : String(limit)],
                            ['Members',             inClerk === null ? '—' : String(inClerk)],
                            ['Invitations pending', pending === null ? '—' : String(pending)],
                        ].map(([k,v],i) => (
                            <div key={k} style={{ display:'flex', justifyContent:'space-between', padding:'7px 0', borderTop: i>0?`1px solid ${T.border}`:'none' }}>
                                <span style={{ fontSize:12.5, color:T.inkMid }}>{k}</span>
                                <span style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{v}</span>
                            </div>
                        ))}
                        <div style={{ fontSize:11.5, color:T.inkMuted, lineHeight:1.5, marginTop:8 }}>
                            Set per organization in the Clerk dashboard: Organizations → this organization → Membership limit.
                        </div>
                    </SectionCard>
                    {capped && pct >= 0.8 && (
                        <SectionCard title={pct >= 1 ? '⚠ At the limit' : '⚠ Approaching the limit'} description="">
                            <div style={{ fontSize:12.5, color: pct >= 1 ? T.danger : T.warn, lineHeight:1.55 }}>
                                <strong>{inClerk}</strong> of <strong>{limit}</strong> memberships are taken. At the limit Clerk refuses the next member — raise it in the Clerk dashboard.
                            </div>
                        </SectionCard>
                    )}
                </div>
            </div>
        </div>
    );
};

const UsersSecurityPage = ({ settings, onBack, onUsers, mfaData, mfaFailed }) => {
    // Everything on this page is REAL or says it is unknown (§0.59). The
    // first version derived "MFA" from smsNotifications.enabled — a
    // notification preference standing in for a security fact — hardcoded
    // SSO/session-policy/stale tiles, rendered four fabricated audit events
    // with demo names, and offered four buttons wired to nothing. A security
    // page whose signals are invented is worse than no page: it certifies.
    // Loading until the fetch answers; a fetch that failed is UNKNOWN, not
    // loading — this page said "Loading…" for good, and "nobody" not enrolled,
    // in green (state §0.167).
    const loading     = mfaData === null && !mfaFailed;
    const failed      = mfaData === null && !!mfaFailed;
    const enrolled    = mfaData?.enrolled ?? 0;
    const total       = mfaData?.total ?? 0;
    const notEnrolled = mfaData?.notEnrolled ?? [];
    const score       = total > 0 ? Math.round(enrolled / total * 100) : null;
    const scoreColor  = score === null ? T.border : score >= 80 ? T.ok : score >= 60 ? T.warn : T.danger;

    // Real security-relevant audit entries — the same trail AuditDetail
    // renders, narrowed to identity/config actions.
    const [events, setEvents] = React.useState(null);
    // A read that failed is said, never "Loading…" for good nor "No … events" (docs/design/refusal-sweep Part 12).
    const [eventsError, setEventsError] = React.useState('');
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/audit-log');
                if (cancelled) return;
                if (!res.ok) throw new Error(await readRefusal(res));
                const trail = await res.json();
                if (cancelled) return;
                if (!Array.isArray(trail?.entries)) throw new Error('Its answer could not be read.');
                setEvents(trail.entries
                    .filter(e => /^user\.|^settings\.|apikey/.test(e.action || ''))
                    .slice(0, 8));
            } catch (e) { if (!cancelled) setEventsError(failureWords(e)); }
        })();
        return () => { cancelled = true; };
    }, []);
    const relWhen = (ts) => {
        if (!ts) return '—';
        const mins = Math.floor((Date.now() - new Date(ts).getTime()) / 60000);
        if (mins < 60)   return mins <= 1 ? 'just now' : `${mins}m ago`;
        if (mins < 1440) return `${Math.floor(mins / 60)}h ago`;
        return `${Math.floor(mins / 1440)}d ago`;
    };

    return (
        <div style={{ fontFamily:T.sans }}>
            <PeopleCrumb onBack={onBack} onUsers={onUsers} leaf="Security health" />
            <PeoplePageHeader
                title="Security health"
                subtitle="MFA enrollment live from Clerk · events from the audit log."
                statusDetail={loading ? 'Loading…' : failed ? 'MFA unknown — could not read Clerk' : `MFA ${enrolled}/${total} enrolled${score !== null ? ` · ${score}%` : ''}`}
                statusState={loading ? 'loading' : failed ? 'unread' : 'read'}
                rightActions={
                    <PeopleSecBtn onClick={() => window.open('https://dashboard.clerk.com', '_blank', 'noopener')}>
                        MFA policy — managed in Clerk ↗
                    </PeopleSecBtn>
                }
            />

            <SectionCard title="MFA enrollment" description="Second-factor enrollment across the workspace, live from Clerk.">
                <div style={{ display:'grid', gridTemplateColumns:'140px 1fr', gap:24, alignItems:'center' }}>
                    {/* Enrollment ring */}
                    <div style={{ position:'relative', width:120, height:120, margin:'0 auto' }}>
                        <svg viewBox="0 0 100 100" style={{ width:'100%', height:'100%', transform:'rotate(-90deg)' }}>
                            <circle cx="50" cy="50" r="42" fill="none" stroke={T.border} strokeWidth="10"/>
                            <circle cx="50" cy="50" r="42" fill="none" stroke={scoreColor} strokeWidth="10"
                                strokeDasharray={`${((score ?? 0)/100)*264} 264`} strokeLinecap="round"/>
                        </svg>
                        <div style={{ position:'absolute', inset:0, display:'flex', alignItems:'center', justifyContent:'center', flexDirection:'column' }}>
                            <span style={{ fontFamily:T.serif, fontStyle:'italic', fontWeight:700, fontSize:32, color:T.ink, lineHeight:1 }}>{score === null ? '—' : `${score}%`}</span>
                            <span style={{ fontSize:10, color:scoreColor, fontWeight:700, marginTop:2 }}>{score === null ? (loading ? 'LOADING' : 'UNKNOWN') : 'ENROLLED'}</span>
                        </div>
                    </div>
                    {/* Only what Clerk actually tells us. SSO state, session
                        policy and password ages live in the Clerk dashboard —
                        the old tiles hardcoded them ("Okta configured", "12h")
                        for every org. */}
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:10 }}>
                        {[
                            { label:'MFA enrolled',     value: loading ? '…' : failed ? '—' : `${enrolled}/${total}`, sub: failed ? 'could not read Clerk' : 'live from Clerk', color: failed ? T.inkMuted : notEnrolled.length > 0 ? T.warn : T.ok },
                            { label:'Not enrolled',     value: loading ? '…' : failed ? '—' : `${notEnrolled.length}`, sub: failed ? 'unknown' : notEnrolled.length > 0 ? 'listed below' : 'nobody', color: failed ? T.inkMuted : notEnrolled.length > 0 ? T.warn : T.ok },
                            { label:'SSO · sessions',   value:'Clerk', sub:'managed in the Clerk dashboard', color:T.inkMuted },
                        ].map((m,i) => (
                            <div key={i} style={{ padding:'10px 12px', background:T.bg, border:`1px solid ${T.border}`, borderLeft:`3px solid ${m.color}`, borderRadius:T.r }}>
                                <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:0.5, marginBottom:2 }}>{m.label}</div>
                                <div style={{ fontSize:18, fontWeight:700, color:m.color, fontFamily:'ui-monospace,Menlo,monospace', lineHeight:1 }}>{m.value}</div>
                                <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:2 }}>{m.sub}</div>
                            </div>
                        ))}
                    </div>
                </div>
            </SectionCard>

            {!loading && notEnrolled.length > 0 && (
                <SectionCard title={`MFA not enabled (${notEnrolled.length})`} description="Clerk members without a second factor. Enrollment and enforcement happen in Clerk.">
                    <div style={{ display:'grid', gridTemplateColumns:'1fr 140px 110px', gap:8, padding:'0 0 8px', borderBottom:`1px solid ${T.border}`, marginBottom:4 }}>
                        {['USER','ROLE',''].map((h,i) => (
                            <div key={i} style={{ ...eb(T.inkMuted), fontSize:9.5 }}>{h}</div>
                        ))}
                    </div>
                    {notEnrolled.map((u,i) => (
                        <div key={u.userId || i} style={{ display:'grid', gridTemplateColumns:'1fr 140px 110px', gap:8, alignItems:'center', padding:'9px 0', borderBottom: i<notEnrolled.length-1 ? `1px solid ${T.border}` : 'none' }}>
                            <div style={{ display:'flex', alignItems:'center', gap:8 }}>
                                <UserAvatar name={u.name} size={24}/>
                                <div>
                                    <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{u.name}</div>
                                    <div style={{ fontSize:10.5, color:T.inkMuted }}>{u.email}</div>
                                </div>
                            </div>
                            <span style={{ fontSize:12, color:T.inkMid }}>{u.role || '—'}</span>
                            <span style={{ fontSize:11, color:T.warn }}>○ MFA off</span>
                        </div>
                    ))}
                </SectionCard>
            )}
            {!loading && notEnrolled.length === 0 && total > 0 && (
                <SectionCard title="MFA not enabled (0)" description="Clerk members without a second factor.">
                    <div style={{ padding:'24px', textAlign:'center', color:T.inkMuted, fontSize:13 }}>Every Clerk member has MFA enabled.</div>
                </SectionCard>
            )}

            <SectionCard title="Recent security events" description="Identity and configuration actions from the org's audit log.">
                <div style={{ display:'grid', gridTemplateColumns:'80px 140px 1fr', gap:8, padding:'0 0 8px', borderBottom:`1px solid ${T.border}`, marginBottom:4 }}>
                    {['WHEN','ACTOR','EVENT'].map((h,i) => (
                        <div key={i} style={{ ...eb(T.inkMuted), fontSize:9.5 }}>{h}</div>
                    ))}
                </div>
                {(events || []).map((e,i) => (
                    <div key={e.id || i} style={{ display:'grid', gridTemplateColumns:'80px 140px 1fr', gap:8, alignItems:'center', padding:'9px 0', borderBottom: i<events.length-1 ? `1px solid ${T.border}` : 'none' }}>
                        <span style={{ fontSize:11.5, color:T.inkMuted }}>{relWhen(e.timestamp)}</span>
                        <span style={{ fontSize:12, color:T.inkMid, fontWeight:600, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.userName || e.userId || 'System'}</span>
                        <span style={{ fontSize:12.5, color:T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{e.action}{e.entityName ? ` — ${e.entityName}` : ''}</span>
                    </div>
                ))}
                {(!events || events.length === 0) && (
                    <div style={{ padding:'18px', textAlign:'center', color:T.inkMuted, fontSize:12.5, fontStyle:'italic' }}>
                        {events === null ? (eventsError ? `The audit log could not be read — ${eventsError}` : 'Loading…') : 'No identity or configuration events in the last 500 audit entries.'}
                    </div>
                )}
            </SectionCard>
        </div>
    );
};

// Deactivating takes away every right the member has in this org; reactivating
// gives it back — the row keeps its role (state §0.164). Both are an Admin's:
// the server refuses anyone else, and anyone deactivating themselves. Only
// `active` is sent; the server merges it into the stored row and sets the
// status, and its answer is the row as it now stands.
// The ok check before the body (docs/design/refusal-sweep Part 12): a refusal is thrown in the server's words with
// their ref, else "The server returned N." — it said "HTTP N". A landed answer that cannot be read is taken as landed:
// the row as sent.
const setMemberActive = async (id, active) => {
    const res = await dbFetch('/.netlify/functions/users', {
        method:'PUT', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ id, active }),
    });
    // Thrown with whether it may have landed (state §0.264, the unknown-save rule, Part 5): the caller says actionSaid.
    if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
    const stored = await res.json().catch(() => null);
    return stored?.user || { id, active };
};

// Invitations (state §0.165). Revoke withdraws THIS org's Clerk invitation for
// the email and removes its row — the old Revoke only hid the row on screen, and
// Delete user left the invitation live. Resend is the invite again: the server
// revokes the old invitation and Clerk sends a fresh link.
// A row with no email address has no invitation in Clerk (state §0.407): it is removed by its id.
const revokeAsks = (email, name, row = true) => (email
    ? `Revoke the invitation to ${email}? Its link stops working${row ? ' and their row is removed' : ''}. You can invite them again later.`
    : `Remove ${name}? They have no email address, so no invitation can reach them. You can invite them again with one.`);
const revokeSaid = (err, email, name) => (email
    ? actionSaid(err, `Could not revoke the invitation to ${email}: `, `The invitation to ${email}`, 'revoked')
    : actionSaid(err, `Could not remove ${name}: `, name, 'removed'));
const revokeInvite = async ({ email, id }) => {
    const res = await (email ? dbFetch('/.netlify/functions/users', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ action:'revoke-invite', email }),
    }) : dbFetch(`/.netlify/functions/users?id=${encodeURIComponent(id)}`, { method:'DELETE' }));
    if (!res.ok) {
        const r = await writeRefusalOf(res);
        // Nothing pending (state §0.271): an earlier Revoke landed, its answer lost — revoked, its answer unread (null).
        if (landedBefore(res.status, r.body)) return null;
        throw refusalError(r.words, r.heard);   // may have landed (state §0.264)
    }
    // Landed: its answer (the row taken off, the lists as written), or null when it cannot be read — said by the caller.
    const answer = await res.json().catch(() => null);
    return answer && !email ? { ...answer, removedRowId: id } : answer;
};
// A revoked invitation's row is gone (state §0.165), and since §0.222 the server takes its id off the org's team and
// territory lists in the same request and answers them (users.mjs); each screen applies the answer
// (teamMembership.js settingsAfterRemoval) — no screen writes the list of its own any more.
const resendInvite = async (row) => {
    const res = await dbFetch('/.netlify/functions/users', {
        method:'POST', headers:{'Content-Type':'application/json'},
        body:JSON.stringify({ action:'invite', invites:[{ email: row.email, role: row.role || 'User', team: row.team || null, territory: row.territory || null }] }),
    });
    const d = await res.json().catch(() => ({}));
    // Only the server's own refusal (a 4xx with a top-level `error`) proves nothing went out (state §0.264, the unknown-save
    // rule, Part 5), or its row marked as never gone out (`maybeSent: false`, state §0.406); a row with no mark may have.
    const heard = heardRefusal(res.status, d) || d.errors?.[0]?.maybeSent === false;
    const refused = Array.isArray(d.errors) && d.errors[0];
    if (refused) throw refusalError(refused.error || 'Clerk refused the invitation', heard);
    if (!res.ok) throw refusalError(refusalWords(res, d), heard);
    return d;
};
const fmtDate = (ms) => (ms ? new Date(ms).toLocaleDateString() : '—');

// The profile header's status. It read "● Active" for every member, deactivated
// and invited included (state §0.164). Red is for Delete (the style guide), so a
// deactivated member reads muted.
const STATUS_PILL = { Active: STATUS_STYLES.ok, Invited: STATUS_STYLES.partial, Deactivated: STATUS_STYLES.none };
// The Users row menu's place (guide §16, the menu rule — state §0.167): fixed,
// from the ⋯ button's rect, right-aligned to it, below it unless the room under
// it is short and there is more above, and kept 8px inside the viewport.
const KEBAB_W = 200;
const kebabPlacement = (r) => {
    const below = window.innerHeight - r.bottom, above = r.top;
    const openUp = below < 240 && above > below;
    const left = Math.max(8, Math.min(r.right - KEBAB_W, window.innerWidth - KEBAB_W - 8));
    return openUp
        ? { left, bottom: window.innerHeight - r.top + 4, maxHeight: above - 16 }
        : { left, top: r.bottom + 4, maxHeight: below - 16 };
};

const StatusPill = ({ status }) => {
    const s = STATUS_PILL[status] || STATUS_STYLES.none;
    return (
        <span style={{ marginLeft:10, display:'inline-flex', alignItems:'center', gap:4, padding:'2px 8px', background:s.bg, color:s.fg, borderRadius:T.r, fontSize:11, fontWeight:700 }}>● {status}</span>
    );
};

// The Manager box (state §0.212 — guide §18b77 rule 1: a choice of people is a type-ahead, never a list of everyone):
// the chosen member as a chip with an × — greyed, with why, when the box does not offer them as stored — or, with
// none chosen, a search of the members offered by the shared matcher (fifty, best first, the rest announced). The
// list is portaled and fixed, from the field's rect (guide §16, the menu rule); its Escape is marked, so App's own
// Escape leaves the page be (state §0.177).
const MemberTypeahead = ({ options, chosenName, held, onPick, inputStyle, placeholder }) => {
    const [query, setQuery] = useState('');
    const [open, setOpen] = useState(false);
    const [pos, setPos] = useState(null);
    const [refocus, setRefocus] = useState(false);
    // A pick swaps the field for the chip: the focus goes to the chip's ×, not to the page.
    const [refocusChip, setRefocusChip] = useState(false);
    const chipRef = React.useRef(null);
    const fieldRef = React.useRef(null);
    const listRef = React.useRef(null);
    const { shown, more } = peopleMatching(options, query);
    const show = (q) => setOpen(!!searchKey(q));
    // Placed from the field at every drawing while it is open (state §0.407): a banner that comes or goes above moves the
    // field, and no scroll or resize says so.
    React.useLayoutEffect(() => {
        const r = open && fieldRef.current ? fieldRef.current.getBoundingClientRect() : null;
        if (!r) return;
        const next = { ...popoverPlacement(r, { width: r.width, height: 220 }), width: r.width };
        setPos(prev => (JSON.stringify(prev) === JSON.stringify(next) ? prev : next));
    });
    const pick = (id) => { onPick(id); setQuery(''); setOpen(false); setRefocusChip(true); };
    React.useEffect(() => {
        if (refocusChip && chipRef.current) { chipRef.current.focus(); setRefocusChip(false); }
    }, [refocusChip, chosenName, held]);
    // Closed by a scroll or a resize, which move the field from under it — but not by its own scrollbar, nor by the
    // field's own scroll as the query outgrows it (a text box scrolls its text, and says so). A resize's target is the
    // window, which `contains` refuses: the node check comes first (state §0.212, its browser check).
    React.useEffect(() => {
        if (!open) return;
        const close = (e) => { if (e && e.target instanceof Node && (e.target === fieldRef.current || (listRef.current && listRef.current.contains(e.target)))) return; setOpen(false); };
        window.addEventListener('scroll', close, true);
        window.addEventListener('resize', close);
        return () => { window.removeEventListener('scroll', close, true); window.removeEventListener('resize', close); };
    }, [open]);
    // A popover in the one Escape order (state §0.232): portaled at its place's 12000 (it was 1000) and nested in the page,
    // it takes the Escape first; the field's own Escape is gone.
    useLocalLayer(open && !!pos, { onClose: () => setOpen(false), place: 'tabPopover' });
    // A held name the box does offer (not linked) is searched for as it is taken off, so Enter links it (state §0.407).
    const takeOff = () => {
        setRefocus(true); onPick('');
        if (held && options.some(o => o.name === chosenName)) { setQuery(chosenName); setOpen(true); }
    };
    if (chosenName || held) return (
        <div style={{ ...inputStyle, display:'flex', alignItems:'center', justifyContent:'space-between', gap:6, cursor:'default' }}>
            <span style={{ color: held ? T.inkMuted : T.ink, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{held || chosenName}</span>
            <button ref={chipRef} type="button" onClick={takeOff} title={`Remove ${chosenName || 'the manager'}`}
                style={{ background:'none', border:'none', cursor:'pointer', color:T.inkMuted, fontSize:14, lineHeight:1, padding:0 }}>×</button>
        </div>
    );
    return (
        <div>
            <input ref={fieldRef} type="text" value={query} placeholder={placeholder} autoComplete="off" autoFocus={refocus} style={inputStyle}
                onChange={e => { setQuery(e.target.value); show(e.target.value); }}
                onFocus={() => show(query)}
                onBlur={() => setTimeout(() => setOpen(false), 200)}
                onKeyDown={e => {
                    if (e.key === 'Enter' && open && shown[0]) { e.preventDefault(); pick(shown[0].id); }
                }}/>
            {open && pos && createPortal(
                <div ref={listRef} onMouseDown={e => e.preventDefault()}
                    style={{ position:'fixed', left:pos.left, ...(pos.top != null ? { top:pos.top } : { bottom:pos.bottom }), width:pos.width, maxHeight:220, overflowY:'auto', zIndex:12000, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r, boxShadow:'0 4px 12px rgba(42,38,34,0.12)' }}>
                    {shown.length === 0 ? (
                        <div style={{ padding:'8px 10px', fontSize:12, color:T.inkMuted, fontStyle:'italic', fontFamily:T.sans }}>No Admin or Manager matches.</div>
                    ) : shown.map(p => (
                        <div key={p.id} onClick={() => pick(p.id)}
                            style={{ padding:'8px 10px', cursor:'pointer', borderBottom:`1px solid ${T.border}`, fontWeight:600, fontSize:12.5, color:T.ink, fontFamily:T.sans }}
                            onMouseEnter={e => { e.currentTarget.style.background = T.surface2; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                            {p.name}
                        </div>
                    ))}
                    {more > 0 && <div onMouseDown={e => e.preventDefault()} style={{ position:'sticky', bottom:0, background:T.surface, padding:'6px 10px', fontSize:11, color:T.inkMuted, fontFamily:T.sans }}>{more} more — keep typing</div>}
                </div>,
                document.body
            )}
        </div>
    );
};

// Why a member's MFA is unknown while no answer was kept (§0.249, the review's fixes, round 4): the read still out, or
// the words of one that failed (`mfaFailed`, the load's) — never "loading" over a read that failed, never a count over
// either. '' once an answer was read: a member it does not name is then not linked in Clerk.
const mfaUnreadWords = (mfaByEmail, mfaFailed) => mfaByEmail ? ''
    : mfaFailed ? `The MFA status could not be read — ${mfaFailed}` : 'The MFA status is still loading…';

// The roster's empty line names what emptied it (§0.249, the review's fixes, last pass): under MFA off a read still out
// or one that failed (`mfaUnread`, mfaUnreadWords' words); else a search the list is narrowed by — never "none" while
// the search alone hides a member the chip counts; else the filter. "No users yet" only for a roster with no one in it.
const USERS_EMPTY = {
    'All':         ['member', 'No users yet — use "Invite users" to add your team.'],
    'Active':      ['active member', 'No active members.'],
    'Invited':     ['pending invitation', 'No invited member in the roster.'],
    'Deactivated': ['deactivated member', 'No deactivated members.'],
    'MFA off':     ['active member with MFA off', 'No active member has MFA off.'],
};
const usersEmptyWords = (filter, search, mfaUnread) => {
    if (filter === 'MFA off' && mfaUnread) return mfaUnread;
    const [who, none] = USERS_EMPTY[filter] || USERS_EMPTY.All;
    return search ? `No ${who} matches the search.` : none;
};

// The rail's cards on the member's page (state §0.407). What they sell: the deals they own by id and the quarter, beside its
// Pace; a deals list not read says so, never $0.
const MemberSales = ({ user, settings }) => {
    const { opportunities, activeOrgId, loads } = useApp();
    const f = areRead(loads, ['opportunities']) ? quarterFigures([user], opportunities, { orgId: activeOrgId, settings }) : null;
    const rows = f && [['Open opportunities', f.open], ['Pipeline', usd(f.openArr)], [`Quota · ${f.label}`, f.quota > 0 ? usd(f.quota) : '—'], ['Attainment', attainWords(f)]];
    return (
        <SectionCard title="Activity" description="Their open deals, and this quarter against quota.">
            {rows ? rows.map(([label, value], i) => (
                <div key={label} style={{ display:'flex', justifyContent:'space-between', gap:8, padding:'7px 0', borderTop: i>0?`1px solid ${T.border}`:'none' }}>
                    <span style={{ fontSize:12.5, color:T.inkMid }}>{label}</span>
                    <span style={{ fontSize:13, fontWeight:700, color:T.ink, textAlign:'right' }}>{value}</span>
                </div>
            )) : <div style={{ color:T.inkMuted, fontSize:12 }}>{unreadWords(loads, ['opportunities']) || 'Not a Sales Rep, and owns no deals.'}</div>}
        </SectionCard>
    );
};
// Their last five entries of the audit log, asked for by their app id and again after each save; a read that failed is said,
// never "none".
const MemberChanges = ({ userId, asked }) => {
    const [list, setList] = useState(null);
    const [failed, setFailed] = useState('');
    React.useEffect(() => {
        let over = false;
        (async () => {
            try {
                const res = await dbFetch(`/.netlify/functions/audit-log?entityId=${encodeURIComponent(userId)}`);
                if (!res.ok) throw new Error(await readRefusal(res));
                const d = await res.json();
                if (!Array.isArray(d?.entries)) throw new Error('Its answer could not be read.');
                if (!over) { setList(d.entries); setFailed(''); }
            } catch (err) { if (!over) { setList(null); setFailed(failureWords(err)); } }
        })();
        return () => { over = true; };
    }, [userId, asked]);
    return (
        <SectionCard title="Audit log" description="Last 5 changes to this user.">
            {(list || []).map(e => (
                <div key={e.id} style={{ padding:'8px 0', borderBottom: `1px solid ${T.border}` }}>
                    <div style={{ fontSize:11, color:T.inkMuted }}>{new Date(e.timestamp).toLocaleDateString()} · {e.userName || 'System'}</div>
                    <div style={{ fontSize:12, color:T.ink, marginTop:1 }}>{String(e.action).replace(/[._]/g, ' ')}{e.detail ? ` — ${e.detail}` : ''}</div>
                </div>
            ))}
            {!list?.length && <div style={{ color:T.inkMuted, fontSize:12, fontStyle:'italic' }}>{failed ? `The audit log could not be read — ${failed}` : list ? 'No changes recorded yet.' : 'Loading…'}</div>}
        </SectionCard>
    );
};

// Who can change a member's address (state §0.407): one with no login here is told by what they are now — a member a restore
// brought back may have signed in for years.
const emailHint = (user, status) => (user.clerkUserId ? (user.email ? 'The address they sign in with. Only they can change it, in their own profile.' : 'Their sign-in has no email address. Only they can add one, in their own profile.')
    : !user.email ? 'No email address, so no sign-in can reach them. Remove them, then invite them with one.'
    : status === 'Invited' ? 'To change it, revoke their invitation and invite the right address.'
    : status === 'Deactivated' ? 'The address they will sign in with if they are reactivated.'
    : 'No sign-in is linked yet. This is the address they will sign in with.');
const UserProfilePage = ({ user: opened, settings, onBack, onUsers, onRemoved, mfaByEmail, clerkById, mfaFailed, setSettingsDirty, settingsSaveRef }) => {
    const { setSettings, showConfirm, setMyProfile } = useApp();
    const noteToGuard = useGuardNote();   // a pick the server refused is put back, nothing left unsaved: a guard over the page read "saved" (state §0.411)
    // The member as this page holds them (state §0.211): the roster's row it opened on, then the row as stored after
    // each save — what the title band, the crumb and "Save changes" read (OPEN_ITEMS §4.3, "after a save").
    const [user, setUser]     = useState(opened);
    const status = memberStatus(user);
    const [form, setForm]     = useState({ ...user });
    const [saving, setSaving] = useState(false);
    const [saved,  setSaved]  = useState(false);
    const [error,  setError]  = useState('');
    // A team saved on the member whose list move did not land: { teamId } — the next Save tries it again (§0.211).
    const [listOwed, setListOwed] = useState(null);
    const dirty = Object.keys(memberChanges(user, form)).length > 0 || roleChanged(user, form) || !!listOwed || saving;
    React.useEffect(() => { if (setSettingsDirty) setSettingsDirty(dirty); return () => { if (setSettingsDirty) setSettingsDirty(false); }; }, [dirty]);

    // The member as they are now (state §0.407): the app's roster is the one read at sign-in, so it is read again as the page
    // opens and after each write here. What was typed meanwhile stays (formAfterSave); an answer that lands while a save is out is
    // dropped, that save's end asks again; a read that failed is said and the page stays.
    const now = React.useRef(null);
    now.current = { user, form, listOwed, settings };
    const saveOut = React.useRef(null);
    const here = React.useRef(true);   // an answer that lands once this page has closed moves no other page
    React.useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
    const [asked, setAsked] = useState(0);
    const [unread, setUnread] = useState('');
    React.useEffect(() => {
        let over = false;
        const askedOrg = requestOrg();
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/users');
                if (!res.ok) throw new Error(await readRefusal(res));
                const d = await res.json();
                if (!Array.isArray(d?.users)) throw new Error('Its answer could not be read.');
                if (!stillOrg(askedOrg)) return;
                if (over || saveOut.current) return;
                const fresh = d.users.find(u => u.id === opened.id), was = now.current.user;
                setSettings(prev => ({ ...prev, users: d.users }));
                if (fresh) { setUser(fresh); setForm(prev => formAfterSave(prev, was, fresh, false)); setListOwed(o => o && { teamId: o.teamId }); }
                setUnread(fresh ? '' : `${was.name || 'This member'} is no longer on the member list. They may have been removed.`);
            } catch (err) { if (!over && !saveOut.current && stillOrg(askedOrg)) setUnread(`The latest details could not be read — ${clause(failureWords(err))}. What shows here may be out of date.`); }
        })();
        return () => { over = true; };
    }, [asked]);   // eslint-disable-line react-hooks/exhaustive-deps

    const teamOpts = teamOptions(settings.teams);
    const teamHeld = heldTeam(form, teamOpts);
    const mgrOpts  = managerOptions(settings.users, user.id);
    const mgrHeld  = heldManager(form, mgrOpts, settings.users, user.id);
    const allTerr  = [...new Set((settings.territories || []).map(t => typeof t === 'string' ? t : t.name).filter(Boolean))].sort();
    const terrHeld = heldTerritory(form.territory, allTerr);

    const [roleNote, setRoleNote] = useState('');
    // A Full name typed is sent with First and Last cleared, whatever the page first held (memberSave.js — §0.196;
    // Jeff: "Yes, Full name wins"): the server builds the name from First and Last first.
    const handleChange = (field, val) => setForm(prev => ({ ...prev, [field]: val }));
    // A team is picked by its id and saved with its name (§0.211); unassigned clears both (memberPickers.js).
    const pickTeam = (id) => setForm(prev => ({ ...prev, ...teamPicked(teamOpts, id) }));
    // A manager is picked as the member, by their id with their name; none clears both (§0.212, memberPickers.js).
    const pickManager = (id) => setForm(prev => ({ ...prev, ...managerPicked(mgrOpts, id) }));

    // A save answers the member as it left them, and throws what did not land — the leave guard stays on it (guide §18a10).
    const sendSave = async ({ user, form, listOwed, settings }) => {
        if (!String(form.name ?? '').trim()) { setError('A member needs a name.'); throw new Error('A member needs a name.'); }
        // Only what changed (state §0.211 — Jeff, 15 Oct: "Send only what changed"; 16 Oct: "File it, own batch
        // next"): the fields this page edits that differ from the member as it holds them — a Full name with First
        // and Last cleared ("Yes, Full name wins"), a team by its id with its name (memberSave.js). The server keeps
        // every key it stores that a save leaves out (users.mjs mergeForUpdate): what the member, a forecast call or
        // the Teams page changed since the page opened stays. Never access, the status, the login or the pins.
        const changes = memberChanges(user, form);
        // A team of a save with no answer, not read again since: the row may hold it, whatever this page shows, so the pick is sent.
        if (listOwed?.unsure && !('teamId' in changes)) Object.assign(changes, { team: form.team ?? null, teamId: form.teamId ?? null });
        const roleNew = roleChanged(user, form);
        if (!Object.keys(changes).length && !roleNew && !listOwed) return;
        setSaving(true); setError('');
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        let row = null;                  // the member as stored, once a request here has landed
        let move = listOwed ? { teamId: user.teamId || null } : null;   // the teams' lists to move: one owed from an earlier save, to the team the row names now, or this save's team
        let roleLanded = false, teamsNow = null, teamsRevs = null, owedNext = listOwed;
        let latest = null;               // the settings, where this save read them again
        const missed = [];               // what did not land, in the server's words
        let refused = null, unsure = false;   // the pick the server refused; whether what was sent may have landed all the same
        // What a failure whose answer proves nothing may have saved (state §0.264, the unknown-save rule, Part 5).
        let subject = user.name ? `${user.name}'s profile` : 'The profile', verb = 'saved';
        try {
            if (Object.keys(changes).length) {
                const toSave = { id: user.id, ...changes };
                const resp = await dbFetch('/.netlify/functions/users', { method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify(toSave) });
                if (!stillOrg(askedOrg)) return;
                // The ok check before the body (docs/design/refusal-sweep Part 12): a refusal in the server's words with
                // their ref, else "The server returned N." — never "Save failed" over a 502's page. Thrown with whether it
                // may have landed (state §0.264): the form keeps what was typed either way, Save changes sends it again.
                if (!resp.ok) { const r = await writeRefusalOf(resp); if (!stillOrg(askedOrg)) return; refused = r.heard ? r.body?.field : null; throw refusalError(r.words, r.heard); }
                const stored = await resp.json().catch(() => null);
                if (!stillOrg(askedOrg)) return;
                // The row as stored (state §0.196): the name trimmed or rebuilt, every key this save left out as kept.
                // A landed answer that cannot be read is taken as landed: the row as sent.
                row = stored?.user || { ...user, ...toSave };
                if ('teamId' in changes) move = { teamId: row.teamId || null };
            }
            // The teams' lists follow the member's team, by id, straight after the member's row (state §0.211): they
            // depend on nothing else, and writeSettings never throws, so no later request can leave a saved team unlisted.
            // The Manager box changes no team's manager (Jeff, 26 Oct: "Only who they report to") — the Teams page does.
            // A list another tab saved since this page loaded (state §0.225, J-B7): the latest is read and the move
            // stays owed — the next Save makes it on that list, with its token. A copy that needs no change is read again
            // first (listToSend, state §0.408): another tab may have moved them since.
            if (move) {
                const moved = (list) => teamsWithMemberOn(list, user, move.teamId);
                const to = await listToSend('teams', moved, { list: settings.teams, rev: settings.revs?.teams ?? null, setSettings });
                if (!stillOrg(askedOrg)) return;
                latest = to.latest;
                let gone = !!to.made?.missing;   // no team of the list is the one moved to: off the others, and said
                owedNext = null;
                if (to.unread) { owedNext = move; missed.push(TEAM_MOVE_UNREAD); }
                else if (to.made.changed) {
                    const rt = await writeSettings({ teams: to.made.teams }, { teams: to.rev });
                    if (!stillOrg(askedOrg)) return;
                    if (rt.ok) { teamsNow = to.made.teams; teamsRevs = rt.revs; }
                    else if (rt.stale) {
                        latest = await takeLatestSettings(setSettings);
                        // The latest already holds the move (state §0.265): an earlier Save's list landed though its answer
                        // proved nothing — the refusal is the token it moved. Nothing is owed, nothing said.
                        const held = latest && moved(latest.teams);
                        if (held && !held.changed) gone = !!held.missing;
                        else { owedNext = move; missed.push(latest ? TEAM_MOVE_CHANGED : TEAM_MOVE_CHANGED_UNREAD); }
                    }
                    // An answer that proves nothing may have moved them (state §0.264): said so, the move still owed — a
                    // Save after one that landed is refused as stale, the latest taken, and finds them moved (§0.265).
                    // Never "reload" here (R16b): a reload loses the move still owed — Save changes tries it again.
                    else if (rt.unknown) { owedNext = move; missed.push(`Saved, but the team list may have been updated — ${clause(rt.error)}. Save changes tries the list again.`); }
                    else { owedNext = move; missed.push(`Saved, but the team list was not updated \u2014 ${clause(rt.error)}. Save changes tries the list again.`); }
                }
                if (gone && !owedNext) missed.push(TEAM_MOVE_GONE);
            }
            // A role change goes to user-role.mjs, the one path that changes a
            // role: the PUT above keeps the stored one. The role is this org's
            // roster row, which auth.mjs reads per request, cached up to 30
            // seconds — the note below (state §0.163).
            // `role`, not `userType`: the latter is a stale copy in the profile blob.
            // Comparing against it meant the "did the role change?" test was asking
            // about a field nothing maintained.
            //
            // `targetUserId` is the APP id (usr_...). user-role.mjs resolves the Clerk
            // identity from the roster row itself — it used to take this value and
            // hand it straight to the Clerk API, which stopped working the moment
            // users.id stopped being the Clerk id.
            if (roleNew) {
                subject = 'The role'; verb = 'changed';
                const rr = await dbFetch('/.netlify/functions/user-role', {
                    method: 'PUT', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ targetUserId: user.id, role: form.role }),
                });
                if (!stillOrg(askedOrg)) return;
                // A landed role change reads no body; a refusal reads its words once, after the ok check (Part 12).
                if (rr.ok) {
                    roleLanded = true;
                    row = { ...(row || user), role: form.role, userType: form.role };
                    setRoleNote('Role updated \u2014 it can take up to 30 seconds to take effect.');
                } else {
                    // Only the server's own refusal is "not changed"; any other answer may have changed it (state §0.264).
                    const r = await writeRefusalOf(rr);
                    if (!stillOrg(askedOrg)) return;
                    if (!row && !teamsNow) throw refusalError(r.words, r.heard);
                    missed.push(r.heard ? `Saved, but the role was not changed \u2014 ${r.words}` : `Saved, but ${maybeSaid('the role', 'changed', r.words)}`);
                }
            }
        } catch (err) {
            // A failure whose answer proves nothing may have saved what it sent (state §0.264): said so about that step —
            // after a part landed, the one step that can throw is the role's request.
            const why = failureWords(err);
            unsure = unknownOf(err) && !(row || teamsNow);
            // A team that may have been saved owes its list move (state §0.407): the row, read again, may already name it.
            if (unsure && 'teamId' in changes) { owedNext = { teamId: changes.teamId || null, unsure: true }; missed.push(`${subject} may have been saved — ${clause(why)}. Save changes tries again.`); }
            else if (!(row || teamsNow)) missed.push(unknownOf(err) ? maybeSaid(subject, verb, why) : why);
            else if (unknownOf(err)) missed.push(`Saved, but ${maybeSaid('the role', 'changed', clause(why))}. ${owedNext ? 'Save changes tries again.' : ''}`.trim());
            else missed.push(`Saved, but not everything \u2014 ${clause(why)}. ${owedNext ? 'Save changes tries again.' : 'Reload to see what was saved.'}`);
        } finally { setSaving(false); }
        if (!stillOrg(askedOrg)) return;   // a request that failed after an org switch changes nothing here
        // What landed, set once (state §0.211): the page holds the member as stored, the roster on screen takes the
        // stored row — never the body sent — and the teams as moved; what did not land still waits for Save.
        if (row) {
            setUser(row);
            setForm(prev => formAfterSave(prev, form, row, roleNew && !roleLanded));
        }
        if (row || teamsNow) {
            setSettings(prev => ({
                ...prev,
                ...(row ? { users: (prev.users||[]).map(u => u.id === row.id ? { ...u, ...row } : u) } : {}),
                ...(teamsNow ? { teams: teamsNow, revs: revsAfter(prev.revs, teamsRevs) } : {}),
            }));
        }
        // An Admin's own row: the header's name follows at once, the profile panel when next opened (OPEN_ITEMS §4.3).
        if (row) setMyProfile(prev => (prev && prev.id === row.id ? { ...prev, ...row } : prev));
        setListOwed(owedNext);
        // A team or a manager the server refused goes back to the one stored (state §0.407), so what else was typed can be
        // saved; the lists they were picked from are read again.
        const named = { managerId: 'manager', teamId: 'team' }[refused];   // one picked since stays
        if (named) setForm(prev => (prev[refused] === form[refused] ? { ...prev, [refused]: user[refused], [named]: user[named] } : prev));
        if (refused === 'teamId') takeLatestSettings(setSettings);
        if (missed.length) { setError(missed.join(' ')); throw Object.assign(refusalError(missed.join(' '), !unsure), { partial: !!(row || teamsNow || (listOwed && !owedNext)) }); }
        setSaved(true); setTimeout(() => setSaved(false), 2500);
        const base = latest ? { ...settings, teams: latest.teams, revs: latest.revs } : settings;   // a save waiting on this one names the token as read
        return { user: row || user, form: row ? formAfterSave(now.current.form, form, row, false) : now.current.form, listOwed: owedNext,
            settings: teamsNow ? { ...base, teams: teamsNow, revs: revsAfter(base.revs, teamsRevs) } : base };
    };
    // One save at a time (state §0.407): the leave guard's press while one is out waits for it, then sends what was typed since.
    const handleSave = () => {
        const askedOrg = requestOrg();
        const run = saveOut.current ? saveOut.current.then(left => { if (!stillOrg(askedOrg)) return undefined; return left && sendSave(left); }) : sendSave(now.current);
        const out = run.finally(() => { if (saveOut.current === out) { saveOut.current = null; setAsked(n => n + 1); } });
        saveOut.current = out;
        return out;
    };
    useRegisterSave(settingsSaveRef, dirty, handleSave);

    // This was labelled "Deactivate" but permanently deleted the row, and it never
    // checked res.ok — a failed request still removed the user from the screen,
    // so they reappeared on refresh. Deactivate is now reversible; Delete is
    // separate and says what it does.
    //
    // Both confirms are the plain kind, not the red "Delete" one: nothing is
    // deleted, and each undoes the other (state §0.164). Deactivate sent the
    // whole profile form, so it also saved any unsaved edit; it sends `active`.
    const handleDeactivate = () => {
        showConfirm(`Deactivate ${user.name}? They keep their record and role but lose access to this organization until an Admin reactivates them.`, async () => {
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            try {
                const row = await setMemberActive(user.id, false);
                if (!stillOrg(askedOrg)) return;
                setUser(prev => ({ ...prev, active: false })); setAsked(n => n + 1);   // kept on the page by the leave guard; a read asked for before this is dropped
                setSettings(prev => ({ ...prev, users: (prev.users||[]).map(u => u.id === user.id ? { ...u, ...row } : u) }));
                if (here.current) onUsers();
            } catch(err) { if (stillOrg(askedOrg)) setError(actionSaid(err, 'Could not deactivate: ', `${user.name || 'The member'}'s account`, 'deactivated')); }   // maybe (state §0.264)
        }, false);
    };

    const handleReactivate = () => {
        showConfirm(`Reactivate ${user.name}? They get their access to this organization back, with the role they had.`, async () => {
            const askedOrg = requestOrg();
            try {
                const row = await setMemberActive(user.id, true);
                if (!stillOrg(askedOrg)) return;
                setUser(prev => ({ ...prev, active: true })); setAsked(n => n + 1);
                setSettings(prev => ({ ...prev, users: (prev.users||[]).map(u => u.id === user.id ? { ...u, ...row } : u) }));
                if (here.current) onUsers();
            } catch(err) { if (stillOrg(askedOrg)) setError(actionSaid(err, 'Could not reactivate: ', `${user.name || 'The member'}'s account`, 'reactivated')); }   // maybe (state §0.264)
        }, false);
    };

    const handleDeleteUser = () => {
        showConfirm(`Permanently delete ${user.name}? This cannot be undone. Their record is removed, not their sign-in: if they sign in again they come back as a new Sales Rep. ${status === 'Deactivated' ? 'To keep them out, leave them deactivated.' : 'To take away their access, deactivate them instead.'}`, async () => {
            // users.mjs DELETE reads id from the query string, not the body.
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            try {
                const res = await dbFetch(`/.netlify/functions/users?id=${encodeURIComponent(user.id)}`, { method:'DELETE' });
                if (!stillOrg(askedOrg)) return;
                // Gone already (state §0.406): an earlier Delete landed, its answer lost — removed, its answer unread.
                if (!res.ok) { const r = await writeRefusalOf(res); if (!landedBefore(res.status, r.body)) throw refusalError(r.words, r.heard); }   // may have landed (state §0.264)
                // Off the roster, and the lists as the server wrote them with their ids off (state §0.222). A landed
                // answer that cannot be read is a delete that landed, its lists unknown (Part 12): said, never "not deleted".
                const deleted = res.ok ? await res.json().catch(() => null) : null;
                if (!stillOrg(askedOrg)) return;
                setSettings(prev => settingsAfterRemoval(prev, user.id, deleted));   // the profile page's delete
                onRemoved(deleted ? removalNote(deleted) : REMOVED_UNREAD, here.current);   // back to the list — the member is gone — saying so if the lists were left
            } catch(err) { if (stillOrg(askedOrg)) setError(actionSaid(err, 'Could not delete: ', user.name || 'The member', 'deleted')); }   // maybe (state §0.264)
        });
    };

    // An invitation not yet accepted is revoked, not deleted (state §0.165):
    // deleting the row left the Clerk invitation live.
    const handleRevokeInvite = () => {
        showConfirm(revokeAsks(user.email, user.name), async () => {
            const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
            try {
                const r = await revokeInvite(user);
                if (!stillOrg(askedOrg)) return;
                if (!r) { onRemoved(user.email ? REVOKED_UNREAD : REMOVED_UNREAD, here.current); return; }   // landed, its answer unread: back to the list, said
                setSettings(prev => settingsAfterRemoval(prev, r.removedRowId, r));   // the profile page's revoke
                onRemoved(removalNote(r), here.current);   // back to the list — the row is gone — saying so if the lists were left
            } catch(err) { if (stillOrg(askedOrg)) setError(revokeSaid(err, user.email, user.name)); }   // maybe (state §0.264)
        }, false);
    };

    const inp = { width:'100%', padding:'7px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12.5, fontFamily:T.sans, background:'#f5efe3', color:T.ink, outline:'none', boxSizing:'border-box' };
    const sel = { ...inp, cursor:'pointer' };
    const lbl = { display:'block', fontSize:11, fontWeight:700, color:T.inkMuted, letterSpacing:0.5, textTransform:'uppercase', marginBottom:5, fontFamily:T.sans };

    // Derive effective permissions from role
    // A rep's Dispatch cell is the org's switch (§0.152), not a fixed word.
    const repDispatch = !settings?.dispatchEnabled ? 'No access' : settings?.repsCanUseDispatch ? 'Full' : 'No access';
    const permMap = {
        'Admin':    { Leads:'All',      Accounts:'All',      Opportunities:'All',      Quotes:'All + approve', Reports:'All',  Settings:'Full access', Dispatch:'Full' },
        'Manager':  { Leads:'Team',     Accounts:'Team',     Opportunities:'Team',     Quotes:'Own + approve', Reports:'Team', Settings:'No access', Dispatch:'Full' },
        'User':     { Leads:'Own only', Accounts:'Own only', Opportunities:'Own only', Quotes:'Own + create',  Reports:'Own',  Settings:'No access', Dispatch: repDispatch },
        'ReadOnly': { Leads:'View only',Accounts:'View only',Opportunities:'View only',Quotes:'View only',     Reports:'View', Settings:'No access', Dispatch:'View' },
        // Technician was missing entirely, so a Technician's summary silently
        // rendered the Sales Rep row — describing CRM write access they do not have.
        'Technician':{Leads:'No access',Accounts:'No access',Opportunities:'No access',Quotes:'No access',    Reports:'No access', Settings:'No access', Dispatch:'Own jobs' },
        // A Dispatcher reads the whole CRM and changes none of it (§0.151): the
        // server's crmReadScope is 'all' for them and requireWrite refuses every write.
        'Dispatcher':{Leads:'View all', Accounts:'View all', Opportunities:'View all', Quotes:'View all',     Reports:'View all', Settings:'No access', Dispatch:'Full' },
    };
    // An unknown role falls back to the rep row because that is what the SERVER
    // does with it (auth.mjs treats an absent role as 'User' and refuses an
    // unrecognised one outright). The summary must not describe permissions the
    // user does not have.
    const perms = permMap[form.role] || permMap['User'];

    const statusColor = (role) => {
        const ok = ['All','Team','Own only','Own + approve','Own + create','Full'];
        if (ok.some(s => role?.startsWith(s.split(' ')[0]))) return T.ok;
        if (role === 'No access') return T.danger;
        return T.warn;
    };

    return (
        <div style={{ fontFamily:T.sans }}>
            <PeopleCrumb onBack={onBack} onUsers={onUsers} leaf={user.name} />

            {/* Title band */}
            <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:16, borderBottom:`1px solid ${T.border}`, marginBottom:20 }}>
                <div style={{ display:'flex', alignItems:'center', gap:14 }}>
                    <UserAvatar name={user.name} size={48}/>
                    <div>
                        <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.3 }}>{user.name}</div>
                        <div style={{ fontSize:13, color:T.inkMid, marginTop:2 }}>
                            {roleLabel(user.role)} · {user.team || '—'} · reports to {managerNameOf(user, settings.users) || '—'}
                            <StatusPill status={status}/>
                        </div>
                    </div>
                </div>
                <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                    {/* "Reset password" sat here and did nothing (onClick={() => {}}) — a
                        dead control §0.59's sweep missed (state §0.167). Passwords are
                        Clerk's; no Admin control here resets a member's. */}
                    {/* Reactivate a deactivated member, deactivate an active one. An
                        invitation not yet accepted is neither: its row stays off until
                        the first sign-in links it (state §0.164). */}
                    {status === 'Deactivated' ? (
                        <PeopleSecBtn onClick={handleReactivate}>Reactivate</PeopleSecBtn>
                    ) : user.active !== false && (
                        <button onClick={handleDeactivate} style={{ padding:'7px 14px', background:'transparent', color:T.danger, border:`1px solid rgba(156,58,46,0.3)`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                            onMouseEnter={e=>{e.currentTarget.style.background='rgba(156,58,46,0.06)'}} onMouseLeave={e=>{e.currentTarget.style.background='transparent'}}>
                            Deactivate
                        </button>
                    )}
                    {/* An invitation not yet accepted is revoked, not deleted (state §0.165). */}
                    {status === 'Invited' ? (
                        <PeopleSecBtn onClick={handleRevokeInvite}>{user.email ? 'Revoke invite' : 'Remove'}</PeopleSecBtn>
                    ) : (
                        <button onClick={handleDeleteUser} style={{ padding:'7px 14px', background:T.danger, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                            Delete user
                        </button>
                    )}
                    {dirty && <PeoplePriBtn onClick={() => handleSave().catch((e) => noteToGuard(guardFailureOf(e)))} disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</PeoplePriBtn>}
                </div>
            </div>

            {error && <div style={{ marginBottom:14, padding:'10px 14px', background:'rgba(156,58,46,0.10)', border:`1px solid rgba(156,58,46,0.25)`, borderRadius:T.r, fontSize:12.5, color:T.danger }}>{error}</div>}
            {unread && <div style={{ marginBottom:14, fontSize:12.5, color:T.warn }}>{unread}</div>}
            {saved && <div style={{ marginBottom:14, padding:'10px 14px', background:'rgba(77,107,61,0.10)', border:`1px solid rgba(77,107,61,0.25)`, borderRadius:T.r, fontSize:12.5, color:T.ok }}>✓ Changes saved successfully.</div>}

            <div style={{ display:'grid', gridTemplateColumns:'1fr 280px', gap:18, alignItems:'start' }}>
                <div>
                    {/* Identity */}
                    <SectionCard title="Identity" description="Name and contact information.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                            <div>
                                <label style={lbl}>Full name</label>
                                <input style={inp} value={form.name||''} onChange={e=>handleChange('name',e.target.value)}/>
                            </div>
                            <div>
                                <label style={lbl}>Email</label>
                                <input style={{ ...inp, color:T.inkMuted }} value={form.email||''} readOnly/>
                                <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:3 }}>{emailHint(user, status)}</div>
                            </div>
                            <div>
                                <label style={lbl}>Job title</label>
                                <input style={inp} value={form.title||''} onChange={e=>handleChange('title',e.target.value)} placeholder="e.g. Account Executive"/>
                            </div>
                            <div>
                                <label style={lbl}>Phone</label>
                                <input style={inp} value={form.phone||''} onChange={e=>handleChange('phone',e.target.value)} placeholder="+1 (415) 555-0100"/>
                                {form.mobile && <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:3 }}>Mobile: {form.mobile}</div>}
                            </div>
                        </div>
                    </SectionCard>

                    {/* Access & assignment */}
                    <SectionCard title="Access & assignment" description="Drives what this user can see and do across the app.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14, marginBottom:16 }}>
                            <div>
                                <label style={lbl}>Role</label>
                                <RoleSelect style={sel} value={form.role} onChange={e=>handleChange('role',e.target.value)} />
                                <div style={{ fontSize:10.5, color:T.inkMuted, marginTop:3 }}>
                                    Determines base permission set. Technicians see only their own assigned jobs.
                                </div>
                                {roleNote && (
                                    <div style={{ fontSize:10.5, color:T.ok, fontWeight:600, marginTop:3 }}>{roleNote}</div>
                                )}
                            </div>
                            <div>
                                <label style={lbl}>Team</label>
                                <select style={sel} value={teamHeld ? HELD_TEAM : (form.teamId || '')} onChange={e=>pickTeam(e.target.value)}>
                                    <option value="">— unassigned —</option>
                                    {teamHeld && <option value={HELD_TEAM} disabled>{teamHeld}</option>}
                                    {teamOpts.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
                                </select>
                            </div>
                            <div>
                                <label style={lbl}>Manager</label>
                                <MemberTypeahead options={mgrOpts} chosenName={managerNameOf(form, settings.users)} held={mgrHeld}
                                    onPick={pickManager} inputStyle={inp} placeholder="Search Admins and Managers…" />
                            </div>
                            <div>
                                <label style={lbl}>Territory</label>
                                <select style={sel} value={form.territory||''} onChange={e=>handleChange('territory',e.target.value)}>
                                    <option value="">— unassigned —</option>
                                    {terrHeld && <option value={form.territory} disabled>{terrHeld}</option>}
                                    {allTerr.map(t=><option key={t}>{t}</option>)}
                                </select>
                            </div>
                        </div>

                        {/* Effective permissions summary */}
                        <div style={{ background:T.bg, border:`1px solid ${T.border}`, borderRadius:T.r, padding:'12px 14px' }}>
                            <div style={{ ...eb(T.inkMuted), marginBottom:10 }}>Effective permissions (read-only summary)</div>
                            <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr 1fr', gap:8 }}>
                                {Object.entries(perms).map(([obj, access]) => (
                                    <div key={obj} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:8 }}>
                                        <span style={{ fontSize:12, color:T.inkMid }}>{obj}</span>
                                        <span style={{ fontSize:11, fontWeight:700, color:statusColor(access), background:`${statusColor(access)}18`, padding:'1px 6px', borderRadius:T.r }}>{access}</span>
                                    </div>
                                ))}
                            </div>
                        </div>
                    </SectionCard>

                    {/* Security — real MFA from Clerk; everything the app
                        cannot see says so. The first version hardcoded
                        "MFA ● On", "SSO Okta Workforce", "Last password change
                        3 months ago" and "2 sessions — macOS, iPhone" for
                        EVERY user (§0.59). */}
                    <SectionCard title="Security" description="MFA live from Clerk. Sessions, SSO and passwords are managed there.">
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:14 }}>
                            {(() => {
                                const v = mfaOfMember(user, clerkById, mfaByEmail);   // by their Clerk id (state §0.337)
                                return (
                                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 12px', background:T.bg, borderRadius:T.r, border:`1px solid ${T.border}` }}>
                                        <div>
                                            <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>MFA</div>
                                            <div style={{ fontSize:11, color:T.inkMuted }}>{v !== null ? 'Second factor' : mfaUnreadWords(mfaByEmail, mfaFailed) || 'Not linked in Clerk'}</div>
                                        </div>
                                        {v === true  ? <span style={{ fontSize:11, fontWeight:700, color:T.ok }}>● On</span>
                                        : v === false ? <span style={{ fontSize:11, fontWeight:700, color:T.warn }}>○ Off</span>
                                        : <span style={{ fontSize:11, fontWeight:700, color:T.inkMuted }}>—</span>}
                                    </div>
                                );
                            })()}
                            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'10px 12px', background:T.bg, borderRadius:T.r, border:`1px solid ${T.border}` }}>
                                <div>
                                    <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>Sessions · SSO · password</div>
                                    <div style={{ fontSize:11, color:T.inkMuted }}>Managed in the Clerk dashboard</div>
                                </div>
                                <a href="https://dashboard.clerk.com" target="_blank" rel="noopener noreferrer" style={{ fontSize:11, fontWeight:700, color:T.info, textDecoration:'none' }}>Open ↗</a>
                            </div>
                        </div>
                    </SectionCard>
                </div>

                {/* Right rail */}
                <div style={{ position:'sticky', top:0 }}>
                    <MemberSales user={user} settings={settings}/>
                    <MemberChanges userId={user.id} asked={asked}/>

                    {/* Dispatch technician — pointer only.
                        The previous card wrote skills, certs, licence, vehicle, hours cap and
                        the active-tech toggle via PUT /settings { users: [...] }. That was a
                        silent no-op twice over: settings.mjs has no `users` key in its whitelist
                        (users live in their own table), and the handler never called setSettings,
                        so nothing persisted and nothing re-rendered. dispatch_technicians is the
                        source of truth — manage technicians under Dispatch → Technicians. */}
                    {settings?.dispatchEnabled && (
                        <SectionCard title="Dispatch technician" description="Field technicians are managed in the Dispatch tab.">
                            <div style={{ fontSize:12.5, color:T.inkMid, fontFamily:T.sans, lineHeight:1.6 }}>
                                Skills, certifications, employment type, rates and vehicle assignment live on
                                the technician record, not on the user account — subcontractors can be scheduled
                                without an app login at all.
                                <div style={{ marginTop:8, color:T.inkMuted }}>
                                    Go to <strong>Dispatch → Technicians</strong> to add this person as a technician
                                    and link them to this user account.
                                </div>
                            </div>
                        </SectionCard>
                    )}

                </div>
            </div>
        </div>
    );
};

// The table's columns, its header's and every row's (state §0.407). The rail goes under the table where the two do not
// fit side by side: beside it, on a laptop's width, the names had no room at all.
const USER_COLS = '32px minmax(0, 1fr) 120px minmax(0, 110px) minmax(0, 110px) 40px 80px 32px';
export const UsersDetail = ({ settings, onBack, askLeave = (go) => go(), setSettingsDirty, settingsSaveRef }) => {
    const [filter, setFilter]   = useState('All'); // All|Active|Invited|Deactivated|MFA off
    const [search, setSearch]   = useState('');
    const [selected, setSelected] = useState(new Set());
    const [peopleView, setPeopleView] = useState(null); // null|'invite'|'export'|'pending'|'seats'|'security'|'profile'
    // The invite page's Send held, and why — kept here so the page opened again stays held (state §0.266).
    const [inviteHeld, setInviteHeld] = useState('');
    const [viewingUser, setViewingUser] = useState(null);
    const [openUserKebab, setOpenUserKebab] = useState(null); // user id
    const [kebabPos, setKebabPos] = useState(null);
    const kebabMenuRef = React.useRef(null);
    const { showConfirm, setSettings: _setSettings, setCsvImportType, setShowCsvImportModal } = useApp();

    // Close kebab on click-outside, scroll or resize (guide §16, the menu rule) —
    // but not on an event inside it: the menu is portaled to <body>, and its own
    // scrollbar would close it. A resize's target is the window, which `contains`
    // refuses: the node check comes first (state §0.212).
    React.useEffect(() => {
        if (openUserKebab === null) return;
        const handler = (e) => {
            if (kebabMenuRef.current && e && e.target instanceof Node && kebabMenuRef.current.contains(e.target)) return;
            setOpenUserKebab(null);
        };
        document.addEventListener('click', handler);
        window.addEventListener('scroll', handler, true);
        window.addEventListener('resize', handler);
        return () => {
            document.removeEventListener('click', handler);
            window.removeEventListener('scroll', handler, true);
            window.removeEventListener('resize', handler);
        };
    }, [openUserKebab]);

    // A popover in the one Escape order (state §0.232), portaled at its place's 12000 (it was 1000).
    useLocalLayer(openUserKebab !== null && !!kebabPos, { onClose: () => setOpenUserKebab(null), place: 'tabPopover' });
    const onUsers = () => { setPeopleView(null); setViewingUser(null); };
    // Import CSV opens the shared CSV importer for team members (state §0.167):
    // each row it imports is an invitation, sent once the Admin has reviewed them.
    const openCsvImport = () => { setCsvImportType('users'); setShowCsvImportModal(true); };

    // Reconcile the roster against Clerk (Admin tool). Creates rows for members
    // missing from the DB, conservatively updates existing ones (see users-sync.mjs),
    // and reports rows not found in Clerk. Refreshes settings.users on success.
    const [syncing, setSyncing]   = useState(false);
    const [syncMsg, setSyncMsg]   = useState(null);
    const [drift,   setDrift]     = useState(null);   // { created, updated, dbOnly }
    const [userActionError, setUserActionError] = useState('');

    // Real MFA enrollment from Clerk (§0.59). Every surface below used to
    // derive "MFA" from smsNotifications.enabled — a notification PREFERENCE
    // standing in for a security fact. One fetch here feeds the list dots,
    // the chips, the seats rail, the export column, the Security page and the
    // profile card. null = unknown (still loading, or the fetch failed) and
    // renders as unknown — never guessed in either direction. `mfaFailed` says
    // which: the Security health card read "Clerk not reachable" while the fetch
    // was still on its way, and the Security page "Loading…" after it had failed
    // (state §0.167). It holds the failure's words ('' while none failed): the
    // refusal's (readRefusal), a thrown failure's (failureWords) or an answer the
    // rule refuses — said on the profile card, the list's dots and its MFA off
    // chip (§0.249, the review's fixes, round 4).
    const [mfaData, setMfaData] = useState(null);
    const [mfaFailed, setMfaFailed] = useState('');
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/clerk-mfa-status');
                if (!res.ok) { const why = await readRefusal(res); if (!cancelled) setMfaFailed(why); return; }   // stays unknown
                const d = await res.json();
                if (cancelled) return;
                // Kept only through the one rule the MFA page and the overview's tile read (settingsCards.js mfaAnswerRead;
                // the §0.249 review, round 3): an answer it refuses is unknown — never a ✓ "MFA 0/0 enrolled", "no
                // Clerk-linked members" or a crash in mfaByEmail over it, and a 200 `null` never "Loading…" for good.
                if (!mfaAnswerRead(d)) { setMfaFailed('Its answer could not be read.'); return; }   // stays unknown
                setMfaData(d);
            } catch (e) { if (!cancelled) setMfaFailed(failureWords(e)); }               // stays unknown
        })();
        return () => { cancelled = true; };
    }, []);
    // Clerk's membership limit for this org and its count of members (state
    // §0.168) — the rail and the Seat usage page printed a 50-seat cap that
    // exists nowhere. Read with the list and again as the page opens and
    // closes; null is loading, `seatsFailed` a read that did not answer.
    const [seats, setSeats] = useState(null);
    const [seatsFailed, setSeatsFailed] = useState(false);
    const onSeatPage = peopleView === 'seats';
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/users?seats=true');
                if (!res.ok) { if (!cancelled) { setSeats(null); setSeatsFailed(true); } return; }
                const d = await res.json();
                if (!cancelled) { setSeats(d); setSeatsFailed(false); }
            } catch (e) { if (!cancelled) { setSeats(null); setSeatsFailed(true); } }
        })();
        return () => { cancelled = true; };
    }, [onSeatPage]);
    // Map(lower-cased email → true/false). An email in NEITHER list is not a
    // Clerk member (e.g. a pending invite) — absent from the map, i.e. unknown.
    const mfaByEmail = React.useMemo(() => {
        if (!mfaData) return null;
        const m = new Map();
        (mfaData.enrolledUsers || []).forEach(u => { if (u.email) m.set(u.email.toLowerCase(), true); });
        (mfaData.notEnrolled   || []).forEach(u => { if (u.email) m.set(u.email.toLowerCase(), false); });
        return m;
    }, [mfaData]);
    // Each Clerk member by their id — MFA and the day they joined this org (clerkMembers.js, state §0.337).
    const clerkById = React.useMemo(() => clerkMembersOf(mfaData), [mfaData]);

    // Drift check on load. Clerk is authoritative for who is in the org (the
    // role is the row's — state §0.163); the roster and Clerk diverge quietly
    // (a member added or removed in Clerk, an invite that never completed).
    // ?check=true runs the same reconciliation and writes nothing, so the
    // difference is visible here instead of being discovered by accident.
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res = await dbFetch('/.netlify/functions/users-sync?check=true', {
                    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}',
                });
                if (!res.ok) return;                       // non-admins simply see nothing
                const d = await res.json();
                if (cancelled) return;
                const c = d.counts || {};
                if ((c.created || 0) + (c.updated || 0) + (c.dbOnly || 0) > 0) setDrift(c);
            } catch (e) { /* drift banner is advisory */ }
        })();
        return () => { cancelled = true; };
    }, []);
    const runClerkSync = async () => {
        if (syncing) return;
        setSyncing(true); setSyncMsg(null);
        // After an org switch its answers change nothing (state §0.175; the §0.249 review): the roster read again is
        // written to the app's settings, which outlive the switch — no other org's members ever reach this one's.
        const askedOrg = requestOrg();
        try {
            const res = await dbFetch('/.netlify/functions/users-sync', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
            // The ok check before the body (docs/design/refusal-sweep Part 12): a refusal in the server's words with
            // their ref; a landed sync whose answer cannot be read is a sync that ran — said, its counts unknown.
            // A refusal or a failure is said only in the org that asked: each catch checks it.
            if (!res.ok) { const refused = await writeRefusalOf(res); throw refusalError(refused.words, refused.heard); }   // may have run (state §0.264)
            const synced = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;   // switched away: nothing said, and no roster read in the new org
            let msg;
            if (!synced) msg = 'Synced. Its answer could not be read, so the counts are not shown';
            else {
                const c = synced.counts || {};
                msg = `Synced: ${c.created} added, ${c.updated} updated, ${c.unchanged} unchanged`;
                if (c.dbOnly > 0) msg += ` · ${c.dbOnly} in Accelerep not in Clerk (review)`;
                const erased = (synced.skipped || []).filter(s => s.reason === 'erased address').map(s => s.email);   // state §0.406
                if (erased.length) msg += ` · left out, covered by a completed erasure request: ${erased.join(', ')}`;
                const kept = (reason) => (synced.skipped || []).filter(s => s.reason === reason).map(s => `${s.name} (${s.email})`).join(', ');
                const keptErased = kept('erased address change'), keptTaken = kept('taken address change');
                if (keptErased) msg += ` · email not changed, the new one covered by a completed erasure request: ${keptErased}`;
                if (keptTaken) msg += ` · email not changed, another member here has the new one: ${keptTaken}`;
            }
            // No role report: the sync no longer reads or writes a role — the role is
            // the row's, per org, and an Admin sets it (state §0.163).
            setSyncMsg(msg);
            setDrift(null);   // reconciled
            // Refresh the roster from the DB so new/updated rows appear immediately. A read again that fails is said
            // beside the sync's words — never "Sync failed" over a sync that ran.
            try {
                const r = await dbFetch('/.netlify/functions/users');
                if (!r.ok) throw new Error(await readRefusal(r));   // said only in the org that asked: the catch checks
                const ud = await r.json();
                if (!stillOrg(askedOrg)) return;   // the org switched away from: its roster never reaches this org's settings
                // As strict as the invite's read again (the §0.249 review, round 3): a 200 with no list is said, never a
                // stale roster passed over in silence.
                if (!Array.isArray(ud?.users)) throw new Error('Its answer could not be read.');
                _setSettings(prev => ({ ...prev, users: ud.users }));
            } catch (e) {
                if (!stillOrg(askedOrg)) return;
                setSyncMsg(`${msg}. The roster could not be read again — reload the page to see it: ${failureWords(e)}`);
            }
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            // Only the server's own refusal is "Sync failed"; any other answer may have run it (state §0.264, Part 5).
            setSyncMsg(actionSaid(err, 'Sync failed: ', 'The roster', 'synced with Clerk'));
        } finally {
            setSyncing(false);
        }
    };

    // Sub-page router
    if (peopleView === 'invite')   return <UsersInvitePage   settings={settings} onBack={onBack} onUsers={onUsers} askLeave={askLeave} heldWords={inviteHeld} onHeld={setInviteHeld}/>;
    if (peopleView === 'export')   return <UsersExportPage   settings={settings} onBack={onBack} onUsers={onUsers} mfaByEmail={mfaByEmail} clerkById={clerkById}/>;
    if (peopleView === 'pending')  return <UsersPendingPage  settings={settings} onBack={onBack} onUsers={onUsers}/>;
    if (peopleView === 'seats')    return <UsersSeatPage     settings={settings} onBack={onBack} onUsers={onUsers} seats={seats} seatsFailed={seatsFailed}/>;
    if (peopleView === 'security') return <UsersSecurityPage settings={settings} onBack={onBack} onUsers={onUsers} mfaData={mfaData} mfaFailed={mfaFailed}/>;
    // A removal leaves the member's page for the list, with what it has to say there (state §0.222: the lists left).
    if (peopleView === 'profile' && viewingUser) return <UserProfilePage user={viewingUser} settings={settings} onBack={onBack} onUsers={() => askLeave(onUsers)} onRemoved={(note, here) => { setUserActionError(note || ''); if (here) onUsers(); }}
        setSettingsDirty={setSettingsDirty} settingsSaveRef={settingsSaveRef} mfaByEmail={mfaByEmail} clerkById={clerkById} mfaFailed={mfaFailed}/>;

    // Map settings.users into the table display format
    const realUsers = (settings.users || []).filter(u => u.name && !u.id?.startsWith('pending_')).map(u => {
        // One rule for the list, the profile and the export (memberStatus.js).
        const status = memberStatus(u);
        return {
            id: u.id || u.name,
            name: u.name,
            email: u.email || '',
            role: u.role || 'User',
            team: u.team || null,
            manager: managerNameOf(u, settings.users),
            // Tri-state from Clerk: true/false when known, null when unknown
            // (fetch pending/failed, or not a Clerk member yet) — by the row's Clerk id (state §0.337).
            mfa: mfaOfMember(u, clerkById, mfaByEmail),
            status,
            _raw: u,
        };
    });
    // Pending rows (pending_ id prefix) — shown separately in Invited filter
    const pendingRows = (settings.users || []).filter(u => u.id?.startsWith('pending_') && u.name).map(u => ({
        id: u.id,
        name: u.name,
        email: u.email || '',
        role: u.role || 'User',
        team: u.team || null,
        manager: null,
        mfa: false,
        status: 'Invited',
        _raw: u,
    }));
    const displayUsers = [...realUsers, ...pendingRows];

    const filterTabs = [
        { key:'All',        label:`All · ${displayUsers.length}` },
        { key:'Active',     label:`Active · ${displayUsers.filter(u=>u.status==='Active').length}` },
        { key:'Invited',    label:`Pending · ${displayUsers.filter(u=>u.status==='Invited').length}` },
        { key:'Deactivated',label:`Deactivated · ${displayUsers.filter(u=>u.status==='Deactivated').length}` },
        // No count over an MFA read still out or one that failed — every member is unknown, and "· 0" said none is off;
        // titled with why (§0.249, the review's fixes, round 4).
        { key:'MFA off',    label: mfaByEmail ? `MFA off · ${displayUsers.filter(u=>u.mfa === false && u.status==='Active').length}` : 'MFA off · —',
          title: mfaUnreadWords(mfaByEmail, mfaFailed) || undefined },
    ];

    const visible = displayUsers.filter(u => {
        if (filter === 'Active'     && u.status !== 'Active')  return false;
        if (filter === 'Invited'    && u.status !== 'Invited') return false;
        if (filter === 'MFA off'    && (u.mfa !== false || u.status !== 'Active')) return false;   // unknown is not "off"; the chip's count, no invite
        if (filter === 'Deactivated'&& u.status !== 'Deactivated') return false;
        const q = search.toLowerCase();
        return !q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q) || (u.team||'').toLowerCase().includes(q);
    });

    const activeCount       = displayUsers.filter(u=>u.status==='Active').length;
    const deactivatedCount  = displayUsers.filter(u=>u.status==='Deactivated').length;
    const invitedCount = displayUsers.filter(u=>u.status==='Invited');

    return (
        <div style={{ fontFamily:T.sans }}>
            {/* Breadcrumb */}
            <div style={{ display:'flex', alignItems:'center', gap:6, fontSize:12, color:T.inkMuted, marginBottom:10 }}>
                <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>Settings</button>
                <span>/</span>
                <button onClick={onBack} style={{ background:'none', border:'none', color:T.info, fontWeight:600, cursor:'pointer', fontFamily:T.sans, padding:0, fontSize:12 }}>People & Teams</button>
                <span>/</span>
                <span style={{ color:T.ink, fontWeight:600 }}>Users</span>
            </div>

            {/* Title band */}
            <div style={{ display:'flex', alignItems:'flex-end', justifyContent:'space-between', paddingBottom:16, borderBottom:`1px solid ${T.border}`, marginBottom:18 }}>
                <div style={{ borderLeft:`3px solid ${T.goldInk}`, paddingLeft:10 }}>
                    <div style={{ fontSize:22, fontWeight:700, color:T.ink, letterSpacing:-0.3 }}>Users</div>
                    <div style={{ fontSize:13, color:T.inkMid, marginTop:3, display:'flex', alignItems:'center', gap:8, flexWrap:'wrap' }}>
                        <span>Invite, deactivate, and assign roles & permissions</span>
                        <span style={{ color:T.inkMuted }}>•</span>
                        <span style={{ color:T.ok, fontWeight:600 }}>✓</span>
                        <span>{activeCount} active · {invitedCount.length} pending invite · {deactivatedCount} deactivated</span>
                    </div>
                </div>
                <div style={{ display:'flex', gap:8 }}>
                    <button onClick={openCsvImport} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                        onMouseEnter={e=>e.currentTarget.style.background=T.surface2} onMouseLeave={e=>e.currentTarget.style.background=T.surface}>Import CSV</button>
                    <button onClick={() => setPeopleView('export')} style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}
                        onMouseEnter={e=>e.currentTarget.style.background=T.surface2} onMouseLeave={e=>e.currentTarget.style.background=T.surface}>Export</button>
                    <button onClick={runClerkSync} disabled={syncing} title="Rebuild the roster from Clerk org membership"
                        style={{ padding:'7px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:syncing?'default':'pointer', fontFamily:T.sans, opacity:syncing?0.6:1 }}
                        onMouseEnter={e=>{ if(!syncing) e.currentTarget.style.background=T.surface2; }} onMouseLeave={e=>e.currentTarget.style.background=T.surface}>
                        {syncing ? 'Syncing…' : '⟳ Sync from Clerk'}
                    </button>
                    <button onClick={() => setPeopleView('invite')} style={{ padding:'7px 16px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:700, cursor:'pointer', fontFamily:T.sans }}>Invite users</button>
                </div>
            </div>
            {userActionError && (
                <div style={{ display:'flex', alignItems:'flex-start', gap:10, margin:'0 0 12px', padding:'9px 12px', background:`${T.danger}12`,
                    border:`1px solid ${T.danger}55`, borderRadius:T.r, fontSize:12.5,
                    color:T.danger, fontWeight:600, fontFamily:T.sans }}>
                    <span style={{ flex:1 }}>{userActionError}</span>
                    <button onClick={() => setUserActionError('')} aria-label="Close" style={{ background:'none', border:'none', color:T.danger, cursor:'pointer', fontSize:13, padding:0, fontFamily:T.sans }}>✕</button>
                </div>
            )}
            {!syncMsg && drift && (
                <div style={{ margin:'0 0 12px', padding:'9px 12px', background:`${T.warn}12`,
                    border:`1px solid ${T.warn}55`, borderRadius:T.r, fontSize:12.5, color:T.ink,
                    fontFamily:T.sans, display:'flex', alignItems:'center', gap:10 }}>
                    <span style={{ fontWeight:700, color:T.warn }}>Out of sync with Clerk</span>
                    <span style={{ color:T.inkMid }}>
                        {[
                            drift.created ? `${drift.created} in Clerk not here` : null,
                            drift.updated ? `${drift.updated} with different details` : null,
                            drift.dbOnly  ? `${drift.dbOnly} here not in Clerk` : null,
                        ].filter(Boolean).join(' · ')}
                    </span>
                    <button onClick={runClerkSync} disabled={syncing}
                        style={{ marginLeft:'auto', padding:'5px 12px', background:T.ink, color:'#fbf8f3',
                            border:'none', borderRadius:T.r, fontSize:12, fontWeight:600,
                            cursor: syncing ? 'default' : 'pointer', fontFamily:T.sans }}>
                        {syncing ? 'Syncing…' : 'Reconcile'}
                    </button>
                </div>
            )}
            {syncMsg && (
                <div style={{ margin:'0 0 12px', padding:'8px 12px', background:T.surface2, border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, color:T.inkMid, fontFamily:T.sans }}>
                    {syncMsg}
                </div>
            )}

            {/* Body: the table, and the rail beside it where both fit */}
            <div style={{ display:'flex', flexWrap:'wrap', gap:18, alignItems:'flex-start' }}>

                {/* Left: filter tabs + table */}
                <div style={{ flex:'999 1 760px', minWidth:0 }}>
                    {/* Filter strip */}
                    <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:14 }}>
                        <div style={{ display:'flex', gap:0, background:T.bg, border:`1px solid ${T.border}`, borderRadius:T.r+2, padding:3, overflow:'hidden' }}>
                            {filterTabs.map(ft => (
                                <button key={ft.key} title={ft.title} onClick={() => setFilter(ft.key)}
                                    style={{ padding:'5px 12px', fontSize:12, fontWeight:600, border:'none', borderRadius:T.r, cursor:'pointer', fontFamily:T.sans,
                                        background: filter===ft.key ? T.ink : 'transparent',
                                        color: filter===ft.key ? '#fbf8f3' : T.inkMid,
                                        whiteSpace:'nowrap',
                                    }}>{ft.label}</button>
                            ))}
                        </div>
                        <input value={search} onChange={e=>setSearch(e.target.value)}
                            placeholder="Search by name, email, team…"
                            style={{ padding:'6px 12px', fontSize:12.5, border:`1px solid ${T.border}`, borderRadius:16, outline:'none', width:220, fontFamily:T.sans, background:T.surface, color:T.ink }}/>
                    </div>

                    {/* User table */}
                    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8 }}>
                        <div style={{ padding:'12px 16px 8px', borderBottom:`1px solid ${T.border}` }}>
                            <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>All users</div>
                            <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:2 }}>Click any row to open the user profile. Deactivate or reactivate from a row's ⋯ menu.</div>
                        </div>
                        {/* Table header */}
                        {/* No Last active (state §0.337; Jeff, 7 Dec: "Take it off"): nothing in this org's data holds it. */}
                        <div style={{ display:'grid', gridTemplateColumns:USER_COLS, gap:8, padding:'8px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}` }}>
                            {['','NAME','ROLE','TEAM','MANAGER','MFA','STATUS',''].map((h,i) => (
                                <div key={i} style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', fontFamily:T.sans }}>{h}</div>
                            ))}
                        </div>
                        {visible.length === 0 && (
                            <div style={{ padding:'36px 16px', textAlign:'center', fontSize:13, color:T.inkMuted, fontFamily:T.sans }}>
                                {usersEmptyWords(filter, search, mfaUnreadWords(mfaByEmail, mfaFailed))}
                            </div>
                        )}
                        {visible.map((u, i) => (
                            <div key={u.id}
                                style={{ display:'grid', gridTemplateColumns:USER_COLS, gap:8, padding:'10px 16px', borderBottom: i<visible.length-1 ? `1px solid ${T.border}` : 'none', alignItems:'center', cursor:'pointer', transition:'background 80ms' }}
                                onClick={() => { setViewingUser(u._raw || u); setPeopleView('profile'); }}
                                onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                                onMouseLeave={e=>e.currentTarget.style.background='transparent'}>
                                {/* Checkbox */}
                                <div onClick={e=>{ e.stopPropagation(); setSelected(prev => { const n=new Set(prev); n.has(u.id)?n.delete(u.id):n.add(u.id); return n; }); }}
                                    style={{ width:14, height:14, border:`1.5px solid ${selected.has(u.id)?T.ink:T.border}`, borderRadius:2, background:selected.has(u.id)?T.ink:'transparent', cursor:'pointer', flexShrink:0 }}/>
                                {/* Name + email */}
                                <div style={{ display:'flex', alignItems:'center', gap:8, minWidth:0, overflow:'hidden' }}>
                                    <div style={{ flexShrink:0 }}><UserAvatar name={u.name} size={26}/></div>
                                    <div style={{ minWidth:0, flex:1 }}>
                                        <div style={{ fontSize:13, fontWeight:600, color:T.ink, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{u.name}</div>
                                        <div style={{ fontSize:11, color:T.inkMuted, whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis' }}>{u.email}</div>
                                    </div>
                                </div>
                                {/* Role */}
                                <div><RolePill role={u.role}/></div>
                                {/* Team */}
                                <div style={{ fontSize:12.5, color:T.inkMid }}>{u.team || '—'}</div>
                                {/* Manager */}
                                <div style={{ fontSize:12.5, color:T.inkMid }}>{u.manager || '—'}</div>
                                {/* MFA — live from Clerk; dim dash = unknown */}
                                <div style={{ textAlign:'center' }}>
                                    {u.status === 'Active'
                                        ? u.mfa === true  ? <span title="MFA enrolled" style={{ color:T.ok, fontSize:14 }}>●</span>
                                        : u.mfa === false ? <span title="MFA not enrolled" style={{ color:T.warn, fontSize:14 }}>○</span>
                                        : <span title={mfaUnreadWords(mfaByEmail, mfaFailed) || 'Not linked in Clerk'} style={{ color:T.border, fontSize:12 }}>—</span>
                                        : <span style={{ color:T.border, fontSize:12 }}>—</span>}
                                </div>
                                {/* Status */}
                                <div>
                                    <span style={{ display:'inline-block', padding:'2px 7px', borderRadius:10, fontSize:11, fontWeight:700,
                                        background: u.status==='Active' ? 'rgba(77,107,61,0.12)' : u.status==='Invited' ? 'rgba(184,115,51,0.12)' : 'rgba(138,131,120,0.14)',
                                        color: u.status==='Active' ? T.ok : u.status==='Invited' ? T.warn : T.inkMuted }}>
                                        {u.status}
                                    </span>
                                </div>
                                {/* Kebab */}
                                <div style={{ position:'relative' }}>
                                    <button onClick={e => {
                                            e.stopPropagation();
                                            if (openUserKebab === u.id) { setOpenUserKebab(null); return; }
                                            setKebabPos(kebabPlacement(e.currentTarget.getBoundingClientRect()));
                                            setOpenUserKebab(u.id);
                                        }}
                                        style={{ background:'none', border:'none', color:T.inkMuted, fontSize:16, cursor:'pointer', padding:'2px 4px', lineHeight:1, borderRadius:T.r }}
                                        onMouseEnter={e => e.currentTarget.style.background = T.surface2}
                                        onMouseLeave={e => e.currentTarget.style.background = 'none'}>⋯</button>
                                    {/* Portaled and fixed (guide §16, state §0.167): absolute inside
                                        the table, it opened upward over whatever sat above the row. The
                                        stopPropagation stays — a portal's clicks still reach the row's
                                        onClick through React, which would open the profile. */}
                                    {openUserKebab === u.id && kebabPos && createPortal(
                                        <div ref={kebabMenuRef} onClick={e => e.stopPropagation()}
                                            style={{ position:'fixed', left:kebabPos.left, ...(kebabPos.top != null ? { top:kebabPos.top } : { bottom:kebabPos.bottom }), maxHeight:kebabPos.maxHeight, overflowY:'auto', zIndex:12000, background:T.surface, border:`1px solid ${T.border}`, borderRadius:T.r+2, boxShadow:'0 4px 16px rgba(42,38,34,0.12)', width:KEBAB_W }}>
                                            {[
                                                { label:'View profile', action: () => { setViewingUser(u._raw || u); setPeopleView('profile'); setOpenUserKebab(null); } },
                                                // 'Reset password', 'Enforce MFA' and 'Resend invite' were
                                                // close-only no-ops — controls that promise an action and do
                                                // nothing (§0.59, the dead-control sweep). Passwords, MFA
                                                // policy and invite emails are Clerk's; restore these only
                                                // wired to real Clerk Backend calls.
                                                // Deactivate = reversible; keeps the row, its role and its history.
                                                // `u` is the list's display row and carries no `active`, so
                                                // u.active offered Deactivate on every row; the roster row is
                                                // `_raw` (state §0.164).
                                                (u._raw || u).active !== false && { label:'Deactivate', action: () => {
                                                    setOpenUserKebab(null);
                                                    showConfirm(`Deactivate ${u.name}? They keep their record and role but lose access to this organization until an Admin reactivates them.`, async () => {
                                                        const askedOrg = requestOrg();   // after an org switch its answer changes nothing
                                                        try {
                                                            const row = await setMemberActive(u.id, false);
                                                            if (!stillOrg(askedOrg)) return;
                                                            _setSettings(prev => ({ ...prev, users: (prev.users||[]).map(su => su.id === u.id ? { ...su, ...row } : su) }));
                                                        } catch(err) { if (stillOrg(askedOrg)) setUserActionError(actionSaid(err, `Could not deactivate ${u.name}: `, `${u.name}'s account`, 'deactivated')); }   // maybe (state §0.264)
                                                    }, false);
                                                }},
                                                // Reactivate = the way back (state §0.164): the row kept its role.
                                                u.status === 'Deactivated' && { label:'Reactivate', action: () => {
                                                    setOpenUserKebab(null);
                                                    showConfirm(`Reactivate ${u.name}? They get their access to this organization back, with the role they had.`, async () => {
                                                        const askedOrg = requestOrg();   // after an org switch its answer changes nothing
                                                        try {
                                                            const row = await setMemberActive(u.id, true);
                                                            if (!stillOrg(askedOrg)) return;
                                                            _setSettings(prev => ({ ...prev, users: (prev.users||[]).map(su => su.id === u.id ? { ...su, ...row } : su) }));
                                                        } catch(err) { if (stillOrg(askedOrg)) setUserActionError(actionSaid(err, `Could not reactivate ${u.name}: `, `${u.name}'s account`, 'reactivated')); }   // maybe (state §0.264)
                                                    }, false);
                                                }},
                                                // An invitation not yet accepted is revoked, not deleted (state
                                                // §0.165): deleting its row left the Clerk invitation live.
                                                u.status === 'Invited' && { label: u.email ? 'Revoke invite' : 'Remove', action: () => {
                                                    setOpenUserKebab(null);
                                                    showConfirm(revokeAsks(u.email, u.name), async () => {
                                                        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.222)
                                                        try {
                                                            const r = await revokeInvite(u);
                                                            if (!stillOrg(askedOrg)) return;
                                                            if (!r) { setUserActionError(u.email ? REVOKED_UNREAD : REMOVED_UNREAD); return; }   // landed, its answer unread
                                                            _setSettings(prev => settingsAfterRemoval(prev, r.removedRowId, r));   // the row menu's revoke
                                                            const note = removalNote(r);
                                                            if (note) setUserActionError(note);
                                                        } catch(err) { if (stillOrg(askedOrg)) setUserActionError(revokeSaid(err, u.email, u.name)); }   // maybe (state §0.264)
                                                    }, false);
                                                }},
                                                // Delete = permanent. This previously sent the id in the BODY while
                                                // the server reads it from the query string, so it 400'd, the client
                                                // never checked res.ok, and the row reappeared on refresh.
                                                u.status !== 'Invited' && { label:'Delete user', danger: true, action: () => {
                                                    setOpenUserKebab(null);
                                                    showConfirm(`Permanently delete ${u.name}? This cannot be undone. Their record is removed, not their sign-in: if they sign in again they come back as a new Sales Rep. ${u.status === 'Deactivated' ? 'To keep them out, leave them deactivated.' : 'To take away their access, deactivate them instead.'}`, async () => {
                                                        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.222)
                                                        try {
                                                            const res = await dbFetch(`/.netlify/functions/users?id=${encodeURIComponent(u.id)}`, { method:'DELETE' });
                                                            if (!stillOrg(askedOrg)) return;
                                                            if (!res.ok) { const r = await writeRefusalOf(res); if (!landedBefore(res.status, r.body)) throw refusalError(r.words, r.heard); }   // may have landed (state §0.264); gone already: removed (§0.406)
                                                            const gone = res.ok ? await res.json().catch(() => null) : null;   // null: landed, its answer unread (Part 12)
                                                            if (!stillOrg(askedOrg)) return;
                                                            _setSettings(prev => settingsAfterRemoval(prev, u.id, gone));   // the row menu's delete
                                                            const left = gone ? removalNote(gone) : REMOVED_UNREAD;
                                                            if (left) setUserActionError(left);
                                                        } catch(err) { if (stillOrg(askedOrg)) setUserActionError(actionSaid(err, `Could not delete ${u.name}: `, u.name, 'deleted')); }   // maybe (state §0.264)
                                                    });
                                                }},
                                            ].filter(Boolean).map((item, mi) => (
                                                <button key={mi} onClick={item.action}
                                                    style={{ display:'block', width:'100%', padding:'9px 14px', background:'none', border:'none', borderTop: mi>0 ? `1px solid ${T.border}` : 'none', textAlign:'left', fontSize:13, color: item.danger ? T.danger : T.ink, cursor:'pointer', fontFamily:T.sans }}
                                                    onMouseEnter={e => e.currentTarget.style.background = item.danger ? 'rgba(156,58,46,0.06)' : T.surface2}
                                                    onMouseLeave={e => e.currentTarget.style.background = 'none'}>
                                                    {item.label}
                                                </button>
                                            ))}
                                        </div>,
                                        document.body,
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Right rail — all values derived from live displayUsers */}
                {(() => {
                    // Clerk's membership limit (state §0.168) — "50" was invented.
                    // Clerk's count of members is what it holds against the limit;
                    // a limit of 0 is none.
                    const limit        = Number.isFinite(seats?.limit) ? seats.limit : null;
                    const inClerk      = Number.isFinite(seats?.members) ? seats.members : null;
                    const seatPct      = limit > 0 && inClerk !== null ? Math.round((inClerk / limit) * 100) : null;
                    const seatColor    = seatPct === null ? T.inkMuted : seatPct >= 100 ? T.danger : seatPct >= 80 ? T.warn : T.ok;

                    // Role breakdown from users.role — the column, not the profile copy.
                    // Single values, no label aliases. The `|| 'Sales Rep'` and
                    // `|| 'Sales Manager'` arms were counting display labels that this
                    // app never stores, which hid the fact that the field being counted
                    // was the stale profile copy rather than the role column.
                    const repCount     = displayUsers.filter(u => u.status==='Active' && u.role==='User').length;
                    const mgrCount     = displayUsers.filter(u => u.status==='Active' && u.role==='Manager').length;
                    const adminCount   = displayUsers.filter(u => u.status==='Active' && u.role==='Admin').length;
                    const pendingCount = invitedCount.length;

                    // MFA — live from Clerk (tri-state; unknown counts neither way)
                    const mfaOn  = displayUsers.filter(u => u.status==='Active' && u.mfa === true).length;
                    const mfaOff = displayUsers.filter(u => u.status==='Active' && u.mfa === false).length;

                    return (
                        <div style={{ display:'flex', flexDirection:'column', gap:14, position:'sticky', top:0, flex:'1 1 320px', minWidth:0 }}>
                            {/* Pending invites */}
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:16 }}>
                                <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:6 }}>
                                    <button onClick={() => setPeopleView('pending')} style={{ fontSize:13.5, fontWeight:700, color:T.ink, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans, padding:0, textAlign:'left' }}>Pending invites →</button>
                                </div>
                                <div style={{ fontSize:11.5, color:T.inkMuted, marginBottom: pendingCount > 0 ? 10 : 0 }}>Sent but not yet accepted.</div>
                                {pendingCount === 0
                                    ? <div style={{ fontSize:12, color:T.inkMuted, fontStyle:'italic', marginTop:6 }}>No pending invites.</div>
                                    : invitedCount.map(u => (
                                        <div key={u.id} style={{ display:'flex', alignItems:'center', gap:10, padding:'8px 0', borderTop:`1px solid ${T.border}` }}>
                                            <UserAvatar name={u.name} size={28}/>
                                            <div style={{ flex:1, minWidth:0 }}>
                                                <div style={{ fontSize:12.5, fontWeight:600, color:T.ink }}>{u.name}</div>
                                                <div style={{ fontSize:11, color:T.inkMuted, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{u.email}</div>
                                            </div>
                                        </div>
                                    ))
                                }
                            </div>

                            {/* Seat usage */}
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:16 }}>
                                <button onClick={() => setPeopleView('seats')} style={{ fontSize:13.5, fontWeight:700, color:T.ink, marginBottom:4, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans, padding:0, display:'block', textAlign:'left' }}>Seat usage →</button>
                                <div style={{ fontSize:11.5, color:T.inkMuted, marginBottom:12 }}>Members against Clerk's limit.</div>
                                <div style={{ display:'flex', alignItems:'baseline', gap:4, marginBottom:6 }}>
                                    <span style={{ fontSize:18, fontWeight:700, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{inClerk ?? '—'}</span>
                                    <span style={{ fontSize:13, color:T.inkMuted }}>{limit > 0 ? `/ ${limit}` : limit === 0 ? 'no limit' : ''}</span>
                                    <div style={{ flex:1 }}/>
                                    <span style={{ fontSize:11.5, fontWeight:600, color:seatColor }}>
                                        {seatPct !== null ? `${seatPct}%` : !seats ? (seatsFailed ? 'could not read Clerk' : 'loading…') : ''}
                                    </span>
                                </div>
                                {seatPct !== null && (
                                    <div style={{ height:5, background:T.border, borderRadius:3, marginBottom:12, overflow:'hidden' }}>
                                        <div style={{ width:`${Math.min(seatPct,100)}%`, height:'100%', background:seatColor, borderRadius:3 }}/>
                                    </div>
                                )}
                                {[
                                    { label:'Reps',     value:repCount },
                                    { label:'Managers', value:mgrCount },
                                    { label:'Admins',   value:adminCount },
                                    ...(pendingCount > 0 ? [{ label:'Pending', value:pendingCount, sub:'not joined yet', color:T.warn }] : []),
                                ].map((row,i) => (
                                    <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'5px 0', borderTop:`1px solid ${T.border}` }}>
                                        <span style={{ fontSize:12.5, color:T.inkMid }}>{row.label}</span>
                                        <div style={{ textAlign:'right' }}>
                                            <span style={{ fontSize:13, fontWeight:700, color:row.color||T.ink, fontFamily:'ui-monospace,Menlo,monospace' }}>{row.value}</span>
                                            {row.sub && <div style={{ fontSize:10.5, color:T.inkMuted }}>{row.sub}</div>}
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Security health */}
                            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:16 }}>
                                <button onClick={() => setPeopleView('security')} style={{ fontSize:13.5, fontWeight:700, color:T.ink, marginBottom:3, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans, padding:0, display:'block', textAlign:'left' }}>Security health →</button>
                                <div style={{ fontSize:11.5, color:T.inkMuted, marginBottom:12 }}>Last 30 days.</div>
                                {[
                                    {
                                        // Tri-state aware: with no Clerk data the old ternary
                                        // rendered "0/4 · all enrolled" — a contradiction born
                                        // of unknown counting as neither on nor off (§0.59).
                                        label: 'MFA on',
                                        value: mfaByEmail ? `${mfaOn}/${activeCount}` : '—',
                                        sub:   !mfaByEmail ? (mfaFailed ? 'unknown — could not read Clerk' : 'loading…')
                                             : mfaOff > 0  ? `${mfaOff} off`
                                             : mfaOn > 0   ? 'all enrolled'
                                             : 'no Clerk-linked members',
                                        color: !mfaByEmail ? T.inkMuted : mfaOff > 0 ? T.warn : mfaOn > 0 ? T.ok : T.inkMuted,
                                    },
                                    {
                                        label: 'SSO',
                                        value: (settings.extra?.ssoEnabled || settings.ssoEnabled) ? 'On' : '—',
                                        sub:   (settings.extra?.ssoEnabled || settings.ssoEnabled) ? 'configured' : 'not configured',
                                        color: (settings.extra?.ssoEnabled || settings.ssoEnabled) ? T.ok : T.inkMuted,
                                    },
                                    {
                                        label: 'Stale sessions',
                                        value: '—',
                                        sub:   'from Clerk dashboard',
                                        color: T.inkMuted,
                                    },
                                ].map((row,i) => (
                                    <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', padding:'7px 0', borderTop: i>0 ? `1px solid ${T.border}` : 'none' }}>
                                        <span style={{ fontSize:12.5, color:T.inkMid }}>{row.label}</span>
                                        <div style={{ textAlign:'right' }}>
                                            <div style={{ fontSize:13.5, fontWeight:700, color:row.color, fontFamily:'ui-monospace,Menlo,monospace' }}>{row.value}</div>
                                            <div style={{ fontSize:10.5, color:T.inkMuted }}>{row.sub}</div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        </div>
                    );
                })()}
            </div>
        </div>
    );
};
