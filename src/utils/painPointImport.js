// src/utils/painPointImport.js — what Settings → Pain points → Import CSV makes of a file (state §0.337, guide §18b168;
// "Found by §0.337's map" (5)). Pure: the unit suite runs it.
//
// The import took its first row for a header whenever column A held "categ" or column B "pain" or "point" anywhere —
// a real first row ("Pain of manual entry") was dropped — and left out a row with no category with nothing said. The
// first row is a header now only when column A begins with a category's header word ("Category", "Categories",
// "Category name", "Pain point category") or column B is a pain point's header word as a whole ("Pain point", "Item",
// "Description"…) — a cell that merely holds "pain" or "point" is data (§0.337's review: an exact match on two words
// took "Category Name,Item" for a category). Each row is named by its row in the file (parseCsv's `row`), and the
// import says what it added and what it skipped.

const CATEGORY_HEADER = /^(pain[ -]?points? )?categor(y|ies)\b/;
const ITEM_HEADERS = ['pain point', 'pain points', 'pain', 'pains', 'item', 'items', 'description', 'descriptions', 'name'];

/** Whether a first record is the file's header: column A begins with a category's header word, or column B is a pain point's. */
export const isPainHeader = (cells) => CATEGORY_HEADER.test(String(cells?.[0] ?? '').trim().toLowerCase())
    || ITEM_HEADERS.includes(String(cells?.[1] ?? '').trim().toLowerCase());

/**
 * The draft after the file, and what it says.
 * @param {{ cells: string[], row: number }[]} records   parseCsv's
 * @param {{ cat: string, items: string[] }[]} groups   the draft as it stands
 * @returns {{ groups: Object[], added: number, newCategories: number, noCategory: number[] }}
 */
export function planPainPointImport(records, groups) {
    const rows = (records || []).length && isPainHeader(records[0].cells) ? records.slice(1) : (records || []);
    const next = JSON.parse(JSON.stringify(groups || []));
    const byCat = {};
    next.forEach((g) => { byCat[g.cat.toLowerCase()] = g; });
    let added = 0;
    let newCategories = 0;
    const noCategory = [];
    for (const { cells, row } of rows) {
        if (!cells.some((c) => c)) continue;   // a row of empty cells is no row
        const cat = String(cells[0] || '').trim();
        const item = String(cells[1] || '').trim();
        if (!cat) { noCategory.push(row); continue; }
        let grp = byCat[cat.toLowerCase()];
        if (!grp) { grp = { cat, items: [] }; next.push(grp); byCat[cat.toLowerCase()] = grp; newCategories += 1; }
        if (item && !grp.items.some((x) => x.toLowerCase() === item.toLowerCase())) { grp.items.push(item); added += 1; }
    }
    return { groups: next, added, newCategories, noCategory };
}

/** What an import says once its rows are in the draft — saved only by Save changes. */
export function painPointImportWords({ added, newCategories, noCategory }) {
    const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
    const said = `From the file: ${n(added, 'pain point', 'pain points')} added, ${n(newCategories, 'new category', 'new categories')}. Save changes to keep them.`;
    return noCategory.length ? `${said} Skipped, no category: row${noCategory.length === 1 ? '' : 's'} ${noCategory.join(', ')}.` : said;
}
