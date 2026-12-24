// settings/shared/useRecordGuard.js — the leave guards over a record form that has a Save of its own (state §0.411, guide §18b225):
// a service plan, a vehicle, an equipment item, the backup schedule.
//
// `forms` is each form's [what it was filled from, or null while it is shut; whether it holds something not saved; whether its save
// or delete is out]. Answers what tells the guard how that ended: (kind, what it was filled from). A save whose answer proved
// nothing is remembered until its form shuts or is filled again, or a later save of it lands (state §0.445: a form that stays open
// over its save): until then what is stored is not known, so leaving asks, and never says the text was not saved.
import { useEffect, useState } from 'react';
import { useGuardNote } from './useGuardNote.js';
import { useTyped } from './useTyped.js';

export function useRecordGuard(forms) {
    const note = useGuardNote();
    const [unproven, setUnproven] = useState([]);
    const open = forms.map(([from]) => from).filter(Boolean);
    useEffect(() => { setUnproven((was) => (was.every((from) => open.includes(from)) ? was : was.filter((from) => open.includes(from)))); });
    const live = forms.filter(([from, edited]) => from && (edited || unproven.includes(from)));
    const still = live.filter(([, , busy]) => !busy);   // on its way: neither saved nor not, and leaving stops nothing
    useTyped(still.some(([from]) => unproven.includes(from)) ? 'unknown' : still.length > 0 || (live.length > 0 && 'saving'));
    return (kind, from) => {
        if (kind === 'unknown') setUnproven((was) => [...was, from]);
        if (kind === 'landed') setUnproven((was) => was.filter((f) => f !== from));
        note(kind);
    };
}
