import { useState, useRef, useCallback, useEffect } from 'react';
import { topWindow } from '../utils/draggableOrder';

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

let _globalZ = 10000;
function nextZ() { return ++_globalZ; }

// The draggable windows open now, each by its container (state §0.252): an Escape is the one drawn on top's —
// highest z, else later in the page (src/utils/draggableOrder.js) — read at key time, never a render's copy: a
// press on another window's header raises it without rendering this one.
const OPEN_WINDOWS = new Set();
const zOf = (el) => {
    const z = Number(el.style && el.style.zIndex);
    return Number.isFinite(z) ? z : 0;
};
const follows = (a, b) => !!(b.compareDocumentPosition(a) & 4);   // Node.DOCUMENT_POSITION_FOLLOWING
export function windowOnTop(containerRef) {
    const el = containerRef && containerRef.current;
    if (!el) return false;
    const open = [...OPEN_WINDOWS].map((r) => r.current).filter((e) => e && e.isConnected).map((e) => ({ el: e, z: zOf(e) }));
    return topWindow(open, follows) === el;
}

function isMobileViewport() {
    return window.innerWidth <= 640;
}

export function useDraggable({ transparent = false } = {}) {
    const [pos, setPos]               = useState(null);
    const [zIndex, setZIndex]         = useState(10000);
    const [isDragging, setIsDragging] = useState(false);
    const [mobile, setMobile]         = useState(() => isMobileViewport());
    const [openedOver, setOpenedOver] = useState(false);   // opened while another window was open (state §0.386)
    const dragging     = useRef(false);
    const dragState    = useRef({ startClient: { x: 0, y: 0 }, startPos: { x: 0, y: 0 } });
    const containerRef = useRef(null);
    const posRef       = useRef(null);

    // This window among the draggables open (state §0.252), while it is mounted; `onTop` asks, at key time, whether
    // it is the one drawn on top — the one an Escape is for.
    useEffect(() => {
        // A window opened while another is open starts above it: every window started at 10000, so one opened after
        // another was raised (its header pressed) drew under it — "+ New Rep"'s user window, under its deal window.
        if (OPEN_WINDOWS.size > 0) setZIndex(nextZ());
        // On a phone too (state §0.386): every window stood at one z there, so one opened over another drew in page
        // order — the Closed Won reason under the deal window's taps, which sent a second move.
        if (OPEN_WINDOWS.size > 0) setOpenedOver(true);
        OPEN_WINDOWS.add(containerRef);
        return () => { OPEN_WINDOWS.delete(containerRef); };
    }, []);
    const onTop = useCallback(() => windowOnTop(containerRef), []);

    // Track viewport resize (e.g. device rotation)
    useEffect(() => {
        const onResize = () => {
            setMobile(isMobileViewport());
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

        const onTouchMove = (e) => {
            // If a drag is in progress from the handle, always block page scroll
            if (dragging.current) { e.preventDefault(); return; }

            let node = e.target;
            while (node && node !== el) {
                const style    = window.getComputedStyle(node);
                const overflow = style.overflowY;
                if (overflow === 'auto' || overflow === 'scroll') {
                    const atTop    = node.scrollTop === 0;
                    const atBottom = node.scrollTop + node.clientHeight >= node.scrollHeight - 1;
                    const delta    = e.touches[0].clientY - (node._touchStartY || e.touches[0].clientY);
                    const goingDown = delta < 0;
                    const goingUp   = delta > 0;
                    if ((goingDown && !atBottom) || (goingUp && !atTop)) return;
                }
                node = node.parentNode;
            }
            e.preventDefault();
        };

        const onTouchStart = (e) => {
            let node = e.target;
            while (node && node !== el) {
                const style = window.getComputedStyle(node);
                if (style.overflowY === 'auto' || style.overflowY === 'scroll') {
                    node._touchStartY = e.touches[0].clientY;
                }
                node = node.parentNode;
            }
        };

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

    const bringToFront = useCallback(() => setZIndex(nextZ()), []);

    // ── Shared drag logic ────────────────────────────────────────────────────
    const startDrag = useCallback((clientX, clientY) => {
        bringToFront();
        const cur = posRef.current || { x: 0, y: 0 };
        dragging.current = true;
        setIsDragging(true);
        dragState.current = {
            startClient: { x: clientX, y: clientY },
            startPos:    { x: cur.x,   y: cur.y   },
        };
        document.body.style.userSelect = 'none';
    }, [bringToFront]);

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
    const MOBILE_Z = 600; // Above bottom nav bar (z-index 500)
    // A window opened over another stands one step above it, its click catcher over the window under it (state §0.386):
    // one step, never more, so no window climbs past the layers drawn above the windows.
    const windowZ = mobile ? MOBILE_Z + (openedOver ? 2 : 0) : zIndex;

    const dragContainerStyle = pos === null
        ? { position: 'fixed', visibility: 'hidden', left: '50%', top: '50%', transform: 'translate(-50%, -50%)', zIndex: windowZ }
        : { position: 'fixed', left: pos.x, top: pos.y, transform: 'none', margin: 0, zIndex: windowZ };

    const overlayStyle = {
        position:      'fixed',
        inset:         0,
        background:    transparent ? 'transparent' : 'rgba(0,0,0,0.45)',
        zIndex:        windowZ - 1,
        pointerEvents: 'none',
        transition:    'background 200ms',
    };

    const clickCatcherStyle = {
        position:      'fixed',
        inset:         0,
        zIndex:        windowZ - 1,
        background:    'transparent',
        pointerEvents: isDragging || transparent ? 'none' : 'auto',
    };

    const dragHandleProps = {
        onMouseDown,
        onTouchStart,
        onClick: bringToFront,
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
        isMobile: mobile,
        bringToFront,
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
