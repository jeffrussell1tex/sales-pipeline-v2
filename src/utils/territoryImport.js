// src/utils/territoryImport.js — what Settings → Territories → Import CSV makes of a file (state §0.337, guide §18b168;
// "Found by §0.337's map" (4)). Pure: the unit suite runs it.
//
// It merged the file's rows onto the stored list by name and said "Imported N territories": a row with no name was
// dropped with nothing said, and one name longer than the column a member's territory is copied into failed the whole
// save at the server, naming no row. Each row is named by its row in the file now (parseCsv's `row`): a name too long
// is refused before anything is sent, a row with no name is said, and the import says how many were new and how many
// updated. A name the stored list already holds is never asked again (a held name, §0.335). A second row for
// one entry is skipped and said by its row — the first row's Parent and Rule stand (§0.337's review: the later row
// overwrote them, said nowhere).
//
// The stored list is changed in its place (state §0.408): read as one entry a name in lower case, two territories of one
// name in different capitals became one, and an entry stored as plain text was lost. A row is the entry spelled as it is,
// else the one of its name in any case; one that more than one entry fits is refused. An empty cell changes nothing, as an
// accounts import's Overwrite (guide §18b106 rule 8).

import { COLUMN_MAX, charCount, listNameTooLong } from './columnFit.js';

const NAME_MAX = COLUMN_MAX['users.territory'];
const nameOf = (t) => String((typeof t === 'string' ? t : t?.name) ?? '').trim();

/**
 * @param {{ cells: string[], row: number }[]} records   parseCsv's, the header first
 * @param {(Object|string)[]} territories   the stored list
 * @returns {{ error: string } | { list: (Object|string)[], added: number, updated: number, noName: number[], repeated: number[], refused: string[] }}
 *   `error` the file cannot be read as a territory list; `refused` non-empty: nothing may be sent, each row named.
 */
export function planTerritoryImport(records, territories = []) {
    if (!records || records.length < 2) return { error: 'No rows found in the CSV.' };
    const header = records[0].cells.map((h) => String(h).toLowerCase());
    const col = (names) => { for (const n of names) { const i = header.indexOf(n); if (i >= 0) return i; } return -1; };
    const iName = col(['name', 'territory', 'territory name']);
    if (iName < 0) return { error: 'CSV must include a "Name" column.' };
    const iParent = col(['parent']);
    const iRule = col(['rule']);
    const list = [...territories];
    const stored = new Set(territories.map((_, i) => i));
    const added = new Set();
    const updated = new Set();
    const noName = [];
    const repeated = [];   // rows naming a territory an earlier row of the file named
    const seen = new Set();
    const refused = [];
    for (const { cells, row } of records.slice(1)) {
        if (!cells.some((c) => c)) continue;   // a row of empty cells is no row
        const name = String(cells[iName] || '').trim();
        if (!name) { noName.push(row); continue; }
        const spelled = [], anyCase = [];
        list.forEach((t, i) => { const n = nameOf(t); if (n === name) spelled.push(i); if (n.toLowerCase() === name.toLowerCase()) anyCase.push(i); });
        const fits = spelled.length ? spelled : anyCase;
        if (fits.length > 1) {
            refused.push(`Row ${row}: more than one territory is named "${name}"${new Set(fits.map((i) => nameOf(list[i]))).size > 1 ? ' in different capitals — type the name exactly as listed.' : ' — rename one first.'}`);
            continue;
        }
        const at = fits[0] ?? -1;
        const key = at >= 0 ? at : name.toLowerCase();
        if (seen.has(key)) { repeated.push(row); continue; }
        seen.add(key);
        if (!stored.has(key) && charCount(name) > NAME_MAX) { refused.push(`Row ${row}: ${listNameTooLong('A territory name', NAME_MAX)}`); continue; }
        const parent = iParent >= 0 ? String(cells[iParent] || '').trim() : '';
        const rule = iRule >= 0 ? String(cells[iRule] || '').trim() : '';
        const fresh = (as) => ({ id: 'terr_' + crypto.randomUUID(), name: as, parent, rule, ownerId: '', repIds: [], status: 'Unassigned' });
        if (at < 0) seen.add(list.push(fresh(name)) - 1);
        else list[at] = typeof list[at] === 'string' ? fresh(list[at]) : { ...list[at], ...(parent && { parent }), ...(rule && { rule }) };
        (stored.has(key) ? updated : added).add(key);
    }
    return { list, added: added.size, updated: updated.size, noName, repeated, refused };
}

/** What a landed import says: the counts, and each row left out — for having no name, or repeating an earlier row's. */
export function territoryImportWords({ added, updated, noName, repeated = [] }) {
    const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    const said = `Imported: ${n(added, 'new territory', 'new territories')}, ${n(updated, 'territory', 'territories')} updated.`;
    const rows = (list) => `row${list.length === 1 ? '' : 's'} ${list.join(', ')}`;
    return [said,
        ...(noName.length ? [`Skipped, no name: ${rows(noName)}.`] : []),
        ...(repeated.length ? [`Skipped, a name an earlier row gave: ${rows(repeated)}.`] : []),
    ].join(' ');
}
