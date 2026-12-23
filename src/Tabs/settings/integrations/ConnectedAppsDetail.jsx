// settings/integrations/ConnectedAppsDetail.jsx
//
// Honest by construction (state §0.90, handoff item 24 — Jeff: "option a").
// What was here: an INT_APPS catalogue of fifteen apps, a connect modal that
// showed "Morgan Reyes · morgan@accelerep.com" with a Switch that did nothing,
// a fixed scope list, "You'll be redirected to Google" and an Authorize that
// closed the dialog; "Browse marketplace" and "+ Request integration" with no
// handler; and a `connectedApps.gcal` flag nothing ever set, so Google Calendar
// read unconnected here even when it was connected. Underneath it, the one real
// integration's modal had been undefined since May (§0.89).
//
// What is here now is exactly what exists:
//   • Slack — an Incoming Webhook saved in settings.slackConfig, read by
//     send-slack.mjs for the five pipeline alerts.
//   • Google Calendar and Microsoft 365 Calendar — the real OAuth flow
//     (calendar-oauth-start → provider → calendar-oauth-callback), connections
//     read from calendar-connections (personal and company), Disconnect through
//     the same endpoint. A provider the site has no credentials for says so
//     instead of navigating into a 503.
//   • Email logging — the org's BCC address from email-inbound (a rep BCCs it;
//     the email lands as an activity on the matching contact). It existed with
//     no UI at all.
//   • Request an integration — the apps people ask for (integrationCatalog.js),
//     each a request recorded on the org and mailed to the product owner, never
//     a Connect.
import React, { useState, useEffect } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { useCalendarConnect, useCalendarGone } from '../../../hooks/useCalendarConnect.js';
import { dbFetch, dbWrite, requestOrg, stillOrg } from '../../../utils/storage';
import { readRefusal, failureWords, maybeSaid, writeRefusalOf, refusalError, unknownOf } from '../../../utils/refusalWords.js';
import { putSettings, settingsSaid } from '../shared/saveSettings.js';
// The saves name the tokens this panel opened with; a stale refusal shows the latest where it stands (state §0.415).
import { usePanelRevs } from '../shared/usePanelRevs.js';
import { PANEL_CHANGED_WEBHOOK } from '../../../utils/settingsRevs.js';
import { T } from '../shared/tokens.js';
import { useApp } from '../../../AppContext';
import { REQUESTABLE_APPS } from '../../../utils/integrationCatalog.js';
import { SLACK_ALERT_TYPES, cleanSlackAlerts, slackAlertsOnCount } from '../../../utils/slackAlerts.js';
import { cleanWebToLead, webToLeadLinks, thankYouRefused } from '../../../utils/webToLead.js';
import { useTyped } from '../shared/useTyped.js';
import { calendarReturnMessage, calendarReturnSurface } from '../../../utils/calendarReturn.js';
import { jobHealth, jobLine } from '../../../utils/jobHealth.js';
import { IntCrumb, IntTitle, IntBtn, IntModal, IntModalHeader, IntModalFooter } from './shared.jsx';

const AppTile = ({ name, color='#3a5a7a', size=36, emoji }) => (
    <span style={{
        display:'inline-flex', alignItems:'center', justifyContent:'center',
        width:size, height:size, borderRadius:6,
        background:color, color:'#fff',
        fontSize: emoji ? size*0.55 : size*0.38, fontWeight:700, fontFamily:T.sans,
        flexShrink:0, letterSpacing:0, userSelect:'none',
    }}>{emoji || name.slice(0,2).toUpperCase()}</span>
);

const StatusDot = ({ tone='ok', label }) => {
    const c = { ok:T.ok, warn:T.warn, danger:T.danger, muted:T.inkMuted }[tone] || T.ok;
    return (
        <span style={{ display:'inline-flex', alignItems:'center', gap:5, fontSize:11.5, color:c, fontFamily:T.sans }}>
            <span style={{ width:7, height:7, borderRadius:'50%', background:c, flexShrink:0 }}/>
            {label}
        </span>
    );
};

const Pill = ({ tone='ok', children }) => {
    const bg = { ok:'rgba(77,107,61,0.12)', muted:'rgba(138,131,120,0.14)', warn:'rgba(184,115,51,0.10)' }[tone];
    const fg = { ok:T.ok, muted:T.inkMuted, warn:T.warn }[tone];
    return <span style={{ padding:'2px 7px', borderRadius:10, background:bg, color:fg, fontSize:10.5, fontWeight:700, whiteSpace:'nowrap' }}>{children}</span>;
};

const linkBtn = (color) => ({ fontSize:12, fontWeight:600, color, background:'none', border:'none', cursor:'pointer', fontFamily:T.sans, padding:0 });

const fmtDay = (iso) => { const d = iso ? new Date(iso) : null; return d && !isNaN(d) ? d.toLocaleDateString() : ''; };

// A card's or a row's own outcome line (state §0.94, guide §18b32): a refusal
// is rendered in the surface that asked — the card whose button was clicked,
// the row whose Request was sent — never in a banner at the top of the page,
// which is off-screen for a row at the bottom of the catalogue and behind any
// open dialog. Renders nothing for an empty text.
const CardNote = ({ text, tone = 'danger' }) => text ? (
    <div style={{ padding:'8px 12px', background: tone === 'ok' ? 'rgba(77,107,61,0.08)' : 'rgba(156,58,46,0.08)', borderLeft:`3px solid ${tone === 'ok' ? T.ok : T.danger}`, borderRadius:4, fontSize:11.5, color: tone === 'ok' ? T.ok : T.danger, fontFamily:T.sans, lineHeight:1.4 }}>{text}</div>
) : null;

// ── Slack configuration ──────────────────────────────────────────────────────
// This modal was defined in SettingsTab.jsx until `5772f63` (11 May 2026) deleted
// it in a cleanup while the panel kept rendering <SlackConfigModal/>. Vite bundles
// an unbound JSX name as a global read, so every build passed and every
// "Configure Slack" click threw "SlackConfigModal is not defined" into the
// Settings error boundary — no org could ever set the webhook that
// send-slack.mjs and pipeline-alerts.mjs read. Restored 3 Sep 2026 (state §0.89)
// from the pre-deletion source; `FL` is hoisted to module scope as SlackField,
// since a children-rendering wrapper declared per render remounts the input it
// wraps (check:inline, the AuditDetail FL bug).
const slackInputStyle = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', outline:'none', background:T.surface, boxSizing:'border-box' };

const SlackField = ({ label, hint, children }) => (
    <div style={{ marginBottom:14 }}>
        <label style={{ display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5, fontFamily:T.sans }}>{label}</label>
        {children}
        {hint && <div style={{ fontSize:11, color:T.inkMuted, marginTop:4, fontFamily:T.sans }}>{hint}</div>}
    </div>
);

const SlackConfigModal = ({ existing, onClose, onSave }) => {
    const [webhookUrl, setWebhookUrl] = useState(existing?.webhookUrl || '');
    const [channel,    setChannel]    = useState(existing?.channel    || '#sales-alerts');
    const [alerts,     setAlerts]     = useState(() => cleanSlackAlerts(existing?.alerts));   // item 29: which of the five post
    const [testing,    setTesting]    = useState(false);
    const [msg,        setMsg]        = useState(null);   // Send test message AND Save report here
    const [saving,     setSaving]     = useState(false);
    // One close for Escape, the backdrop, × and Cancel (state §0.232): a URL, channel or alert changed asks "Discard
    // changes?"; nothing while it saves or sends its test — they were live then.
    const [opened] = useState(() => JSON.stringify([existing?.webhookUrl || '', existing?.channel || '#sales-alerts', cleanSlackAlerts(existing?.alerts)]));
    const requestClose = useLocalLayer(true, { onClose, dirty: JSON.stringify([webhookUrl, channel, alerts]) !== opened, busy: saving || testing });

    // send-slack.mjs posts to an explicit webhookUrl when one is in the body —
    // the org's stored one is not touched until Save. The ok check before the body (docs/design/refusal-sweep
    // Part 12): a refusal says the server's words with their ref, else "The server returned N." — a 502's page said
    // "Unexpected token '<'"; a failure in plain words. A landed test reads no body: its answer is the 200.
    const handleTest = async () => {
        if (!webhookUrl.trim()) return;
        setTesting(true); setMsg(null);
        try {
            const res  = await dbFetch('/.netlify/functions/send-slack', {
                method: 'POST',
                body: JSON.stringify({ webhookUrl: webhookUrl.trim() }),
            });
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
            setMsg({ ok: true, text: 'Message sent — check your Slack channel.' });
        } catch (e) {
            // "Not sent" only for the server's own refusal; any other answer may have posted it, and a reload would not show
            // it — check the channel before sending again (state §0.264, the unknown-save rule, Part 5; guide §18b134 rule 9).
            setMsg({ ok: false, text: unknownOf(e)
                ? `The test message may have been sent — check your Slack channel before sending it again: ${failureWords(e)}`
                : `Test not sent — ${failureWords(e)}` });
        } finally { setTesting(false); }
    };

    // A refused Save (400 from settings PUT — not a Slack URL; 403 — not an
    // Admin) is shown HERE, under the field the user is looking at. It used to
    // land in the panel's banner behind this open dialog (state §0.92, Jeff's
    // screenshot). onSave rethrows a refusal — the panel's copy is changed only
    // once a save lands (state §0.229); refused as stale, the panel is drawn
    // again on the latest and this dialog goes with it. On success the panel
    // closes the modal and this component is gone.
    const handleSave = async () => {
        if (!webhookUrl.trim()) return;
        setSaving(true); setMsg(null);
        try {
            await onSave({ webhookUrl: webhookUrl.trim(), channel: channel.trim(), enabled: true, alerts: cleanSlackAlerts(alerts) });
        } catch (e) {
            // "Not saved" only for the server's own refusal; a may-have answer said as it is (state §0.264, Part 5).
            setMsg({ ok: false, text: settingsSaid(e, (e) => 'Not saved — ' + failureWords(e)) });
            setSaving(false);
        }
    };

    return (
        <IntModal width={560} onClose={requestClose}>
            <IntModalHeader onClose={requestClose}
                left={<AppTile name="Slack" color="#4a154b" emoji="💬" size={36}/>}
                title="Configure Slack"
                sub="Incoming Webhook · pipeline alerts, automations and scheduled reports"/>
            <div style={{ flex:1, overflowY:'auto', padding:'18px 22px' }}>
                <SlackField label="Incoming Webhook URL"
                    hint="Create one at api.slack.com/apps → your app → Incoming Webhooks → Add New Webhook">
                    <input value={webhookUrl} onChange={e => setWebhookUrl(e.target.value)}
                        placeholder="https://hooks.slack.com/services/T.../B.../..."
                        style={slackInputStyle}/>
                </SlackField>
                <SlackField label="Default channel" hint="The channel the webhook posts to — set when you create the webhook; shown here for reference">
                    <input value={channel} onChange={e => setChannel(e.target.value)}
                        placeholder="#sales-alerts"
                        style={{ ...slackInputStyle, fontFamily: T.sans }}/>
                </SlackField>
                <div style={{ padding:'12px 14px', background:'rgba(58,90,122,0.07)', borderLeft:`3px solid ${T.info}`, borderRadius:4, fontSize:12, color:T.inkMid, fontFamily:T.sans, marginBottom:14 }}>
                    <b style={{ color:T.info }}>What posts to Slack:</b> the alerts ticked here — the company's choice. A user's own notification preferences decide what they are emailed or texted, never what posts to the channel.
                    {[['event', 'Posted the moment it happens'], ['hourly', 'Checked every 15 minutes']].map(([kind, heading]) => (
                        <div key={kind} style={{ marginTop:10 }}>
                            <div style={{ fontSize:10.5, fontWeight:700, color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.06em', marginBottom:6 }}>{heading}</div>
                            <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                                {SLACK_ALERT_TYPES.filter(t => t.kind === kind).map(t => (
                                    <label key={t.key} style={{ display:'flex', alignItems:'center', gap:8, cursor:'pointer', color:T.ink }}>
                                        <input type="checkbox" checked={alerts[t.key] !== false}
                                            onChange={e => setAlerts(a => ({ ...a, [t.key]: e.target.checked }))}/>
                                        {t.label}
                                    </label>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
                {msg && (
                    <div style={{ padding:'10px 14px', background: msg.ok ? 'rgba(77,107,61,0.08)' : 'rgba(156,58,46,0.08)', borderLeft:`3px solid ${msg.ok ? T.ok : T.danger}`, borderRadius:4, fontSize:12, color: msg.ok ? T.ok : T.danger, fontFamily:T.sans, marginBottom:14 }}>
                        {msg.text}
                    </div>
                )}
            </div>
            <IntModalFooter left={<IntBtn label={testing ? 'Sending…' : 'Send test message'} onClick={handleTest} disabled={!webhookUrl.trim() || testing}/>}>
                <IntBtn label="Cancel" onClick={requestClose} disabled={saving || testing}/>
                <IntBtn label={saving ? 'Saving…' : 'Save configuration'} primary onClick={handleSave} disabled={!webhookUrl.trim() || saving}/>
            </IntModalFooter>
        </IntModal>
    );
};

// ── A real integration's card ────────────────────────────────────────────────
const IntegrationCard = ({ tile, name, category, desc, pill, foot, children }) => (
    <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:16, display:'flex', flexDirection:'column', gap:10 }}>
        <div style={{ display:'flex', alignItems:'flex-start', gap:10 }}>
            {tile}
            <div style={{ flex:1, minWidth:0 }}>
                <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>{name}</div>
                <div style={{ fontSize:11, color:T.inkMuted }}>{category}</div>
            </div>
            {pill}
        </div>
        <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.4 }}>{desc}</div>
        {children}
        {foot && <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', paddingTop:8, borderTop:`1px solid ${T.border}`, gap:8, flexWrap:'wrap' }}>{foot}</div>}
    </div>
);

const CALENDARS = [
    { provider:'google',  name:'Google Calendar',       color:'#4285f4', emoji:'📅', vendor:'Google' },
    { provider:'outlook', name:'Microsoft 365 Calendar', color:'#0078d4', emoji:'📆', vendor:'Microsoft' },
];

// One provider: the company connection (Admin) and the caller's own. Connect is
// the existing OAuth start — a browser redirect, so the identity goes in the
// query the same way HomeTab and CompanyCalendarDetail send it; the callback
// re-checks the Admin claim before storing an org connection.
const CalendarCard = ({ cal, configured, orgConn, userConn, isAdmin, onConnect, onDisconnect, busy, note, loadError, returned }) => {
    const any = !!(orgConn || userConn);
    // `returned` is the outcome of a Connect that started on THIS card (state §0.97, item 30) — one line, ok or danger.
    const returnNote = returned && returned.provider === cal.provider ? calendarReturnMessage(returned) : '';
    return (
        <IntegrationCard
            tile={<AppTile name={cal.name} color={cal.color} emoji={cal.emoji} size={36}/>}
            name={cal.name} category="Calendar"
            desc={`Meetings from a connected ${cal.vendor} calendar show on Home. A company calendar is visible to everyone; a personal one only to you.`}
            pill={loadError ? null : configured === false ? <Pill tone="muted">Not available on this site</Pill> : any ? <Pill tone="ok">Live</Pill> : null}
            foot={loadError ? (
                // The fetch failed: say so on the card. "Not connected" here would be a claim the panel cannot make.
                <span style={{ fontSize:11.5, color:T.danger, fontFamily:T.sans }}>Calendar connections could not be loaded — {loadError}</span>
            ) : configured === false ? (
                <span style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>This site has no {cal.vendor} sign-in credentials configured. Nothing to do here until it does.</span>
            ) : (
                <>
                    <StatusDot tone={any ? 'ok' : 'muted'} label={any ? 'Connected' : 'Not connected'}/>
                    <div style={{ display:'flex', gap:12 }}>
                        {!userConn && <button onClick={() => onConnect(cal.provider, 'user')} style={linkBtn(T.info)}>Connect my calendar</button>}
                        {isAdmin && !orgConn && <button onClick={() => onConnect(cal.provider, 'org')} style={linkBtn(T.info)}>Connect company calendar</button>}
                    </div>
                </>
            )}>
            <CardNote text={returnNote} tone={returned?.status === 'success' ? 'ok' : 'danger'}/>
            <CardNote {...note}/>
            {configured !== false && (orgConn || userConn) && (
                <div style={{ display:'flex', flexDirection:'column', gap:6 }}>
                    {orgConn && (
                        <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:12, fontFamily:T.sans }}>
                            <span style={{ flex:1, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}><b style={{ color:T.ink }}>Company</b> · <span style={{ color:T.inkMid }}>{orgConn.calendarEmail || orgConn.calendarName || 'connected'}</span>{orgConn.connectedAt && <span style={{ color:T.inkMuted }}> · {fmtDay(orgConn.connectedAt)}</span>}</span>
                            {isAdmin && <button disabled={busy} onClick={() => onDisconnect(orgConn.id, 'org', cal.provider)} style={{ ...linkBtn(T.danger), opacity: busy ? 0.5 : 1 }}>Disconnect</button>}
                        </div>
                    )}
                    {userConn && (
                        <div style={{ display:'flex', alignItems:'center', gap:8, fontSize:12, fontFamily:T.sans }}>
                            <span style={{ flex:1, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}><b style={{ color:T.ink }}>Mine</b> · <span style={{ color:T.inkMid }}>{userConn.calendarEmail || 'connected'}</span>{userConn.connectedAt && <span style={{ color:T.inkMuted }}> · {fmtDay(userConn.connectedAt)}</span>}</span>
                            <button disabled={busy} onClick={() => onDisconnect(userConn.id, 'user', cal.provider)} style={{ ...linkBtn(T.danger), opacity: busy ? 0.5 : 1 }}>Disconnect</button>
                        </div>
                    )}
                </div>
            )}
        </IntegrationCard>
    );
};

// The org's BCC address. Stateless on the server: the address both identifies
// and authenticates the org (email-inbound.mjs), so there is nothing to
// connect — only something to copy.
const BccCard = ({ bcc }) => {
    const [copied,  setCopied]  = useState(false);
    const [copyErr, setCopyErr] = useState('');
    const copy = async () => {
        setCopyErr('');
        try { await navigator.clipboard.writeText(bcc.address); setCopied(true); setTimeout(() => setCopied(false), 1800); }
        catch { setCopied(false); setCopyErr('Copy failed — select the address and copy it yourself.'); }
    };
    const configured = bcc?.configured === true && !!bcc.address;
    const failed     = !!bcc?.error;   // the fetch failed — not the same thing as "not available on this site"
    return (
        <IntegrationCard
            tile={<AppTile name="Email logging" color="#5b6b3a" emoji="📨" size={36}/>}
            name="Email logging" category="Email"
            desc="BCC this workspace address on any email and it is logged as an Email activity on the matching contact, their account and their open deal when they have exactly one, attributed to the sender when they are on the roster. Every Admin, Manager and Sales Rep also has a personal address under their avatar → Email logging; email sent with it is owned by them. Works from any mail client — nothing to install."
            pill={bcc == null || failed ? null : configured ? <Pill tone="ok">Live</Pill> : <Pill tone="muted">Not available on this site</Pill>}
            foot={bcc == null ? <span style={{ fontSize:11.5, color:T.inkMuted }}>Loading…</span> : failed ? (
                <span style={{ fontSize:11.5, color:T.danger, fontFamily:T.sans }}>The email logging address could not be loaded — {bcc.error}</span>
            ) : configured ? (
                <>
                    <code style={{ fontSize:11.5, color:T.ink, background:T.surface2, border:`1px solid ${T.border}`, borderRadius:4, padding:'3px 7px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:'100%' }}>{bcc.address}</code>
                    <button onClick={copy} style={linkBtn(T.info)}>{copied ? 'Copied' : 'Copy address'}</button>
                </>
            ) : (
                <span style={{ fontSize:11.5, color:T.inkMuted, fontFamily:T.sans }}>This site has no inbound mail domain configured. Nothing to do here until it does.</span>
            )}>
            <CardNote text={copyErr}/>
        </IntegrationCard>
    );
};


// The web-to-lead form (state §0.121): one hosted form per org behind an
// unguessable token, embeddable by iframe; a submission is an UNASSIGNED lead.
// Nothing to connect — turn it on, copy the link or the embed code. The token
// is minted by the settings PUT, never here. Settings is the Admin's alone.
// Module scope, data as props.
const WebFormCard = ({ form, isAdmin, busy, held, note, onSave }) => {
    const [copied,  setCopied]  = useState('');
    const [copyErr, setCopyErr] = useState('');
    // The thank-you page as typed, null while untouched (state §0.430); typed and not saved, the leave guard asks.
    const [thanks,  setThanks]  = useState(null);
    const [thanksErr, setThanksErr] = useState('');
    const thanksHeld = form?.thankYouUrl || '';
    const thanksTyped = thanks !== null && thanks.trim() !== thanksHeld;
    const on    = form?.enabled === true && !!form.token;
    const links = webToLeadLinks(typeof window !== 'undefined' ? window.location.origin : '', on ? form.token : null);
    useTyped(on && isAdmin && thanksTyped);
    const saveThanks = async () => {
        const refused = thankYouRefused({ thankYouUrl: thanks }, form);
        setThanksErr(refused || '');
        if (!refused && await onSave({ thankYouUrl: thanks.trim() })) setThanks(null);
    };
    const copy = async (what, text) => {
        setCopyErr('');
        try { await navigator.clipboard.writeText(text); setCopied(what); setTimeout(() => setCopied(''), 1800); }
        catch { setCopied(''); setCopyErr('Copy failed — select the text and copy it yourself.'); }
    };
    return (
        <IntegrationCard
            tile={<AppTile name="Web-to-lead form" color="#3a5a7a" emoji="📝" size={36}/>}
            name="Web-to-lead form" category="Lead capture"
            desc="A hosted contact form for your website — link to it or embed it. Every submission lands in Leads as an unassigned lead with source “Web Form”, scored and ready to claim or assign, and posts to Slack when that alert is on. To email someone about each one, add an automation on “Lead created” that sends to their address."
            pill={form == null ? null : on ? <Pill tone="ok">Live</Pill> : <Pill tone="muted">Off</Pill>}
            foot={form == null ? <span style={{ fontSize:11.5, color:T.inkMuted }}>Loading…</span> : on ? (
                <>
                    <code style={{ fontSize:11.5, color:T.ink, background:T.surface2, border:`1px solid ${T.border}`, borderRadius:4, padding:'3px 7px', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', maxWidth:'100%' }}>{links.formUrl}</code>
                    <div style={{ display:'flex', gap:12, flexWrap:'wrap' }}>
                        <button onClick={() => copy('link', links.formUrl)} style={linkBtn(T.info)}>{copied === 'link' ? 'Copied' : 'Copy link'}</button>
                        <button onClick={() => copy('embed', links.embed)} style={linkBtn(T.info)}>{copied === 'embed' ? 'Copied' : 'Copy embed code'}</button>
                        {isAdmin && <button disabled={held} onClick={() => onSave({ rotate: true })} title="Replace the link — the old one stops working" style={{ ...linkBtn(T.inkMid), opacity: held ? 0.5 : 1 }}>{busy ? 'Saving…' : 'New link'}</button>}
                        {isAdmin && <button disabled={held} onClick={() => onSave({ enabled: false })} style={{ ...linkBtn(T.danger), opacity: held ? 0.5 : 1 }}>Turn off</button>}
                    </div>
                </>
            ) : isAdmin && (
                <button disabled={held} onClick={() => onSave({ enabled: true })} style={{ ...linkBtn(T.info), opacity: held ? 0.5 : 1 }}>{busy ? 'Turning on…' : 'Turn on'}</button>
            )}>
            {on && isAdmin && (
                <div style={{ display:'flex', flexDirection:'column', gap:4 }}>
                    <label htmlFor="web-form-thanks" style={{ fontSize:11.5, fontWeight:600, color:T.inkMid }}>Thank-you page</label>
                    <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                        <input id="web-form-thanks" value={thanks ?? thanksHeld} disabled={held} placeholder="https://yourcompany.com/thanks"
                            onChange={e => { setThanks(e.target.value); setThanksErr(''); }}
                            style={{ flex:1, minWidth:0, padding:'6px 9px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:12, fontFamily:T.sans, background:T.surface, color:T.ink }}/>
                        <button disabled={held || !thanksTyped} onClick={saveThanks} style={{ ...linkBtn(T.info), opacity: held || !thanksTyped ? 0.5 : 1 }}>{busy ? 'Saving…' : 'Save'}</button>
                    </div>
                    <div style={{ fontSize:11.5, color:T.inkMuted, lineHeight:1.4 }}>Where a visitor goes after they press Send. Blank shows a plain thank-you message. In an embedded form, the page opens inside the form’s frame.</div>
                </div>
            )}
            <CardNote text={thanksErr}/>
            <CardNote {...note}/>
            <CardNote text={copyErr}/>
        </IntegrationCard>
    );
};

// A catalogue row is a REQUEST. It never says Connect and never opens a modal.
const RequestRow = ({ app, request, onRequest, busy, last, note }) => (
    <div style={{ display:'flex', alignItems:'center', gap:14, padding:'12px 16px', borderBottom: last ? 'none' : `1px solid ${T.border}` }}>
        <AppTile name={app.name} color={app.color} emoji={app.emoji} size={32}/>
        <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{app.name}</div>
            <div style={{ fontSize:11.5, color:T.inkMuted }}>{app.desc}</div>
            {note && <div style={{ fontSize:11.5, fontWeight:600, color: note.tone === 'ok' ? T.ok : T.danger, marginTop:3, fontFamily:T.sans }}>{note.text}</div>}
        </div>
        <span style={{ fontSize:11.5, color:T.inkMuted, marginRight:8, whiteSpace:'nowrap' }}>{app.category}</span>
        {request?.requestedAt
            ? <span title={request.byName ? `Requested by ${request.byName}` : undefined} style={{ fontSize:11.5, fontWeight:600, color:T.inkMuted, whiteSpace:'nowrap', fontFamily:T.sans }}>Requested · {fmtDay(request.requestedAt)}</span>
            : <button onClick={() => onRequest(app)} disabled={busy}
                style={{ padding:'6px 14px', background:T.surface, color:T.ink, border:`1px solid ${T.borderStrong}`, borderRadius:T.r, fontSize:12, fontWeight:600, cursor: busy ? 'default' : 'pointer', fontFamily:T.sans, opacity: busy ? 0.5 : 1, whiteSpace:'nowrap' }}>
                {busy ? 'Sending…' : 'Request'}
              </button>}
    </div>
);

export const ConnectedAppsDetail = ({ settings, setSettings, onBack }) => {
    // A Connect that started here comes back here (state §0.97): the outcome is shown on that provider's card until the
    // panel is left (AdminView, state §0.415).
    const { userRole, calConnectResult } = useApp();
    const isAdmin = userRole === 'Admin';

    const [slackModal,    setSlackModal]    = useState(false);
    // Slack, the requests and the web form are the app's copy of settings, read from the prop like every other
    // panel (state §0.229 — JB3-3). An org that has saved no settings has none of these keys (settingsDefaults.js
    // defines none): each reads as empty, never as a bare read of a key that is not there.
    const connectedApps = settings?.connectedApps || {};              // { slack: true }
    const slackConfig   = settings?.slackConfig || {};                // { webhookUrl, channel, enabled }
    const requests      = settings?.integrationRequests || {};        // { [appId]: { requestedAt, byUserId, byName, note } }
    const webForm       = cleanWebToLead(settings?.webToLead);        // §0.121 — its token is minted by the settings PUT
    const [cal,           setCal]           = useState(null); // { userConnections, orgConnections, providers }
    const [bcc,           setBcc]           = useState(null); // { address, configured }
    const [jobs,          setJobs]          = useState(null); // jobHealth() rows — the Slack card says when alerts last ran (§0.98)
    // What is out, by card (state §0.415): 'slack', 'cal' (both calendars: one list, read again), 'webform', an app's id. One
    // card's answer frees no other's button.
    const [busy,          setBusyKeys]      = useState({});
    const setBusy = (key, on = true) => setBusyKeys(prev => ({ ...prev, [key]: on }));
    // Slack and the web form save the same settings: one at a time, so a stale refusal's words are never cleared by the other's
    // landing, nor its read crossed by it (state §0.415).
    const settingsOut = !!(busy.slack || busy.webform);
    // The tokens as this panel opened (state §0.229): every save names them, a landed save merges what it answered.
    // A save refused as stale takes the latest where the panel stands (state §0.415), so nothing else out is lost; its two
    // drafts, the Slack window and the form's thank-you page, start again on the latest (state §0.430).
    const [formEpoch, setFormEpoch] = useState(0);
    const { opened, landed, panelStale } = usePanelRevs(settings, setSettings, { inPlace: () => { setSlackModal(false); setFormEpoch((n) => n + 1); } });
    // Per-surface outcome lines (guide §18b32): 'slack', 'cal:<provider>', or an
    // app id from the catalogue. Each action clears its own key when it starts
    // and writes it on failure; the card or row renders it where the click was.
    const [notes,         setNotes]         = useState({});
    // Red unless told: a thing that landed is said in green, whatever could not be read after it (state §0.415).
    const note = (key, text, tone = 'danger') => setNotes(prev => ({ ...prev, [key]: text ? { text, tone } : null }));

    // Three reads, one panel: calendar-connections the real calendar state,
    // email-inbound the address, job-status when the alerts last ran. Slack,
    // the requests and the web form come from the settings prop (state §0.229):
    // the panel's own settings load is gone, and with it its Loading… page and
    // its banner — Settings draws no panel until the org's settings are in.
    // The ok check before each body (docs/design/refusal-sweep Part 12): a refusal says the server's words with their
    // ref, else "The server returned N."; a failure in plain words — a 502's page said "Unexpected token '<'" on the
    // card. The job-status read stays silent by design: the Slack card claims nothing it could not read.
    useEffect(() => {
        let cancelled = false;
        const loadCal = async () => {
            try {
                const res = await dbFetch('/.netlify/functions/calendar-connections');
                if (cancelled) return;
                if (!res.ok) throw new Error(await readRefusal(res));
                const conns = await res.json();
                if (cancelled) return;
                setCal({ userConnections: conns.userConnections || [], orgConnections: conns.orgConnections || [], providers: conns.providers || null });
            } catch (e) {
                if (!cancelled) setCal({ userConnections: [], orgConnections: [], providers: null, error: failureWords(e) });
            }
        };
        const loadBcc = async () => {
            try {
                const res = await dbFetch('/.netlify/functions/email-inbound');
                if (cancelled) return;
                if (!res.ok) throw new Error(await readRefusal(res));
                const inbound = await res.json();
                if (cancelled) return;
                setBcc({ address: inbound.address || null, configured: inbound.configured === true });
            } catch (e) {
                // A failed fetch is not "not available on this site" — the card says which.
                if (!cancelled) setBcc({ address: null, configured: false, error: failureWords(e) });
            }
        };
        const loadJobs = async () => {
            try {
                const res  = await dbFetch('/.netlify/functions/job-status');
                const data = await res.json();
                if (cancelled) return;
                if (res.ok && Array.isArray(data.jobs)) setJobs(jobHealth(data.jobs, data.now ? new Date(data.now).getTime() : Date.now(), { enabled: data.enabled !== false }));
            } catch { /* the line stays absent — the card claims nothing it could not read */ }
        };
        loadCal(); loadBcc(); loadJobs();
        return () => { cancelled = true; };
    }, []);

    // The connections read again after a Disconnect: the ok check first, a refusal thrown in the server's words
    // (docs/design/refusal-sweep Part 12) — it read the body first and dropped a failed read without a word.
    const reloadCal = async () => {
        const res = await dbFetch('/.netlify/functions/calendar-connections');
        if (!res.ok) throw new Error(await readRefusal(res));
        const again = await res.json();
        setCal({ userConnections: again.userConnections || [], orgConnections: again.orgConnections || [], providers: again.providers || null });
    };

    // ── Slack ──────────────────────────────────────────────────────────────
    // dbFetch resolves for ANY status (guide 18b1); putSettings throws on a
    // non-2xx so a 403 lands in the error path, not the success path. Neither
    // save is optimistic (state §0.229): the copy changes once the save has
    // landed, with the tokens it answered (landed). Refused as stale, the panel
    // shows the latest and the Slack window closes (AdminView — J-B5); a typed webhook URL is
    // not kept across it, and the words above the panel say to enter it again — only
    // when the URL sent is not the stored one: an unchanged URL comes back from the
    // latest when Configure opens again, and nothing typed was lost (state §0.229).
    const handleSaveSlack = async (config) => {
        const nextApps = { ...connectedApps, slack: true };
        try {
            const answer = await putSettings({ slackConfig: config, connectedApps: nextApps }, opened);
            setSettings(prev => ({ ...prev, slackConfig: config, connectedApps: nextApps }));
            landed(answer);
            setSlackModal(false);          // only close once the write has landed
        } catch (e) {
            if (e.stale) await panelStale(e, (config.webhookUrl || '') !== (slackConfig.webhookUrl || '') ? PANEL_CHANGED_WEBHOOK : undefined);
            throw e;                       // the modal shows it under the field — a banner here sits behind the open dialog
        }
    };
    const handleDisconnectSlack = async () => {
        setBusy('slack'); note('slack', '');
        const nextApps = { ...connectedApps, slack: false };
        try {
            const answer = await putSettings({ connectedApps: nextApps, slackConfig: {} }, opened);
            setSettings(prev => ({ ...prev, connectedApps: nextApps, slackConfig: {} }));
            landed(answer);
        } catch (e) {
            // Refused because another save landed first: AdminView shows the latest and says so (state §0.229 — J-B5).
            if (e.stale && await panelStale(e)) return;
            // "Not disconnected" only for the server's own refusal (state §0.264, the unknown-save rule, Part 5).
            note('slack', settingsSaid(e, (e) => `Not disconnected — ${failureWords(e)}`));
        } finally {
            setBusy('slack', false);
        }
    };
    const slackConnected = connectedApps.slack === true && !!slackConfig?.webhookUrl;

    // ── Calendars ──────────────────────────────────────────────────────────
    // calendarConnect.js (state §0.160): who and which org are the server's to say.
    const startCalendarConnect = useCalendarConnect(), calendarGone = useCalendarGone();
    const connectCalendar = (provider, scope) => startCalendarConnect({ provider, scope, from: 'apps' });
    // Busy clears in a finally (docs/design/refusal-sweep Part 12): offline, the read after the Disconnect threw and
    // the row stayed busy for good. A Disconnect that landed but whose read again failed says so on its card.
    const disconnectCalendar = async (id, scope, provider) => {
        setBusy('cal'); note('cal:' + provider, '');
        const askedOrg = requestOrg();
        try {
            const r = await dbWrite(`/.netlify/functions/calendar-connections?id=${encodeURIComponent(id)}&scope=${scope}`, { method: 'DELETE' });
            if (!stillOrg(askedOrg)) return;   // the organization was switched meanwhile: this panel is gone, and the read below would ask for the new one's (state §0.415)
            // "Not disconnected" only for the server's own refusal; any other answer may have disconnected it — a wordless
            // 403 said as its status, never the permission sentence (state §0.264, the unknown-save rule, Part 5).
            // Gone already (state §0.271): an earlier Disconnect landed — done, nothing said.
            const done = r.ok || r.landed;
            if (!done) note('cal:' + provider, r.unknown
                ? maybeSaid('The calendar', 'disconnected', r.status === 403 ? 'The server returned 403.' : r.error)
                : `Not disconnected — ${r.error}`);
            // Gone, whatever the read after it does (state §0.415).
            if (done) {
                setCal(prev => prev && { ...prev, userConnections: prev.userConnections.filter(c => c.id !== id), orgConnections: prev.orgConnections.filter(c => c.id !== id) });
                calendarGone({ provider, scope });
            }
            try { await reloadCal(); }
            catch (e) { if (done) note('cal:' + provider, `Disconnected — the connections could not be read again: ${failureWords(e)} Reload the page to see them.`, 'ok'); }
        } finally {
            setBusy('cal', false);
        }
    };

    // ── Requests ───────────────────────────────────────────────────────────
    // The request lands in the app's copy (state §0.229), and only in the org
    // that asked: an answer after a switch belongs to a panel that is gone.
    const requestApp = async (app) => {
        setBusy(app.id); note(app.id, '');
        const askedOrg = requestOrg();
        try {
            const res  = await dbFetch('/.netlify/functions/integration-requests', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ appId: app.id }),
            });
            if (!stillOrg(askedOrg)) return;
            // The ok check before the body (docs/design/refusal-sweep Part 12): a refusal in the server's words with
            // their ref; a landed answer that cannot be read is said — the request is the server's, its date unknown.
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
            const recorded = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return;   // answered after a switch: the copy on screen is another org's
            if (!recorded?.request) note(app.id, 'Requested — Its answer could not be read. Reload the page to see the request.', 'ok');
            else {
                setSettings(prev => ({ ...prev, integrationRequests: { ...(prev.integrationRequests || {}), [app.id]: recorded.request } }));
            }
        } catch (e) {
            if (!stillOrg(askedOrg)) return;
            // "Not requested" only for the server's own refusal; any other answer may have recorded it — a press again is
            // answered as already requested, nothing sent twice (state §0.264, the unknown-save rule, Part 5).
            note(app.id, unknownOf(e) ? maybeSaid(`The request for ${app.name}`, 'recorded', failureWords(e)) : `Not requested — ${failureWords(e)}`);
        }
        setBusy(app.id, false);
    };


    // The web-to-lead form (state §0.121). Turn on mints the token SERVER-SIDE
    // in the settings PUT, which answers the form as it stored it beside its
    // token: the two go into the app's copy together (state §0.415). A second
    // read could fail and leave the new token over the old form, still on.
    // The outcome lands on the card (§18b32).
    const saveWebForm = async (patch) => {
        setBusy('webform'); note('webform', '');
        try {
            const answer = await putSettings({ webToLead: { ...(webForm || {}), ...patch } }, opened);
            // The form as stored and its token come in one answer (state §0.415). Unread, neither is taken: the next save names
            // the old token, is refused as stale and shows the latest.
            if (answer.webToLead) { setSettings(prev => ({ ...prev, webToLead: answer.webToLead })); landed(answer); return true; }
            else note('webform', 'Saved, but its answer could not be read. Reload the page to see the form as it is now.', 'ok');
        } catch (e) {
            // Refused because another save landed first: AdminView shows the latest and says so (state §0.229 — J-B5).
            if (e.stale && await panelStale(e)) return;
            // "Not saved" only for the server's own refusal (state §0.264, the unknown-save rule, Part 5).
            note('webform', settingsSaid(e, (e) => `Not saved — ${failureWords(e)}`));
        } finally {
            setBusy('webform', false);
        }
    };

    const connByProvider = (list, provider) => (list || []).find(c => c.provider === provider) || null;
    const liveCount = (slackConnected ? 1 : 0)
        + CALENDARS.filter(c => connByProvider(cal?.orgConnections, c.provider) || connByProvider(cal?.userConnections, c.provider)).length
        + (bcc?.configured ? 1 : 0)
        + (webForm?.enabled && webForm.token ? 1 : 0);
    const requestedCount = Object.values(requests).filter(r => r?.requestedAt).length;
    const alertsJob = jobs ? jobs.find(j => j.job === 'pipeline-alerts') || null : null;

    return (
        <div style={{ fontFamily:T.sans }}>
            {slackModal && <SlackConfigModal existing={slackConfig} onClose={() => setSlackModal(false)} onSave={handleSaveSlack}/>}

            <IntCrumb page="Connected apps" onBack={onBack}/>
            <IntTitle title="Connected apps"
                sub={`${cal?.error || bcc?.error ? 'Some connections could not be read — the cards say which' : `${liveCount} live`} · Slack, calendars, email logging and the web-to-lead form are the integrations that exist; anything else can be requested below`}/>

            {/* ── Integrations that exist ── */}
            <div style={{ marginBottom:24 }}>
                <div style={{ fontSize:14, fontWeight:700, color:T.ink, marginBottom:12 }}>Integrations</div>
                <div style={{ display:'grid', gridTemplateColumns:'repeat(2, 1fr)', gap:14 }}>
                    <IntegrationCard
                        tile={<AppTile name="Slack" color="#4a154b" emoji="💬" size={36}/>}
                        name="Slack" category="Messaging"
                        desc="Pipeline alerts — deal silent, stuck in stage, close date lapsed, deal momentum, score drop — posted to a channel through an Incoming Webhook, alongside their emails."
                        pill={slackConnected ? <Pill tone="ok">Live</Pill> : null}
                        foot={<>
                            <StatusDot tone={slackConnected ? 'ok' : 'muted'} label={slackConnected ? `Connected${slackConfig.channel ? ' · ' + slackConfig.channel : ''} · ${slackAlertsOnCount(slackConfig)} of ${SLACK_ALERT_TYPES.length} alerts` : 'Not connected'}/>
                            <div style={{ display:'flex', gap:12 }}>
                                {isAdmin && <button disabled={settingsOut} onClick={() => setSlackModal(true)} style={{ ...linkBtn(T.info), opacity: settingsOut ? 0.5 : 1 }}>{slackConnected ? 'Configure' : 'Configure Slack'}</button>}
                                {isAdmin && slackConnected && <button disabled={settingsOut} onClick={handleDisconnectSlack} style={{ ...linkBtn(T.danger), opacity: settingsOut ? 0.5 : 1 }}>{busy.slack ? 'Disconnecting…' : 'Disconnect'}</button>}
                            </div>
                        </>}>
                        <CardNote {...notes.slack}/>
                        {alertsJob && (
                            <div style={{ fontSize:11.5, color: alertsJob.ok ? T.inkMuted : T.danger, fontFamily:T.sans }}>
                                Alerts job: {jobLine(alertsJob)}
                            </div>
                        )}
                    </IntegrationCard>
                    {CALENDARS.map(c => (
                        <CalendarCard key={c.provider} cal={c}
                            configured={cal?.providers ? cal.providers[c.provider] !== false : undefined}
                            orgConn={connByProvider(cal?.orgConnections, c.provider)}
                            userConn={connByProvider(cal?.userConnections, c.provider)}
                            isAdmin={isAdmin} busy={!!busy.cal}
                            note={notes['cal:' + c.provider]} loadError={cal?.error} returned={calendarReturnSurface(calConnectResult, isAdmin) === 'apps' ? calConnectResult : null}
                            onConnect={connectCalendar} onDisconnect={disconnectCalendar}/>
                    ))}
                    <BccCard bcc={bcc}/>
                    <WebFormCard key={formEpoch} form={webForm} isAdmin={isAdmin} busy={!!busy.webform} held={settingsOut} note={notes.webform} onSave={saveWebForm}/>
                </div>
            </div>

            {/* ── Request an integration ── */}
            <div>
                <div style={{ display:'flex', alignItems:'baseline', justifyContent:'space-between', marginBottom:10, gap:12 }}>
                    <div style={{ fontSize:14, fontWeight:700, color:T.ink }}>Request an integration</div>
                    <div style={{ fontSize:11.5, color:T.inkMuted }}>{requestedCount ? `${requestedCount} requested by this workspace` : 'None requested yet'}</div>
                </div>
                <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.5, marginBottom:12 }}>
                    These are not connected and cannot be yet. A request is recorded for this workspace and sent to the people who build Accelerep — what gets built next follows what workspaces ask for.
                </div>
                <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, overflow:'hidden' }}>
                    {REQUESTABLE_APPS.map((app, i) => (
                        <RequestRow key={app.id} app={app} request={requests[app.id]} onRequest={requestApp} busy={!!busy[app.id]} note={notes[app.id]} last={i === REQUESTABLE_APPS.length - 1}/>
                    ))}
                </div>
            </div>
        </div>
    );
};
