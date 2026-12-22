// mergeWindow.js — what the two merge windows count, show and send by link (state §0.218; batch 3c of OPEN_ITEMS §1
// item 1; guide §18b108). Pure: MergeReviewModal.jsx and ContactMergeReviewModal.jsx ask it; tests/merge-undo.test.mjs
// runs every branch. The server half is mergeLinks.js (contactPairOf) and merge.mjs.
//
// Before: the account window counted a contact on an account by `company === name` — a contact linked by id to an
// account under another text was not counted, and an id-less one whose text two twins share was counted on both — and
// said it "re-links" them, which it did not. The contact window compared the Company as text alone: two contacts whose
// Company read alike but were linked to two different accounts (UKG's twin "Shell - Port Allen") merged with no
// question asked, and picking the other's Company wrote its text alone, the survivor keeping its own link or none.
import { unarchived, isMergeArchived, survivorOf, HIDDEN_ACCOUNT } from './pickLink.js';
import { linkedAccount } from './railLinks.js';
import { accountNote } from './importLinks.js';
import { mergePlacement, namesApart } from './accountParent.js';
import { OWNER_NAME_KEYS, memberLabels, ownerIdOf, ownerLineWords } from './recordOwner.js';

const idOf = (v) => (v == null || v === '' ? null : String(v));
const has = (v) => String(v ?? '').trim() !== '';
const norm = (v) => String(v ?? '').trim().toLowerCase();

// ── The account window ─────────────────────────────────────────────────────

// What the account merge moves, as merge.mjs moves it (the review of §0.218 — the window's words counted what each
// record shows, a contact or a deal by name alone included, and named the survivor by the name it had): the deals and
// contacts linked to the record merged away by its id — every one, a contact merged away too, as the server moves them —
// and the name they take: the record merged away's when its name was picked over the survivor's, else the survivor's.
// The cards' counts stay "what you see" (Jeff, 18 Oct: "Count what you see"); these are the summary's.
// The summary's two names (§0.380; Q24 A): the record merged away and the survivor as it will be named, quoted, and tagged
// (survivor) / (archive) as their cards are where the two read alike — a pair of one name read “X” to “X”.
export function summaryNames(archived, survivor, name) {
    const after = { ...(survivor || {}), name };
    const said = namesApart([after, archived], null, { survivorId: survivor?.id, archivedId: archived?.id });
    return { from: said(archived || {}) || 'the record merged away', to: said(after) || 'the survivor' };
}

export function mergeMoves(archived, survivor, { opportunities, contacts } = {}, choices = {}) {
    const on = (row) => !!archived?.id && idOf(row?.accountId) === idOf(archived.id);
    const name = (choices.name || 'survivor') === 'archived' && has(archived?.name) ? String(archived.name) : String(survivor?.name ?? '');
    return { opps: (opportunities || []).filter(on).length, contacts: (contacts || []).filter(on).length, name };
}

// What the window says before Merge is pressed when the server would refuse the merge for its place in the hierarchy
// (state §0.219 — batch 3d; Jeff, 31 Oct: Q22 "Warn, keep Merge"): the refusal's own words (accountParent.js
// mergePlacement, the rule merge.mjs asks on the org's accounts), and — where keeping the other record would merge —
// that too. Merge stays pressable: the app's list can be a moment behind the server's, which decides. accounts: the
// app's list, merged-away rows included (the rule judges live rows only, as the server does). null when nothing stands
// in the way; else { words, swap } — swap, the record that would merge as the survivor, named as the words name it
// (namesApart over the records they name — “Shell” (archive) where two read alike, as its card's tag; state §0.220) —
// or null. roster: the org's members by app id, as the server reads them for its words (§0.380) — twins told apart by
// their owners; null while the team is not read (the numbers, as the server's when its read fails).
export function mergeWarning(accounts, survivor, archived, { roster = null } = {}) {
    if (!survivor?.id || !archived?.id) return null;
    const refused = mergePlacement(accounts, { survivorId: survivor.id, archivedId: archived.id, roster });
    if (!refused) return null;
    const other = mergePlacement(accounts, { survivorId: archived.id, archivedId: survivor.id, roster });
    const byId = new Map((Array.isArray(accounts) ? accounts.filter(Boolean) : []).map((a) => [a.id, a]));
    const said = namesApart(refused.named.map((id) => byId.get(id)), byId, { survivorId: survivor.id, archivedId: archived.id, roster });
    return { words: refused.error, swap: other ? null : said(archived) || 'the other record' };
}

// How many live contacts stand on each account, as an account's rail reads a contact's account (railLinks.js
// linkedAccount; Jeff, 30 Oct — the map's answers: "the window counts contacts as the rail reads them"): by its
// accountId — one on an account merged away counts on the account it was merged into — else the ONE live account its
// Company text names; twins, or none, count it nowhere. A contact merged away is on no list, so it is counted on none.
// accounts: the app's whole list, merged-away rows included (survivorOf follows them). A Map of account id → count.
export function contactsByAccount(contacts, accounts) {
    const out = new Map();
    for (const c of unarchived(contacts)) {
        const a = linkedAccount(c, accounts);
        if (a) out.set(a.id, (out.get(a.id) || 0) + 1);
    }
    return out;
}

// ── The contact window's Company (Q17, Jeff, 30 Oct: "Show it to pick") ───────────────────────────────────────

// How the two contacts' Company compares, by link first: { kind, byLink }. kind 'conflict' — two different account
// ids (the user picks; each option names its account's level or parent, companyOption), or, neither linked, two texts
// that differ; 'fill' — a link only the record merged away has (its pair carried, as a fill field is), or, neither
// linked, a text only it has; null — nothing to ask: one link (the survivor's pair stands, as the same link does
// whatever its text) or texts that read alike.
export function companyCase(surv, arch) {
    const s = idOf(surv?.accountId), a = idOf(arch?.accountId);
    if (s || a) return { kind: s && a && s !== a ? 'conflict' : !s ? 'fill' : null, byLink: true };
    const sv = surv?.company, av = arch?.company;
    if (has(sv) && has(av) && norm(sv) !== norm(av)) return { kind: 'conflict', byLink: false };
    return { kind: !has(sv) && has(av) ? 'fill' : null, byLink: false };
}

// What the window sends of the Company in resolvedFields — the pair travels together (contactPairOf, the server's
// contract): the picked record's accountId and its Company whenever either contact is linked and the links differ or
// only one is linked — `pick` 'archived' on a conflict, the record merged away's on a fill, else the survivor's; with
// one link the survivor's, which the server keeps. Neither linked: the text alone, as before — the record merged
// away's when picked or filled, else nothing. The same link: nothing (the survivor's pair stands).
export function companyResolved(surv, arch, pick) {
    const { kind, byLink } = companyCase(surv, arch);
    const from = kind === 'fill' || (kind === 'conflict' && pick === 'archived') ? arch : surv;
    if (byLink) {
        if (idOf(surv?.accountId) === idOf(arch?.accountId)) return {};
        return { accountId: idOf(from?.accountId), company: from?.company ?? null };
    }
    return from === arch && kind ? { company: arch?.company ?? null } : {};
}

// One option of the Company conflict: { text, note } — the contact's Company as stored (its account's name when it
// stores none; "No Company" with neither), and what tells its account apart from a twin of that name (importLinks.js accountNote: "site of
// Shell", "unit of Shell", "top level"); an account merged away, the one it was merged into (survivorOf) — the server
// links that one, under its current name; one the list does not hold, said so. No link: no note.
// accounts: the app's whole list, merged-away rows included.
export function companyOption(contact, accounts) {
    const id = idOf(contact?.accountId);
    const list = Array.isArray(accounts) ? accounts.filter(Boolean) : [];
    const acc = id ? list.find((a) => idOf(a.id) === id) || null : null;
    const text = has(contact?.company) ? String(contact.company) : has(acc?.name) ? String(acc.name) : 'No Company';
    if (!id) return { text, note: '' };
    if (!acc) return { text, note: HIDDEN_ACCOUNT.toLowerCase() };
    if (isMergeArchived(acc)) {
        const into = survivorOf(acc, list);
        return { text, note: into ? `merged into “${into.name}”` : 'merged into another account' };
    }
    const byId = new Map(list.map((a) => [a.id, a]));
    return { text, note: accountNote(acc, byId) };
}

// ── The owner, in both windows (§0.368, F-8) ───────────────────────────────────────────────────────────────────────────
// A merge's Owner (an account's) or Assigned rep (a contact's) is a member by id: two records one member owns are no
// conflict, whatever names they carry (a renamed member's two spellings asked which to keep, and either kept the same
// owner); a survivor a member owns by id is never filled from the record merged away. Each side is drawn as its owner
// by id (Q4's words; the team's load words while it was not read — `unread`), never the stored text. Since
// §0.391 two members are always asked, two of one name told apart (memberLabels); a name with no member beside a member of
// that name is asked too; and what is sent is the picked record's pair (ownerResolved). { kind: 'conflict' | 'fill' | null, sv, av, svShown, avShown }.
export function ownerCase(surv, arch, entity, byId, { unread = '' } = {}) {
    const key = OWNER_NAME_KEYS[entity];
    if (!key) throw new Error(`ownerCase: no owner on '${entity}'`);
    const s = ownerIdOf(surv), a = ownerIdOf(arch);
    const sv = surv?.[key], av = arch?.[key];
    const shownOf = (r) => ownerLineWords(r, byId, entity, unread) || 'Unassigned';
    const out = (kind) => {
        const o = { kind, sv, av, svShown: shownOf(surv), avShown: shownOf(arch) };
        if (s && a && s !== a && o.svShown === o.avShown) {   // two members of one name: which of them
            const labels = memberLabels(byId);
            const [sl, al] = [labels.get(s) ?? o.svShown, labels.get(a) ?? o.avShown];
            // Alike still — both members removed since, or a team not read — each by the name its record stores, and its place.
            const place = (v, l, n) => `${unread ? (has(v) ? v : 'A member') : l} (${n} of 2)`;
            return sl !== al ? { ...o, svShown: sl, avShown: al } : { ...o, svShown: place(sv, sl, s < a ? 1 : 2), avShown: place(av, al, s < a ? 2 : 1) };
        }
        return o;
    };
    if (s && a) return out(s === a ? null : 'conflict');
    if (has(sv) && (a || (has(av) && norm(sv) !== norm(av)))) return out('conflict');   // a: the survivor's name is no member's, the other's owner is one
    return out(!has(sv) && !s && (a || has(av)) ? 'fill' : null);
}

// What the window sends of the owner in resolvedFields: nothing where the survivor's stands, else the record merged away's
// pair — its member's id beside the name it stores (merge.mjs, mergeLinks.js ownerPairOf). pick: 'survivor' | 'archived'.
export function ownerResolved(surv, arch, entity, pick) {
    const { kind } = ownerCase(surv, arch, entity, new Map());
    if (kind !== 'fill' && !(kind === 'conflict' && pick === 'archived')) return {};
    return { [OWNER_NAME_KEYS[entity]]: arch?.[OWNER_NAME_KEYS[entity]] ?? null, ownerId: ownerIdOf(arch) };
}
