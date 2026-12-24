// tests/itest-targets-test-db.test.mjs
//
// Every integration suite points the db client at DATABASE_URL_TEST before
// anything imports db/index.ts — and refuses to run without it (state §0.145).
//
// WHY: db/index.ts instantiates the Neon client at import from
// NETLIFY_DATABASE_URL. Eighteen suites reassigned it from DATABASE_URL_TEST as
// their first statement; tests/integration/job-heartbeat.itest.mjs did not. On
// CI (no .env) the client threw and the integration job was red on every run
// from 13 Sep; on a machine with .env — where NETLIFY_DATABASE_URL is the
// APPLICATION database, the main branch dev and prod share — that suite ran
// its deletes and writes against live data. The schema guard could not tell:
// the app database has every column it checks. Source scan (§18b23): the two
// lines, in this order, before the first import.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { parse } from '@babel/parser';
import * as roles from '../src/utils/roles.js';
import * as gate from '../netlify/functions/_roleGate.mjs';
import { GATES } from './integration/_gates.mjs';

const DIR = new URL('../tests/integration/', import.meta.url);
const GUARD = "if (!process.env.DATABASE_URL_TEST) {";
const REDIRECT = 'process.env.NETLIFY_DATABASE_URL = process.env.DATABASE_URL_TEST;';

test('every *.itest.mjs refuses to run without DATABASE_URL_TEST and redirects NETLIFY_DATABASE_URL to it before its first import', () => {
    const suites = readdirSync(DIR).filter(f => f.endsWith('.itest.mjs')).sort();
    assert.ok(suites.length >= 66, `expected the nineteen suites, found ${suites.length}`);
    for (const f of suites) {
        const s = readFileSync(new URL(f, DIR), 'utf8');
        const guardAt = s.indexOf(GUARD), redirectAt = s.indexOf(REDIRECT);
        assert.ok(guardAt > -1, `${f}: no DATABASE_URL_TEST refusal`);
        assert.ok(redirectAt > guardAt, `${f}: NETLIFY_DATABASE_URL is not redirected after the refusal`);
        const firstImport = s.search(/^\s*import\s/m);
        assert.ok(firstImport > -1 && redirectAt < firstImport, `${f}: the redirect must come before the first import (db/index.ts reads the URL at import)`);
    }
});

// Fifteen suites, and six more since, wrote role rules of their own beside the sign-in they fake (state §0.438; guide
// §18b252): their refusals proved the copy. Read as code: beside verifyAuth, the shared ones or the app's by name.
const APPS = { ...roles, ...gate };
const walk = (n, visit) => { if (typeof n?.type !== 'string') return; visit(n); for (const k of Object.keys(n)) if (k !== 'loc' && !/Comments$/.test(k)) for (const c of Array.isArray(n[k]) ? n[k] : [n[k]]) walk(c, visit); };
// What a suite's sign-in fake hands on: [each name that is not the app's own, how many fakes].
const fakesIn = (src) => {
    const own = [], bound = {}, text = (n) => src.slice(n.start, n.end);
    let fakes = 0;
    const { program } = parse(src, { sourceType: 'module' });
    walk(program, (n) => {
        const from = n.type === 'ImportDeclaration' ? n.source.value : n.type === 'VariableDeclarator' && n.init?.type === 'AwaitExpression' ? /^import\(\s*'([^']+)'\s*\)$/.exec(text(n.init.argument))?.[1] : null;
        if (from) for (const id of n.type === 'ImportDeclaration' ? n.specifiers.map((x) => x.local.name) : n.id.type === 'Identifier' ? [n.id.name] : []) bound[id] = from;
    });
    walk(program, (n) => {
        if (n.type !== 'CallExpression' || text(n.callee) !== 'mock.module') return;
        if (/roles\.js|_roleGate\.mjs/.test(text(n.arguments[0]))) own.push('the rules themselves');
        if (!/functions\/auth\.mjs/.test(text(n.arguments[0]))) return;
        fakes++;
        const named = n.arguments[1].properties.find((p) => p.key?.name === 'namedExports').value;
        if (named.type !== 'ObjectExpression') { own.push('not read'); return; }
        for (const p of named.properties) {
            const v = p.argument || p.value, from = v && bound[v.object?.name || v.name];
            if (p.key?.name === 'verifyAuth') continue;
            if (p.type === 'SpreadElement' ? v.name === 'GATES' && from === './_gates.mjs' : v?.type === 'MemberExpression' && v.property.name === p.key.name && /\/(utils\/roles\.js|_roleGate\.mjs)$/.test(from || '')) continue;
            own.push(p.key?.name || text(p));
        }
    });
    return [own, fakes];
};

test('a suite fakes who is signed in and nothing else: every role rule beside it is the app\'s own', () => {
    let fakes = 0;
    for (const f of readdirSync(DIR).filter((x) => x.endsWith('.mjs'))) {
        const [own, n] = fakesIn(readFileSync(new URL(f, DIR), 'utf8'));
        assert.deepEqual(own, [], `REGRESSION: ${f} writes a role rule of its own`);
        fakes += n;
    }
    assert.ok(fakes >= 96, `${fakes} sign-ins faked`);
    // The shared ones are the app's, every name auth.mjs hands on beside what reads a session.
    for (const [k, v] of Object.entries(GATES)) assert.equal(v, APPS[k], k);
    const handed = /export \{([^}]*)\};/.exec(readFileSync(new URL('../netlify/functions/auth.mjs', import.meta.url), 'utf8'))[1].split(',').map((x) => x.trim()).filter(Boolean);
    assert.deepEqual(Object.keys(GATES).sort(), handed.sort());
    // What it refuses, and what it reads as the app's.
    const say = (props, head = '') => fakesIn(`${head}\nmock.module(new URL('../../netlify/functions/auth.mjs', import.meta.url).href, { namedExports: { verifyAuth: async () => ({}), ${props} } });`);
    const NS = "const roles = await import('../../src/utils/roles.js');", G = "import { GATES } from './_gates.mjs';";
    assert.deepEqual(say('...GATES', G), [[], 1]);
    assert.deepEqual(say('canSeeAll: roles.canSeeAll', NS), [[], 1]);
    for (const [props, head] of [['requireWrite: () => null', G], ['requireRole(a, b) { return null; }', G], ['requireWrite', 'const requireWrite = () => null;'], ['canSeeAll: roles.isAdmin', NS], ['canSeeAll: roles.canSeeAll', 'const roles = { canSeeAll: () => true };'], ['...GATES', 'const GATES = {};']]) assert.equal(say(props, head)[0].length, 1, props);
    assert.deepEqual(fakesIn("mock.module(new URL('../../netlify/functions/_roleGate.mjs', import.meta.url).href, {});")[0], ['the rules themselves']);
});

test('the package script names every suite in the directory — a suite the script forgets never runs on CI', () => {
    const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
    const named = new Set((pkg.scripts['test:int'].match(/tests\/integration\/[a-z-]+\.itest\.mjs/g) || []).map(p => p.slice('tests/integration/'.length)));
    for (const f of readdirSync(DIR).filter(f => f.endsWith('.itest.mjs'))) assert.ok(named.has(f), `${f} is not in npm run test:int`);
});
