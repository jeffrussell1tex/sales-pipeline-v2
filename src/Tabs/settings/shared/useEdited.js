// settings/shared/useEdited.js — a record's open form holds something not saved (state §0.411, guide §18b225).
//
// `draft` is the form's record, null while it is shut; `from`, the record it was last filled from: the row pressed, a new one
// as it opens, or the stored one a create sent again was answered with. Pressing a row again fills the form anew under the same
// id, so the panel names `from` where it fills it. Each field is compared as its box shows it: none is an empty box (or what `none` says
// the form draws for it), a number and its text are one (120 and a stored '120.00' too), a list is a set of ticks.
const asShown = (v) => (v == null ? '' : Array.isArray(v) ? [...v].sort().join('\n') : String(v).trim());

const same = (a, b) => asShown(a) === asShown(b)
    || ((typeof a === 'number' || typeof b === 'number') && asShown(a) !== '' && asShown(b) !== '' && Number(a) === Number(b));

export function useEdited(draft, from, none = {}) {
    return !!draft && Object.keys({ ...from, ...draft }).some((k) => !same(draft[k] ?? none[k], from?.[k] ?? none[k]));
}
