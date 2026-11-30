// boardDrop.js — the column a drop on the Pipeline board lands in (state §0.312; Jeff, 30 Nov: "A user needs to be
// able to drag a deal anywhere on the screen and drop it in a new column and have it commit"). Pure: no React, no
// document — the board hands the pointer, its own box and its columns' boxes, in the order drawn.
//
// Only a column's own box took a drop: the empty board under a short column, the gaps between columns, the page's
// margins and the window under the board drew the no-drop circle and sent nothing (§0.300's dev check, 29-30 Nov).
// Now a drop anywhere at or under the board's top lands in the column under the pointer by x: any height, across the
// whole window; a gap, or a margin, the nearer column's (a tie the left one's). Above the board's top — the page's
// header and its toolbar — is no column: a release there sends nothing, as a cancel.

// The index of the column under x: the box that holds it, else the nearest by its edge; a box with nothing of it in view
// (no width: its right at or before its left — a column scrolled just to the board's edge clips to none) is no column; -1 for no box or no x. (x, rects: [{ left, right }]) => number.
export function columnAt(x, rects) {
    if (!Number.isFinite(x) || !Array.isArray(rects)) return -1;
    let best = -1, gap = Infinity;
    rects.forEach((r, i) => {
        if (!r || !(r.right > r.left)) return;
        const d = x < r.left ? r.left - x : x > r.right ? x - r.right : 0;
        if (d < gap) { gap = d; best = i; }
    });
    return best;
}

// The stage a drop at x lands in: the column under it, while its stage is one of the org's — a column drawn for a
// stage off the list (a deal still in it) takes none (§0.299, guide §18b142 rule 2). Boxes and columns that do not
// pair one for one are a board not as drawn: none. (x, rects, drawn, stages) => string | null.
export function dropStageAt(x, rects, drawn, stages) {
    if (!Array.isArray(rects) || !Array.isArray(drawn) || rects.length !== drawn.length || !Array.isArray(stages)) return null;
    const i = columnAt(x, rects);
    const stage = i < 0 ? null : drawn[i];
    return stage && stages.includes(stage) ? stage : null;
}

// The stage a drop at a point on the screen lands in: none above the board's top, else the column under its x — each
// column as much of it as the board shows (the board scrolls sideways: a column scrolled out of view takes none, a
// margin beside it the nearest column in view). ({ x, y }, board: { top, left, right }, rects, drawn, stages) => string | null.
export function dropStageAtPoint(point, board, rects, drawn, stages) {
    if (!point || !board || !Number.isFinite(point.y) || !Number.isFinite(board.top) || point.y < board.top) return null;
    if (!Number.isFinite(board.left) || !Number.isFinite(board.right) || !Array.isArray(rects)) return null;
    const shown = rects.map((r) => r && { left: Math.max(r.left, board.left), right: Math.min(r.right, board.right) });
    return dropStageAt(point.x, shown, drawn, stages);
}
