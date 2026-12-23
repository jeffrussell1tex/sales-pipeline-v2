// settings/integrations/ApiKeysDetail.jsx
import React from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { readRefusal, failureWords, writeRefusalOf, refusalError, unknownOf, thrownSaid, landedBefore } from '../../../utils/refusalWords.js';
import { T } from '../shared/tokens.js';
import AnchoredMenu from '../../../components/ui/AnchoredMenu.jsx';
import { IntCrumb, IntTitle, IntBtn, IntModal, IntModalHeader, IntModalFooter, MenuRow, useRowMenu } from './shared.jsx';
import { COLUMN_MAX } from '../../../utils/columnFit.js';
import { daysSince } from '../../../utils/dateLocal';

const NewApiKeyModal = ({ onClose, onCreated, heldWords = '', onHeld }) => {
    const [step,    setStep]    = React.useState('form'); // form | creating | reveal
    const [name,    setName]    = React.useState('');
    const [error,   setError]   = React.useState(heldWords);
    const [result,  setResult]  = React.useState(null); // { key, plaintextKey }
    const [copied,  setCopied]  = React.useState(false);
    // Create held after an answer that proved nothing, or a key made whose answer could not be read (state §0.264, the
    // unknown-save rule, Part 5): the key's id is the server's, so a second press could make a second key. Held by the panel
    // (state §0.266): a window opened again keeps it, with its words, until the panel is opened again and reads the list afresh.
    const [held,    setHeldHere] = React.useState(!!heldWords);
    const setHeld = (words) => { setHeldHere(true); setError(words); if (onHeld) onHeld(words); };

    // One close for Escape, the backdrop, × and Cancel (state §0.232): a name typed asks "Discard
    // changes?"; nothing while the key is created — the key would be made and its plaintext lost — and nothing at the
    // reveal: the key shown once closes only by "I've stored it" (Jeff, 4 Nov: "Only "I've stored it"").
    const requestClose = useLocalLayer(true, { onClose, dirty: step === 'form' && !!name.trim(), busy: step !== 'form' });
    const handleCreate = async () => {
        if (held) return;
        if (!name.trim()) { setError('Key name is required'); return; }
        setStep('creating');
        setError('');
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        try {
            const res  = await dbFetch('/.netlify/functions/api-keys', {
                method: 'POST',
                body: JSON.stringify({ name: name.trim() }),
            });
            // The ok check first (§0.243): a refusal reads its words (else its status), the key's answer is parsed as
            // sent — then the org is checked, after every read, before anything is done.
            // Only the server's own refusal re-arms Create (state §0.264, the unknown-save rule, Part 5); a landed answer that
            // cannot be read, or holds no key, is a key made — its value lost, Create held.
            const r    = res.ok ? null : await writeRefusalOf(res);
            const data = res.ok ? await res.json().catch(() => null) : null;
            if (!stillOrg(askedOrg)) return;
            if (r) throw refusalError(r.words, r.heard);
            if (!data || !data.key || !data.plaintextKey) {
                setHeld('The key was created, but its answer could not be read, so its value cannot be shown. Reload the page, revoke that key, and create another.');
                setStep('form');
                return;
            }
            setResult(data);
            if (onCreated) onCreated(data.key);
            setStep('reveal');
        } catch (e) {
            // An answer that proves nothing may have made the key: said so, Create held (state §0.264, Part 5).
            const words = thrownSaid(e, 'The key', 'created');
            if (unknownOf(e)) setHeld(words); else setError(words);
            setStep('form');
        }
    };

    const handleCopy = () => {
        if (!result?.plaintextKey) return;
        navigator.clipboard?.writeText(result.plaintextKey);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    const inp = { padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13,
        color:T.ink, fontFamily:T.sans, outline:'none', width:'100%', boxSizing:'border-box', background:T.surface };

    return (
        <IntModal width={580} onClose={requestClose}>
            <IntModalHeader onClose={requestClose}
                title={step === 'reveal' ? 'Key created — copy it now' : 'Create API key'}
                sub={step !== 'reveal' ? 'A key reads this workspace’s data from your own programs. It cannot change anything.' : undefined}/>
            <div style={{ flex:1, overflowY:'auto', padding:'18px 22px' }}>
                {step === 'form' && (
                    <>
                        <div style={{ marginBottom:14 }}>
                                <label style={{ display:'block', fontSize:11, fontWeight:600, color:T.inkMid, marginBottom:4 }}>Key name</label>
                                <input maxLength={COLUMN_MAX['api_keys.name']} value={name} onChange={e => { setName(e.target.value); if (!held) setError(''); }}
                                    placeholder="e.g. Production pipeline sync"
                                    onKeyDown={e => e.key === 'Enter' && handleCreate()}
                                    autoFocus style={inp}/>
                        </div>
                        <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.5, marginBottom:14 }}>
                            It reads opportunities, accounts, contacts, activities, leads and tasks — every one in this workspace, whoever owns it. Give it only to programs you trust with all of them.
                        </div>
                        {error && <div style={{ fontSize:12, color:T.danger, marginBottom:10, fontFamily:T.sans }}>{error}</div>}
                    </>
                )}

                {step === 'creating' && (
                    <div style={{ padding:'40px 0', textAlign:'center', color:T.inkMuted, fontSize:13, fontFamily:T.sans }}>
                        Generating key…
                    </div>
                )}

                {step === 'reveal' && result && (
                    <>
                        <div style={{ display:'flex', alignItems:'center', gap:12, padding:'12px 16px',
                            background:'rgba(77,107,61,0.08)', border:`1px solid rgba(77,107,61,0.2)`,
                            borderRadius:6, marginBottom:16 }}>
                            <span style={{ fontSize:22, color:T.ok }}>✓</span>
                            <div>
                                <div style={{ fontSize:13.5, fontWeight:700, color:T.ok }}>Key created — <b>{result.key?.name}</b></div>
                                <div style={{ fontSize:12, color:T.inkMid, marginTop:1 }}>Copy it now. You won't be able to see it again.</div>
                            </div>
                        </div>

                        {/* Full key in dark panel */}
                        <div style={{ background:T.ink, borderRadius:6, padding:'14px 16px', marginBottom:14 }}>
                            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:12 }}>
                                <code style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5, color:'#a8f0c8',
                                    wordBreak:'break-all', flex:1, lineHeight:1.6 }}>
                                    {result.plaintextKey}
                                </code>
                                <button onClick={handleCopy}
                                    style={{ padding:'6px 14px', background: copied ? 'rgba(77,107,61,0.5)' : 'rgba(255,255,255,0.12)',
                                        color:'#fbf8f3', border:'1px solid rgba(255,255,255,0.18)', borderRadius:4,
                                        fontSize:12, fontWeight:600, cursor:'pointer', fontFamily:T.sans, flexShrink:0,
                                        transition:'background 150ms' }}>
                                    {copied ? '✓ Copied' : 'Copy'}
                                </button>
                            </div>
                        </div>

                        {/* Warning */}
                        <div style={{ padding:'10px 14px', background:'rgba(184,115,51,0.09)',
                            borderLeft:`3px solid ${T.warn}`, borderRadius:4, marginBottom:14 }}>
                            <div style={{ fontSize:12, color:T.warn, fontWeight:600, marginBottom:2 }}>Store this key securely</div>
                            <div style={{ fontSize:12, color:T.inkMid, lineHeight:1.5 }}>
                                Never commit to source control. Use environment variables or a secrets manager (Vault, 1Password, AWS SSM).
                                This key is stored as a SHA-256 hash — Accelerep cannot recover it.
                            </div>
                        </div>

                        {/* Curl snippet */}
                        <div style={{ background:'rgba(42,38,34,0.04)', border:`1px solid ${T.border}`, borderRadius:4, padding:'10px 14px' }}>
                            <div style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.5, textTransform:'uppercase', marginBottom:6 }}>Test with curl</div>
                            <code style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5, color:T.inkMid, lineHeight:1.6, display:'block', whiteSpace:'pre-wrap' }}>
                                {apiSnippets('YOUR_KEY').cURL}
                            </code>
                        </div>
                    </>
                )}
            </div>
            <IntModalFooter>
                {step === 'form' && (
                    <>
                        <IntBtn label="Cancel" onClick={requestClose}/>
                        <IntBtn label="Create key" primary onClick={handleCreate} disabled={!name.trim() || held}/>
                    </>
                )}
                {step === 'creating' && <IntBtn label="Creating…" primary disabled/>}
                {step === 'reveal'   && <IntBtn label="I've stored it — close" primary onClick={onClose}/>}
            </IntModalFooter>
        </IntModal>
    );
};

// The one endpoint a key opens (netlify/functions/public-api.mjs), on the site this screen is on, and the page that describes
// it (public/api-docs.html). The snippets name no key: only its first characters are stored (state §0.437).
const apiUrl = () => `${window.location.origin}/.netlify/functions/public-api?resource=opportunities`;
export const apiSnippets = (key) => ({
    'cURL':   `curl "${apiUrl()}" \\
  -H "Authorization: Bearer ${key}"`,
    'JS':     `const res = await fetch(
  '${apiUrl()}',
  { headers: { Authorization: 'Bearer ${key}' } }
);
const { data, meta } = await res.json();`,
    'Python': `import requests
res = requests.get(
    '${apiUrl()}',
    headers={'Authorization': 'Bearer ${key}'}
)
data = res.json()['data']`,
});
const DOCS_SECTIONS = [
    { label:'Opportunities', tag:'opportunities' },
    { label:'Accounts',      tag:'accounts'      },
    { label:'Contacts',      tag:'contacts'      },
    { label:'Activities',    tag:'activities'    },
    { label:'Leads',         tag:'leads'         },
    { label:'Tasks',         tag:'tasks'         },
    { label:'Webhooks',      tag:'webhooks'      },
];

const DocsPopoverB = ({ onClose, btnRef }) => {
    const [tab,     setTab]     = React.useState(() => { try { return localStorage.getItem('accelerep.docs.lang') || 'cURL'; } catch { return 'cURL'; } });
    const [copied,  setCopied]  = React.useState(false);
    const snippets = apiSnippets('YOUR_KEY');

    const setLang = (l) => {
        setTab(l);
        try { localStorage.setItem('accelerep.docs.lang', l); } catch {}
    };

    const handleCopy = () => {
        navigator.clipboard?.writeText(snippets[tab]).catch(() => {});
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
    };

    return (
        <AnchoredMenu anchor={btnRef.current} align="right" onClose={onClose} style={{ width:440 }}>

                {/* Header */}
                <div style={{ padding:'13px 16px 10px', borderBottom:`1px solid ${T.border}` }}>
                    <div style={{ display:'flex', alignItems:'center', gap:10, marginBottom:4 }}>
                        <span style={{ fontSize:14, fontWeight:700, color:T.ink }}>API quick reference</span>
                        <span style={{ flex:1 }}/>
                        <span style={{ fontSize:10.5, color:T.inkMuted, fontFamily:'ui-monospace,Menlo,monospace' }}>Read only</span>
                    </div>
                    <div style={{ fontSize:11, color:T.inkMid, lineHeight:1.5 }}>
                        Copy a starter snippet, or jump to a section of the docs.
                    </div>
                </div>

                {/* Code block */}
                <div style={{ padding:'12px 16px 6px' }}>
                    <div style={{ display:'flex', alignItems:'center', gap:5, marginBottom:6 }}>
                        <span style={{ fontSize:9.5, fontWeight:800, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase' }}>Quick start</span>
                        <span style={{ flex:1 }}/>
                        {['cURL','JS','Python'].map(l => (
                            <span key={l} onClick={() => setLang(l)} style={{
                                padding:'3px 8px', borderRadius:10, fontSize:10.5, fontWeight:600, cursor:'pointer',
                                background: tab===l ? T.ink : 'transparent',
                                color: tab===l ? '#fbf8f3' : T.inkMid,
                                border:`1px solid ${tab===l ? T.ink : T.border}`,
                            }}>{l}</span>
                        ))}
                    </div>
                    <div style={{ background:T.ink, color:'#f3ede0', borderRadius:3, padding:'12px 14px',
                        fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5, lineHeight:1.55,
                        whiteSpace:'pre', overflowX:'auto', position:'relative' }}>
                        {snippets[tab]}
                        <span onClick={handleCopy} style={{ position:'absolute', top:8, right:8, fontSize:10,
                            padding:'3px 8px', background:'rgba(243,237,224,0.10)', color:'#f3ede0',
                            borderRadius:2, cursor:'pointer', fontWeight:600, transition:'background 100ms' }}>
                            {copied ? '✓ Copied' : 'Copy'}
                        </span>
                    </div>
                    <div style={{ marginTop:6, fontSize:11, color:T.inkMid, lineHeight:1.5 }}>Put your key where it says YOUR_KEY. A key is shown once, when it is created.</div>
                </div>

                {/* Jump-to */}
                <div style={{ padding:'8px 16px 10px', borderTop:`1px solid ${T.border}`, marginTop:8 }}>
                    <div style={{ display:'flex', alignItems:'center', marginBottom:6 }}>
                        <span style={{ fontSize:9.5, fontWeight:800, color:T.inkMuted, letterSpacing:0.7, textTransform:'uppercase' }}>Jump to</span>
                    </div>
                    <div style={{ display:'flex', flexWrap:'wrap', gap:4 }}>
                        {DOCS_SECTIONS.map(r => (
                            <a key={r.label} href={`/api-docs.html#${r.tag}`} target="_blank" rel="noopener noreferrer" style={{ textDecoration:'none' }}>
                                <span style={{ display:'inline-block', padding:'4px 9px', background:T.surface2,
                                    border:`1px solid ${T.border}`, borderRadius:12,
                                    fontSize:11, color:T.ink, fontWeight:600, cursor:'pointer' }}>
                                    {r.label}
                                </span>
                            </a>
                        ))}
                    </div>
                </div>

                {/* Footer */}
                <div style={{ padding:'10px 16px', borderTop:`1px solid ${T.border}`, background:T.surface2,
                    display:'flex', alignItems:'center', gap:10 }}>
                    <span style={{ flex:1 }}/>
                    <a href="/api-docs.html" target="_blank" rel="noopener noreferrer"
                        style={{ padding:'6px 14px', background:T.ink, color:'#fbf8f3',
                            border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600,
                            cursor:'pointer', fontFamily:T.sans, textDecoration:'none', display:'inline-block' }}>
                        Open full docs ↗
                    </a>
                </div>
        </AnchoredMenu>
    );
};

const RevokeKeyModal = ({ keyRecord, onClose, onRevoked }) => {
    const [confirming, setConfirming] = React.useState(false);
    const [error,      setError]      = React.useState('');
    // One close, never while the revoke is out — its × and backdrop were live then (state §0.232).
    const requestClose = useLocalLayer(true, { onClose, busy: confirming });

    const handleRevoke = async () => {
        setConfirming(true); setError('');
        try {
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            const res = await dbFetch(`/.netlify/functions/api-keys?id=${keyRecord.id}`, { method: 'DELETE' });
            if (!stillOrg(askedOrg)) return;
            // Revoked already (state §0.271): an earlier press landed — done, the key shown revoked.
            if (!res.ok) { const r = await writeRefusalOf(res); if (!landedBefore(res.status, r.body)) throw refusalError(r.words, r.heard); }   // the server's words, else its status (§0.243)
            if (!stillOrg(askedOrg)) return;   // its body was read since the last check (§0.175)
            if (onRevoked) onRevoked(keyRecord.id);
            onClose();
        // An answer that proves nothing may have revoked it: said so (state §0.264, the unknown-save rule, Part 5).
        } catch(e) { setError(thrownSaid(e, 'The key', 'revoked')); setConfirming(false); }
    };

    return (
        <IntModal width={460} onClose={requestClose}>
            <IntModalHeader onClose={requestClose} title="Revoke API key?" sub="This cannot be undone. Any services using this key will stop working immediately."/>
            <div style={{ padding:'18px 22px' }}>
                <div style={{ padding:'12px 14px', background:T.surface2, borderRadius:6, marginBottom:14 }}>
                    <div style={{ fontSize:13, fontWeight:700, color:T.ink, marginBottom:2 }}>{keyRecord.name}</div>
                    <div style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:11, color:T.inkMuted }}>{keyRecord.keyPrefix}••••••••</div>
                </div>
                {error && <div style={{ fontSize:12, color:T.danger, marginBottom:10 }}>{error}</div>}
            </div>
            <IntModalFooter>
                <IntBtn label="Cancel" onClick={requestClose} disabled={confirming}/>
                <button onClick={handleRevoke} disabled={confirming}
                    style={{ padding:'7px 16px', background:T.danger, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:12.5, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                    {confirming ? 'Revoking…' : 'Revoke key'}
                </button>
            </IntModalFooter>
        </IntModal>
    );
};

const ApiKeyRowMenu = ({ keyRecord, onClose, onRevoke }) => {
    const [copied, setCopied] = React.useState(false);
    return (
        <>
            <MenuRow icon="📋" label={copied ? '✓ Copied' : 'Copy prefix'} onClick={() => {
                navigator.clipboard?.writeText(keyRecord.keyPrefix || '');
                setCopied(true);
            }} onClose={onClose}/>
            <div style={{ height:1, background:T.border, margin:'2px 6px' }}/>
            <MenuRow icon="🗑" label="Revoke key" danger onClick={onRevoke} onClose={onClose}/>
        </>
    );
};

export const ApiKeysDetail = ({ onBack }) => {
    const [keys,       setKeys]       = React.useState([]);
    const [loading,    setLoading]    = React.useState(true);
    const [error,      setError]      = React.useState(null);
    const [filter,     setFilter]     = React.useState('Active');
    const [showModal,  setShowModal]  = React.useState(false);
    // A Create held in its window, and why — kept here so the window opened again stays held (state §0.266).
    const [createHeld, setCreateHeld] = React.useState('');
    const [showDocs,   setShowDocs]   = React.useState(false);
    const { activeMenu, setActiveMenu, menuAt, toggleMenu } = useRowMenu();
    const [revoking,   setRevoking]   = React.useState(null); // key record
    const docsBtnRef = React.useRef(null);

    // A list that could not be read is no "0 active keys" or "No keys yet" (state §0.247, docs/design/refusal-sweep
    // Part 9): its counts read "—" until a load lands, after the banner's Close too.
    const [loadFailed, setLoadFailed] = React.useState(false);
    const load = React.useCallback(async () => {
        try {
            const res  = await dbFetch('/.netlify/functions/api-keys');
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            setKeys(data.keys || []);
            setLoadFailed(false);
        } catch(e) { setError(failureWords(e)); setLoadFailed(true); }
        finally { setLoading(false); }
    }, []);

    React.useEffect(() => { load(); }, []);

    const fmtDate = (iso) => {
        if (!iso) return '—';
        const d = new Date(iso);
        const diffD = daysSince(iso);   // calendar days (state §0.427): a key used last night read "today" this morning
        if (diffD < 1) return 'today';
        if (diffD < 7) return diffD + 'd ago';
        if (diffD < 30) return Math.round(diffD/7) + 'w ago';
        return d.toLocaleDateString('en-US', { month:'short', day:'numeric', year:'numeric' });
    };

    const activeCount  = keys.filter(k => !k.revokedAt).length;
    const revokedCount = keys.filter(k =>  k.revokedAt).length;

    const visible = keys.filter(k => {
        if (filter === 'Active')  return !k.revokedAt;
        if (filter === 'Revoked') return  k.revokedAt;
        return true;
    });

    return (
        <div style={{ fontFamily:T.sans }}>
            {showModal && <NewApiKeyModal heldWords={createHeld} onHeld={setCreateHeld} onClose={() => setShowModal(false)} onCreated={k => { setKeys(prev => [k, ...prev]); }}/>}
            {revoking  && <RevokeKeyModal keyRecord={revoking} onClose={() => setRevoking(null)} onRevoked={id => { setKeys(prev => prev.map(k => k.id===id ? {...k, revokedAt: new Date().toISOString()} : k)); }}/>}

            <IntCrumb page="API keys" onBack={onBack}/>
            <IntTitle
                title="API keys"
                sub={loading ? 'Loading…' : loadFailed ? '— active keys · workspace REST API credentials' : `${activeCount} active key${activeCount!==1?'s':''} · workspace REST API credentials`}
                actions={[
                    <div key="docs" style={{ position:'relative' }}>
                        <button ref={docsBtnRef}
                            onClick={() => setShowDocs(o => !o)}
                            style={{ padding:'6px 12px', background:showDocs?T.surface2:T.surface,
                                border:`1px solid ${showDocs?T.goldInk:T.borderStrong}`,
                                color:showDocs?T.goldInk:T.ink, borderRadius:T.r, fontSize:12.5,
                                fontWeight:600, cursor:'pointer', fontFamily:T.sans,
                                display:'inline-flex', alignItems:'center', gap:4 }}>
                            View docs <span style={{ fontSize:10 }}>↗</span>
                        </button>
                        {showDocs && <DocsPopoverB onClose={() => setShowDocs(false)} btnRef={docsBtnRef}/>}
                    </div>,
                    <IntBtn key="new" label="+ Create key" primary onClick={() => setShowModal(true)}/>,
                ]}/>

            {/* Kept until its Close (§18b123 rule 4; §0.247 Part 8), never on a timer. */}
            {error && (
                <div role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 14px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger }}>
                    <span style={{ flex:1, minWidth:0 }}>{error}</span>
                    <button onClick={() => setError(null)}
                        style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                        Close
                    </button>
                </div>
            )}

            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, overflow:'hidden', marginBottom:18 }}>
                <div style={{ padding:'12px 16px 10px', borderBottom:`1px solid ${T.border}`, display:'flex', alignItems:'center', justifyContent:'space-between' }}>
                    <div style={{ fontSize:13.5, fontWeight:700, color:T.ink }}>
                        Keys {!loading && <span style={{ fontSize:12, fontWeight:400, color:T.inkMuted }}>({loadFailed ? '—' : keys.length})</span>}
                    </div>
                    <div style={{ display:'flex', gap:0, background:T.bg, border:`1px solid ${T.border}`, borderRadius:T.r+2, padding:2 }}>
                        {['Active','Revoked','All'].map(f => (
                            <button key={f} onClick={() => setFilter(f)}
                                style={{ padding:'4px 10px', fontSize:12, fontWeight:600, border:'none', borderRadius:T.r, cursor:'pointer', fontFamily:T.sans, background:filter===f?T.ink:'transparent', color:filter===f?'#fbf8f3':T.inkMid }}>{f}</button>
                        ))}
                    </div>
                </div>
                {/* Column headers */}
                <div style={{ display:'grid', gridTemplateColumns:'1fr 200px 160px 130px 90px 32px', gap:8, padding:'8px 16px', background:T.surface2, borderBottom:`1px solid ${T.border}` }}>
                    {['NAME','KEY PREFIX','SCOPES','CREATED','STATUS',''].map((h,i) => (
                        <div key={i} style={{ fontSize:10, fontWeight:700, color:T.inkMuted, letterSpacing:0.6, textTransform:'uppercase', fontFamily:T.sans }}>{h}</div>
                    ))}
                </div>

                {loading ? (
                    <div style={{ padding:40, textAlign:'center', color:T.inkMuted, fontSize:13 }}>Loading keys…</div>
                ) : visible.length === 0 && loadFailed ? (
                    <div style={{ padding:40, textAlign:'center', color:T.inkMuted, fontSize:13 }}>The keys could not be read. Reload the page to try again.</div>
                ) : visible.length === 0 ? (
                    <div style={{ padding:'48px 32px', textAlign:'center', fontFamily:T.sans }}>
                        <div style={{ fontSize:13.5, fontWeight:600, color:T.ink, marginBottom:6 }}>
                            {filter === 'Active' ? 'No active keys' : filter === 'Revoked' ? 'No revoked keys' : 'No keys yet'}
                        </div>
                        <div style={{ fontSize:12.5, color:T.inkMuted, marginBottom:16 }}>Create an API key to authenticate backend services.</div>
                        {filter !== 'Revoked' && (
                            <button onClick={() => setShowModal(true)}
                                style={{ padding:'7px 18px', background:T.ink, color:'#fbf8f3', border:'none', borderRadius:T.r, fontSize:13, fontWeight:600, cursor:'pointer', fontFamily:T.sans }}>
                                + Create first key
                            </button>
                        )}
                    </div>
                ) : visible.map((k, i) => {
                    const revoked   = !!k.revokedAt;
                    const isMenuOpen = activeMenu === k.id;
                    return (
                        <div key={k.id} style={{ display:'grid', gridTemplateColumns:'1fr 200px 160px 130px 90px 32px', gap:8,
                            padding:'11px 16px', borderBottom:i<visible.length-1?`1px solid ${T.border}`:'none',
                            alignItems:'center', opacity:revoked?0.55:1, position:'relative' }}>
                            {/* Name */}
                            <div>
                                <div style={{ fontSize:13, fontWeight:600, color:T.ink }}>{k.name}</div>
                                <div style={{ fontSize:11, color:T.inkMuted }}>
                                    {k.createdAt ? `Created ${fmtDate(k.createdAt)}` : ''}
                                    {k.lastUsedAt ? ` · last used ${fmtDate(k.lastUsedAt)}` : ''}
                                </div>
                            </div>
                            {/* Key prefix */}
                            <div style={{ fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5, color:T.ink }}>
                                {k.keyPrefix || '—'}<span style={{ color:T.inkMuted }}>••••••••</span>
                            </div>
                            {/* Scopes */}
                            <div style={{ display:'flex', flexWrap:'wrap', gap:3 }}>
                                {(k.scopes||['read']).slice(0,2).map(s => (
                                    <span key={s} style={{ padding:'1px 5px', borderRadius:3, background:'rgba(58,90,122,0.10)', color:T.info, fontSize:10, fontFamily:'ui-monospace,Menlo,monospace' }}>{s}</span>
                                ))}
                                {(k.scopes||[]).length > 2 && <span style={{ fontSize:10, color:T.inkMuted }}>+{k.scopes.length-2}</span>}
                            </div>
                            {/* Created date */}
                            <div style={{ fontSize:12, color:T.inkMid }}>{fmtDate(k.createdAt)}</div>
                            {/* Status */}
                            <span style={{ display:'inline-block', padding:'2px 7px', borderRadius:10, fontSize:11, fontWeight:700,
                                background: revoked ? 'rgba(156,58,46,0.10)' : 'rgba(77,107,61,0.12)',
                                color: revoked ? T.danger : T.ok }}>
                                {revoked ? 'Revoked' : 'Active'}
                            </span>
                            {/* ⋯ menu */}
                            {!revoked && (
                                <div style={{ position:'relative' }}>
                                    <button
                                        onClick={(e) => toggleMenu(e, k.id)}
                                        style={{ display:'inline-flex', alignItems:'center', justifyContent:'center', width:24, height:24,
                                            borderRadius:3, fontSize:15, fontWeight:700, border:'none', cursor:'pointer', lineHeight:1,
                                            color:isMenuOpen?T.goldInk:T.inkMuted, background:isMenuOpen?'rgba(200,185,154,0.30)':'transparent' }}>⋯</button>
                                    {isMenuOpen && (
                                        <AnchoredMenu anchor={menuAt} align="right" onClose={() => setActiveMenu(null)} style={{ width:192, padding:4 }}>
                                            <ApiKeyRowMenu
                                                keyRecord={k}
                                                onClose={() => setActiveMenu(null)}
                                                onRevoke={() => { setRevoking(k); setActiveMenu(null); }}
                                            />
                                        </AnchoredMenu>
                                    )}
                                </div>
                            )}
                            {revoked && <div/>}
                        </div>
                    );
                })}
            </div>

            <div style={{ padding:'12px 16px', background:'rgba(58,90,122,0.07)', borderLeft:`3px solid ${T.info}`, borderRadius:4, fontSize:12.5, color:T.inkMid }}>
                <b style={{ color:T.info }}>Security:</b> Keys are hashed with SHA-256 before storage. Only the prefix is shown after creation.
                To rotate a key: create a new one, update your services, then revoke the old one.
                A key can only read. Rate limit: 300 requests in 15 minutes for each key.
            </div>
        </div>
    );
};
