// tests/helpers/dispatchSql.mjs — what one statement of Dispatch comes to over rows held in memory (state §0.446): drizzle's own
// SQL, read for the shapes these handlers write — and, or, not, [not] exists over another select (which may name the row
// outside it), =, <>, <, in, is [not] null, is [not] distinct from, lower, btrim, a list of ids holding one, a revision token — and the claims
// `select 1 / …`. A condition it does not know is taken as met. It is no Postgres: the integration suites are.
const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());

// Where `word` stands outside every bracket and quote.
const places = (s, word) => {
    const at = [];
    for (let i = 0, deep = 0, quote = ''; i < s.length; i++) {
        const c = s[i];
        if (quote) { if (c === quote) quote = ''; continue; }
        if (c === "'" || c === '"') quote = c;
        else if (c === '(') deep++;
        else if (c === ')') deep--;
        if (!deep && s.startsWith(word, i)) at.push(i);
    }
    return at;
};
export const split = (s, word) => { const at = places(s, word); return [0, ...at.map((i) => i + word.length)].map((from, i) => s.slice(from, at[i] ?? s.length)); };
const bare = (s) => { let t = s.trim(); while (t.startsWith('(') && places(t, ')')[0] === t.length - 1) t = t.slice(1, -1).trim(); return t; };
// A stored list of ids: a list, JSON text of one, or one id (jobChanges.js crewOf).
const ids = (v) => { let list = v; if (typeof v === 'string') try { list = JSON.parse(v); } catch { list = [v]; } return [].concat(list ?? []).filter((x) => x && typeof x === 'string'); };

export function answerOf({ text: raw, params }, rowsOf) {
    const text = raw.replace(/\s+/g, ' ').trim();
    // A value: { v }, or null when it is none this reads.
    const value = (s, scope) => {
        const t = s.trim().replace(/ collate "C"$/, '');
        let m = /^\$(\d+)(::\w+)?$/.exec(t);
        if (m) return { v: params[m[1] - 1] ?? null };
        if ((m = /^'([^']*)'$/.exec(t))) return { v: m[1] };
        if ((m = /^(lower|btrim)\((.*)\)$/.exec(t))) { const a = value(m[2], scope); return a && { v: a.v === null ? null : m[1] === 'lower' ? String(a.v).toLowerCase() : String(a.v).replace(/^ +| +$/g, '') }; }
        if ((m = /^"(\w+)"\."(\w+)"$/.exec(t))) { const at = scope.find((x) => x.table === m[1]); return at ? { v: at.row[camel(m[2])] ?? null } : null; }
        if ((m = /^\(case when jsonb_typeof\("settings"\."extra"->'revs'->\$(\d+)::text\) = 'string' then .* end\)$/.exec(t))) { const at = scope.find((x) => x.table === 'settings'); return { v: at?.row.extra?.revs?.[params[m[1] - 1]] ?? null }; }
        return null;
    };
    const same = (a, b) => a.v !== null && b.v !== null && String(a.v) === String(b.v);
    // true, false, or undefined for one it does not know.
    const met = (cond, scope) => {
        const s = bare(cond);
        const any = split(s, ' or ');
        if (any.length > 1) return any.some((x) => met(x, scope) !== false);
        const all = split(s, ' and ');
        if (all.length > 1) return all.every((x) => met(x, scope) !== false);
        let m;
        if (s.startsWith('not ')) { const is = met(s.slice(4), scope); return is === undefined ? undefined : !is; }
        if ((m = /^exists (\(.*\))$/.exec(s))) return selected(bare(m[1]), scope).length > 0;
        if ((m = /^coalesce\(\(select jsonb_agg\(.*?("\w+"\."\w+").*\) @> \$(\d+)::jsonb$/.exec(s))) { const held = ids(value(m[1], scope)?.v); return JSON.parse(params[m[2] - 1]).every((x) => held.includes(x)); }
        if ((m = /^(.+?) (not )?in \(([^()]*)\)$/.exec(s))) { const a = value(m[1], scope); return a ? a.v !== null && m[3].split(',').some((x) => same(a, value(x, scope))) !== !!m[2] : undefined; }
        if ((m = /^(.+?) is (not )?null$/.exec(s))) { const a = value(m[1], scope); return a ? (a.v === null) !== !!m[2] : undefined; }
        if ((m = /^(.+?) is not true$/.exec(s))) { const a = value(m[1], scope); return a ? a.v !== true : undefined; }
        const parted = [[' < ', (a, b) => a.v !== null && b.v !== null && a.v < b.v], [' is not distinct from ', (a, b) => a.v === b.v || same(a, b)], [' is distinct from ', (a, b) => a.v !== b.v && !same(a, b)], [' <> ', (a, b) => a.v !== null && b.v !== null && !same(a, b)], [' = ', same]]
            .find(([word]) => places(s, word).length === 1);
        if (!parted) return undefined;
        const [a, b] = split(s, parted[0]).map((x) => value(x, scope));
        return a && b ? parted[1](a, b) : undefined;
    };
    // The rows a statement names: its table, its WHERE, up to what follows it.
    const parts = (s) => {
        const [at] = places(s, ' where ');
        const rest = at === undefined ? '' : s.slice(at + 7);
        const end = Math.min(rest.length, ...[' order by ', ' limit ', ' for ', ' returning ', ' on conflict '].flatMap((w) => places(rest, w)));
        return { head: at === undefined ? s : s.slice(0, at), cond: rest.slice(0, end) };
    };
    const selected = (s, scope) => {
        const { head, cond } = parts(s);
        // The table, and the name it goes by there: its own, or one given it beside another of the same.
        const [, from, as = from] = /^(?:select .*? from|update|delete from) "(\w+)"(?: "(\w+)")?/.exec(head.replace(/^with "\w+" as \(.*\) (?=update )/, '')) || [];
        return (from ? rowsOf(from) : []).filter((row) => !cond || met(cond, [{ table: as, row }, ...scope]) !== false);
    };

    // A claim: refused when it would divide by nothing.
    const held = /^with s as \((.*)\) select 1 \/ (.*)$/.exec(text);
    if (held) {
        const n = selected(held[1], []).length, many = /= \$(\d+) then/.exec(held[2]);
        return { refused: many ? n !== Number(params[many[1] - 1]) : n === 0 };
    }
    const asked = /^select 1 \/ \(case when (.*) then ([01]) else [01] end\)$/.exec(text);
    if (asked) return { refused: (met(asked[1], []) !== false) !== (asked[2] === '1') };
    // What an edit sets by a `case` on the row's id.
    const table = /^update "(\w+)" set/.exec(text)?.[1];
    const cases = table ? [...parts(text).head.matchAll(/"(\w+)" = case when ("\w+"\."\w+" = \$\d+) then (\$\d+::text) end/g)] : [];
    return {
        rows: selected(text, []),
        count: /^select count\(\*\)::int from /.test(text),
        setOf: (row) => Object.fromEntries(cases.map(([, col, when, then]) => [camel(col), met(when, [{ table, row }]) ? value(then, []).v : null])),
    };
}
