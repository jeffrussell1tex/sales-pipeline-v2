// tests/helpers/importStore.mjs — the stand-in database of tests/importers-e2e.test.mjs (state §0.447): rows by table, each
// statement answered by its own SQL (dispatchSql.mjs) over the rows as they stand. An insert stores what its columns hold, an
// upsert writes what its SET says, a batch lands whole or not at all, and an import's name statements (_links.mjs) are answered
// from the accounts stored. It is no Postgres: the integration suites are.
import { ROOT } from '../gates/engine.mjs';
import { answerOf, split } from './dispatchSql.mjs';

const schema = await import(new URL('db/schema.ts', ROOT).href);   // read by the engine's hook, so only once it stands: npm test has no tsx
const G = globalThis.__gates;
const nameOf = (t) => t?.[Symbol.for('drizzle:Name')];
// table → its columns: the name each has in the database → the name the code knows it by.
const KEYS = new Map(Object.values(schema).filter(nameOf).map((t) => [nameOf(t), new Map(Object.keys(t).filter((k) => t[k]?.name).map((k) => [t[k].name, k]))]));
const refuse = (code, words) => { throw Object.assign(new Error(words), { code }); };

const BROUGHT = String.raw`jsonb_to_recordset\(\$(\d+)::jsonb\) as r\([^)]*\)`;
const JOINED = new RegExp(String.raw`^select .* from "(\w+)" inner join ${BROUGHT} on (.*) where (.*)$`);
const COUNTED = new RegExp(String.raw`^(?:with r as \(select \* from ${BROUGHT}\) )?select 1 / \(case when \(select count\(\*\) from "(\w+)", (?:r|${BROUGHT}) where (.*)\) = (\d+|\$\d+) then 1 else 0 end\)$`);

export function importStore(tables) {
    const db = { ...tables }, rowsOf = (t) => db[t] || [];
    let refused = 0;

    // A table's rows beside those a statement brings as jsonb: each pair its conditions name.
    const pairs = (table, cond, brought, params) => brought.flatMap((r) => {
        const given = [...params], text = `select * from "${table}" where ${cond.replace(/\br\.(\w+)/g, (_, k) => `$${given.push(r[k] ?? null)}`)}`;
        return answerOf({ text, params: given }, rowsOf).rows.map((row) => ({ ...row, rowId: r.id }));
    });

    const claim = ({ text, params }) => {
        if (text.startsWith('select pg_advisory_xact_lock(')) return;   // the batches here run one at a time: every lock is free
        const [, before, table, beside, cond, n] = COUNTED.exec(text) || [];
        const lost = table ? pairs(table, cond, JSON.parse(params[(before || beside) - 1]), params).length !== Number(n[0] === '$' ? params[n.slice(1) - 1] : n) : answerOf({ text, params }, rowsOf).refused;
        if (lost === undefined) throw new Error(`the store cannot work out: ${text}`);
        if (lost) { refused++; refuse('22012', 'division by zero'); }
    };

    // What an upsert's SET makes of one column: the row's value, the stored one where the row does not name it, or the stored
    // history with a move added. One it does not know (undefined) keeps what is stored.
    const setTo = (expr, was, row, keyOf, params) => {
        const at = (s) => { const [, col] = /^(?:"\w+"\.|excluded\.)"?(\w+)"?$/.exec(s) || []; return col ? (s.startsWith('excluded') ? row : was)[keyOf.get(col)] ?? null : null; };
        const held = (n) => !!n && JSON.parse(params[n - 1]).includes(row.id);
        if (/^excluded\."\w+"$/.test(expr)) return at(expr);
        const stands = /^\(case when jsonb_exists\(\$(\d+)::jsonb, excluded\.id\) then ("\w+"\."\w+") else (excluded\."\w+") end\)$/.exec(expr);
        if (stands) return at(held(stands[1]) ? stands[2] : stands[3]);
        const moved = /^CASE WHEN (?:NOT jsonb_exists\(\$(\d+)::jsonb, excluded\.id\) AND )?(?:("\w+"\."\w+") IS NOT NULL AND )?(\S+) IS DISTINCT FROM (\S+) THEN .* \|\| jsonb_build_array\(jsonb_build_object\((.*)\)\) ELSE ("\w+"\."\w+") END$/.exec(expr);
        if (!moved) return undefined;
        const [, standing, set, a, b, entry, list] = moved;
        if (held(standing) || (set && at(set) === null) || at(a) === at(b)) return at(list);
        const value = (s) => { const [, x, y] = /^COALESCE\((.*), (.*)\)$/.exec(s) || []; return x ? value(x) ?? value(y) : s[0] === "'" ? s.slice(1, -1) : s[0] === '$' ? params[parseInt(s.slice(1), 10) - 1] : at(s); };
        const words = split(entry, ', ');
        return [...(at(list) || []), Object.fromEntries(words.flatMap((w, i) => (i % 2 ? [] : [[value(w), value(words[i + 1])]])))];
    };

    const insert = (op, { text, params }) => {
        const table = db[op.table] ??= [], keyOf = KEYS.get(op.table);
        const cols = /^insert into "\w+" \(([^)]*)\)/.exec(text)[1].split(', ').map((c) => keyOf.get(c.slice(1, -1)));
        const [, set, where] = / on conflict \("id"\) do update set (.*?) where (.*?)(?: returning .*)?$/.exec(text) || [];
        return [].concat(op.given).flatMap((given) => {
            const row = Object.fromEntries(cols.filter((k) => given[k] !== undefined).map((k) => [k, given[k]]));
            const i = table.findIndex((r) => r.id === row.id);
            if (i < 0) { table.push(row); return [row]; }
            if (!set) refuse('23505', 'duplicate key value violates unique constraint');
            const was = table[i];
            if (!answerOf({ text: `select * from "${op.table}" where ${where}`, params }, () => [was]).rows.length) return [];
            const now = split(set, ', ').map((s) => { const [col, ...expr] = s.split(' = '); return [keyOf.get(col.slice(1, -1)), setTo(expr.join(' = '), was, row, keyOf, params)]; });
            table[i] = { ...was, ...Object.fromEntries(now.filter(([, v]) => v !== undefined)) };
            return [table[i]];
        });
    };

    const run = (op) => {
        const q = op.sql();
        if (!q) throw new Error(`the store was handed a statement with no SQL: ${op.kind} ${op.table}`);
        const text = q.text.replace(/\s+/g, ' ').trim(), asked = { text, params: q.params };
        if (op.kind === 'execute') return claim(asked) || [];
        if (op.kind === 'insert') return insert(op, asked);
        const [, table, n, on, where] = JOINED.exec(text) || [];
        if (table) return pairs(table, `${on} and ${where}`, JSON.parse(q.params[n - 1]), q.params);
        const hit = answerOf(asked, rowsOf).rows;
        if (op.kind !== 'update') return op.table === 'settings' ? hit.map((r) => ({ ...r.extra, asRead: 'as read', ...r })) : hit;   // a list read out of `extra`, by its name
        const plain = Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks));   // a value worked out in SQL: the stored one stays
        return hit.map((r) => { const now = { ...r, ...plain }; db[op.table] = rowsOf(op.table).map((x) => (x === r ? now : x)); return now; });
    };

    // A batch is run whole, in its order, as its first statement is asked for: refused, nothing of it is left.
    const ran = new Map();
    const answer = (op) => {
        const batch = G.ops.find((o) => o.kind === 'batch' && o.list?.includes(op));
        if (!batch) return run(op);
        if (!ran.has(batch)) {
            const before = Object.fromEntries(Object.entries(db).map(([t, rows]) => [t, [...rows]]));
            try { ran.set(batch, { rows: new Map(batch.list.map((o) => [o, run(o)])) }); }
            catch (error) { for (const t of Object.keys(db)) db[t] = before[t] || []; ran.set(batch, { error }); }
        }
        const { rows, error } = ran.get(batch);
        if (error) throw error;
        return rows.get(op);
    };
    /** rows, execute: what the gate engine asks (G.rows, G.execute); db: the rows as they stand; refused: how many claims were lost. */
    return { db, rows: answer, execute: answer, refused: () => refused };
}
