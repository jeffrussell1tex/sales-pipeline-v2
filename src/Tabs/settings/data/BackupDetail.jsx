// settings/data/BackupDetail.jsx — Settings → Data → Backup & restore.
//
// Since §0.340 (batch 4d, "real backups"; Jeff, 7 Dec) the page says only what is true: every workspace is backed up on
// its schedule (none saved: Daily, 03:00 UTC, kept 30 days); a snapshot is a stored file of the tables a restore
// takes, with no credential in it; Download asks the server for a short signed link (the server writes the audit row —
// "Log every export") and follows it; Restore restores a stored snapshot on the server by the Import-from-file rules —
// it adds back what is missing and never changes or removes a record ("Add back missing"); the restore window's notify
// box is gone ("Remove it"). Every time is the member's own (backupWhen). The answer shapes are backup.mjs's (the API
// contract): GET { snapshots, schedule, scheduleNotes }, GET ?id&link=1&zone { url, expiresIn, fileName }, POST the
// stored row, PUT { ok, schedule }, PATCH (a file) and PATCH ?id= (a stored snapshot) the restore's answer.
import React, { useState, useEffect, useRef } from 'react';
import { useLocalLayer } from '../../../hooks/useLocalLayer';
import { dbFetch, requestOrg, stillOrg } from '../../../utils/storage';
import { useApp } from '../../../AppContext';
import { readCsvFile } from '../../../utils/csvCells.js';   // a file's bytes read as UTF-8, or null (state §0.337)
import { readRefusal, failureWords, writeRefusalOf, refusalError, saidError, thrownSaid, unknownOf } from '../../../utils/refusalWords.js';
import { FREQUENCIES, WEEKDAYS, RETENTIONS, RETENTION_CEILING_DAYS, DEFAULT_SCHEDULE, SCHEDULE_FIELDS, scheduleRefusal, readSchedule, retentionReadable, backupWhen } from '../../../utils/backupSchedule.js';
import { answersJoined, fileCountsOf, fileTakenAt, HOLDS_WORDS, NOT_HELD_WORDS, NO_CREDENTIAL_WORDS } from '../../../utils/backupRestore.js';
import TimeDropdown from '../../../components/ui/TimeDropdown';
import { T } from '../shared/tokens.js';
import { useRecordGuard } from '../shared/useRecordGuard.js';
import { Held } from '../shared/Held.jsx';
import { LIcon } from '../shared/ui.jsx';
import { DataStatCard, DataCard, DPill, DataCrumb, DataTitle, DataBtn, DataModal, DataModalHead, DataModalFoot, FieldRefusal, HELD_VALUE, heldShown } from './shared.jsx';
import { downloadByLink } from '../../../utils/signedDownload.js';

const BACKUP_FN = '/.netlify/functions/backup';

// The member's own zone, as the browser reads it (every time on this page is shown in it; the download's file name is
// built by the server in it — revision 15); UTC when the browser cannot say.
export const browserZone = () => {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; }
};

// ── A snapshot's row ─────────────────────────────────────────────────────────────────────────────────────────────────
// A row with a file to download or restore: stored, ready, and a snapshot — never an import row (it records a restore;
// it has no file) and never a row made before §0.340 (stored false: "No file").
export const hasFile = (s) => !!s && s.stored === true && s.status === 'ready' && s.type !== 'import';
const sizeOf = (rows) => rows.reduce((sum, s) => sum + (s.sizeBytes || 0), 0);
// The rows the server counted and its list left out (backup.mjs totals; state §0.432): the page counts the listed ones itself, so one it adds is counted once.
const unlistedOf = ({ snapshots, totals }) => {
    const held = (snapshots || []).filter(hasFile);
    return totals ? { rows: totals.rows - (snapshots || []).length, stored: totals.stored - held.length, storedBytes: totals.storedBytes - sizeOf(held) } : null;
};
export const TYPE_WORDS = { manual: 'Manual', scheduled: 'Scheduled', import: 'Import' };
export const typeOf = (s) => (s && TYPE_WORDS[s.type]) || String(s?.type || '—');
// A 'running' row the server reads as failed after 15 minutes (backup.mjs staleSql): the page's own copy ages too, so a
// row still running past that reads as not finished, never "Running…" for ever.
export const RUNNING_STALE_MS = 15 * 60e3;
// An import row's source (the review's #10): a file, the snapshot of its time — or, when that snapshot is not in the list
// (deleted by retention, or past the list's newest rows), says so, never "the snapshot of —".
export const importSourceWords = (s, snapshots, whenOf) => {
    if (!s || s.type !== 'import') return null;
    if (s.source === 'file') return 'from a file';
    if (!s.source) return null;
    const from = (Array.isArray(snapshots) ? snapshots : []).find((x) => x.id === s.source);
    return from ? `from the snapshot of ${whenOf(from)}` : 'from a snapshot no longer in this list';
};
export const statusOf = (s, nowMs) => {
    if (s.status === 'ready') return { tone: 'ok', words: 'Ready' };
    if (s.status === 'partial') return { tone: 'warn', words: 'Partial' };
    if (s.status === 'failed') return { tone: 'danger', words: 'Failed' };
    if (s.status === 'running') {
        const at = new Date(s.createdAt).getTime();
        return Number.isFinite(at) && nowMs - at > RUNNING_STALE_MS ? { tone: 'danger', words: 'Not finished' } : { tone: 'info', words: 'Running…' };
    }
    return { tone: 'neutral', words: String(s.status || '—') };
};

// ── The restore's answer: one reader for the Import window and the Restore window (state §0.205; §0.340) ──────────────
// What running a restore again is called, by what was restored. Either is safe to run again: the restore leaves a
// record already here as it is (state §0.205).
const AGAIN = { file: 'Run the file again', snapshot: 'Restore the snapshot again' };
const FAILED = { file: 'Import failed', snapshot: 'Restore failed' };
// No answer, or one that is not the restore's own (state §0.205): the restore writes table by table, so a lost answer
// may come after records were written — never read as "nothing restored".
export const noAnswerWords = (source) => `No answer from the server — the restore may have written records. ${AGAIN[source]}: a record already here is left as it is, never written twice.`;
// What the server said in words when its answer is not the restore's own — no count, no list of errors (state §0.205):
// its error, with the ref of its log line when it sent one (serverErrorBody's requestId, as the house says it). An
// answer with no words, or one that is no object, says nothing.
const saidBy = (d) => (d && typeof d === 'object' && !('imported' in d) && !('errors' in d) && typeof d.error === 'string' && d.error
    ? `${d.error}${d.requestId ? ` (ref ${d.requestId})` : ''}` : '');
// A function crash — serverErrorBody's 500, with its requestId — may come after the restore wrote records: its words and
// ref, then what no answer says (state §0.205).
const crashedWords = (said, source) => `${said} — the restore may have written records. ${AGAIN[source]}: a record already here is left as it is, never written twice.`;

/**
 * The one reader of a restore's answer (state §0.205; since §0.340 the stored snapshot's restore reads it too):
 * { result } the restore's own answer, shown; { error } words the window keeps until it closes; mayHaveWritten when
 * records may have been written that no count shows — no answer, a crash's, or the restore's own rows not reached,
 * refused or not — and closing the window then reloads the page. A refusal before the restore ran (Admin only, a file
 * that is no backup, a snapshot with no file, verifyAuth's 503 or 500) is said in the server's words and wrote nothing.
 * @param {Response|null} res   null when no answer came
 * @param {*} data              its body, null when it was no JSON
 * @param {'file'|'snapshot'} source
 */
export const restoreAnswerOf = (res, data, source) => {
    const said = saidBy(data);
    if (typeof data?.imported !== 'number' && !said) return { mayHaveWritten: true, error: noAnswerWords(source) };
    if (said && res.status >= 500 && data.requestId) return { mayHaveWritten: true, error: crashedWords(said, source) };
    if (said) return { mayHaveWritten: false, error: said };
    // The restore's own answer counts its rows not reached (backup.mjs's unreached — state §0.205, the re-check): with
    // any, records may have been written that no count shows, refused (a 500) or not.
    const mayHaveWritten = data.unreached > 0;
    // A refused restore shows its errors, one per line as an accepted one does (state §0.205 — Jeff, 16 Oct: "Fold it in");
    // one that stopped before its end is shown as that, whatever it restored, with the button that goes on (state §0.436).
    if (!res.ok && data.unfinished !== true) return { mayHaveWritten, error: Array.isArray(data.errors) && data.errors.length ? `${FAILED[source]} — ${data.errors.join('\n')}` : FAILED[source] };
    return { mayHaveWritten, result: data };
};

// A file goes to the server in one request, and the host takes none over 6 MB (state §0.432): a larger one can never be
// restored from here, so it is refused where it is picked, nothing sent. What the host adds on the way may stop one a
// little under that, so a file from 4.5 MB whose answer proved nothing is told it may be the size.
export const RESTORE_FILE_MAX = 6 * 1024 * 1024;
const RESTORE_FILE_NEAR = 4.5 * 1024 * 1024;
export const restoreBytes = (file) => new TextEncoder().encode(JSON.stringify(file)).length;
export const fileTooLargeWords = (bytes) => `This file is ${(Math.ceil(bytes / 1024 / 1024 * 10) / 10).toFixed(1)} MB. A file over 6 MB is too large to restore here, so nothing was sent. If its snapshot is still in the Snapshots table, restore it from there.`;

/**
 * Sends one restore — a file's (PATCH with the file) or a stored snapshot's (PATCH ?id=, no body: the server reads its
 * own file) — and reads its answer by restoreAnswerOf. null after an org switch: its answer changes nothing (state §0.175).
 * @param {'file'|'snapshot'} source
 * @param {{ file?: object, id?: string }} what
 */
export const sendRestore = async (source, { file, id } = {}) => {
    const askedOrg = requestOrg();
    let res = null, data = null;
    try {
        res = source === 'snapshot'
            ? await dbFetch(`${BACKUP_FN}?id=${encodeURIComponent(id)}`, { method: 'PATCH' })
            : await dbFetch(BACKUP_FN, { method: 'PATCH', body: JSON.stringify(file) });
        data = await res.json().catch(() => null);   // an answer that is no JSON is no answer (state §0.205)
    } catch { /* no answer at all — said by restoreAnswerOf */ }
    if (!stillOrg(askedOrg)) return null;
    const answer = restoreAnswerOf(res, data, source);
    return answer.error === noAnswerWords(source) && file && restoreBytes(file) >= RESTORE_FILE_NEAR
        ? { ...answer, error: `${answer.error} The file may also be too large to send.` } : answer;
};

// While a restore runs its window stays (state §0.205; §0.232's one close, guide §18b127): the backdrop, the ×, Cancel and
// Escape do nothing until it answers. Once records are restored — or may have been, with no answer to say so — closing
// reloads the page: the open app still shows what it loaded, and a settings save from it could replace what was
// restored. With nothing restored, Close just closes.
export const restoreClose = (loading, result, mayHaveWritten, onClose) => (loading ? () => {} : result?.imported > 0 || mayHaveWritten ? () => window.location.reload() : onClose);

// One restore's run, for either window: sends it, and keeps its answer as restoreAnswerOf reads it. mayHaveWritten is
// kept once set — a later run cannot unwrite records an earlier one may have written. A restore records itself whatever it
// restored, so the page reads its list again on every answer (`onRan`, state §0.432).
const useRestoreRun = (onRan) => {
    const [loading, setLoading] = useState(false);
    const [result, setResult] = useState(null);
    const [error, setError] = useState('');
    const [mayHaveWritten, setMayHaveWritten] = useState(false);
    const run = async (source, what) => {
        const askedOrg = requestOrg();
        setLoading(true);
        setError('');
        const answer = await sendRestore(source, what);
        setLoading(false);
        if (!answer || !stillOrg(askedOrg)) return;
        onRan?.();
        if (answer.mayHaveWritten) setMayHaveWritten(true);
        // A run that wrote nothing after one that did says so of itself (state §0.436).
        if (answer.error) { setError(result ? answer.error.replace(/^Nothing was restored/, 'Nothing more was restored') : answer.error); return; }
        setResult((was) => answersJoined(was, answer.result));
    };
    const clear = () => { setResult(null); setError(''); };
    return { loading, result, error, mayHaveWritten, run, clear };
};

// What a restore does, said before it runs — the file's and the snapshot's alike (state §0.205; §0.340, Jeff 7 Dec: "Add
// back missing", members back deactivated, Slack back disconnected, "Skip and count"). Slack only where the settings row
// lands — a workspace that has one keeps it (the review's #9/#24); the erased by email address, while Completed (#8/#20) —
// since §0.341 by erasedPlan's rule, and another workspace's file refused (C5, C7).
// A snapshot taken before an erasure was completed still holds that person (§0.341 C7; Jeff, 8 Dec: "Say it in words").
export const SNAPSHOT_ERASURE_WORDS = 'A snapshot taken before a GDPR erasure was marked Completed still holds that person — its Download is the file as it was taken; a restore of it leaves them out. One taken while it was Completed stays without them, even if the request is reopened.';

export const RestoreRules = ({ source }) => (
    <div style={{ padding:'10px 12px', background:'rgba(58,90,122,0.08)', borderLeft:`3px solid ${T.info}`, borderRadius:3, marginBottom:14, fontSize:12, color:T.inkMid, lineHeight:1.5 }}>
        <b style={{ color:T.info }}>Adds back what is missing — never changes or removes a record.</b>{' '}
        {source === 'snapshot'
            ? 'Records this workspace has lost since the snapshot was taken come back; anything made or edited since stays as it is. '
            : 'Records in the file that this workspace does not have are added. '}
        A record already here — the same id, or a detail only one record may have, such as a number, an email or a login — is left as it is. Records not in the {source === 'snapshot' ? 'snapshot' : 'file'} are left untouched.
        <ul style={{ margin:'6px 0 0', paddingLeft:18 }}>
            <li>A member it brings back comes back deactivated, with no sign-in — turn them on in Settings → Users if they should have access.</li>
            <li>Settings come back only where this workspace has none — Slack then comes back disconnected; connect it again in Settings → Connected apps. Where this workspace has its settings, Slack stays as it is.</li>
            <li>A person a GDPR Erasure request marked Completed in Settings → Data names by email address — a contact, lead, Dispatch customer, technician or member — is left out, with the logged emails, activities and tasks that are theirs alone, a Dispatch customer's locations, jobs and plan visits, and a technician's time off; a link or address naming them on a record that stays is cleared. Each is counted. An address an active member here holds is never left out.</li>
            <li>A file from another workspace is refused — a restore takes only this workspace's own backups.</li>
        </ul>
    </div>
);

// What a restore's answer leaves to do (state §0.436): the button that runs it again, or none.
export const againLabel = (result) => (result?.unfinished ? 'Restore the rest' : result?.unreached > 0 ? 'Restore again' : null);

// A refusal or a lost answer, one error per line (state §0.205), kept while the window is open; and, where records may
// have been written, that closing the window reloads the page.
const RestoreError = ({ error, mayHaveWritten }) => (
    <>
        {error && (
            <div role="alert" style={{ fontSize:12.5, color:T.danger, fontWeight:600, marginBottom:8, whiteSpace:'pre-line' }}>
                ✕ {error}
            </div>
        )}
        {mayHaveWritten && (
            <div style={{ fontSize:12, color:T.inkMuted, marginBottom:8 }}>
                The page reloads when this window closes, so every screen shows what the restore wrote.
            </div>
        )}
    </>
);

// The restore's own answer, as both windows show it (state §0.205): its count, the page reloading on Close where records
// were restored or may have been, its errors and its notes — each on its own line.
export const RestoreAnswer = ({ result, mayHaveWritten, done, notDone }) => (
    <div style={{ textAlign:'center', padding:'16px 0' }}>
        {!againLabel(result) && <div style={{ fontSize:32, marginBottom:12 }}>✓</div>}
        <div style={{ fontSize:15, fontWeight:700, color: againLabel(result) ? T.warn : T.ok, marginBottom:6 }}>
            {againLabel(result) ? notDone : done}
        </div>
        <div style={{ fontSize:13, color:T.inkMid }}>
            {result.imported.toLocaleString()} records restored into this workspace.
        </div>
        {(result.imported > 0 || mayHaveWritten) && (
            <div style={{ fontSize:12, color:T.inkMuted, marginTop:6 }}>
                The page reloads on Close, so every screen shows what was restored.
            </div>
        )}
        {/* What the restore could not do (state §0.205) — each on its own line, as the notes are. */}
        {result.errors?.length > 0 && (
            <div style={{ marginTop:12, fontSize:12, color:T.warn }}>
                <div>Not restored or not checked:</div>
                {result.errors.map((e, i) => <div key={i}>{e}</div>)}
            </div>
        )}
        {/* What the restore says beside its count — members restored inactive or under another name (§0.196, §0.340), records already here (§0.205), links cleared (§0.199), Slack to connect again, people left out (§0.340) — none an error; each on its own line. */}
        {result.notes?.length > 0 && (
            <div style={{ marginTop:12, fontSize:12, color:T.inkMid }}>
                {result.notes.map((note, i) => <div key={i}>{note}</div>)}
            </div>
        )}
    </div>
);

const ImportBackupModal = ({ zone, onRan, onClose }) => {
    const [file,      setFile]      = useState(null);
    const [parsed,    setParsed]    = useState(null);
    const [parseErr,  setParseErr]  = useState('');
    const { loading, result, error, mayHaveWritten, run, clear } = useRestoreRun(onRan);
    const fileRef = useRef();
    const picked = useRef(0);   // the file picked last: an earlier one read slower is not shown under its name

    // None while a restore runs: its answer would stand under another file's name (state §0.432).
    const handleFile = async e => {
        const f = e.target.files?.[0];
        if (!f || loading) return;
        e.target.value = '';   // the same file, mended, can be picked again
        const mine = ++picked.current;
        setFile(f);
        setParsed(null);
        setParseErr('');
        clear();
        let text = null, unread = false;
        try { text = await readCsvFile(f); } catch { unread = true; }
        if (mine !== picked.current) return;
        if (unread) { setParseErr('The file could not be read. Choose it again.'); return; }
        if (text === null) { setParseErr('This file is not UTF-8, so its accented letters would be lost. Choose the backup file as it was downloaded. Nothing was restored.'); return; }
        let data;
        try { data = JSON.parse(text); } catch { setParseErr('Could not parse file — make sure it is a valid JSON backup.'); return; }
        if (!data?.entities || typeof data.entities !== 'object') {
            setParseErr('This file does not look like an Accelerep backup (missing "entities" key).');
            return;
        }
        const bytes = restoreBytes(data);
        if (bytes > RESTORE_FILE_MAX) { setParseErr(fileTooLargeWords(bytes)); return; }
        setParsed(data);
    };

    const handleImport = async () => {
        if (!parsed || loading) return;
        await run('file', { file: parsed });
    };

    // What the file holds, as the restore reads it: the CRM tables and Dispatch's, nested (backupRestore.js fileCountsOf);
    // when it was taken — a 2.0 file's takenAt, a 1.0 file's exportedAt — in the member's own time.
    const counts = parsed ? fileCountsOf(parsed.entities) : [];
    const takenAt = parsed ? fileTakenAt(parsed) : null;
    const takenWhen = takenAt ? backupWhen(takenAt, zone) : null;

    const close = restoreClose(loading, result, mayHaveWritten, onClose);
    const requestClose = useLocalLayer(true, { onClose: close, busy: loading });
    return (
        <DataModal width={520} onClose={requestClose}>
            <DataModalHead onClose={requestClose}
                title="Import from backup file"
                sub="Upload a backup's JSON file — the restore adds back what this workspace is missing."/>
            <div style={{ flex:1, overflowY:'auto', padding:22 }}>

                {/* File picker */}
                {!result && (
                    <>
                        <div
                            onClick={() => { if (!loading) fileRef.current?.click(); }}
                            style={{
                                border: `2px dashed ${file && !parseErr ? T.ok : T.border}`,
                                borderRadius: T.r, padding: '24px 16px', textAlign: 'center',
                                cursor: loading ? 'default' : 'pointer', opacity: loading ? 0.6 : 1, marginBottom: 14, background: T.surface2,
                                transition: 'border-color 150ms',
                            }}>
                            <LIcon name="upload" size={22} color={T.inkMuted}/>
                            <div style={{ fontSize:13, fontWeight:600, color:T.ink, marginTop:8 }}>
                                {file ? file.name : 'Click to choose a backup file'}
                            </div>
                            <div style={{ fontSize:11.5, color:T.inkMuted, marginTop:4 }}>
                                {file ? `${(file.size / 1024).toFixed(1)} KB` : 'JSON files only · downloaded from Accelerep'}
                            </div>
                            <input ref={fileRef} type="file" accept=".json,application/json" disabled={loading}
                                style={{ display:'none' }} onChange={handleFile}/>
                        </div>

                        {parseErr && (
                            <div role="alert" style={{ fontSize:12.5, color:T.danger, fontWeight:600, marginBottom:12 }}>
                                ✕ {parseErr}
                            </div>
                        )}

                        {/* Preview what will be imported */}
                        {parsed && (
                            <div style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:4, padding:'12px 14px', marginBottom:14, fontSize:12 }}>
                                <div style={{ fontWeight:700, color:T.ink, marginBottom:8 }}>File contents</div>
                                {counts.length === 0 && <div style={{ color:T.inkMuted }}>No records the restore takes.</div>}
                                {counts.map(c => (
                                    <div key={c.key} style={{ display:'flex', justifyContent:'space-between', marginBottom:4 }}>
                                        <span style={{ color:T.inkMid }}>{c.dispatch ? `Dispatch ${c.words}` : c.words.charAt(0).toUpperCase() + c.words.slice(1)}</span>
                                        <span style={{ fontWeight:600, color:T.ink }}>{c.count.toLocaleString()}</span>
                                    </div>
                                ))}
                                <div style={{ marginTop:8, paddingTop:8, borderTop:`1px solid ${T.border}`, color:T.inkMuted, fontSize:11 }}>
                                    {takenWhen ? `Taken ${takenWhen}` : 'The file does not say when it was taken.'}
                                </div>
                            </div>
                        )}

                        <RestoreRules source="file"/>
                        <RestoreError error={error} mayHaveWritten={mayHaveWritten}/>
                    </>
                )}

                {/* The restore's own answer — the window stays open on it until its Close (state §0.205) */}
                {result && <RestoreAnswer result={result} mayHaveWritten={mayHaveWritten} done="Import complete" notDone="Import not finished"/>}
                {result && <RestoreError error={error}/>}
            </div>
            <DataModalFoot>
                <DataBtn label={result ? 'Close' : 'Cancel'} onClick={requestClose} disabled={loading}/>
                {(!result || againLabel(result)) && (
                    <DataBtn
                        label={loading ? 'Importing…' : againLabel(result) || 'Import records'}
                        primary
                        disabled={!parsed || !!parseErr || loading}
                        onClick={handleImport}/>
                )}
            </DataModalFoot>
        </DataModal>
    );
};

// Restore a stored snapshot (state §0.340; Jeff, 7 Dec: "Add back missing", "Remove it" — the notify box): the server reads
// the snapshot's own file and restores it by the Import-from-file rules. Armed by typing RESTORE; its button a danger
// confirm named for what it does — "Restore", never "Delete".
export const RestoreModal = ({ snap, zone, onRan, onClose }) => {
    const [confirm, setConfirm] = useState('');
    const { loading, result, error, mayHaveWritten, run } = useRestoreRun(onRan);
    const ready = confirm.trim().toUpperCase() === 'RESTORE';

    const handleRestore = async () => {
        if (!ready || loading) return;
        await run('snapshot', { id: snap.id });
    };

    const close = restoreClose(loading, result, mayHaveWritten, onClose);
    const requestClose = useLocalLayer(true, { onClose: close, busy: loading });
    const when = backupWhen(snap?.createdAt, zone) || 'an unknown time';
    return (
        <DataModal width={560} onClose={requestClose}>
            <DataModalHead onClose={requestClose}
                title={<span style={{ display:'flex', alignItems:'center', gap:10 }}>
                    <span style={{ width:32, height:32, borderRadius:4, background:'rgba(156,58,46,0.12)', color:T.danger, display:'inline-flex', alignItems:'center', justifyContent:'center', fontSize:16, fontWeight:700, flexShrink:0 }}>⚠</span>
                    Restore this snapshot?
                </span>}
                sub={`The snapshot of ${when}, into this workspace.`}/>
            <div style={{ flex:1, overflowY:'auto', padding:22 }}>
                {!result && (
                    <>
                        <div style={{ background:T.surface2, border:`1px solid ${T.border}`, borderRadius:4, padding:'12px 14px', marginBottom:14, fontSize:12 }}>
                            {[
                                { label:'Taken',   value: when },
                                { label:'Type',    value: typeOf(snap) },
                                { label:'Records', value: snap?.recordCount != null ? snap.recordCount.toLocaleString() : '—', bold:true },
                                { label:'Size',    value: snap?.sizeLabel || '—' },
                            ].map((r,i) => (
                                <div key={r.label} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom: i<3?5:0 }}>
                                    <span style={{ color:T.inkMid }}>{r.label}</span>
                                    <span style={{ fontWeight:r.bold?600:500, color:T.ink }}>{r.value}</span>
                                </div>
                            ))}
                        </div>
                        <RestoreRules source="snapshot"/>
                        <div style={{ marginBottom:12 }}>
                            <label style={{ display:'block', fontSize:12, fontWeight:600, color:T.inkMid, marginBottom:6 }}>
                                Type <b style={{ fontFamily:'ui-monospace,Menlo,monospace', color:T.ink }}>RESTORE</b> to confirm
                            </label>
                            <input value={confirm} onChange={e=>setConfirm(e.target.value)} placeholder="RESTORE" disabled={loading}
                                style={{ width:'100%', padding:'8px 10px', border:`1.5px solid ${ready?T.danger:T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:'ui-monospace,Menlo,monospace', outline:'none', background:T.surface, boxSizing:'border-box' }}/>
                        </div>
                        <RestoreError error={error} mayHaveWritten={mayHaveWritten}/>
                    </>
                )}
                {result && <RestoreAnswer result={result} mayHaveWritten={mayHaveWritten} done="Restore complete" notDone="Restore not finished"/>}
                {result && <RestoreError error={error}/>}
            </div>
            <DataModalFoot>
                <DataBtn label={result ? 'Close' : 'Cancel'} onClick={requestClose} disabled={loading}/>
                {!result && <DataBtn label={loading ? 'Restoring…' : 'Restore'} danger disabled={!ready || loading} onClick={handleRestore}/>}
                {againLabel(result) && <DataBtn label={loading ? 'Restoring…' : againLabel(result)} primary disabled={loading} onClick={handleRestore}/>}
            </DataModalFoot>
        </DataModal>
    );
};

// A stored snapshot's file (state §0.340; Jeff, 7 Dec: "downloaded by a short signed link", "Log every export"), by the
// one link rule (src/utils/signedDownload.js, since §0.342 Export's run Download's too): the
// server checks the row is this org's, stored and ready, writes the audit row first, and answers a link good for a few
// minutes and the file's name in the member's own zone; the page then follows the link — no file passes through the app
// or the function. A link is followed only when it is https (guide §18b165: a link from an answer, under its condition).
// Answers '' once followed, else why not — the server's words, else its status — for the page to say until it is closed;
// null after a switch away from `askedOrg` (state §0.175): nothing followed, nothing said.
export const downloadSnapshot = (id, askedOrg, zone) => downloadByLink(`${BACKUP_FN}?id=${encodeURIComponent(id)}&link=1&zone=${encodeURIComponent(zone || browserZone())}`, askedOrg);

// The words of one that was not saved, with no stop of their own (a sentence follows them).
const unstopped = (why) => String(why).replace(/[.\s]+$/, '');
// The download banner ({ id, words }) names the snapshot whose file was not downloaded (§0.243): it clears once THAT file
// is downloaded and stays over another file's; never on a timer.
const clearedBy = (banner, id) => (banner && banner.id === id ? null : banner);

// ── The schedule ───────────────────────────────────────────────────────────────────────────────────────────────────────
// The fields a save sends (§0.243's second fix round; since §0.340 the weekday too — backupSchedule.js SCHEDULE_FIELDS):
// only those the Admin changed from the schedule as READ — backup.mjs keeps every field a body leaves out as stored, so
// a field never touched, a held odd value included, is never written.
export const scheduleChanges = (stored, edited) => {
    const out = {};
    for (const k of SCHEDULE_FIELDS) if (edited && k in edited && edited[k] !== (stored ? stored[k] : undefined)) out[k] = edited[k];
    return out;
};
// HELD_VALUE and heldShown: data/shared.jsx (since §0.342 Export's window draws its held values by them too).
const isWeekday = (v) => Number.isInteger(v) && v >= 0 && v <= 6;
const DEFAULT_WORDS = `${DEFAULT_SCHEDULE.frequency} at ${DEFAULT_SCHEDULE.timeUtc} UTC, each snapshot kept ${DEFAULT_SCHEDULE.retentionDays} days`;

const labelSt = { display:'block', fontSize:11.5, fontWeight:600, color:T.inkMid, marginBottom:5 };
const inpSt = { width:'100%', padding:'8px 10px', border:`1px solid ${T.border}`, borderRadius:T.r, fontSize:13, color:T.ink, fontFamily:T.sans, outline:'none', background:T.surface, boxSizing:'border-box' };
const selSt = { ...inpSt, cursor:'pointer', appearance:'none',
    backgroundImage:`url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='11' height='11' viewBox='0 0 24 24' fill='none' stroke='%238a8378' stroke-width='2'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`,
    backgroundRepeat:'no-repeat', backgroundPosition:'right 10px center', paddingRight:28 };

// FieldRefusal: data/shared.jsx (since §0.342).

// The schedule's fields (state §0.340): Frequency, the weekday for Weekly, the time by the house TimeDropdown (never
// cleared here — the schedule always has a time), Retention and the failure address. A held value the lists lack is
// drawn as itself, disabled; a held off-grid time is drawn by the TimeDropdown as itself, and sent only when changed.
// `refusal` is { field, words } for the field a save was refused over.
export const ScheduleFields = ({ sched, onChange, refusal, onCloseRefusal }) => {
    const freq = sched.frequency;
    const freqHeld = !FREQUENCIES.includes(freq);
    const weekly = freq === 'Weekly';
    const dayOk = isWeekday(sched.weekday);
    const retHeld = !retentionReadable(sched.retentionDays);
    const said = (field) => (refusal && refusal.field === field ? <FieldRefusal words={refusal.words} onClose={onCloseRefusal}/> : null);
    return (
        <div style={{ display:'grid', gridTemplateColumns:'repeat(3, 1fr)', gap:16 }}>
            <div>
                <label style={labelSt}>Frequency</label>
                <select value={freqHeld ? HELD_VALUE : freq} onChange={e => onChange('frequency', e.target.value)} style={selSt}>
                    {freqHeld && <option value={HELD_VALUE} disabled>{`${heldShown(freq)} (not Daily, Weekly or Every 12 hours)`}</option>}
                    {FREQUENCIES.map(f => <option key={f} value={f}>{f === 'Weekly' && weekly && !dayOk ? 'Weekly (no day picked)' : f}</option>)}
                </select>
                {said('frequency')}
            </div>
            {weekly && (
                <div>
                    <label style={labelSt}>Day of the week (UTC)</label>
                    <select value={dayOk ? String(sched.weekday) : HELD_VALUE} onChange={e => onChange('weekday', Number(e.target.value))} style={selSt}>
                        {!dayOk && <option value={HELD_VALUE} disabled>{sched.weekday == null ? 'No day picked' : `${heldShown(sched.weekday)} (not a day of the week)`}</option>}
                        {WEEKDAYS.map((d, i) => <option key={d} value={String(i)}>{d}</option>)}
                    </select>
                    {said('weekday')}
                </div>
            )}
            <div>
                <label style={labelSt}>Time of day (UTC)</label>
                <TimeDropdown value={typeof sched.timeUtc === 'string' ? sched.timeUtc : ''} onChange={v => { if (v) onChange('timeUtc', v); }} clearable={false} ariaLabel="Time of day (UTC)"/>
                {said('timeUtc')}
            </div>
            <div>
                <label style={labelSt}>Retention</label>
                <select value={retHeld ? HELD_VALUE : String(sched.retentionDays)} onChange={e => onChange('retentionDays', Number(e.target.value))} style={selSt}>
                    {retHeld && <option value={HELD_VALUE} disabled>{`${heldShown(sched.retentionDays)} (not 7, 14, 30, 60 or 90 days)`}</option>}
                    {RETENTIONS.map(n => <option key={n} value={String(n)}>{n} days</option>)}
                </select>
                {said('retentionDays')}
            </div>
            <div>
                <label style={labelSt}>Notify on failure (email)</label>
                <input type="email" value={sched.notifyOnFailure || ''} onChange={e => onChange('notifyOnFailure', e.target.value)}
                    placeholder="ops@yourcompany.com" style={inpSt}/>
                {said('notifyOnFailure')}
            </div>
        </div>
    );
};

export const BackupDetail = ({ onBack }) => {
    const [zone] = useState(browserZone);
    // ── Data state
    const [snapshots,    setSnapshots]    = useState([]);
    const [schedule,     setSchedule]     = useState({ ...DEFAULT_SCHEDULE, saved: false });
    // The schedule as the server answered it (§0.243's second fix round): until it was READ, `schedule` holds only the
    // client's defaults — the Retention card says no number and the form offers nothing to save, so nothing is ever
    // written from defaults never read (a failed read showed "30 days" and saved Daily · 03:00 over the stored schedule).
    const [scheduleRead, setScheduleRead] = useState(false);
    // What the job cannot read of the stored schedule, and what it runs on instead (backup.mjs scheduleNotes;
    // backupSchedule.js readSchedule — read again from the schedule as saved after a save).
    const [scheduleNotes, setScheduleNotes] = useState([]);
    // Counts of every row, for a workspace with more than the list holds (backup.mjs totals; state §0.432).
    const [unlisted,     setUnlisted]     = useState(null);
    const listRead = React.useRef(0), listOut = React.useRef(0);   // the newest read of the list, and how many are out
    const [loading,      setLoading]      = useState(true);
    const [loadError,    setLoadError]    = useState('');

    // ── Action state
    const [restoreSnap,  setRestoreSnap]  = useState(null);
    const [showImport,   setShowImport]   = useState(false);
    const [runningBackup,setRunningBackup]= useState(false);
    const [backupError,  setBackupError]  = useState('');
    const [backupSuccess,setBackupSuccess]= useState('');
    // A snapshot's file not downloaded ({ id, words }; §0.243): kept until closed or until that file is downloaded
    // (clearedBy), and brought into view when said — the table's Download sits far below the banner.
    const [downloadError, setDownloadError] = useState(null);
    const [downloading,  setDownloading]  = useState(null);
    const downloadBannerRef = useRef(null);
    const fileSaved = (id) => setDownloadError((banner) => clearedBy(banner, id));
    useEffect(() => {
        const el = downloadBannerRef.current;
        if (downloadError && el && el.scrollIntoView) el.scrollIntoView({ block: 'nearest' });
    }, [downloadError]);

    // ── Schedule edit state
    const [schedDirty,   setSchedDirty]   = useState(false);
    const [schedSaving,  setSchedSaving]  = useState(false);
    const [schedUnproven, setSchedUnproven] = useState(false);   // its last save's answer proved nothing
    const [schedError,   setSchedError]   = useState('');
    // The field a refusal names (backup.mjs's 400 `field`, or scheduleRefusal's before sending): said beside it.
    const [schedField,   setSchedField]   = useState(null);
    const [schedSaved,   setSchedSaved]   = useState(false);
    const [editSched,    setEditSched]    = useState(null); // working copy while editing
    // This form has a Save of its own, which the leave guards cannot press: they ask before its changes go (state §0.411).
    const noteToGuard = useRecordGuard([[schedDirty ? 'schedule' : null, schedDirty, schedSaving]]);

    // Derived from snapshots: the stored ready ones are the backups (an import row records a restore; a failed or
    // pre-§0.340 row has no file).
    const stored = snapshots.filter(hasFile);
    const cut = unlisted && unlisted.rows > 0 ? unlisted : null;   // rows the server's list left out: counted, not drawn
    const storedCount = stored.length + (cut ? cut.stored : 0);
    const totalSizeBytes = sizeOf(stored) + (cut ? cut.storedBytes : 0);
    const totalSizeLabel = totalSizeBytes === 0 ? '—'
        : totalSizeBytes < 1024 * 1024 ? `${(totalSizeBytes / 1024).toFixed(1)} KB`
        : `${(totalSizeBytes / (1024 * 1024)).toFixed(1)} MB`;
    // The newest stored ready snapshot — what "Restore from backup" opens, never an import row (the list is newest first).
    const lastSnap = stored[0] || null;
    const whenOf = (s) => backupWhen(s?.createdAt, zone) || '—';

    // ── Load on mount
    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            setLoadError('');
            const mine = ++listRead.current;
            listOut.current++;
            try {
                const res  = await dbFetch('/.netlify/functions/backup');
                // The ok check first (§0.243): a refused read's body was read as the list — "No backups yet", no error.
                if (!res.ok) throw new Error(await readRefusal(res));
                const data = await res.json();
                if (cancelled) return;
                if (mine === listRead.current) { setSnapshots(data.snapshots || []); setUnlisted(unlistedOf(data)); }
                if (data.schedule && typeof data.schedule === 'object') {
                    setSchedule(data.schedule);
                    setEditSched(data.schedule);
                    setScheduleNotes(Array.isArray(data.scheduleNotes) ? data.scheduleNotes.filter((n) => typeof n === 'string') : []);
                    setScheduleRead(true);
                }
            } catch (e) {
                // Plain words for a failure that is no refusal (§0.243's second fix round): never a parse error's.
                if (!cancelled) setLoadError(`Failed to load backup data (${unstopped(failureWords(e))}). Please refresh.`);
            } finally {
                listOut.current--;
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    // ── The list again, after a restore answered (state §0.432): its own row, and what retention took meanwhile. Never the
    // schedule, which may hold a change not saved. The newest read alone is drawn: an older one may land after it.
    const readListAgain = async () => {
        const askedOrg = requestOrg();
        const mine = ++listRead.current;
        listOut.current++;
        try {
            const res = await dbFetch('/.netlify/functions/backup');
            if (!res.ok) throw new Error(await readRefusal(res));
            const data = await res.json();
            if (!stillOrg(askedOrg) || mine !== listRead.current) return;
            setSnapshots(data.snapshots || []);
            setUnlisted(unlistedOf(data));
        } catch {
            if (stillOrg(askedOrg) && mine === listRead.current) setBackupError('The list below could not be read again. Reload the page to see it as it stands.');
        } finally { listOut.current--; }
    };

    // ── Opening a restore window (state §0.432). Closing one after a restore reloads the page, and a schedule change not
    // saved would go with it — asked here, while the form can still be gone back to. None while the schedule's save is out.
    const showConfirm = useApp()?.showConfirm;
    const openRestore = (open) => {
        if (schedSaving) return;
        if (!schedDirty || !showConfirm) { open(); return; }
        showConfirm(`The backup schedule ${schedUnproven ? 'may not have been saved' : 'has a change that is not saved'}. A restore reloads this page when it is done, and what is typed there would be lost. Discard it and go on?`,
            () => { cancelSched(); open(); }, true, { confirm: 'Discard and go on', cancel: 'Keep editing' });
    };

    // ── Run backup now
    // A manual snapshot, stored (§0.340): it heads the table, downloaded or restored from there — nothing is saved to disk
    // at once. Its id is the server's, and a second press makes another snapshot (state §0.264, the unknown-save rule,
    // Part 5): after an answer that proved nothing the button is held until the page is reloaded, the words saying so.
    const [backupHeld, setBackupHeld] = useState(false);
    const handleRunBackup = async () => {
        if (runningBackup || backupHeld) return;
        // After an org switch its answer changes nothing on the new org's screen (state §0.175).
        const askedOrg = requestOrg();
        setRunningBackup(true);
        setBackupError('');
        setBackupSuccess('');
        try {
            const res  = await dbFetch('/.netlify/functions/backup', { method: 'POST' });
            // The ok check first (§0.243): a refusal says the server's words, else its status — the body read before it
            // said "Unexpected token '<'" for a page that was not JSON. The backup's own answer is parsed as sent.
            // Only the server's own refusal is no backup; any other answer may have made one (state §0.264, Part 5).
            if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
            // Landed is landed (state §0.264): an answer that cannot be read is a backup made, not a maybe.
            const data = await res.json().catch(() => null);
            if (!data || typeof data !== 'object' || typeof data.id !== 'string') throw saidError('The backup was made, but its answer could not be read — reload the page to see it.');
            if (!stillOrg(askedOrg)) return;
            // The stored row as the server answered it (backup.mjs rowOf), at the head of the table.
            setSnapshots(prev => [data, ...prev.filter(s => s.id !== data.id)]);
            if (listOut.current) readListAgain();   // a read begun before it was made may land after it
            setBackupSuccess(`Backup made · ${data.recordCount?.toLocaleString() || '—'} records · ${data.sizeLabel || '—'} — download or restore it from the table below.`);
        } catch (e) {
            if (!stillOrg(askedOrg)) return;
            // The server's own refusal in its words; anything else — a thrown fetch, a 5xx, a page — may have made a
            // backup: said so, and the button held (state §0.264, the unknown-save rule, Part 5).
            if (!e?.said && unknownOf(e)) setBackupHeld(true);
            setBackupError(thrownSaid(e, 'The backup', 'started'));
        } finally {
            setRunningBackup(false);
        }
    };

    // ── Download — a signed link to the stored file (§0.340), one at a time: each asked writes its own audit row.
    const handleDownload = async (s) => {
        if (downloading) return;
        // Asked in this org (§0.247 review fix): after a switch nothing is followed, said or cleared.
        const askedOrg = requestOrg();
        setDownloading(s.id);
        const why = await downloadSnapshot(s.id, askedOrg, zone);
        setDownloading(null);
        if (!stillOrg(askedOrg)) return;
        if (why) setDownloadError({ id: s.id, words: `The snapshot of ${whenOf(s)} was not downloaded (${unstopped(why)}). Please try again.` });
        else fileSaved(s.id);
    };

    // ── Save schedule
    const handleSaveSchedule = async () => {
        if (schedSaving) return;
        // Never from a schedule not read (§0.243's second fix round): the form offers no Save then; this refuses in words.
        if (!scheduleRead) { setSchedField(null); setSchedError('The schedule could not be read, so nothing was saved. Reload the page to try again.'); return; }
        // Only the fields the Admin changed; none changed is nothing to send.
        const changes = scheduleChanges(schedule, editSched);
        if (Object.keys(changes).length === 0) { setEditSched(schedule); setSchedDirty(false); setSchedError(''); setSchedField(null); return; }
        // The server's own check, asked first (backupSchedule.js scheduleRefusal — the rule the PUT runs, §0.340): a field
        // it would refuse — Weekly with no day, a time or an address it cannot take — is said beside it, nothing sent.
        const refused = scheduleRefusal(changes, schedule);
        if (refused) { setSchedField(refused.field); setSchedError(refused.error); return; }
        setSchedSaving(true);
        setSchedUnproven(false);
        setSchedError('');
        setSchedField(null);
        setSchedSaved(false);
        try {
            const res  = await dbFetch('/.netlify/functions/backup', {
                method: 'PUT',
                body: JSON.stringify(changes),
            });
            // The ok check first (§0.243): the server's words, else its status — and the field the server's own 400
            // names (backup.mjs: { error, field }). Only the server's own refusal is "not saved"; any other answer may
            // have saved it (state §0.264, Part 5).
            if (!res.ok) { const r = await writeRefusalOf(res); throw Object.assign(refusalError(r.words, r.heard), { field: r.heard && typeof r.body?.field === 'string' ? r.body.field : null }); }
            const saved = { ...schedule, ...changes, saved: true };
            setSchedule(saved);
            setEditSched(saved);
            setScheduleNotes(readSchedule(saved).notes);
            setSchedDirty(false);
            setSchedSaved(true);
            setTimeout(() => setSchedSaved(false), 3000);
        } catch (e) {
            // The edit stays, dirty; a thrown fetch or an answer that proves nothing says it may have been saved (state
            // §0.264, the unknown-save rule, Part 5).
            setSchedField(e?.field || null);
            setSchedUnproven(unknownOf(e));
            noteToGuard(unknownOf(e) ? 'unknown' : true, 'schedule');   // the leave guard over it never says it was not saved (state §0.411)
            setSchedError(thrownSaid(e, 'The schedule', 'saved'));
        } finally {
            setSchedSaving(false);
        }
    };

    const updateSched = (field, value) => {
        setEditSched(() => ({ ...(editSched || schedule), [field]: value }));
        setSchedDirty(true);
        setSchedSaved(false);
    };
    const closeSchedError = () => { setSchedError(''); setSchedField(null); };
    const cancelSched = () => { setEditSched(schedule); setSchedDirty(false); setSchedUnproven(false); closeSchedError(); };

    const th = { padding:'9px 12px', fontSize:10, fontWeight:700, letterSpacing:0.6, textTransform:'uppercase', color:T.inkMuted, fontFamily:T.sans, textAlign:'left' };
    const linkBtn = { fontSize:11, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans };

    const curSched = editSched || schedule;
    // A refusal naming a field the form draws is said beside it; any other above the form.
    const besideField = !!schedError && SCHEDULE_FIELDS.includes(schedField) && (schedField !== 'weekday' || curSched.frequency === 'Weekly');
    // §0.341 (Jeff: "Backup ceiling now"): the newest is kept until a newer one is stored or it is 90 days old; a held
    // retention the job cannot read runs at 90 (backupSchedule.js readSchedule).
    const keptWords = !scheduleRead ? '' : retentionReadable(schedule.retentionDays) ? `, each kept ${schedule.retentionDays} days (the newest until a newer one is stored or it is ${RETENTION_CEILING_DAYS} days old)` : `, kept ${RETENTION_CEILING_DAYS} days until a retention is picked`;
    const nowMs = Date.now();

    return (
        <div style={{ fontFamily:T.sans }}>
            {restoreSnap && <RestoreModal snap={restoreSnap} zone={zone} onRan={readListAgain} onClose={()=>setRestoreSnap(null)}/>}
            {/* The import window stays open on its answer until its Close (state §0.205 — Jeff, 16 Oct: "Fold it in"): it closed in the render that set the result, so no count, error or note was ever seen */}
            {showImport  && <ImportBackupModal zone={zone} onRan={readListAgain} onClose={()=>setShowImport(false)}/>}

            <DataCrumb page="Backup & restore" onBack={onBack}/>
            <DataTitle
                title="Backup & restore"
                sub={`Scheduled snapshots of this workspace's records${keptWords}. A restore adds back what is missing — it never changes or removes a record.`}
                badge={lastSnap ? `last: ${whenOf(lastSnap)} · ${lastSnap.sizeLabel || '—'}` : undefined}
                actions={[
                    <DataBtn key="imp"
                        label="Import from file"
                        disabled={schedSaving}
                        onClick={() => openRestore(() => setShowImport(true))}/>,
                    <DataBtn key="res"
                        label="Restore from backup"
                        disabled={!lastSnap || schedSaving}
                        onClick={() => lastSnap && openRestore(() => setRestoreSnap(lastSnap))}/>,
                    <DataBtn key="run"
                        label={runningBackup ? 'Running…' : 'Run backup now'}
                        primary
                        disabled={runningBackup || backupHeld}
                        onClick={handleRunBackup}/>,
                ]}/>

            {/* Feedback banners */}
            {backupSuccess && (
                <div style={{ padding:'10px 16px', background:'rgba(77,107,61,0.10)', borderLeft:`3px solid ${T.ok}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.ok, fontWeight:600 }}>
                    ✓ {backupSuccess}
                </div>
            )}
            {/* Kept until closed (§18b123 rule 4): a refused backup, never on a timer. */}
            {backupError && (
                <div style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger, fontWeight:600 }}>
                    <span style={{ flex:1, minWidth:0 }}>✕ {backupError}</span>
                    <button onClick={() => setBackupError('')}
                        style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                        Close
                    </button>
                </div>
            )}
            {/* A snapshot's file not downloaded (§0.243): kept until closed or until that file is downloaded, and scrolled into view when said. */}
            {downloadError && (
                <div ref={downloadBannerRef} role="alert" style={{ display:'flex', alignItems:'flex-start', gap:12, padding:'10px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger, fontWeight:600 }}>
                    <span style={{ flex:1, minWidth:0 }}>✕ {downloadError.words}</span>
                    <button onClick={() => setDownloadError(null)}
                        style={{ fontSize:11, color:T.inkMid, background:'none', border:'none', cursor:'pointer', fontWeight:600, fontFamily:T.sans, padding:0 }}>
                        Close
                    </button>
                </div>
            )}
            {loadError && (
                <div style={{ padding:'10px 16px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:4, marginBottom:16, fontSize:12.5, color:T.danger }}>
                    {loadError}
                </div>
            )}

            {/* KPI stat cards */}
            <div style={{ display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:12, marginBottom:16 }}>
                {/* A failed read is no count (§0.243, §18b123 rule 4): "Never" and 0 said it had none. */}
                <DataStatCard label="Last backup"
                    value={loading ? '…' : loadError ? '—' : lastSnap ? whenOf(lastSnap) : 'Never'} mono/>
                <DataStatCard label="Backups stored"
                    value={loading ? '…' : loadError ? '—' : storedCount.toLocaleString()}/>
                <DataStatCard label="Total size"
                    value={loading ? '…' : loadError ? '—' : totalSizeLabel}/>
                {/* The client's default is no retention (§0.243's second fix round): a schedule not read says no number;
                    a held retention the job cannot read runs at the 90-day ceiling (§0.341; backupSchedule.js readSchedule). */}
                <DataStatCard label="Retention"
                    value={loading ? '…' : !scheduleRead ? '—' : retentionReadable(schedule.retentionDays) ? `${schedule.retentionDays} days` : schedule.retentionDays == null || schedule.retentionDays === '' ? `${RETENTION_CEILING_DAYS} days (none picked)` : `${RETENTION_CEILING_DAYS} days (${heldShown(schedule.retentionDays)} saved is not 7, 14, 30, 60 or 90 days)`}/>
            </div>

            {/* What a snapshot holds (§0.340): the tables a restore takes, what it leaves out, and no credential. */}
            <div style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:8, padding:'14px 20px', marginBottom:16, fontSize:12.5, color:T.inkMid, lineHeight:1.55 }}>
                <div><b style={{ color:T.ink }}>Holds:</b> {HOLDS_WORDS}.</div>
                <div style={{ marginTop:4 }}><b style={{ color:T.ink }}>Not in a snapshot:</b> {NOT_HELD_WORDS}.</div>
                <div style={{ marginTop:4 }}><b style={{ color:T.ink }}>Never in a snapshot:</b> {NO_CREDENTIAL_WORDS}.</div>
            </div>

            {/* Schedule form */}
            <DataCard title="Schedule"
                desc="When this workspace is backed up. Every workspace is; you can also run a snapshot at any time."
                headAction={
                    scheduleRead && schedDirty ? (
                        <div style={{ display:'flex', gap:8, alignItems:'center' }}>
                            {schedSaved && <span style={{ fontSize:12, color:T.ok, fontWeight:600 }}>✓ Saved</span>}
                            <DataBtn label="Cancel" disabled={schedSaving} onClick={cancelSched}/>
                            <DataBtn label={schedSaving ? 'Saving…' : 'Save schedule'} primary disabled={schedSaving} onClick={handleSaveSchedule}/>
                        </div>
                    ) : schedSaved ? (
                        <span style={{ fontSize:12, color:T.ok, fontWeight:600 }}>✓ Saved</span>
                    ) : null
                }>
                {/* A refusal that names no field the form draws: above the form, kept until its Close. */}
                {schedError && !besideField && <div style={{ marginBottom:12 }}><FieldRefusal words={schedError} onClose={closeSchedError}/></div>}
                {/* Drawn only once the schedule is read (§0.243's second fix round): the defaults were drawn as stored, and saved. */}
                {loading ? (
                    <div style={{ padding:'12px 0', color:T.inkMuted, fontSize:13 }}>Loading the schedule…</div>
                ) : !scheduleRead ? (
                    <div role="alert" style={{ padding:'10px 12px', background:'rgba(156,58,46,0.08)', borderLeft:`3px solid ${T.danger}`, borderRadius:3, fontSize:12.5, color:T.danger }}>
                        The schedule couldn't be read, so it can't be changed here. Reload the page to try again.
                    </div>
                ) : (
                    <>
                        <Held saving={schedSaving}><ScheduleFields sched={curSched} onChange={updateSched}
                            refusal={besideField ? { field: schedField, words: schedError } : null} onCloseRefusal={closeSchedError}/></Held>
                        {/* No schedule saved (§0.340, Jeff 7 Dec: every org is backed up): the default runs, said. */}
                        {schedule.saved === false && (
                            <div style={{ marginTop:12, fontSize:12, color:T.inkMid }}>
                                No schedule has been saved, so the default applies: {DEFAULT_WORDS}.
                            </div>
                        )}
                        {/* A stored value the job cannot read, and what it runs on instead (readSchedule's notes). */}
                        {scheduleNotes.map((note) => (
                            <div key={note} style={{ marginTop:8, fontSize:12, color:T.warn, fontWeight:600 }}>⚠ {note}</div>
                        ))}
                    </>
                )}
            </DataCard>

            {/* Snapshots table */}
            <DataCard title="Snapshots"
                desc={`Newest first, in your time (${zone}). A stored snapshot can be downloaded or restored. ${SNAPSHOT_ERASURE_WORDS}`}>
                {loading ? (
                    <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13 }}>Loading snapshots…</div>
                ) : snapshots.length === 0 && loadError ? (
                    <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13 }}>
                        Nothing to show until the backups can be loaded.
                    </div>
                ) : snapshots.length === 0 ? (
                    <div style={{ padding:'2rem', textAlign:'center', color:T.inkMuted, fontSize:13 }}>
                        No backups yet. Click <b>Run backup now</b> to create your first snapshot.
                    </div>
                ) : (
                    <div style={{ overflowX:'auto' }}>
                        {cut && <div style={{ padding:'0 0 10px', fontSize:12, color:T.inkMid }}>The newest {snapshots.length.toLocaleString()} of {(snapshots.length + cut.rows).toLocaleString()} rows are listed; the counts above are of every one.</div>}
                        <table style={{ width:'100%', borderCollapse:'collapse', fontSize:12.5, fontFamily:T.sans, minWidth:760 }}>
                            <thead>
                                <tr style={{ background:T.surface2 }}>
                                    {['When','Type','Size','Records','Duration','Status','By',''].map((h,i) =>
                                        <th key={i} style={th}>{h}</th>)}
                                </tr>
                            </thead>
                            <tbody>
                                {snapshots.map((s, i) => {
                                    const status = statusOf(s, nowMs);
                                    const source = importSourceWords(s, snapshots, whenOf);
                                    return (
                                        <tr key={s.id} style={{ borderBottom: i < snapshots.length - 1 ? `1px solid ${T.border}` : 'none' }}>
                                            <td style={{ padding:'10px 12px', color:T.inkMid, whiteSpace:'nowrap' }}>{whenOf(s)}</td>
                                            <td style={{ padding:'10px 12px' }}>
                                                <DPill tone={s.type === 'manual' ? 'info' : s.type === 'import' ? 'warn' : 'neutral'}>{typeOf(s)}</DPill>
                                                {source && <div style={{ fontSize:11, color:T.inkMuted, marginTop:3 }}>{source}</div>}
                                            </td>
                                            <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}>
                                                {s.sizeLabel || '—'}
                                            </td>
                                            <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11.5 }}>
                                                {s.recordCount != null ? s.recordCount.toLocaleString() : '—'}
                                            </td>
                                            <td style={{ padding:'10px 12px', fontFamily:'ui-monospace,Menlo,monospace', fontSize:11 }}>
                                                {s.durationLabel || '—'}
                                            </td>
                                            <td style={{ padding:'10px 12px' }}>
                                                <DPill tone={status.tone}>{status.words}</DPill>
                                            </td>
                                            <td style={{ padding:'10px 12px', color:T.inkMid }}>{s.by || '—'}</td>
                                            <td style={{ padding:'10px 12px', textAlign:'right' }}>
                                                {hasFile(s) ? (
                                                    <span style={{ display:'flex', gap:12, justifyContent:'flex-end' }}>
                                                        <button onClick={() => openRestore(() => setRestoreSnap(s))} disabled={schedSaving} style={{ ...linkBtn, color:T.info, opacity: schedSaving ? 0.6 : 1 }}>
                                                            Restore
                                                        </button>
                                                        <button onClick={() => handleDownload(s)} disabled={!!downloading} style={{ ...linkBtn, color:T.inkMid, opacity: downloading ? 0.6 : 1 }}>
                                                            {downloading === s.id ? 'Downloading…' : 'Download'}
                                                        </button>
                                                    </span>
                                                ) : s.type !== 'import' && s.stored !== true ? (
                                                    <span style={{ fontSize:11, color:T.inkMuted }} title="Made before backups were stored — this row has no file.">No file</span>
                                                ) : null}
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </DataCard>
        </div>
    );
};
