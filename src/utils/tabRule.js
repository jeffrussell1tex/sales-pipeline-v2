// src/utils/tabRule.js — which tabs a member has in an org, by their role there and its switches.
import { isAdmin, isManager, isTechnician, isDispatcher, canUseDispatch } from './roles.js';

export function tabOpenTo(tab, role, settings) {
    if (isTechnician(role)) return tab === 'dispatch';
    if (tab === 'leads') return settings?.leadsEnabled !== false;
    if (tab === 'quotes') return settings?.quotesEnabled !== false;
    if (tab === 'dispatch') return canUseDispatch(role, settings);
    if (tab === 'salesManager') return isAdmin(role) || isManager(role);
    if (tab === 'settings') return isAdmin(role);
    return true;
}
export const landsOnDispatch = (role, settings) => isDispatcher(role) && canUseDispatch(role, settings);
// The tab drawn for the tab asked for. A Dispatcher not yet landed starts on Dispatch.
export function tabHere(asked, { role, settings, landed = true }) {
    if (isTechnician(role)) return 'dispatch';
    if (!landed && asked === 'home' && landsOnDispatch(role, settings)) return 'dispatch';
    return tabOpenTo(asked, role, settings) ? asked : 'home';
}
// Why a tab pressed for does not open; '' when it does.
export function tabClosedWords(tab, role, settings) {
    if (tabOpenTo(tab, role, settings)) return '';
    if (isTechnician(role)) return 'A Technician has My Jobs only.';
    if (tab === 'leads' || tab === 'quotes') return `The ${tab === 'leads' ? 'Leads' : 'Quotes'} tab is turned off for this workspace. An Admin turns it on in Settings → Features & AI.`;
    return 'That page is not open to you in this workspace.';
}
export const TECH_DISPATCH_OFF = 'Your jobs are not shown because Dispatch is turned off for this workspace. An Admin turns it on in Settings → Features & AI.';
