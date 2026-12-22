// src/components/ui/AnchoredMenu.jsx
//
// The one menu a button opens (guide §16, the menu rule): drawn out on the page, so nothing it was opened in clips it or
// traps it; placed from its button by its OWN height, read before it is painted — below, above when it does not fit there;
// never past the edge of the screen (it scrolls inside); shut by a press anywhere else, a scroll or a resize — but one whose
// search field is being typed in moves with its button instead: a phone's keyboard scrolls or resizes the page as it opens.
// The button itself is left alone, so a second press on it shuts the menu rather than opening it again.
//
//   anchor    — the button (the element, not its rect). align 'right' lines the right edges up, for a row's ⋯.
//   maxHeight — for a long list that should stay short.
//   style     — width and padding; the look is the menu's.
import React from 'react';
import { createPortal } from 'react-dom';
import { useLocalLayer } from '../../hooks/useLocalLayer';
import { popoverPlacement } from '../../utils/popoverPlacement.js';
import { T } from '../../tokens.js';

const EDGE = 8;

export default function AnchoredMenu({ anchor, onClose, align = 'left', maxHeight = Infinity, style, children }) {
    const ref = React.useRef(null);
    const [at, setAt] = React.useState(null);
    const close = React.useRef(onClose);
    close.current = onClose;

    const place = React.useCallback(() => {
        const { offsetWidth: width, offsetHeight: height } = ref.current;
        setAt(popoverPlacement(anchor?.getBoundingClientRect(), { width, height, align, margin: EDGE }));
    }, [anchor, align]);
    React.useLayoutEffect(place, [place]);

    React.useEffect(() => {
        // A resize's target is the window, not a node (state §0.212): the check comes first. A field's own scroll, as its text
        // outgrows it, does not move it.
        const away = (e) => {
            if (e.target instanceof Node && (ref.current?.contains(e.target) || anchor?.contains(e.target))) return;
            if (e.type !== 'mousedown' && ref.current?.contains(document.activeElement)) { place(); return; }
            close.current();
        };
        document.addEventListener('mousedown', away);
        window.addEventListener('scroll', away, true);
        window.addEventListener('resize', away);
        return () => {
            document.removeEventListener('mousedown', away);
            window.removeEventListener('scroll', away, true);
            window.removeEventListener('resize', away);
        };
    }, [anchor, place]);

    useLocalLayer(true, { onClose, place: 'tabPopover' });

    // Before it is placed it stands in the corner, unpainted — not hidden: a hidden box cannot take its search field's focus.
    const spot = at || { top: EDGE, left: EDGE };
    const room = window.innerHeight - EDGE - (spot.top ?? spot.bottom);
    return createPortal(
        // A click in it is the menu's alone: through React it would reach the row it was opened from.
        <div ref={ref} onClick={e => e.stopPropagation()}
            style={{ position: 'fixed', ...spot, zIndex: 12000, maxWidth: `calc(100vw - ${2 * EDGE}px)`, maxHeight: Math.min(maxHeight, room), overflowY: 'auto', overscrollBehavior: 'contain',
                boxSizing: 'border-box', background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.rMd,
                boxShadow: '0 8px 24px rgba(42,38,34,0.16)', fontFamily: T.sans, ...style }}>
            {children}
        </div>,
        document.body,
    );
}
