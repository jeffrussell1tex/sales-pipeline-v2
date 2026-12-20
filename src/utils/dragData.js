// dragData.js — what a drag of the app's own carries (state §0.374). Firefox starts no drag that carries no data. The type
// is the app's own, never text: text released over a search box would be typed into it.
export function carryDrag(e, kind, id) {
    const t = e.dataTransfer;
    if (!t) return;
    t.effectAllowed = 'move';
    try { t.setData(`application/x-accelerep-${kind}`, String(id)); } catch { /* an engine that takes no type of the app's own */ }
}
