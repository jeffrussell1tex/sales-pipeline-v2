import { useState, useRef, useCallback, useEffect } from 'react';

/**
 * useDraggable — drag-to-move hook for modals and panels.
 *
 * Works identically on desktop (mouse) and mobile (touch).
 *
 * Desktop: mousemove/mouseup on document capture phase.
 * Mobile:  touchmove/touchend on document, using touches[0].
 *
 * Scroll vs drag conflict:
 * - Drag only fires from the drag handle element (the dark header bar).
 * - Scroll fires from the body div.
 * - They are on different elements so they never conflict.
 * - The non-passive touchmove listener on the container blocks scroll
 *   bleed-through to the page behind, but only when the touch target
 *   is NOT inside a scrollable child that still has scroll room.
 *
 * Panels start centred and can be freely moved and resized on both
 * desktop and mobile. A snap-back clamp on drag-end keeps at least
 * MARGIN px of the panel header visible on screen.
 */

// A window's size on this screen: never wider or taller than it, a margin left round it (state §0.372) — the deal window
// opened 1100 wide on any screen, its × and its right side past the edge of a narrower one.
const SCREEN_MARGIN = 16;
const theScreen = () => ({ innerWidth: window.innerWidth, innerHeight: window.innerHeight });
const roomOf = (n) => (Number.isFinite(n) ? n - SCREEN_MARGIN : Infinity);
export const fitsScreen = ({ w, h }, screen) => ({ w: Math.min(w, roomOf(screen.innerWidth)), h: Math.min(h, roomOf(screen.innerHeight)) });
// Where a window stands after the screen changed: moved in as far as it fits, its header never above the top.
export const keptOnScreen = (pos, { w, h }, screen) => {
    const fit = fitsScreen({ w, h }, screen), edge = SCREEN_MARGIN / 2;
    return { x: Math.max(edge, Math.min(pos.x, screen.innerWidth - fit.w - edge)), y: Math.max(edge, Math.min(pos.y, screen.innerHeight - fit.h - edge)) };
};

// The draggable windows' band, on every screen (state §0.403; Jeff, 15 Dec, Q43 A: always under the task popups, 10050).
// The windows open now, each by its own setZIndex, in the order opened: each stands two above the one under it, its click
// catcher on the step between, so no press reaches a window under another. The last is on top: the one an Escape is for.
const WINDOW_Z = 10000;
let openWindows = [];
const stackWindows = (list) => { openWindows = list; list.forEach((setZ, i) => setZ(WINDOW_Z + 2 * i)); };

// Whether a box that scrolls on this axis has room left the way the finger moves.
const hasRoom = (overflow, by, at, most) => (overflow === 'auto' || overflow === 'scroll') && ((by < 0 && at < most - 1) || (by > 0 && at > 0));

export function useDraggable({ transparent = false } = {}) {
    const [pos, setPos]               = useState(null);
    const [zIndex, setZIndex]         = useState(WINDOW_Z);
    const [isDragging, setIsDragging] = useState(false);
    const dragging     = useRef(false);
    const dragState    = useRef({ startClient: { x: 0, y: 0 }, startPos: { x: 0, y: 0 } });
    const containerRef = useRef(null);
    const posRef       = useRef(null);

    // Opened over every window open (state §0.252, §0.386), and out of the stack once closed; `onTop` is asked at key time.
    useEffect(() => {
        stackWindows([...openWindows, setZIndex]);
        return () => stackWindows(openWindows.filter((w) => w !== setZIndex));
    }, []);
    const onTop = useCallback(() => openWindows[openWindows.length - 1] === setZIndex, []);

    // Track viewport resize (e.g. device rotation)
    useEffect(() => {
        const onResize = () => {
            const el = containerRef.current;
            if (el && !dragging.current) setPos((p) => p && keptOnScreen(p, { w: el.offsetWidth, h: el.offsetHeight }, theScreen()));
        };
        window.addEventListener('resize', onResize);
        return () => window.removeEventListener('resize', onResize);
    }, []);

    // Prevent background page scrolling when touching inside the panel.
    // Non-passive so preventDefault() is honoured on iOS/Android.
    // Allows scroll only when touch target is inside a scrollable child
    // that still has room to scroll in the touch direction.
    useEffect(() => {
        const el = containerRef.current;
        if (!el) return;
        let x = 0, y = 0;   // where the finger came down

        const onTouchMove = (e) => {
            // If a drag is in progress from the handle, always block page scroll
            if (dragging.current) { e.preventDefault(); return; }

            const dx = e.touches[0].clientX - x, dy = e.touches[0].clientY - y;
            for (let node = e.target; node && node !== el; node = node.parentNode) {
                const style = window.getComputedStyle(node);
                if (hasRoom(style.overflowY, dy, node.scrollTop, node.scrollHeight - node.clientHeight)) return;
                // A wide table's, only when the finger moves more across than down (state §0.403): a slant at the end of
                // a list would else scroll the page behind.
                if (Math.abs(dx) > Math.abs(dy) && hasRoom(style.overflowX, dx, node.scrollLeft, node.scrollWidth - node.clientWidth)) return;
            }
            e.preventDefault();
        };

        const onTouchStart = (e) => { x = e.touches[0].clientX; y = e.touches[0].clientY; };

        el.addEventListener('touchmove',  onTouchMove,  { passive: false });
        el.addEventListener('touchstart', onTouchStart, { passive: true  });
        return () => {
            el.removeEventListener('touchmove',  onTouchMove);
            el.removeEventListener('touchstart', onTouchStart);
        };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => { posRef.current = pos; }, [pos]);

    // Centre on first paint via rAF measurement.
    // On mobile, clamp initial size so panel fits within viewport.
    useEffect(() => {
        if (pos !== null) return;
        const id = requestAnimationFrame(() => {
            const el = containerRef.current;
            if (el) {
                const rect = el.getBoundingClientRect();
                const vw = window.innerWidth;
                const vh = window.innerHeight;
                const w  = Math.min(rect.width,  vw - 16);
                const h  = Math.min(rect.height, vh - 16);
                const x  = Math.round((vw - w) / 2);
                const y  = Math.round((vh - h) / 2);
                setPos({ x, y });
                posRef.current = { x, y };
            } else {
                const fallback = {
                    x: Math.max(8, Math.round(window.innerWidth  * 0.5 - 300)),
                    y: Math.max(8, Math.round(window.innerHeight * 0.5 - 240)),
                };
                setPos(fallback);
                posRef.current = fallback;
            }
        });
        return () => cancelAnimationFrame(id);
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // ── Shared drag logic ────────────────────────────────────────────────────
    const startDrag = useCallback((clientX, clientY) => {
        const cur = posRef.current || { x: 0, y: 0 };
        dragging.current = true;
        setIsDragging(true);
        dragState.current = {
            startClient: { x: clientX, y: clientY },
            startPos:    { x: cur.x,   y: cur.y   },
        };
        document.body.style.userSelect = 'none';
    }, []);

    const moveDrag = useCallback((clientX, clientY) => {
        if (!dragging.current) return;
        const nx = dragState.current.startPos.x + clientX - dragState.current.startClient.x;
        const ny = dragState.current.startPos.y + clientY - dragState.current.startClient.y;
        setPos({ x: nx, y: ny });
        posRef.current = { x: nx, y: ny };
    }, []);

    const endDrag = useCallback(() => {
        if (!dragging.current) return;
        dragging.current = false;
        setIsDragging(false);
        document.body.style.userSelect = '';

        // Snap back so at least MARGIN px of the header remains on-screen
        setPos(current => {
            if (!current) return current;
            const el     = containerRef.current;
            const W      = el ? el.offsetWidth  : 400;
            const H      = el ? el.offsetHeight : 300;
            const vw     = window.innerWidth;
            const vh     = window.innerHeight;
            const MARGIN = 60;
            let { x, y } = current;
            x = Math.min(x, vw - MARGIN);
            x = Math.max(x, MARGIN - W);
            y = Math.min(y, vh - MARGIN);
            y = Math.max(y, 0);
            return { x, y };
        });
    }, []);

    // ── Mouse drag ───────────────────────────────────────────────────────────
    const onMouseDown = useCallback((e) => {
        if (e.button !== 0) return;
        if (e.target.closest('button, input, select, textarea, a, [role="button"]')) return;
        e.preventDefault();
        startDrag(e.clientX, e.clientY);

        const onMove = (ev) => moveDrag(ev.clientX, ev.clientY);
        const onUp   = () => {
            endDrag();
            document.removeEventListener('mousemove', onMove, true);
            document.removeEventListener('mouseup',   onUp,   true);
        };
        document.addEventListener('mousemove', onMove, true);
        document.addEventListener('mouseup',   onUp,   true);
    }, [startDrag, moveDrag, endDrag]);

    // ── Touch drag ───────────────────────────────────────────────────────────
    const onTouchStart = useCallback((e) => {
        if (e.target.closest('button, input, select, textarea, a, [role="button"]')) return;
        if (e.touches.length !== 1) return;
        e.preventDefault(); // Prevent page scroll while dragging handle
        startDrag(e.touches[0].clientX, e.touches[0].clientY);

        const onMove = (ev) => {
            if (ev.touches.length !== 1) return;
            moveDrag(ev.touches[0].clientX, ev.touches[0].clientY);
        };
        const onEnd = () => {
            endDrag();
            document.removeEventListener('touchmove',   onMove, true);
            document.removeEventListener('touchend',    onEnd,  true);
            document.removeEventListener('touchcancel', onEnd,  true);
        };
        document.addEventListener('touchmove',   onMove, { passive: false, capture: true });
        document.addEventListener('touchend',    onEnd,  true);
        document.addEventListener('touchcancel', onEnd,  true);
    }, [startDrag, moveDrag, endDrag]);

    // ── Style objects ────────────────────────────────────────────────────────
    const dragContainerStyle = pos === null
        ? { position: 'fixed', visibility: 'hidden', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex }
        : { position: 'fixed', left: pos.x, top: pos.y, transform: 'none', margin: 0, zIndex };

    const overlayStyle = {
        position:      'fixed',
        inset:         0,
        background:    transparent ? 'transparent' : 'rgba(0,0,0,0.45)',
        zIndex:        zIndex - 1,
        pointerEvents: 'none',
        transition:    'background 200ms',
    };

    const clickCatcherStyle = {
        position:      'fixed',
        inset:         0,
        zIndex:        zIndex - 1,
        background:    'transparent',
        pointerEvents: isDragging || transparent ? 'none' : 'auto',
    };

    const dragHandleProps = {
        onMouseDown,
        onTouchStart,
        style: {
            cursor:      isDragging ? 'grabbing' : 'grab',
            userSelect:  'none',
            touchAction: 'none', // Tell browser we're handling touch ourselves
        },
    };

    const dragOffsetStyle = dragContainerStyle;

    const clickCatcherProps = { style: clickCatcherStyle };

    return {
        dragHandleProps,
        dragOffsetStyle,
        dragContainerStyle,
        overlayStyle,
        clickCatcherStyle,
        clickCatcherProps,
        isDragging,
        containerRef,
        zIndex,
        onTop,
    };
}


/**
 * useResizable — 4-corner resize via mouse and touch.
 * Document capture-phase listeners work across screen boundaries.
 * The size answered is the one asked for, as far as the screen holds it: a screen made wider again gives it back (§0.372).
 */
export function useResizable(initialW, initialH, minW = 400, minH = 320) {
    const [asked, setSize] = useState({ w: initialW, h: initialH });
    const [, setScreen] = useState('');   // draws the window again when the screen's size changes
    const size        = fitsScreen(asked, theScreen());
    const resizing    = useRef(false);
    const resizeState = useRef({});
    const sizeRef     = useRef(size);

    useEffect(() => { sizeRef.current = size; }, [size.w, size.h]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        const onScreen = () => setScreen(`${window.innerWidth}x${window.innerHeight}`);
        window.addEventListener('resize', onScreen);
        return () => window.removeEventListener('resize', onScreen);
    }, []);

    // ── Shared resize logic ──────────────────────────────────────────────────
    const startResize = (direction, clientX, clientY) => {
        if (resizing.current) return;
        resizing.current = true;
        document.body.style.userSelect = 'none';
        resizeState.current = {
            direction,
            startX: clientX,
            startY: clientY,
            startW: sizeRef.current.w,
            startH: sizeRef.current.h,
        };
    };

    const doResize = (clientX, clientY) => {
        if (!resizing.current) return;
        const { direction: dir, startX, startY, startW, startH } = resizeState.current;
        const dx = clientX - startX;
        const dy = clientY - startY;
        let newW = startW;
        let newH = startH;
        if (dir.includes('e')) newW = Math.max(minW, startW + dx);
        if (dir.includes('w')) newW = Math.max(minW, startW - dx);
        if (dir.includes('s')) newH = Math.max(minH, startH + dy);
        if (dir.includes('n')) newH = Math.max(minH, startH - dy);
        const next = fitsScreen({ w: newW, h: newH }, theScreen());
        setSize(next);
        sizeRef.current = next;
    };

    const endResize = () => {
        resizing.current = false;
        document.body.style.userSelect = '';
    };

    const getResizeHandleProps = useCallback((direction) => ({
        // ── Mouse ──
        onMouseDown: (e) => {
            e.preventDefault();
            e.stopPropagation();
            startResize(direction, e.clientX, e.clientY);

            const onMove = (ev) => doResize(ev.clientX, ev.clientY);
            const onUp   = () => {
                endResize();
                document.removeEventListener('mousemove', onMove, true);
                document.removeEventListener('mouseup',   onUp,   true);
            };
            document.addEventListener('mousemove', onMove, true);
            document.addEventListener('mouseup',   onUp,   true);
        },
        // ── Touch ──
        onTouchStart: (e) => {
            if (e.touches.length !== 1) return;
            e.preventDefault();
            e.stopPropagation();
            startResize(direction, e.touches[0].clientX, e.touches[0].clientY);

            const onMove = (ev) => {
                if (ev.touches.length !== 1) return;
                doResize(ev.touches[0].clientX, ev.touches[0].clientY);
            };
            const onEnd = () => {
                endResize();
                document.removeEventListener('touchmove',   onMove, true);
                document.removeEventListener('touchend',    onEnd,  true);
                document.removeEventListener('touchcancel', onEnd,  true);
            };
            document.addEventListener('touchmove',   onMove, { passive: false, capture: true });
            document.addEventListener('touchend',    onEnd,  true);
            document.addEventListener('touchcancel', onEnd,  true);
        },
        style: { touchAction: 'none' },
    }), [minW, minH]); // eslint-disable-line react-hooks/exhaustive-deps

    return { size, getResizeHandleProps };
}
