// tests/helpers/keptReact.mjs — useMemo and useCallback kept between drawings, as a mounted screen keeps them (state §0.363).
//
// renderToStaticMarkup mounts afresh each time, so a list of deps is never read: one that left out the period, the members
// or the contacts passed every drawn test while the screen would have stayed as it first was. Here a value is kept under
// the line of the bundle that asks for it and its turn in that drawing, and worked out again only when a dep changes.
// `hooks` go into the react a bundle run by new Function is handed; `draw()` before each drawing; `forget()` is a fresh mount.

/** The place in a bundle run by new Function that called in: "line:column" — the frames of a test's own files are not it. */
export const bundleSlot = () => {
    const at = new Error().stack.split('\n').map((l) => /<anonymous>:(\d+:\d+)\)?$/.exec(l)?.[1]).find(Boolean);
    if (!at) throw new Error('not called from a bundle');
    return at;
};

export function keptMemos() {
    const kept = new Map(), turns = new Map();
    const useMemo = (make, deps) => {
        const slot = bundleSlot(), turn = (turns.get(slot) || 0) + 1, key = `${slot}#${turn}`, was = kept.get(key);
        turns.set(slot, turn);
        if (was && deps && was.deps?.length === deps.length && deps.every((d, i) => Object.is(d, was.deps[i]))) return was.value;
        const value = make();
        kept.set(key, { deps, value });
        return value;
    };
    return { hooks: { useMemo, useCallback: (fn, deps) => useMemo(() => fn, deps) }, draw: () => turns.clear(), forget: () => { kept.clear(); turns.clear(); } };
}
