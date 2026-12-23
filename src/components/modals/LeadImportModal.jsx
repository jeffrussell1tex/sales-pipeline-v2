import React, { useState, useRef } from 'react';
import { useDraggable, useResizable } from '../../hooks/useDraggable';
import ResizeHandles from '../../hooks/ResizeHandles';
import { T } from '../../tokens.js';
import { useApp } from '../../AppContext';
import { useEscapeLayer } from '../../hooks/useEscapeLayer';
import { receiptFromError, describeReceipt, describeOwners } from '../../utils/importReceipt';
import { failureWords } from '../../utils/refusalWords.js';
import { parseCsv, readCsvFile, NOT_UTF8 } from '../../utils/csvCells.js';   // the one CSV parser (state §0.332); a file not UTF-8 refused (§0.337)
import { leadRowsOf, planLeadImport, pastedTextRefusal, leftOutLines } from '../../utils/leadImport.js';   // each row by its row in the file (state §0.337)
import { importOwnerWords } from '../../utils/importRows';   // whose the leads are (state §0.369)

const LEAD_FIELDS = [
    { key: 'firstName',    label: 'First Name',     required: true },
    { key: 'lastName',     label: 'Last Name',      required: true },
    { key: 'company',      label: 'Company' },
    { key: 'title',        label: 'Title / Job Title' },
    { key: 'email',        label: 'Email' },
    { key: 'phone',        label: 'Phone' },
    { key: 'source',       label: 'Source' },
    { key: 'status',       label: 'Status' },
    { key: 'score',        label: 'Lead Score (0-100)' },
    { key: 'estimatedARR', label: 'Estimated ARR' },
    { key: 'assignedTo',   label: 'Assigned To' },
    { key: 'notes',        label: 'Notes' },
];

export default function LeadImportModal({ onClose, onImport, existingLeads = [] }) {
    const [step, setStep]               = useState('upload');   // upload | mapping | preview | results
    const [csvHeaders, setCsvHeaders]   = useState([]);
    const [csvRows, setCsvRows]         = useState([]);
    const [fieldMapping, setFieldMapping] = useState({});
    const [parseError, setParseError]   = useState('');
    const [importStats, setImportStats] = useState(null);
    const [importing, setImporting]     = useState(false);
    const [pasteText, setPasteText]     = useState('');   // read on its button, never at a keystroke (state §0.337)
    // Escape closes it, as its × does — never mid-import (state §0.186) — while no layer
    // above the draggable windows is open.
    const { escapeBlocked, canSeeAll } = useApp();   // canSeeAll: an Admin's or a Manager's blank goes to the pool, a Sales Rep's is hers (state §0.369)
    // Held, too, while another window is drawn over this one (state §0.252; guide §18b80 rule 5) — read at key time.
    useEscapeLayer(true, () => { if (!importing) onClose(); }, () => escapeBlocked('draggable') || !onTop());
    const fileRef = useRef();

    // ── CSV parser ────────────────────────────────────────────────────────────
    // The one parser (state §0.332, src/utils/csvCells.js): a quoted line break stays in its cell (the file was split
    // line by line first, which broke the row), and a cell the app's export guarded reads back as it was written.
    // Each row keeps its row in the file (parseCsv's `row`), so a refusal names the row to fix.
    const parseCSV = (text) => {
        setParseError('');
        const records = parseCsv(text);
        if (records.length < 2) { setParseError('CSV must have a header row and at least one data row.'); return; }

        const headers = records[0].cells;
        const rows    = leadRowsOf(records);

        setCsvHeaders(headers);
        setCsvRows(rows);

        // Auto-map headers → lead fields
        const auto = {};
        LEAD_FIELDS.forEach(field => {
            const fLow = field.label.toLowerCase().replace(/[^a-z]/g, '');
            const kLow = field.key.toLowerCase();
            const idx  = headers.findIndex(h => {
                const hLow = h.toLowerCase().replace(/[^a-z]/g, '');
                return hLow === fLow || hLow === kLow ||
                       hLow.includes(kLow) || kLow.includes(hLow) ||
                       fLow.includes(hLow) || hLow.includes(fLow);
            });
            if (idx !== -1) auto[field.key] = idx;
        });
        setFieldMapping(auto);
        setStep('mapping');
    };

    // A file not UTF-8 is refused before anything is shown or sent (state §0.337; Jeff, 7 Dec: "Refuse in words"),
    // decided by its bytes (readCsvFile) — chosen or dropped alike. Pasted text is text already: never asked.
    const readFile = async (file) => {
        if (!file) return;
        setParseError('');
        let text;
        try { text = await readCsvFile(file); } catch { setParseError('Failed to read file.'); return; }
        if (text === null) { setParseError(NOT_UTF8); return; }
        parseCSV(text);
    };
    const handleFile = (e) => readFile(e.target.files[0]);

    const readPasted = () => {
        const refused = pastedTextRefusal(pasteText);
        if (refused) { setParseError(refused); return; }
        parseCSV(pasteText);
    };

    // ── Build preview rows ────────────────────────────────────────────────────
    // src/utils/leadImport.js (state §0.337): a refused row and a duplicate each named by its row in the file.
    const buildLeads = () => planLeadImport(csvRows, fieldMapping, existingLeads);

    const [preview, setPreview] = useState(null);

    const goToPreview = () => {
        const result = buildLeads();
        setPreview(result);
        setStep('preview');
    };

    // ── Import ────────────────────────────────────────────────────────────────
    const doImport = async () => {
        if (!preview || !preview.leads.length) return;
        setParseError('');
        setImporting(true);
        try {
            const receipt = await onImport(preview.leads);
            // The owner names the server matched to no member, or to more than one (§0.249, the review's round 3): said on
            // the Results as the other three importers say them (describeOwners; state §0.216) — never a failure, so a
            // clean run is still "Import Complete" (isClean), with the lines beneath it. They were never said here.
            setImportStats({ added: receipt ? receipt.created : preview.added, skipped: preview.errors.length, errors: preview.errors, refused: preview.refused, owners: describeOwners(receipt) });
            setStep('results');
        } catch (err) {
            // The handler's receipt (§0.249, the review's round 2): once any lead landed, the Results say how many in the
            // house words (describeReceipt) and offer no second Import — Preview's Import re-sent the leads that had
            // landed. Nothing landed: Preview says why and Import may try again. No receipt: a failure in plain words.
            const receipt = receiptFromError(err);
            // Rows that may have saved (state §0.261) are said on the Results too — no second Import over them.
            if (receipt && (receipt.created > 0 || receipt.maybe > 0)) {
                setImportStats({ added: receipt.created, failed: receipt.failed, said: describeReceipt(receipt, 'lead'), skipped: preview.errors.length, errors: preview.errors, refused: preview.refused, owners: describeOwners(receipt) });
                setStep('results');
            } else {
                setParseError(`Import failed — ${receipt ? describeReceipt(receipt, 'lead') : failureWords(err)}`);
            }
        } finally {
            setImporting(false);
        }
    };

    // ── Shared styles ─────────────────────────────────────────────────────────
    const overlay  = { position:'fixed', inset:0, background:'rgba(15,23,42,0.5)', display:'flex', alignItems:'center', justifyContent:'center', zIndex:1000, padding:'1rem' };
    const { dragHandleProps, dragOffsetStyle, overlayStyle, clickCatcherStyle, clickCatcherProps, containerRef, onTop } = useDraggable();
    const { size, getResizeHandleProps } = useResizable(680, 540, 480, 360);
    // The shell CsvImportModal wears (state §0.136): the warm surface, radius 12, a border, the dark drag-handle header.
    const modal    = { background:T.surface, borderRadius:'12px', border:`1px solid ${T.border}`, width:'96vw', maxWidth:'680px', maxHeight:'90vh', display:'flex', flexDirection:'column', boxShadow:'0 12px 40px rgba(0,0,0,0.18)', overflow:'hidden' };
    const hdr      = { padding:'16px 20px', background:'#1c1917', color:T.surface, display:'flex', alignItems:'center', justifyContent:'space-between', flexShrink:0, cursor:'grab', userSelect:'none' };
    const body     = { padding:'1.25rem', overflowY:'auto', flex:1, minHeight:0 };
    const ftr      = { padding:'0.875rem 1.25rem', borderTop:`1px solid ${T.border}`, display:'flex', justifyContent:'flex-end', gap:'0.625rem', flexShrink:0 };
    const btn      = (bg,color=T.surface) => ({ padding:'0.4rem 1rem', border:'none', borderRadius:'7px', background:bg, color, fontSize:'0.8125rem', fontWeight:'700', cursor:'pointer', fontFamily:'inherit' });
    const off      = { opacity:0.5, cursor:'default' };   // a button that is off is drawn so (state §0.412)
    const unmapped = !LEAD_FIELDS.filter(f=>f.required).every(f => fieldMapping[f.key] !== undefined);
    const lblStyle = { fontSize:'0.6875rem', fontWeight:'700', color:T.inkMid, marginBottom:'0.3rem', display:'block' };
    const selStyle = { width:'100%', padding:'0.35rem 0.5rem', border:`1px solid ${T.border}`, borderRadius:'6px', fontSize:'0.8125rem', fontFamily:'inherit', background:T.surface, color:T.ink };

    const stepLabel = (s, label, n) => (
        <div style={{ display:'flex', alignItems:'center', gap:'0.375rem' }}>
            <div style={{ width:'20px', height:'20px', borderRadius:'50%', background: step===s?T.ink:T.border, color:step===s?T.surface:T.inkMuted, display:'flex', alignItems:'center', justifyContent:'center', fontSize:'0.625rem', fontWeight:'800', flexShrink:0 }}>{n}</div>
            <span style={{ fontSize:'0.75rem', fontWeight:step===s?'700':'500', color:step===s?T.ink:T.inkMuted }}>{label}</span>
        </div>
    );

    return (
        <>
        <div style={{ ...overlayStyle }} />
        <div {...clickCatcherProps} />
        <div ref={containerRef} style={{ ...dragOffsetStyle, ...modal, width: size.w, height: size.h, maxWidth: 'none', maxHeight: 'none' }} onClick={e => e.stopPropagation()}>
                {/* Header */}
                <div {...dragHandleProps} style={{ ...dragHandleProps.style, ...hdr }}>
                    <div>
                        <h3 style={{ fontSize:'15px', fontWeight:'600', color:T.surface, margin:0 }}>Import Leads from CSV</h3>
                        <p style={{ fontSize:'0.75rem', color:T.surfaceInkFg, margin:'0.125rem 0 0' }}>Upload a CSV file to bulk-import leads</p>
                    </div>
                    <button onClick={() => { if (!importing) onClose(); }} disabled={importing} style={{ background:'none', border:'none', fontSize:'1.25rem', cursor:'pointer', color:T.surfaceInkFg, lineHeight:1 }}>×</button>
                </div>

                {/* Step indicators */}
                <div style={{ padding:'0.625rem 1.25rem', borderBottom:`1px solid ${T.surface2}`, display:'flex', gap:'1.25rem', background:T.surface2 }}>
                    {stepLabel('upload','Upload','1')}
                    <div style={{ color:T.borderStrong, fontSize:'0.75rem', alignSelf:'center' }}>›</div>
                    {stepLabel('mapping','Map Columns','2')}
                    <div style={{ color:T.borderStrong, fontSize:'0.75rem', alignSelf:'center' }}>›</div>
                    {stepLabel('preview','Preview','3')}
                    <div style={{ color:T.borderStrong, fontSize:'0.75rem', alignSelf:'center' }}>›</div>
                    {stepLabel('results','Done','4')}
                </div>

                {/* ── STEP 1: Upload ── */}
                {step === 'upload' && (
                    <>
                    <div style={body}>
                        {parseError && <div style={{ background:`${T.danger}14`, border:`1px solid ${T.danger}33`, borderRadius:'8px', padding:'0.75rem', color:T.danger, fontSize:'0.8125rem', marginBottom:'1rem' }}>{parseError}</div>}

                        {/* Drop zone */}
                        <div onClick={() => fileRef.current.click()}
                             style={{ border:`2px dashed ${T.borderStrong}`, borderRadius:'10px', padding:'2rem', textAlign:'center', cursor:'pointer', background:T.surface2, marginBottom:'1.25rem' }}
                             onDragOver={e=>{e.preventDefault();e.currentTarget.style.borderColor=T.info;}}
                             onDragLeave={e=>{e.currentTarget.style.borderColor=T.borderStrong;}}
                             onDrop={e=>{e.preventDefault();e.currentTarget.style.borderColor=T.borderStrong;readFile(e.dataTransfer.files[0]);}}>
                            <div style={{ fontSize:'2rem', marginBottom:'0.5rem' }}>📄</div>
                            <div style={{ fontWeight:'700', color:T.ink, fontSize:'0.875rem' }}>Click to upload or drag &amp; drop</div>
                            <div style={{ color:T.inkMuted, fontSize:'0.75rem', marginTop:'0.25rem' }}>CSV files only</div>
                            <input ref={fileRef} type="file" accept=".csv,text/csv" style={{ display:'none' }} onChange={handleFile} />
                        </div>

                        {/* Paste area */}
                        <div style={{ marginBottom:'1rem' }}>
                            <label style={lblStyle}>Or paste CSV content directly:</label>
                            <div style={{ border:`1px solid ${T.border}`, borderRadius:'8px', overflow:'hidden' }}>
                            <textarea value={pasteText} onChange={e => setPasteText(e.target.value)} placeholder={"First Name,Last Name,Company,Email,Source\nJohn,Smith,Acme Corp,john@acme.com,LinkedIn"} style={{ display:'block', width:'100%', height:'120px', padding:'0.625rem', border:'none', borderRadius:0, outlineOffset:'-2px', fontSize:'0.75rem', fontFamily:'monospace', resize:'vertical', boxSizing:'border-box' }} />
                            </div>
                            <div style={{ display:'flex', justifyContent:'flex-end', marginTop:'0.5rem' }}>
                                <button onClick={readPasted} disabled={!pasteText.trim()} style={{ ...btn(T.ink), opacity: pasteText.trim() ? 1 : 0.5, cursor: pasteText.trim() ? 'pointer' : 'not-allowed' }}>Read pasted text</button>
                            </div>
                        </div>

                        {/* Expected columns */}
                        <div style={{ background:T.surface2, borderRadius:'8px', padding:'0.875rem', border:`1px solid ${T.border}` }}>
                            <div style={{ fontSize:'0.6875rem', fontWeight:'700', color:T.inkMid, marginBottom:'0.5rem', textTransform:'uppercase', letterSpacing:'0.05em' }}>Expected CSV columns</div>
                            <div style={{ display:'flex', flexWrap:'wrap', gap:'0.375rem' }}>
                                {LEAD_FIELDS.map(f => (
                                    <span key={f.key} style={{ padding:'0.15rem 0.5rem', background: f.required?`${T.info}14`:T.surface, border:'1px solid '+(f.required?`${T.info}40`:T.border), borderRadius:'4px', fontSize:'0.6875rem', color: f.required?T.info:T.inkMid, fontWeight: f.required?'700':'500' }}>
                                        {f.label}{f.required?' *':''}
                                    </span>
                                ))}
                            </div>
                            <div style={{ fontSize:'0.6875rem', color:T.inkMuted, marginTop:'0.5rem' }}>* Required. A row whose email is already a lead, or repeats an earlier row's, is skipped and named on the Preview. Imported leads run no automations and no webhooks.</div>
                        </div>
                    </div>
                    <div style={ftr}>
                        <button onClick={onClose} style={btn(T.surface2,T.inkMid)}>Cancel</button>
                    </div>
                    </>
                )}

                {/* ── STEP 2: Mapping ── */}
                {step === 'mapping' && (
                    <>
                    <div style={body}>
                        <div style={{ background:`${T.info}14`, border:`1px solid ${T.info}14`, borderRadius:'8px', padding:'0.625rem 0.875rem', fontSize:'0.8125rem', color:T.info, marginBottom:'1rem' }}>
                            Found <strong>{csvRows.length} rows</strong> and <strong>{csvHeaders.length} columns</strong>. Map your CSV columns to lead fields below.
                        </div>
                        <div style={{ display:'grid', gridTemplateColumns:'1fr 1fr', gap:'0.625rem' }}>
                            {LEAD_FIELDS.map(field => (
                                <div key={field.key}>
                                    <label style={lblStyle}>
                                        {field.label}{field.required && <span style={{ color:T.danger }}> *</span>}
                                    </label>
                                    <select value={fieldMapping[field.key] !== undefined ? fieldMapping[field.key] : ''} onChange={e => setFieldMapping(prev => ({ ...prev, [field.key]: e.target.value === '' ? undefined : parseInt(e.target.value) }))} style={selStyle}>
                                        <option value="">— skip —</option>
                                        {csvHeaders.map((h,i) => <option key={i} value={i}>{h}</option>)}
                                    </select>
                                </div>
                            ))}
                        </div>
                    </div>
                    <div style={ftr}>
                        <button onClick={() => setStep('upload')} style={btn(T.surface2,T.inkMid)}>← Back</button>
                        <button onClick={goToPreview} style={{ ...btn(T.ink), ...(unmapped ? off : null) }} disabled={unmapped}>
                            Preview Import →
                        </button>
                    </div>
                    </>
                )}

                {/* ── STEP 3: Preview ── */}
                {step === 'preview' && preview && (
                    <>
                    <div style={body}>
                        {/* The import request fires from THIS step, but parseError
                            was only ever rendered inside the upload step — so a
                            failed import set an error nobody could see and the
                            modal simply sat there having done nothing. */}
                        {parseError && <div style={{ background:`${T.danger}14`, border:`1px solid ${T.danger}33`, borderRadius:'8px', padding:'0.75rem', color:T.danger, fontSize:'0.8125rem', marginBottom:'1rem' }}>{parseError}</div>}
                        {/* Whose the leads are (state §0.369; PLAN step 31, C-3). */}
                        {preview.leads.length > 0 && <div style={{ fontSize:'0.8125rem', color:T.inkMid, background:T.surface2, borderRadius:'8px', padding:'0.625rem 0.875rem', marginBottom:'1rem' }}>{importOwnerWords('leads', canSeeAll)}</div>}
                        <div style={{ display:'flex', gap:'0.75rem', marginBottom:'1rem', flexWrap:'wrap' }}>
                            <div style={{ background:`${T.ok}18`, border:`1px solid ${T.ok}40`, borderRadius:'8px', padding:'0.5rem 0.875rem', textAlign:'center' }}>
                                <div style={{ fontSize:'1.25rem', fontWeight:'800', color:T.ok }}>{preview.added}</div>
                                <div style={{ fontSize:'0.6875rem', color:T.ok, fontWeight:'600' }}>Will Import</div>
                            </div>
                            {/* Two counts, each what it says (state §0.337): "Skipped (dupes)" counted rows missing a name too. */}
                            <div style={{ background:`${T.warn}18`, border:`1px solid ${T.warn}40`, borderRadius:'8px', padding:'0.5rem 0.875rem', textAlign:'center' }}>
                                <div style={{ fontSize:'1.25rem', fontWeight:'800', color:T.warn }}>{preview.duplicates.length}</div>
                                <div style={{ fontSize:'0.6875rem', color:T.warn, fontWeight:'600' }}>Duplicates</div>
                            </div>
                            <div style={{ background:`${T.warn}18`, border:`1px solid ${T.warn}40`, borderRadius:'8px', padding:'0.5rem 0.875rem', textAlign:'center' }}>
                                <div style={{ fontSize:'1.25rem', fontWeight:'800', color:T.warn }}>{preview.missingName.length}</div>
                                <div style={{ fontSize:'0.6875rem', color:T.warn, fontWeight:'600' }}>Missing name</div>
                            </div>
                            {preview.refused.length > 0 && (
                                <div style={{ background:`${T.warn}18`, border:`1px solid ${T.warn}40`, borderRadius:'8px', padding:'0.5rem 0.875rem', textAlign:'center' }}>
                                    <div style={{ fontSize:'1.25rem', fontWeight:'800', color:T.warn }}>{preview.refused.length}</div>
                                    <div style={{ fontSize:'0.6875rem', color:T.warn, fontWeight:'600' }}>Refused</div>
                                </div>
                            )}
                        </div>

                        {preview.errors.length > 0 && (
                            <div style={{ background:`${T.danger}14`, border:`1px solid ${T.danger}33`, borderRadius:'8px', padding:'0.625rem 0.875rem', marginBottom:'1rem' }}>
                                <div style={{ fontSize:'0.75rem', fontWeight:'700', color:T.danger, marginBottom:'0.25rem' }}>Rows with issues (will be skipped):</div>
                                {leftOutLines(preview, 5).lines.map((e,i) => <div key={i} style={{ fontSize:'0.75rem', color:T.danger, overflowWrap:'anywhere' }}>• {e}</div>)}
                                {leftOutLines(preview, 5).more > 0 && <div style={{ fontSize:'0.75rem', color:T.danger }}>...and {leftOutLines(preview, 5).more} more</div>}
                            </div>
                        )}

                        {preview.leads.length > 0 ? (
                            <div style={{ border:`1px solid ${T.border}`, borderRadius:'8px', overflow:'hidden' }}>
                            <div style={{ overflowX:'auto' }}>
                                <table style={{ width:'100%', borderCollapse:'collapse', fontSize:'0.75rem' }}>
                                    <thead><tr>
                                        {['Name','Company','Email','Source','Status','Score','Est. ARR'].map(h => (
                                            <th key={h} style={{ padding:'0.4rem 0.625rem', background:T.surface2, borderBottom:`1px solid ${T.border}`, textAlign:'left', fontSize:'0.6rem', fontWeight:'700', color:T.inkMuted, textTransform:'uppercase', letterSpacing:'0.06em', whiteSpace:'nowrap' }}>{h}</th>
                                        ))}
                                    </tr></thead>
                                    <tbody>
                                        {preview.leads.slice(0,10).map((l,i) => (
                                            <tr key={i} style={{ background:i%2===0?T.surface:T.surface2 }}>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}`, fontWeight:'600' }}>{l.firstName} {l.lastName}</td>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}`, color:T.inkMid }}>{l.company||'—'}</td>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}`, color:T.inkMid }}>{l.email||'—'}</td>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}`, color:T.inkMid }}>{l.source}</td>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}` }}>
                                                    <span style={{ padding:'0.1rem 0.4rem', borderRadius:'999px', fontSize:'0.5625rem', fontWeight:'700', background:`${T.info}14`, color:T.info }}>{l.status}</span>
                                                </td>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}`, fontWeight:'700', color: l.score>=70?T.danger:l.score>=40?T.warn:T.info }}>{l.score}</td>
                                                <td style={{ padding:'0.375rem 0.625rem', borderBottom:`1px solid ${T.surface2}`, color:T.info, fontWeight:'700' }}>{l.estimatedARR>0?'$'+l.estimatedARR.toLocaleString():'—'}</td>
                                            </tr>
                                        ))}
                                        {preview.leads.length > 10 && (
                                            <tr><td colSpan={7} style={{ padding:'0.375rem 0.625rem', color:T.inkMuted, fontSize:'0.75rem', textAlign:'center' }}>...and {preview.leads.length-10} more</td></tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                            </div>
                        ) : (
                            <div style={{ textAlign:'center', padding:'2rem', color:T.inkMuted }}>No valid leads to import.</div>
                        )}
                    </div>
                    <div style={ftr}>
                        <button onClick={() => setStep('mapping')} style={btn(T.surface2,T.inkMid)}>← Back</button>
                        <button onClick={doImport} disabled={importing || preview.leads.length===0} style={{ ...btn(T.ok), ...(preview.leads.length===0 ? off : null) }}>
                            {importing ? 'Importing…' : `✓ Import ${preview.leads.length} Lead${preview.leads.length!==1?'s':''}`}
                        </button>
                    </div>
                    </>
                )}

                {/* ── STEP 4: Results ── */}
                {step === 'results' && importStats && (
                    <>
                    <div style={{ ...body, textAlign:'center', padding:'2rem' }}>
                        {/* Some leads landed and a later request failed (§0.249, the review's round 2): how many were
                            saved, in the house words — this step has no Import, so none is sent twice. */}
                        <div style={{ fontSize:'3rem', marginBottom:'0.75rem' }}>{importStats.said ? '⚠️' : '✅'}</div>
                        <h3 style={{ fontSize:'1.125rem', fontWeight:'800', color: importStats.said ? T.warn : T.ink, marginBottom:'0.5rem' }}>{importStats.said ? 'Partially Imported' : 'Import Complete'}</h3>
                        {importStats.said && <p style={{ color:T.inkMid, fontSize:'0.8125rem', margin:'0 auto', maxWidth:480, overflowWrap:'anywhere' }}>{importStats.said}</p>}
                        <div style={{ display:'flex', gap:'1rem', justifyContent:'center', margin:'1.25rem 0' }}>
                            <div style={{ background:`${T.ok}18`, border:`1px solid ${T.ok}40`, borderRadius:'10px', padding:'0.875rem 1.25rem', textAlign:'center' }}>
                                <div style={{ fontSize:'1.5rem', fontWeight:'800', color:T.ok }}>{importStats.added}</div>
                                <div style={{ fontSize:'0.75rem', color:T.ok, fontWeight:'600' }}>Leads Imported</div>
                            </div>
                            {importStats.failed > 0 && (
                                <div style={{ background:`${T.danger}14`, border:`1px solid ${T.danger}33`, borderRadius:'10px', padding:'0.875rem 1.25rem', textAlign:'center' }}>
                                    <div style={{ fontSize:'1.5rem', fontWeight:'800', color:T.danger }}>{importStats.failed}</div>
                                    <div style={{ fontSize:'0.75rem', color:T.danger, fontWeight:'600' }}>Did Not Save</div>
                                </div>
                            )}
                            {importStats.skipped > 0 && (
                                <div style={{ background:`${T.warn}18`, border:`1px solid ${T.warn}40`, borderRadius:'10px', padding:'0.875rem 1.25rem', textAlign:'center' }}>
                                    <div style={{ fontSize:'1.5rem', fontWeight:'800', color:T.warn }}>{importStats.skipped}</div>
                                    <div style={{ fontSize:'0.75rem', color:T.warn, fontWeight:'600' }}>Skipped</div>
                                </div>
                            )}
                        </div>
                        {/* The owner names the server matched to no member, or to more than one (§0.249, round 3; state
                            §0.216): those leads were saved with no owner — said as the other importers say them. */}
                        {(importStats.owners || []).map(line => (
                            <p key={line} style={{ color:T.warn, fontSize:'0.8125rem', margin:'0 auto 0.75rem', maxWidth:480, overflowWrap:'anywhere' }}>{line}</p>
                        ))}
                        {importStats.errors.length > 0 && (
                            <div style={{ background:`${T.warn}18`, borderRadius:'8px', padding:'0.75rem', textAlign:'left', fontSize:'0.75rem', color:T.warn }}>
                                <strong>Skipped rows:</strong> {leftOutLines(importStats, 3).lines.join('; ')}{leftOutLines(importStats, 3).more > 0 ? ` (+${leftOutLines(importStats, 3).more} more)` : ''}
                            </div>
                        )}
                    </div>
                    <div style={ftr}>
                        <button onClick={onClose} style={btn(T.ink)}>Done</button>
                    </div>
                    </>
                )}
            </div>
            <ResizeHandles getResizeHandleProps={getResizeHandleProps} />
                </>
    );
}
