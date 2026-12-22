// A document's links as its screens draw them, by the records on screen now (src/utils/documentLinks.js — state §0.393).
import { useMemo } from 'react';
import { useApp } from '../AppContext';
import { linkNamer } from '../utils/documentLinks.js';

export function useShownLinks() {
    const { accounts, contacts, opportunities, tasks, activities } = useApp();
    return useMemo(
        () => linkNamer({ account: accounts, contact: contacts, opportunity: opportunities, task: tasks, activity: activities }),
        [accounts, contacts, opportunities, tasks, activities],
    );
}
