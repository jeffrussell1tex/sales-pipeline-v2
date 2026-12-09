// tests/org-scoping.test.mjs
// Static guard: scans every netlify/functions/*.mjs and fails if a tenant-scoped
// mutation isn't org-scoped. Catches the cross-tenant class (the exact bug class
// behind the cross-tenant write fix and the unscoped `clear` delete) — with zero
// infra, on plain `node --test`. It is a source check, not a behavioral test, so
// it catches "forgot to scope by org", not every semantic mistake; pair it with
// the DB integration suite for behavioral proof.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const FN_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'netlify', 'functions');

// Files that legitimately don't touch tenant tables (pure helpers, scoring engine, mailers…)
// _heartbeat.mjs (state §0.98, §0.100) writes ONLY site_job_heartbeats — one row
// per site and scheduled function, site-scoped by design, no org column and no
// tenant data.
// tests/job-heartbeat.test.mjs pins that it imports no other table, so this
// exemption cannot quietly widen.
// quote-pdf.mjs left this list in state §0.241: it reads the stored quote and its deal now, so it is scanned as every
// tenant reader is.
const SKIP = new Set(['auth.mjs', '_lib.mjs', 'score-lead.mjs', 'send-email.mjs', 'send-sms.mjs', 'crypto.mjs', '_heartbeat.mjs']);

// Extract the full JS statement starting at `start` (balances () [] {} and skips
// '…' "…" `…` strings), stopping at the first top-level ';'.
function statementAt(src, start) {
    let depth = 0, i = start, q = null;
    for (; i < src.length; i++) {
        const c = src[i];
        if (q) { if (c === q && src[i - 1] !== '\\') q = null; continue; }
        if (c === "'" || c === '"' || c === '`') { q = c; continue; }
        if ('([{'.includes(c)) depth++;
        else if (')]}'.includes(c)) depth--;
        else if (c === ';' && depth <= 0) break;
    }
    return src.slice(start, i + 1);
}

function findViolations(file, src) {
    const v = [];
    const lineOf = (idx) => src.slice(0, idx).split('\n').length;
    // db.delete( and db.update( must carry an org scope in the same statement — a
    // chain split across lines (`db`, then `.delete(` on the next) included. Until
    // §0.160 the pattern needed `db.delete(` on one line, and three writes by id
    // alone — an API-key revoke and two calendar disconnects — passed unseen.
    // Since §0.285 a write behind a with-list too (`db.with(cte).update(` — the office's job write, its locked read and its
    // update one statement): the pattern needed `db.` directly before the verb, and the statement passed unseen.
    const re = /db\s*(?:\.\s*with\s*\([^)]*\)\s*)?\.\s*(delete|update)\s*\(/g;
    let m;
    while ((m = re.exec(src))) {
        const stmt = statementAt(src, m.index);
        if (!/orgId/.test(stmt)) {
            v.push(`${file}:${lineOf(m.index)} — db.${m[1]}() is NOT org-scoped (no orgId in the statement)`);
        }
    }
    // onConflictDoUpdate must gate the update with setWhere on orgId (the cross-tenant write bug).
    const re2 = /onConflictDoUpdate\s*\(/g;
    while ((m = re2.exec(src))) {
        const stmt = statementAt(src, m.index);
        if (!/setWhere[\s\S]*orgId/.test(stmt)) {
            v.push(`${file}:${lineOf(m.index)} — onConflictDoUpdate without setWhere on orgId (cross-tenant overwrite risk)`);
        }
    }
    // Raw SQL (neon's sql`…`, §0.160): an UPDATE or a DELETE names org_id in the
    // same template. calendar-oauth-callback is the one raw writer today.
    const re3 = /sql`([^`]*)`/g;
    while ((m = re3.exec(src))) {
        if (/\b(UPDATE|DELETE)\b/i.test(m[1]) && !/org_id/.test(m[1])) {
            v.push(`${file}:${lineOf(m.index)} — raw SQL UPDATE/DELETE without org_id`);
        }
    }
    return v;
}

// The guard proves it can see what it guards (§0.160): a chain split across lines and
// a raw SQL write, each refused without the org and passed with it.
test('the guard sees a db chain split across lines and a raw SQL write', () => {
    assert.equal(findViolations('x.mjs', 'await db\n    .delete(t)\n    .where(eq(t.id, id));').length, 1, 'a split chain by id alone');
    assert.equal(findViolations('x.mjs', 'await db\n    .update(t)\n    .set(s)\n    .where(and(eq(t.id, id), eq(t.orgId, orgId)));').length, 0);
    assert.equal(findViolations('x.mjs', 'await sql`UPDATE t SET a = ${a} WHERE id = ${id}`;').length, 1, 'a raw UPDATE by id alone');
    assert.equal(findViolations('x.mjs', 'await sql`DELETE FROM t WHERE id = ${id}`;').length, 1, 'a raw DELETE by id alone');
    assert.equal(findViolations('x.mjs', 'await sql`UPDATE t SET updated_at = ${n} WHERE id = ${id} AND org_id = ${o}`;').length, 0);
    assert.equal(findViolations('x.mjs', 'await sql`SELECT id FROM t WHERE id = ${id}`;').length, 0, 'a read is not this guard\'s');
    // §0.285: a write behind a with-list.
    assert.equal(findViolations('x.mjs', 'const [r] = await db.with(was).update(t).set(s).from(was).where(eq(t.id, id));').length, 1, 'a with-list update by id alone');
    assert.equal(findViolations('x.mjs', 'const [r] = await db.with(was).update(t).set(s).from(was).where(and(eq(t.id, id), eq(t.orgId, orgId)));').length, 0);
    assert.equal(findViolations('x.mjs', 'await db.with(old).delete(t).where(eq(t.id, id));').length, 1, 'a with-list delete by id alone');
});

test('every tenant mutation in netlify/functions is org-scoped', () => {
    const files = readdirSync(FN_DIR).filter(f => f.endsWith('.mjs') && !SKIP.has(f));
    assert.ok(files.length > 116, `expected the 117 function files this guard scans (124, less the 7 it skips; 103 -> 117 in §0.342, measured): ${files.length}`);

    const violations = [];
    for (const f of files) {
        violations.push(...findViolations(f, readFileSync(join(FN_DIR, f), 'utf8')));
    }

    assert.deepEqual(
        violations, [],
        `\nUnscoped tenant mutations found (each can read/write/delete across orgs):\n  ${violations.join('\n  ')}\n`,
    );
});
