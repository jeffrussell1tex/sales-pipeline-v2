// src/components/ui/HeldSelect.jsx — a <select> that draws a value its options leave out as itself, disabled: seen, never
// picked anew, kept by an untouched Save (guide §18b153). Drawn plainly, such a value shows as the first option: a team on a
// renamed territory read "— None —" and wrote the old name onto every member added (state §0.443).
//
// It asks the options it really draws, so there is no second list to get wrong. Every <option> carries a `value`: a browser
// reads a text-only one with its runs of spaces closed up, which no stored name need match.
//   value   what the record holds, in the form the options use — never an unknown word mapped to a default first
//   held    the words in the brackets: 'not in your territories', 'not a vehicle status'
//   label   drawn in place of the value where it is an id or a stored word; for an id nothing can name, a noun, never the id
//   none    drawn for no value where the options offer none
import React from 'react';
import { heldShown, heldWords } from '../../utils/heldWords.js';

const textOf = (kids) => React.Children.toArray(kids).map((k) => (typeof k === 'object' ? '' : String(k))).join('').replace(/[\t\n\f\r ]+/g, ' ').trim();
/** Every value the children draw an <option> for, as the browser reads it; throws on a child it cannot read. */
export const optionValues = (kids) => React.Children.toArray(kids).flatMap((k) => {
    if (typeof k !== 'object') return [];
    if (k.type === React.Fragment || k.type === 'optgroup') return optionValues(k.props.children);
    if (k.type === 'option') return [k.props.value == null ? textOf(k.props.children) : String(k.props.value)];
    throw new Error('HeldSelect: a child that is no <option> cannot be read');
});

export default function HeldSelect({ value, held, label, none = '— Choose —', children, ...rest }) {
    const v = value == null ? '' : String(value);
    const off = !optionValues(children).includes(v);
    return (
        <select value={v} {...rest}>
            {off && <option value={v} disabled>{v === '' ? none : heldWords(label ?? heldShown(value), held)}</option>}
            {children}
        </select>
    );
}
