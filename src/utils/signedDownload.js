// signedDownload.js — a stored file's Download, by a short signed link (state §0.340, §0.342): the page asks its server
// for the link — the server checks the row is this org's and still holds a file, writes the audit row first ("Log every
// export"), and answers { url, expiresIn, fileName } — then follows it. No file passes through the app or the function.
//
// Read by Settings → Data: Backup & restore's snapshot Download (BackupDetail.jsx downloadSnapshot) and Export's run
// Download (ExportDetail.jsx). One rule, never a copy.
import { dbFetch, stillOrg } from './storage';
import { readRefusal } from './refusalWords.js';

// A link is followed only when it is https (guide §18b165: a link from an answer, under its condition). Answers '' once
// followed, else why not — the server's words, else its status — for the page to say until it is closed; null after a
// switch away from `askedOrg` (state §0.175): nothing followed, nothing said.
export const downloadByLink = async (path, askedOrg) => {
    const switched = () => askedOrg !== undefined && !stillOrg(askedOrg);
    let res;
    try { res = await dbFetch(path); }
    catch { return switched() ? null : 'The server could not be reached.'; }
    if (!res.ok) { const why = await readRefusal(res); return switched() ? null : why; }
    const data = await res.json().catch(() => null);
    if (switched()) return null;
    if (typeof data?.url === 'string' && data.url.startsWith('https://')) {
        const a = document.createElement('a');
        a.href = data.url;
        if (typeof data.fileName === 'string' && data.fileName) a.download = data.fileName;
        a.rel = 'noopener';
        document.body.appendChild(a);
        a.click();
        a.remove();
        return '';
    }
    return 'Its download link could not be read.';
};
