// src/utils/listKeys.js
//
// The keys of a typed list, one rule (guide §18b213). `rows`: the keys of the rows drawn, in the order drawn. `active`:
// the row the arrows stand on, or null — the text itself. The arrows clamp, never wrap (a cut list has no true end; the
// time picker's rule); Up from the first row goes back to the text. Enter picks only the row the arrows chose. With the
// list open and none chosen it is held, so it never submits the form around the field — unless the host has an Enter of
// its own (`hostEnter`). A repeat of the Enter that picked is held too: the list is shut by then, and it would submit.
export function listKey(e, { open, rows, active = null, hostEnter = false }) {
    if (e.defaultPrevented || e.isComposing || e.keyCode === 229) return null;
    const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
    const at = active === null ? -1 : rows.indexOf(active);
    if (e.key === 'ArrowDown' && plain) {
        if (!open) return { act: 'open' };
        return rows.length ? { act: 'move', to: rows[Math.min(at + 1, rows.length - 1)] } : null;
    }
    if (e.key === 'ArrowUp' && plain) return open && at >= 0 ? { act: 'move', to: at === 0 ? null : rows[at - 1] } : null;
    if (e.key === 'Enter') {
        if (e.repeat) return hostEnter && !open ? null : { act: 'hold' };
        if (open && at >= 0 && plain) return { act: 'pick', row: rows[at] };
        return open && !hostEnter ? { act: 'hold' } : null;
    }
    return null;
}

/** The active row: chosen under the text as it stands (typing resets it), while the list is open. */
export const activeRow = (held, { open, query }) => (open && held && held.query === query ? held.row : null);
