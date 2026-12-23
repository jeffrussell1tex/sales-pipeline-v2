// tests/helpers/mounted.mjs — a screen mounted, typed into and pressed, with no DOM (state §0.372).
//
// renderToStaticMarkup draws once and runs no effect, and the repo has no DOM test library, so what a press did was read off
// the source. Here a component is drawn by hooks kept per place in the tree; its effects run; a press or a change calls the
// handler the drawn control holds, and the screen is drawn again until nothing is set. Enough of React for a window of this
// app: function components, context, refs, portals, keys — no class component, no Suspense, no real element behind a ref. One
// thing it does not do as React does: a parent's effects run before its child's.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { buildSync } from 'esbuild';
import * as React from 'react';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const requireHere = createRequire(import.meta.url);
/** Clerk's hooks as every bundle reads them: a test that signs another member in sets `useAuth`, and puts it back. */
export const CLERK = { useAuth: () => ({ getToken: async () => '', isSignedIn: true }), useUser: () => ({ user: null }), useOrganization: () => ({}),
    useOrganizationList: () => ({ userMemberships: { data: [] } }), useClerk: () => ({ openUserProfile() {} }), OrganizationSwitcher: () => null };
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => Object.is(x, b[i]));

let at = null, root = null;   // the component being drawn, and the mount it is in
const hook = (make) => { const i = at.turn++; if (i >= at.kept.length) at.kept.push(make()); return at.kept[i]; };
const useReducer = (reduce, first, init) => {
    const own = root, k = hook(() => { const cell = { v: init ? init(first) : first }; cell.set = (a) => { const v = cell.reduce(cell.v, a); if (!Object.is(v, cell.v)) { cell.v = v; own.dirty = true; } }; return cell; });
    k.reduce = reduce;
    return [k.v, k.set];
};
const useState = (first) => useReducer((v, a) => (typeof a === 'function' ? a(v) : a), undefined, () => (typeof first === 'function' ? first() : first));
const useMemo = (make, deps) => { const k = hook(() => ({})); if (!('v' in k) || !same(k.deps, deps)) { k.v = make(); k.deps = deps; } return k.v; };
const useEffect = (run, deps) => { const k = hook(() => ({ effect: true })); if (!k.ran || !same(k.deps, deps)) { k.deps = deps; k.ran = true; root.effects.push(() => { k.off?.(); k.off = run(); if (typeof k.off !== 'function') k.off = null; }); } };
let ids = 0;
const hooks = { useState, useReducer, useMemo, useEffect, useLayoutEffect: useEffect, useInsertionEffect: useEffect, useCallback: (f, deps) => useMemo(() => f, deps), useRef: (v) => hook(() => ({ current: v })),
    useId: () => hook(() => ({ id: `:m${ids++}:` })).id, useContext: (c) => { for (let i = root.given.length - 1; i >= 0; i--) if (root.given[i][0] === c) return root.given[i][1]; return c._currentValue; },
    useImperativeHandle() {}, useDebugValue() {}, useDeferredValue: (v) => v, useTransition: () => [false, (f) => f()] };
const REACT = { ...React, ...hooks }; REACT.default = REACT;

/** The app's own files as one bundle, handed the hooks above. `source`: what it exports, paths from the repo's root. */
export function bundleOf(source) {
    const out = buildSync({ stdin: { contents: source, resolveDir: ROOT, loader: 'jsx' }, bundle: true, write: false, format: 'cjs', jsx: 'transform', external: ['react', 'react-dom', '@clerk/clerk-react', 'node:async_hooks'],
        loader: { '.js': 'jsx' }, banner: { js: 'const React = require("react");' }, logLevel: 'silent', define: { 'import.meta.env': '{}' } });
    const m = { exports: {} };
    new Function('require', 'module', 'exports', out.outputFiles[0].text)((id) => (id === 'react' ? REACT : id === 'react-dom' ? { createPortal: (kids) => kids } : id === '@clerk/clerk-react' ? CLERK : requireHere(id)), m, m.exports);
    return m.exports;
}

/** A page for what reads one: its size, and the listeners a test can fire. */
export function page({ innerWidth = 1400, innerHeight = 900 } = {}) {
    // The window's listeners run before the page's, as a capture on each does.
    const target = () => { const on = {}; return { on, addEventListener: (t, f) => { (on[t] ??= new Set()).add(f); }, removeEventListener: (t, f) => { on[t]?.delete(f); } }; };
    const win = target(), doc = target(), both = (t) => [...(win.on[t] || []), ...(doc.on[t] || [])];
    const store = {};
    globalThis.window = { innerWidth, innerHeight, ...win, matchMedia: () => ({ matches: false, ...target() }), getComputedStyle: () => ({}) };
    globalThis.document = { ...doc, activeElement: null, body: { style: {} }, documentElement: { style: {} }, querySelector: () => null, getElementById: () => null };
    globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } };
    globalThis.requestAnimationFrame ??= (f) => setImmediate(f);
    globalThis.cancelAnimationFrame ??= clearImmediate;
    return { listening: (t) => both(t).length, size: (w, h) => Object.assign(window, { innerWidth: w, innerHeight: h }), fire: (t, e = {}) => both(t).forEach((f) => f(e)) };
}

/** `nodeOf(type, props)`: what stands behind a ref on a drawn element, for a screen that measures or listens on its own. */
export function mount(elementOf, { nodeOf } = {}) {
    const own = { places: new Map(), effects: [], given: [], dirty: false, tree: null };
    const draw = (el, place, seen) => {
        if (el == null || typeof el === 'boolean') return [];
        if (Array.isArray(el)) return el.flatMap((c, i) => draw(c, `${place}.${c?.key ?? i}`, seen));
        if (typeof el !== 'object') return [String(el)];
        let { type } = el; const { props } = el;
        if (type?.$$typeof === Symbol.for('react.memo')) type = type.type;
        if (type === React.Fragment) return draw(props.children, el.key == null ? place : `${place}#${el.key}`, seen);   // a new key is a new mount (state §0.411)
        if (typeof type === 'string' && nodeOf && el.ref && typeof el.ref === 'object') el.ref.current ??= nodeOf(type, props);
        if (typeof type === 'string') return [{ type, props, children: draw(props.children, `${place}>${type}`, seen) }];
        const context = type?._context || (type?.$$typeof === Symbol.for('react.context') ? type : null);
        if (context) { own.given.push([context, props.value]); try { return draw(props.children, `${place}>ctx`, seen); } finally { own.given.pop(); } }
        const run = typeof type === 'function' ? type : (p) => type.render(p, el.ref ?? null);
        const key = `${place}>${type.name || 'c'}${el.key == null ? '' : `#${el.key}`}`;
        let here = own.places.get(key);
        if (!here || here.type !== type) { here = { type, kept: [] }; own.places.set(key, here); }
        seen.add(key); here.turn = 0;
        const was = at; at = here;
        let out; try { out = run(props); } finally { at = was; }
        return draw(out, key, seen);
    };
    const settle = () => {
        for (let n = 0; ; n++) {
            assertTurns(n);
            const was = root; root = own; own.dirty = false;
            const seen = new Set();
            try { own.tree = draw(elementOf(), '', seen); } finally { root = was; }
            for (const [key, p] of own.places) if (!seen.has(key)) { p.kept.forEach((k) => k?.off?.()); own.places.delete(key); }
            own.effects.splice(0).forEach((f) => f());
            if (!own.dirty) return;
        }
    };
    const assertTurns = (n) => { if (n > 60) throw new Error('the screen never settles: it sets its own state at every drawing'); };
    const textOf = (n) => (typeof n === 'string' ? n : n.children.map(textOf).join(n.type === 'option' || n.type === 'div' ? ' ' : ''));
    const all = (test, from = own.tree) => from.flatMap((n) => (typeof n === 'string' ? [] : [...(test(n) ? [n] : []), ...all(test, n.children)]));
    const event = (more) => ({ preventDefault() {}, stopPropagation() {}, currentTarget: { style: {}, getBoundingClientRect: () => ({ top: 0, left: 0, right: 0, bottom: 0, width: 0, height: 0 }) }, target: { style: {}, value: '' }, ...more });
    const screen = {
        all, textOf: (n) => textOf(n).replace(/\s+/g, ' ').trim(),
        text: () => own.tree.map(textOf).join(' ').replace(/\s+/g, ' ').trim(),
        one: (test, what = 'control') => { const found = all(test); if (found.length !== 1) throw new Error(`${found.length} of ${what}`); return found[0]; },
        labelled: (label) => screen.one((n) => n.props['aria-label'] === label, label),
        /** The control under a field's label: the first input, select or textarea of the label's own box. */
        field: (label) => { const box = all((n) => n.children.some((c) => c.type === 'label' && screen.textOf(c) === label))[0]; if (!box) throw new Error(`no field ${label}`); return all((n) => ['input', 'select', 'textarea'].includes(n.type), [box])[0]; },
        button: (words) => screen.one((n) => n.type === 'button' && screen.textOf(n) === words, `button ${words}`),
        press: (n) => { if (n.props.disabled) throw new Error('pressed while disabled'); n.props.onClick(event()); settle(); },
        type: (n, value) => { if (n.props.disabled) throw new Error('typed into while disabled'); n.props.onChange(event({ target: { value, style: {}, selectionStart: String(value).length } })); settle(); },
        /** The form's own Save pressed: one that is there and not disabled. */
        submit: () => {
            const form = screen.one((n) => n.type === 'form', 'form');
            const saves = all((n) => n.type === 'button' && (n.props.type ?? 'submit') === 'submit', form.children);
            if (saves.length !== 1 || saves[0].props.disabled) throw new Error(`the form has ${saves.length} Save(s), disabled: ${saves.map((n) => !!n.props.disabled)}`);
            form.props.onSubmit(event()); settle();
        },
        settle,
        /** Draws again only if something set its state — what a listener must do for itself. */
        redraw: () => { if (own.dirty) settle(); },
        turns: async (k = 4) => { for (let i = 0; i < k; i++) await new Promise((r) => setImmediate(r)); settle(); },
        unmount: () => { for (const p of own.places.values()) p.kept.forEach((k) => k?.off?.()); own.places.clear(); },
    };
    settle();
    return screen;
}
