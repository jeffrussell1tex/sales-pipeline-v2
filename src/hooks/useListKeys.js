// src/hooks/useListKeys.js
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../AppContext';
import { takeEscape } from '../utils/escapeLayer.js';
import { listKey, activeRow } from '../utils/listKeys.js';

// The keys of a typed list (src/utils/listKeys.js), for a list drawn by its host. The rows are read off the page at the
// key press, in the order drawn — never a second list to keep in step — and a pick presses the drawn row, so a row's own
// handler stays the one pick. The host writes `onKey`, `listId` and `activeId` on its input (written out:
// tests/print-links.test.mjs refuses a spread on an input or a button), and spreads `list` on the box that scrolls and `row(key)` on each row.
//   open     the list is DRAWN — never only asked for: an Escape is taken while it is true
//   query    the text the rows answer: another text resets the row chosen
//   onOpen   ArrowDown on a shut list, where the host can open one
//   onClose  Escape shuts the list alone; left out where the host has a layer of its own, or the list never shuts
//   host     the host's name in ESCAPE_ORDER: the list is drawn in it, so an Escape is the list's just before it is the
//            host's — on window, before every listener on document — and never while a layer drawn over the host is open
//            (a popup that opened by itself, a time picker): it is that layer's
//   onTop    a draggable host's own (useDraggable): another window may be drawn over it
export function useListKeys({ open, query = '', onOpen = null, onClose = null, hostEnter = false, host = null, onTop = null }) {
    const app = useApp();
    const uid = useRef('lk_' + Math.random().toString(36).slice(2, 10)).current;
    const [held, setHeld] = useState(null);
    const active = activeRow(held, { open, query });
    const idOf = (key) => `${uid}-${encodeURIComponent(key)}`;
    const drawn = () => [...(document.getElementById(uid)?.querySelectorAll('[role="option"]') || [])];

    useEffect(() => { if (!open) setHeld(null); }, [open]);
    const live = useRef(null);
    live.current = { onClose, covered: () => !!app?.escapeBlocked?.(host) || !!(onTop && !onTop()) };
    const shuts = !!(open && onClose);
    useEffect(() => {
        if (!shuts) return undefined;
        const onEscape = (e) => {
            if (e.key !== 'Escape' || e.defaultPrevented) return;   // one a layer above took is theirs
            takeEscape(e, live.current.covered(), () => live.current.onClose());
        };
        window.addEventListener('keydown', onEscape, true);
        return () => window.removeEventListener('keydown', onEscape, true);
    }, [shuts]);

    // The row into view by the box's own scrollTop: scrollIntoView scrolls the rail or window under it too (TimeDropdown).
    // A foot kept at the bottom ("N more", Create) covers rows: they stop above it.
    useEffect(() => {
        if (active === null) return;
        const list = document.getElementById(uid), row = document.getElementById(idOf(active));
        if (!list || !row) return;
        const last = list.lastElementChild;
        const foot = last && !last.contains(row) && getComputedStyle(last).position === 'sticky' ? last.offsetHeight : 0;
        const l = list.getBoundingClientRect(), r = row.getBoundingClientRect();
        if (r.top < l.top) list.scrollTop -= l.top - r.top;
        else if (r.bottom > l.bottom - foot) list.scrollTop += r.bottom - (l.bottom - foot);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [active]);

    // Answers true when it took the key.
    const onKey = (e) => {
        const rows = open ? drawn() : [];
        const did = listKey({ key: e.key, keyCode: e.keyCode, repeat: e.repeat, isComposing: !!e.nativeEvent?.isComposing, defaultPrevented: e.defaultPrevented, ctrlKey: e.ctrlKey, metaKey: e.metaKey, altKey: e.altKey, shiftKey: e.shiftKey },
            { open, rows: rows.map((r) => r.dataset.key), active, hostEnter });
        if (!did || (did.act === 'open' && !onOpen)) return false;
        e.preventDefault();
        if (did.act === 'open') onOpen();
        if (did.act === 'move') setHeld({ query, row: did.to });
        if (did.act === 'pick') {
            const row = rows.find((r) => r.dataset.key === did.row);
            row.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true }));   // some rows pick on the press
            row.click();
            setHeld(null);   // a list that stays open after a pick (the task's contacts) starts again with none chosen
        }
        return true;
    };
    return {
        active, onKey, idOf, listId: open ? uid : undefined, activeId: active === null ? undefined : idOf(active),
        list: { id: uid, role: 'listbox' },
        row: (key) => ({ id: idOf(key), role: 'option', 'data-key': String(key), 'aria-selected': active === String(key), 'data-active': active === String(key) ? 'true' : undefined }),
    };
}
