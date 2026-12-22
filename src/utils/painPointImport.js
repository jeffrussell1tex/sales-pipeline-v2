// src/utils/painPointImport.js — what Settings → Pain points → Import CSV makes of a file (state §0.337, guide §18b168;
// "Found by §0.337's map" (5)). Pure: the unit suite runs it.
//
// The import took its first row for a header whenever column A held "categ" or column B "pain" or "point" anywhere —
// a real first row ("Pain of manual entry") was dropped — and left out a row with no category with nothing said. The
// first row is a header now only when column A is a category's header words as a whole ("Category", "Categories",
// "Category name", "Pain point category", with a colon, a star or a note in brackets after them) or column B is a pain
// point's ("Pain point", "Item", "Description"…) — a cell that merely holds "pain" or "point" is data (§0.337's review: an
// exact match on two words took "Category Name,Item" for a category), and since §0.413 so is one that only begins with
// "Category" ("Category management"). Each row is named by its row in the file (parseCsv's `row`), and the import says what
// it added and what it skipped.
import { painPointNameRefused } from './painPoints.js';
import { plural } from './plural.js';

const CATEGORY_HEADER = /^(pain[ -]?points? )?categor(y|ies)( names?)?\s*[:*]?\s*(\([^)]*\))?$/;
const ITEM_HEADERS = ['pain point', 'pain points', 'pain', 'pains', 'item', 'items', 'description', 'descriptions', 'name'];

/** Whether a first record is the file's header: column A is a category's header words, or column B a pain point's. */
export const isPainHeader = (cells) => CATEGORY_HEADER.test(String(cells?.[0] ?? '').trim().toLowerCase())
    || ITEM_HEADERS.includes(String(cells?.[1] ?? '').trim().toLowerCase());

/**
 * The draft after the file, and what it says.
 * @param {{ cells: string[], row: number }[]} records   parseCsv's
 * @param {{ cat: string, items: string[] }[]} groups   the draft as it stands
 * @param {{ cat: string, items: string[] }[]} saved    the library as saved: a name it holds is never refused
 * @returns {{ groups: Object[], added: number, newCategories: number, noCategory: number[], comma: number[] }}
 */
export function planPainPointImport(records, groups, saved = groups) {
    const rows = (records || []).length && isPainHeader(records[0].cells) ? records.slice(1) : (records || []);
    const next = JSON.parse(JSON.stringify(groups || []));
    // A Map: an object's own words ("constructor") read as categories it did not have, and the import threw (state §0.413).
    const byCat = new Map(next.map((g) => [g.cat.trim().toLowerCase(), g]));
    let added = 0;
    let newCategories = 0;
    const noCategory = [];
    const comma = [];   // a name no pain point can take (painPointNameRefused)
    for (const { cells, row } of rows) {
        if (!cells.some((c) => c)) continue;   // a row of empty cells is no row
        const cat = String(cells[0] || '').trim();
        const item = String(cells[1] || '').trim();
        if (!cat) { noCategory.push(row); continue; }
        let grp = byCat.get(cat.toLowerCase());
        const isNew = !!item && !grp?.items.some((x) => x.trim().toLowerCase() === item.toLowerCase());
        if (isNew && painPointNameRefused(item, saved)) { comma.push(row); continue; }
        if (!grp) { grp = { cat, items: [] }; next.push(grp); byCat.set(cat.toLowerCase(), grp); newCategories += 1; }
        if (isNew) { grp.items.push(item); added += 1; }
    }
    return { groups: next, added, newCategories, noCategory, comma };
}

/** What an import says once its rows are in the draft — saved only by Save changes. */
export function painPointImportWords({ added, newCategories, noCategory, comma = [] }) {
    const skipped = (why, rows) => (rows.length ? ` Skipped, ${why}: ${rows.length === 1 ? 'row' : 'rows'} ${rows.join(', ')}.` : '');
    return `From the file: ${plural(added, 'pain point')} added, ${plural(newCategories, 'new category')}. Save changes to keep them.`
        + skipped('no category', noCategory) + skipped('a comma and a space in the name', comma);
}
