// tests/board-drop.test.mjs
//
// A drop anywhere on the screen at or under the Pipeline board's top lands in the column under the pointer (state
// §0.312; Jeff, 30 Nov: "A user needs to be able to drag a deal anywhere on the screen and drop it in a new column and
// have it commit"). Found by §0.300's dev check (29-30 Nov, Jeff's Chrome, a read-only logger): only a column's own
// box — its header and its cards — took a drop; the empty board under a short column, the 10 px gaps, the page's
// margins and the window under the board called no preventDefault, so the browser drew the no-drop circle and a
// release there sent nothing (25 of 56 points on Jeff's path, 56 of 102 on Karen's).
//
// The column is read by the pointer (src/utils/boardDrop.js — RUN here): above the board's top none (a cancel); at or
// under it the column under x, any height, across the whole window — a gap or a margin the nearer column's; a column
// for a stage off the org's list takes none (§0.299, guide §18b142 rule 2). The board hears the drag on the document
// while a deal of its own is dragged; no column holds a mouse drop of its own (one drop, one PUT); the touch path is as
// it was (OPEN_ITEMS §4.2). Source scans for the board (§18b23).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { columnAt, dropStageAt, dropStageAtPoint } from '../src/utils/boardDrop.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const code = (src) => src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
const count = (s, x) => s.split(x).length - 1;

// The board as Jeff's Chrome drew it (30 Nov): its top at 287, columns 200 wide from x 72, 10 apart.
const rect = (left) => ({ left, right: left + 200, top: 287, bottom: 478 });
const RECTS = [rect(72), rect(282), rect(492)];
const BOARD = { top: 287, bottom: 502, left: 48, right: 1656 };

test('RUN: the column under the pointer by x — inside, a gap split at its middle, the margins, past the last', () => {
    assert.deepEqual([100, 72, 272, 282, 300, 482, 600, 692].map((x) => columnAt(x, RECTS)), [0, 0, 0, 1, 1, 1, 2, 2], 'inside a column, its edges included');
    // The gap 272-282: its middle is 277, both 5 px off — a tie goes to the left one.
    assert.deepEqual([273, 276, 277, 278, 281].map((x) => columnAt(x, RECTS)), [0, 0, 0, 1, 1], 'a gap is the nearer column\'s');
    assert.deepEqual([0, 48, 71].map((x) => columnAt(x, RECTS)), [0, 0, 0], 'left of the first: the first');
    assert.deepEqual([693, 716, 5000].map((x) => columnAt(x, RECTS)), [2, 2, 2], 'right of the last: the last');
    assert.equal(columnAt(100, []), -1, 'no column, none');
    assert.equal(columnAt(0, [{ left: 10, right: 5 }, RECTS[1]]), 1, 'a box with nothing of it in view is no column: the next one in view');
    assert.equal(columnAt(0, [null, RECTS[1]]), 1);
    assert.equal(columnAt(0, [{ left: 10, right: 5 }]), -1, 'none in view, none');
    assert.equal(columnAt(0, [{ left: 48, right: 48 }, RECTS[1]]), 1, 'REGRESSION (§0.312 record check): a box of no width — a column scrolled just to the board\'s edge — is no column');
    assert.equal(columnAt(Number.NaN, RECTS), -1, 'no pointer, none');
    assert.equal(columnAt(undefined, RECTS), -1);
    assert.equal(columnAt(100, null), -1);
});

test('RUN: the stage a drop lands in — the org\'s only; a column off the list takes none; a board not as drawn, none', () => {
    const stages = ['Qualification', 'Discovery', 'Closed Won', 'Closed Lost'];
    const drawn = ['Qualification', 'Discovery', 'Old stage'];   // a deal sits in a stage the org has not: drawn, never dropped on
    assert.equal(dropStageAt(100, RECTS, drawn, stages), 'Qualification');
    assert.equal(dropStageAt(276, RECTS, drawn, stages), 'Qualification');
    assert.equal(dropStageAt(278, RECTS, drawn, stages), 'Discovery');
    assert.equal(dropStageAt(400, RECTS, drawn, stages), 'Discovery');
    assert.equal(dropStageAt(487, RECTS, drawn, stages), 'Discovery', 'the gap\'s middle beside the column off the list: a tie goes left');
    assert.equal(dropStageAt(488, RECTS, drawn, stages), null, 'REGRESSION (§0.299): past the middle the column off the list is nearer — none');
    assert.equal(dropStageAt(600, RECTS, drawn, stages), null, 'REGRESSION (§0.299): a column off the org\'s list is drawn, never dropped on');
    assert.equal(dropStageAt(5000, RECTS, drawn, stages), null, 'past it, the same');
    assert.equal(dropStageAt(600, RECTS, ['Qualification', 'Discovery', 'Closed Won'], stages), 'Closed Won', 'a close on the list takes a drop');
    // The board's children are its columns, in the order drawn — a count that differs is a board not as drawn: none.
    assert.equal(dropStageAt(100, RECTS.slice(0, 2), drawn, stages), null, 'fewer boxes than columns: none');
    assert.equal(dropStageAt(100, RECTS, drawn.slice(0, 2), stages), null, 'more boxes than columns: none');
    assert.equal(dropStageAt(100, null, drawn, stages), null, 'no boxes: none');
    assert.equal(dropStageAt(100, RECTS, null, stages), null, 'no columns: none');
    assert.equal(dropStageAt(100, RECTS, drawn, []), null, 'no stage list, none');
    assert.equal(dropStageAt(100, RECTS, drawn, null), null);
});

test('RUN: a drop anywhere at or under the board\'s top lands by x, across the whole window; above it, none', () => {
    const stages = ['Qualification', 'Discovery', 'Proposal'];
    const drawn = ['Qualification', 'Discovery', 'Proposal'];
    const at = (x, y) => dropStageAtPoint({ x, y }, BOARD, RECTS, drawn, stages);
    assert.deepEqual([at(100, 287), at(400, 300), at(600, 478)], ['Qualification', 'Discovery', 'Proposal'], 'over the columns, the board\'s top line included');
    assert.deepEqual([at(400, 700), at(400, 1200), at(400, 5000)], ['Discovery', 'Discovery', 'Discovery'], 'REGRESSION (§0.312): under a short column and under the board, down the window — the column above');
    assert.deepEqual([at(277, 900), at(278, 900)], ['Qualification', 'Discovery'], 'a gap, at any height, the nearer column\'s');
    assert.deepEqual([at(0, 600), at(30, 400)], ['Qualification', 'Qualification'], 'the page\'s left margin: the first column');
    assert.deepEqual([at(1600, 600), at(1900, 300)], ['Proposal', 'Proposal'], 'right of the board, out to the window\'s edge: the last column');
    assert.deepEqual([at(400, 286), at(400, 100), at(400, 0), at(400, -50)], [null, null, null, null], 'above the board\'s top — the header and its toolbar — none: a release there is a cancel');
    assert.equal(at(400, Number.NaN), null, 'no pointer, none');
    assert.equal(dropStageAtPoint(null, BOARD, RECTS, drawn, stages), null);
    assert.equal(dropStageAtPoint({ x: 400, y: 600 }, null, RECTS, drawn, stages), null, 'no board, none');
    assert.equal(dropStageAtPoint({ x: 400, y: 600 }, { top: Number.NaN }, RECTS, drawn, stages), null);
    // A page scrolled down: the board's top above the window — every point on the screen is under it.
    assert.equal(dropStageAtPoint({ x: 400, y: 10 }, { ...BOARD, top: -300 }, RECTS, drawn, stages), 'Discovery');
    assert.equal(dropStageAtPoint({ x: 400, y: 600 }, { top: 287 }, RECTS, drawn, stages), null, 'a board with no sides, none');
});

test('RUN: a board scrolled sideways — a column out of view takes no drop; a margin beside it, the nearest column in view (the review, §0.312)', () => {
    // The board 48-700, scrolled 234 px: Qualification wholly off its left, Contracts half shown, Closed Won off its right.
    const stages = ['Qualification', 'Discovery', 'Evaluation', 'Proposal', 'Contracts', 'Closed Won'];
    const board = { top: 287, left: 48, right: 700 };
    const scrolled = [-162, 48, 258, 468, 678, 888].map(rect);
    const at = (x) => dropStageAtPoint({ x, y: 600 }, board, scrolled, stages, stages);
    assert.deepEqual([at(0), at(20), at(47)], ['Discovery', 'Discovery', 'Discovery'], 'REGRESSION (§0.312 review): the left margin beside a scrolled board took the column scrolled out of view');
    assert.deepEqual([at(100), at(300), at(500)], ['Discovery', 'Evaluation', 'Proposal'], 'the columns in view');
    assert.deepEqual([at(690), at(700)], ['Contracts', 'Contracts'], 'a column half in view, by its half in view');
    assert.deepEqual([at(701), at(760), at(900), at(1900)], ['Contracts', 'Contracts', 'Contracts', 'Contracts'], 'REGRESSION (§0.312 review): the right margin took Closed Won, out of view — the nearest column in view');
    assert.equal(dropStageAtPoint({ x: 300, y: 600 }, board, null, stages, stages), null, 'no boxes, none');
    // Scrolled 224 px: Qualification's right edge sits on the board's left edge — clipped to no width, out of view.
    const edge = [-152, 58, 268, 478, 688, 898].map(rect);
    assert.deepEqual([20, 47, 52].map((x) => dropStageAtPoint({ x, y: 600 }, board, edge, stages, stages)), ['Discovery', 'Discovery', 'Discovery'], 'REGRESSION (§0.312 record check): a column scrolled just to the board\'s edge took the margin\'s drop');
});

test('the board hears the drag on the document while a deal of its own is dragged; no column holds a mouse drop', () => {
    const k = code(read('src/components/KanbanView.jsx'));
    assert.equal(count(k, "import { dropStageAtPoint } from '../utils/boardDrop.js';"), 1);
    // Since §0.386 the drop is taken once more by itself, when the Closed Won reason is answered — never by a drag event.
    assert.equal(count(k, 'handleKanbanDrop(toStage, reason, { oppId: drag.oppId, fromStage: now.stage });'), 1);
    assert.equal(count(k, '    const boardRef = React.useRef(null);\n    const dragRef = React.useRef(null);\n'), 1, 'refs that live as long as the board');
    assert.equal(count(k, '    dragRef.current = { drawn: visibleStages, listed: dropStagesOf(stages), over: setKanbanDragOver, drop: handleKanbanDrop, end: setKanbanDragging };'), 1, 'the columns as drawn and the org\'s list (§0.299), read fresh each drag event');
    const fx = k.slice(k.indexOf('    React.useEffect(() => {\n        if (!kanbanDragging) return undefined;'), k.indexOf('    }, [kanbanDragging]);'));
    assert.ok(k.includes('    React.useEffect(() => {\n        if (!kanbanDragging) return undefined;') && k.includes('    }, [kanbanDragging]);') && fx.length > 0, 'only while a deal of this board is dragged — a file from outside meets no listener');
    for (const x of [
        "        const stageAt = (e) => ([...(e.dataTransfer?.types || [])].includes('Files') ? null : stageUnder(e.clientX, e.clientY));",
        '        const onOver = (e) => { const stage = stageAt(e); dragRef.current.over(stage); if (stage) e.preventDefault(); };',
        '        const onDrop = (e) => { const stage = stageAt(e); if (!stage) return; e.preventDefault(); dragRef.current.drop(stage); };',
        "        document.addEventListener('dragover', onOver);\n        document.addEventListener('drop', onDrop);\n        document.addEventListener('dragend', endDrag);\n",
        // The removals are what the effect hands back: a drag's listeners leave with it (the review: two drops, two PUTs).
        "        return () => {\n            document.removeEventListener('dragover', onOver);\n            document.removeEventListener('drop', onDrop);\n            document.removeEventListener('dragend', endDrag);\n        };\n",
    ]) assert.equal(count(fx, x), 1, x);
    // One reading of the board for the mouse and the finger (state §0.374; run in tests/touch-drag.test.mjs).
    assert.equal(count(k, "    const stageUnder = React.useCallback((x, y) => {\n        const el = boardRef.current;\n        const layer = el && document.elementFromPoint(x, y);\n        if (!el || (layer && !el.contains(layer) && inFixedLayer(layer))) return null;\n        const { drawn, listed } = dragRef.current;\n        return dropStageAtPoint({ x, y }, el.getBoundingClientRect(), [...el.children].map((c) => c.getBoundingClientRect()), drawn, listed);\n    }, []);\n    const endDrag = React.useCallback(() => { dragRef.current.over(null); dragRef.current.end(null); }, []);\n"), 1);
    // A release over a layer drawn over the page — a popup, a window — moves no deal behind it (the review, §0.312).
    assert.equal(count(k, "const inFixedLayer = (node) => {\n    for (let n = node; n && n !== document.body; n = n.parentElement) if (getComputedStyle(n).position === 'fixed') return true;\n    return false;\n};"), 1, 'at module scope');
    // The highlight follows the pointer: a column off the list, or above the board, clears it (the review, §0.312).
    assert.ok(!fx.includes('if (!stage) return; dragRef.current.over'), 'REGRESSION (§0.312 review): the last column stayed lit over a column that takes no drop');
    // The board's children are its columns, in the order drawn: the board holds the map and nothing else.
    assert.equal(count(k, '        <div ref={boardRef} style={{'), 1);
    assert.ok(k.includes('        <div ref={boardRef} style={{') && k.indexOf('            {visibleStages.map(stage => {') > k.indexOf('        <div ref={boardRef} style={{'), 'the map inside the board');
    assert.ok(/\n {12}\}\)\}\n {8}<\/div>\n {4}\);\n\}\n*$/.test(k), 'the map is the board\'s last child, and the board the view\'s last element');
    const boardOpen = k.slice(k.indexOf('        <div ref={boardRef} style={{'), k.indexOf('            {visibleStages.map(stage => {'));
    assert.ok(!/\n {12}[{<]/.test(boardOpen.slice(boardOpen.indexOf('}}>'))), 'nothing before the map inside the board');
    // One drop, one PUT: no element holds a mouse drop handler of its own.
    for (const x of ['onDragOver={', 'onDrop={', 'onDragLeave={', 'onDragEnter={', 'onTouchStart={', 'onTouchMove={', 'onTouchEnd={']) assert.equal(count(k, x), 0, `REGRESSION (§0.312): ${x} — a column's would take a drop the document's handler takes too`);
    assert.equal(count(k, 'handleKanbanDrop('), 1, 'the mouse and the finger both go through dragRef (§0.374); the one call is the drop taken again when the Closed Won reason is answered (§0.386, above)');
});

test('the suites: this file is graded by the harness', () => {
    // The SUITES value itself, never the whole harness: a comment there naming this file met the old pin (§0.204 review P1).
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/board-drop.test.mjs'), 'SUITES runs this file');
});
