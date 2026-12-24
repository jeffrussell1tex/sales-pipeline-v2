// tests/blue-era-sweep.test.mjs
//
// The blue-era modals on the warm-stone tokens (state §0.136; Jeff: "The
// blue-era modals … roughly 400 off-brand Tailwind colours … one job"). Six
// files carried the Tailwind palette as literals — slate greys, #2563eb
// buttons, #fef2f2 washes. scripts/migrate-blue-era.mjs rewrote every one it
// could name to the token it means (549 literals), by ROLE for the blues, and
// kept three DATA palettes verbatim. These scans keep the files that way: a
// new off-brand hex in any of them fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');

const FILES = [
    'src/components/layout/ModalLayer.jsx',
    'src/components/modals/LeadImportModal.jsx',
    'src/components/modals/ImportWindow.jsx',   // its shell and buttons, both importers' (state §0.447)
    // OutlookImportModal and ContactModal, two of the six, were deleted (D8, 11 Oct 2026): nothing drew them.
    'src/components/modals/UserModal.jsx',
    'src/App.jsx',
    // The meeting prep panel, cut out of App as it was (state §0.185): App's sweep goes with it.
    'src/components/layout/MeetingPrepPanel.jsx',
];
// The dark drag-handle header the guide allows, and the three data palettes
// (a pipeline's stored default colour, the stage pill map, the avatar map).
const ALLOWED_LINE = /#1c1917|avatarColors = \[|name: 'New Business', color: '#|^\s*\{ bg: '#[0-9a-f]{6}', text: '#|closed(Won|Lost)Color = \{ bg: '#/i;

test('the blue-era files still here (four of the six — D8 deleted the two nothing drew), and the panel cut out of one, carry no colour literal outside the allowed lines, and each imports the token object', () => {
    for (const f of FILES) {
        const src = code(read(f));
        assert.match(src, /import \{ T \} from '[./]+tokens\.js';/, `${f} imports T`);
        const offenders = src.split('\n')
            .map((l, i) => ({ l, n: i + 1 }))
            .filter(({ l }) => /#([0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/.test(l) && !ALLOWED_LINE.test(l))
            .map(({ l, n }) => `${n}: ${l.trim().slice(0, 100)}`);
        assert.deepEqual(offenders, [], `${f} has hex colour literals again:\n${offenders.join('\n')}`);
        assert.ok(!/['"]white['"]/.test(src), `${f}: a named white is the surface token`);
    }
});

test('the blues went by role: a primary button is the ink button, a link or border is info; the washes carry an alpha', () => {
    const m = code(read('src/components/layout/ModalLayer.jsx'));
    assert.ok(m.includes("background: confirmModal.danger !== false ? T.danger : T.ink, color: T.surface"), 'the confirm button: danger or ink, never blue');
    assert.ok(m.includes("background: confirmModal.danger !== false ? `${T.danger}14` : `${T.info}14`"), 'the icon wash is a token with an alpha');
    assert.ok(m.includes("background: T.surface, color: T.inkMid"), 'Cancel is the surface with mid ink');
    const li = code(read('src/components/modals/LeadImportModal.jsx'));
    const iw = code(read('src/components/modals/ImportWindow.jsx'));   // the buttons of both importers (state §0.447)
    assert.ok(/export const priBtn = \{[^}]*background:T\.ink, color:T\.surface,/.test(iw), 'the primary button is ink');
    assert.ok(/export const secBtn = \{[^}]*background:T\.surface, color:T\.ink, border:/.test(iw), 'the secondary is the surface, bordered');
    const buttons = [...li.matchAll(/<button\b[^\n]*/g)].map((b) => b[0]);
    assert.ok(buttons.length >= 7 && buttons.every((b) => /style=\{(?:priBtn|secBtn|\{ \.\.\.(?:priBtn|secBtn),)/.test(b)), `every button of the lead import is one of the two: ${buttons.join('\n')}`);
    assert.ok(li.includes("e.currentTarget.style.borderColor=T.info"), 'a drag-over border is info');
    const app = code(read('src/App.jsx'));
    assert.ok(app.includes('<rect width="100" height="100" rx="20" fill={T.ink}/>'), 'the sign-in mark is ink');
    assert.ok(app.includes("background: loadBanner.tone === 'auth' ? T.warn : T.danger"), 'the offline banner');
    const prep = code(read('src/components/layout/MeetingPrepPanel.jsx'));   // cut out of App (§0.185)
    // The win chance's colour is its band's token since AI scoring batch 2A (never a hex).
    assert.ok(prep.includes("const healthColor = win ? T[win.tone] : T.inkMuted;"), 'the meeting-prep win-chance colour');
});

test('LeadImportModal wears CsvImportModal’s chrome: the warm surface, radius 12, a border, the dark drag-handle header', () => {
    const li = code(read('src/components/modals/LeadImportModal.jsx'));
    // One window drawn by both (state §0.447): neither has a shell, a header or a title of its own.
    for (const m of [li, code(read('src/components/modals/CsvImportModal.jsx'))]) {
        assert.ok(m.includes("import ImportWindow, { MappingRows, priBtn, secBtn } from './ImportWindow.jsx';") && m.split('<ImportWindow\n').length === 2, 'the one window');
        assert.ok(!/<h2\b|#1c1917', color: ?T\.surface|dragHandleProps\.style/.test(m), 'REGRESSION: a header of its own');
    }
    const iw = code(read('src/components/modals/ImportWindow.jsx'));
    assert.ok(iw.includes("                background: T.surface,\n                borderRadius: '12px',\n") && iw.includes('                border: `1px solid ${T.border}`,\n                display: \'flex\',\n                flexDirection: \'column\',\n'), 'the shell');
    assert.ok(iw.includes("                padding: '16px 20px',\n                background: '#1c1917',\n                color: T.surface,\n"), 'the header band');
    assert.ok(iw.includes("<h2 style={{ margin: 0, fontSize: '15px', fontWeight: '600' }}>{title}</h2>") && li.includes('title="Import Leads from CSV"'), 'the title on the band');
    assert.ok(!li.includes('📥'), 'no emoji in the title');
});

test('the house dialog — the confirm, the coaching note — paints the warm surface, and the legacy .modal class is gone', () => {
    assert.ok(read('src/components/ui/HouseDialog.jsx').includes('background: T.surface, border:'));
    assert.ok(!/\.modal(-overlay)?[ ,{]/.test(read('src/index.css')) && !read('src/index.css').includes('modalSpringIn'), 'REGRESSION: a second dialog box, styled apart from the first');
});

// §0.138 — the rest of the audit's table. These files keep the warm palette's own
// values as literals (a white, a stage colour) — that was not the ask — so the
// rule here is narrower: no TAILWIND value outside an array (a palette) line.
const REST = [
    // ViewingBar.jsx left the list with the file (deleted §0.368: drawn nowhere, imported by nothing — tests/viewing-slice VS4),
    // and QuotaRepCard.jsx with it (deleted §0.371: imported by nothing).
    'src/Tabs/QuotesTab.jsx',
    'src/components/layout/QuickLogFab.jsx', 'src/components/rails/AccountRail.jsx', 'src/components/rails/ContactRail.jsx',
    'src/components/ErrorBoundary.jsx', 'src/components/modals/OpportunityModal.jsx',
    'src/components/modals/ContactMergeReviewModal.jsx', 'src/components/modals/MergeReviewModal.jsx',
    'src/Tabs/ReportsTab.jsx', 'src/components/documents/DocumentUploadRail.jsx', 'src/components/documents/RecordDocuments.jsx',
    'src/components/rails/ActivityRail.jsx', 'src/components/rails/TaskRail.jsx',
];
const TAILWIND = /#(0f172a|1e293b|334155|475569|64748b|94a3b8|cbd5e1|e2e8f0|f1f5f9|f8fafc|44403c|57534e|78716c|a8a29e|dc2626|ef4444|b91c1c|991b1b|f87171|fef2f2|fee2e2|fecaca|fca5a5|10b981|059669|047857|065f46|16a34a|34d399|4ade80|d1fae5|a7f3d0|86efac|bbf7d0|f59e0b|d97706|92400e|78350f|b45309|fef3c7|fffbeb|fde68a|fcd34d|2563eb|1d4ed8|3b82f6|1e40af|1e3a8a|60a5fa|93c5fd|dbeafe|eff6ff|bfdbfe|f3e8ff|7c3aed|6b21a8)\b/i;

test('the thirteen remaining files of the audit’s table (ViewingBar.jsx deleted, §0.368; QuotaRepCard.jsx, §0.371) carry no Tailwind value outside a palette array, and each binds T', () => {
    for (const f of REST) {
        const src = code(read(f));
        // a one-line import from tokens.js, or the documents' multi-line import from './atoms'
        assert.match(src, /import \{[^}]*\bT\b[^}]*\}\s*from\s*'[./a-zA-Z/]+(tokens\.js|atoms(\.jsx)?)';/, `${f} binds T (directly, or with the documents atoms)`);
        const offenders = src.split('\n')
            .map((l, i) => ({ l, n: i + 1 }))
            .filter(({ l }) => TAILWIND.test(l) && !/^\s*(const \w+ = )?\[|\[\s*'#/.test(l) && !/'#[0-9a-f]{6}',\s*'#[0-9a-f]{6}'/i.test(l))
            .map(({ l, n }) => `${n}: ${l.trim().slice(0, 100)}`);
        assert.deepEqual(offenders, [], `${f} has a Tailwind colour again:\n${offenders.join('\n')}`);
    }
});

test('the migration script keeps the data palettes by what the line says, never by line number', () => {
    const s = code(read('scripts/migrate-blue-era.mjs'));
    assert.ok(s.includes('const EXCLUDE_PATTERNS = {') && !s.includes('EXCLUDE_LINES'), 'patterns, not line numbers');
    assert.ok(s.includes("const alpha = hex.length === 8 ? hex.slice(6) : null;"), 'an 8-digit hex keeps its own alpha');
    assert.ok(s.includes("const token = e.split ? (role === 'bg' ? 'ink' : 'info') : e.token;"), 'blue by role');
    assert.ok(s.includes('for (const file of FILES.filter((f) => fs.existsSync(path.join(ROOT, f)))) {'), 'a rerun skips the two files D8 deleted, and keeps them listed as the §0.136 record');
});
