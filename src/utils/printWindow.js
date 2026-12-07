// A print window (state §0.334; guide §18b165; Jeff, 6 Dec: "Print windows + all links"). A print copy is written into
// a window the app opens, and an about:blank window shares the app's origin: whatever it runs, it runs as the member
// who pressed Print, with the app's own session. So every print page is built by printPage — a policy first that runs
// no script at all, the title escaped, a body each caller built with escapeHtml around every value it splices — and
// opened by openPrint, which cuts the window off from the app (no opener), writes it and prints it from the app: the
// page holds no script of its own. No other file opens a window to write into or writes a document (THE GUARD,
// tests/print-links.test.mjs).
import { escapeHtml } from './escapeMarkup.js';

/** The page's policy: no script, nothing loaded but its own styles and images. Written before anything else. */
export const PRINT_POLICY = "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data: https:";

/** The whole print page. `style` is the caller's constant CSS; `body` markup it built, every value escaped. */
export const printPage = ({ title, style = '', body = '' }) => `<!DOCTYPE html><html><head><meta http-equiv="Content-Security-Policy" content="${PRINT_POLICY}"><meta charset="UTF-8"><title>${escapeHtml(title)}</title><style>${style}</style></head><body>${body}</body></html>`;

/**
 * Opens a window, cuts it off from the app, writes the page and prints it from the app after `wait` ms. Null when the
 * browser blocked the window — nothing written; the report tab's Export PDF says so, the other three print presses say
 * nothing, as before (OPEN_ITEMS "Left by §0.334" (j)); the window otherwise. `win` is the app's window (a test's own).
 */
export function openPrint(html, features, { win = window, wait = 400 } = {}) {
    const w = win.open('', '_blank', features);
    if (!w) return null;
    try { w.opener = null; } catch { /* a browser that keeps it still gets a page with no script */ }
    w.document.open();
    w.document.write(html);
    w.document.close();
    win.setTimeout(() => { try { w.focus(); w.print(); } catch { /* closed before it printed */ } }, wait);
    return w;
}
