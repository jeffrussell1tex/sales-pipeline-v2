// touchDrag.js — a card dragged by a finger (state §0.374; guide §18b142 rule 2; Jeff, 15 Dec, Q14: "Long press"). Hold a
// card still for HOLD_MS, then drag; a finger that moves first scrolls the board, as it always did. A hold let go where it
// began moves nothing, and scrolls nothing: a card near the board's side would have another column come under a still finger.
//
// Native listeners on the board, not React's: React's touchmove is passive, so it could not stop the board scrolling under
// the drag, and the column's touchend landed the card where the finger began. Pure of React; the clock is handed in by tests.
export const HOLD_MS = 500;
export const SLOP_PX = 10;    // a finger is never quite still
export const EDGE_PX = 48;    // held this near the board's side, the board scrolls under the drag
const EDGE_STEP = 12, EDGE_MS = 30;
const CLOCK = { set: (f, ms) => setTimeout(f, ms), clear: (t) => clearTimeout(t), every: (f, ms) => setInterval(f, ms), stop: (t) => clearInterval(t) };

// How far the board scrolls for a finger at x: toward the side it is held near, else none.
export const edgeStep = (x, { left, right }) => (x < left + EDGE_PX ? -EDGE_STEP : x > right - EDGE_PX ? EDGE_STEP : 0);

// `on`: cardAt(node) -> the card a press would drag, or null; start(card); over({ x, y }); drop({ x, y }); cancel().
// Returns the function that takes the listeners off.
export function attachTouchDrag(board, on, clock = CLOCK) {
    let press = null;   // { card, target, at, point, timer, loop, dragging, moved }

    const forget = () => {
        if (!press) return null;
        const was = press;
        press = null;
        clock.clear(was.timer);
        clock.stop(was.loop);
        was.target.removeEventListener('touchend', onEnd);
        was.target.removeEventListener('touchcancel', onCancel);
        return was;
    };
    const onCancel = () => { if (forget()?.dragging) on.cancel(); };

    const begin = () => {
        press.dragging = true;
        on.start(press.card);
        on.over(press.point);
        press.loop = clock.every(() => {
            if (!press.moved) return;
            const step = edgeStep(press.point.x, board.getBoundingClientRect());
            if (step) { board.scrollLeft += step; on.over(press.point); }
        }, EDGE_MS);
    };

    const onStart = (e) => {
        if (press || e.touches.length !== 1) { onCancel(); return; }   // a second finger ends it: nothing moves
        const card = on.cardAt(e.target);
        if (!card) return;
        const { clientX: x, clientY: y } = e.touches[0];
        press = { card, target: e.target, at: { x, y }, point: { x, y }, dragging: false, moved: false, loop: null };
        press.timer = clock.set(begin, HOLD_MS);
        // The touch's own node hears its end even once the list drew the card elsewhere; the board would not.
        e.target.addEventListener('touchend', onEnd);
        e.target.addEventListener('touchcancel', onCancel);
    };
    const onMove = (e) => {
        if (!press) return;
        const { clientX: x, clientY: y } = e.touches[0];
        const far = Math.hypot(x - press.at.x, y - press.at.y) > SLOP_PX;
        if (!press.dragging) { if (far) forget(); return; }
        if (e.cancelable) e.preventDefault();   // the board stays still under the drag
        press.moved ||= far;
        press.point = { x, y };
        on.over(press.point);
    };
    function onEnd(e) {
        const was = forget();
        if (!was?.dragging) return;
        if (e.cancelable) e.preventDefault();   // no click follows: the deal's window stays shut
        if (was.moved && was.target.isConnected) on.drop(was.point); else on.cancel();   // a card drawn anew mid-drag: where the finger is, is not known
    }
    // A hold also asks the browser for its own drag, or its menu: the press is this one's.
    const onOwn = (e) => { if (press) { e.preventDefault(); e.stopPropagation(); } };

    board.addEventListener('touchstart', onStart, { passive: true });
    board.addEventListener('touchmove', onMove, { passive: false });
    board.addEventListener('dragstart', onOwn, true);
    board.addEventListener('contextmenu', onOwn, true);
    return () => {
        onCancel();
        board.removeEventListener('touchstart', onStart);
        board.removeEventListener('touchmove', onMove);
        board.removeEventListener('dragstart', onOwn, true);
        board.removeEventListener('contextmenu', onOwn, true);
    };
}
