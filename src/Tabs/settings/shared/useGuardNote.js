// settings/shared/useGuardNote.js — how a page tells the leave guard standing over it that a save of its own has ended (state
// §0.411, guide §18b225): a draft dropped unsaved read "Your changes were saved". A page since left says nothing.
import { useEffect, useRef } from 'react';
import { useApp } from '../../../AppContext';
import { guardNoteAfter } from './leaveGuard.js';

export const useGuardNote = () => {
    const setGuardNote = useApp()?.setGuardNote;
    const here = useRef(true);
    useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
    return (said) => { if (here.current && setGuardNote) setGuardNote((was) => guardNoteAfter(was, said)); };
};
