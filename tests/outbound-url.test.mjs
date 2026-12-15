// tests/outbound-url.test.mjs — THE GUARD for the one address rule (state §0.345; OPEN_ITEMS §1 item 7.6; Jeff, 9 Dec:
// "Check where it connects", "443 or 1024–65535").
//
// src/utils/outboundUrl.js decides what address the server may post an org's records to — at a save, again before every
// send, and (addressRefused) for each address a name resolves to where the one sender connects. Pure runs only: no wait,
// no network. Random cases use a seeded generator.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { BlockList } from 'node:net';
import {
    checkDestination, addressRefused, sameDestination, hostOf, ipv4Of, ipv6Of,
    OUTBOUND_URL_MAX, LOCAL_SUFFIXES, DESTINATION_HELP,
} from '../src/utils/outboundUrl.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join('\n');
const L = 'Endpoint URL';
const WORDS = {
    required: `${L} is required.`,
    notText: `${L} must be text.`,
    noScheme: `${L} must start with https://.`,
    invalid: `${L} is not a valid URL.`,
    scheme: `${L} must use https://.`,
    credentials: `${L} must not carry a user name or password.`,
    port: `${L} must use port 443, or a port from 1024 to 65535.`,
    address: `${L} must be a public address — not a private, local or reserved one.`,
    local: `${L} must be a public host — not a local or private name.`,
    single: `${L} must name a full host, like hooks.example.com.`,
    tooLong: `${L} must be 2,048 characters or fewer.`,
    space: `${L} must not have a space or a line break inside it — paste the address alone.`,
};
const refusedAs = (raw, words, why) => {
    const r = checkDestination(raw);
    assert.equal(r.ok, false, `${why}: ${JSON.stringify(raw)} was taken`);
    assert.equal(r.error, words, `${why}: ${JSON.stringify(raw)}`);
    assert.ok(typeof raw !== 'string' || !raw.trim() || !r.error.includes(raw.trim()), 'a refusal never repeats the address');
};
const takenAs = (raw, href) => {
    const r = checkDestination(raw);
    assert.equal(r.ok, true, `${JSON.stringify(raw)} was refused: ${r.error}`);
    assert.equal(r.value, href);
};

// ── OU1 the rule, in its words ───────────────────────────────────────────────

test('OU1: each refusal in its words, never the address; what is taken is stored as the parser writes it', () => {
    refusedAs(undefined, WORDS.required, 'none');
    refusedAs(null, WORDS.required, 'null');
    refusedAs('   ', WORDS.required, 'blank');
    for (const v of [42, ['https://example.com/'], { toString: () => 'https://example.com/' }, true]) refusedAs(v, WORDS.notText, 'not text');
    refusedAs('hooks.example.com/x', WORDS.noScheme, 'no scheme');
    // A space or a line break inside (§0.358): the parser encodes a space and drops a tab or a line break, so what was pasted
    // with the address became part of it. Said as what it is, whatever else is wrong.
    for (const u of ['https://hooks.example.com/x Copy to clipboard', 'https://hooks.example.com/a b', 'https://hooks.example.com/x\nhttps://b.example.com/', 'https://hooks.example.com/x\ty', 'https://hooks.example.com/x\r\ny',
        'https://hooks.example.com/x\u00a0y', 'https://exa mple.com/', 'Endpoint: https://hooks.example.com/x', 'http://10.0.0.5/ x']) refusedAs(u, WORDS.space, 'REGRESSION: a space inside the address');
    takenAs('\n https://hooks.example.com/x%20y \t', 'https://hooks.example.com/x%20y');   // round it, trimmed; one its owner encoded, theirs
    refusedAs('https://', WORDS.invalid, 'no host');
    for (const u of ['http://hooks.example.com/x', 'ftp://hooks.example.com/', 's3://bucket/path', 'javascript:alert(1)'])
        refusedAs(u, WORDS.scheme, 'REGRESSION: https only');
    for (const u of ['https://user:pw@hooks.example.com/', 'https://user@hooks.example.com/', 'https://:pw@hooks.example.com/'])
        refusedAs(u, WORDS.credentials, 'REGRESSION: a user name or password in the address');
    for (const u of ['https://hooks.example.com:22/', 'https://hooks.example.com:80/', 'https://hooks.example.com:1023/', 'https://hooks.example.com:0/'])
        refusedAs(u, WORDS.port, 'a low port');
    refusedAs('https://hooks.example.com:65536/', WORDS.invalid, 'a port past the last');
    refusedAs('https://10.0.0.5/hook', WORDS.address, 'REGRESSION: a private address');
    refusedAs('https://localhost/hook', WORDS.local, 'REGRESSION: localhost');
    refusedAs('https://metadata/', WORDS.single, 'a single label');
    refusedAs('https://hooks.example.com/' + 'a'.repeat(OUTBOUND_URL_MAX), WORDS.tooLong, 'too long');
    const edge = 'https://hooks.example.com/' + 'a'.repeat(OUTBOUND_URL_MAX - 'https://hooks.example.com/'.length);
    assert.equal(edge.length, OUTBOUND_URL_MAX);
    takenAs(edge, edge);
    refusedAs(edge + 'a', WORDS.tooLong, 'one past the limit');
    assert.equal(OUTBOUND_URL_MAX, 2048);
    for (const p of [1024, 6379, 8088, 8443, 65535]) takenAs(`https://hooks.example.com:${p}/x`, `https://hooks.example.com:${p}/x`);
    takenAs('https://hooks.example.com:443/x', 'https://hooks.example.com/x');
    takenAs('  HTTPS://Hooks.Example.COM/a?b=1  ', 'https://hooks.example.com/a?b=1');
    takenAs('https://http-intake.logs.datadoghq.com/api/v2/logs', 'https://http-intake.logs.datadoghq.com/api/v2/logs');
    takenAs('https://splunk.example.com:8088/services/collector', 'https://splunk.example.com:8088/services/collector');
    takenAs('https://bücher.example.com/', 'https://xn--bcher-kva.example.com/');
    takenAs('https://example.com\\@127.0.0.1/', 'https://example.com/@127.0.0.1/');
    takenAs('https://hooks.example.com/#@127.0.0.1', 'https://hooks.example.com/#@127.0.0.1');
    assert.match(DESTINATION_HELP, /^One https:\/\/ address on the public internet/);
    assert.ok(DESTINATION_HELP.includes('port 443 or 1024–65535') && DESTINATION_HELP.includes('Redirects are not followed.'));
});

// ── OU2 every IPv4 range, at its edges, in every spelling ───────────────────

const RANGES = [
    ['0.0.0.0', '0.255.255.255'], ['10.0.0.0', '10.255.255.255'], ['100.64.0.0', '100.127.255.255'], ['127.0.0.0', '127.255.255.255'],
    ['169.254.0.0', '169.254.255.255'], ['172.16.0.0', '172.31.255.255'], ['192.0.0.0', '192.0.0.255'], ['192.0.2.0', '192.0.2.255'],
    ['192.88.99.0', '192.88.99.255'], ['192.168.0.0', '192.168.255.255'], ['198.18.0.0', '198.19.255.255'], ['198.51.100.0', '198.51.100.255'],
    ['203.0.113.0', '203.0.113.255'], ['224.0.0.0', '239.255.255.255'], ['240.0.0.0', '255.255.255.255'],
];
const dotted = (n) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

test('OU2: every special IPv4 range is refused at both edges; the address beside each is taken; every spelling the parser reads', () => {
    for (const [first, last] of RANGES) {
        for (const a of [first, last]) {
            assert.equal(addressRefused(a), true, a);
            refusedAs(`https://${a}/x`, WORDS.address, a);
        }
        for (const n of [ipv4Of(first) - 1, ipv4Of(last) + 1]) {
            if (n < 0 || n > 0xffffffff) continue;
            const a = dotted(n >>> 0);
            if (RANGES.some(([f, l]) => n >= ipv4Of(f) && n <= ipv4Of(l))) continue;
            assert.equal(addressRefused(a), false, `${a} beside ${first}`);
            takenAs(`https://${a}/x`, `https://${a}/x`);
        }
    }
    for (const a of ['8.8.8.8', '1.1.1.1', '172.15.255.255', '172.32.0.1', '100.128.0.1', '169.253.255.255', '223.255.255.255']) assert.equal(addressRefused(a), false, a);
    // How a hand might write loopback or the metadata address: the parser writes each as a dotted quad, which is refused.
    for (const u of ['https://2130706433/', 'https://0x7f000001/', 'https://0177.0.0.1/', 'https://127.1/', 'https://127.0.1/', 'https://0/',
        'https://0x7f.1/', 'https://017700000001/', 'https://2852039166/', 'https://１２７.０.０.１/', 'https://127。0。0。1/',
        'https://%31%32%37.0.0.1/', 'https://127.0.0.1./', 'https://169.254.169.254/latest/meta-data/']) refusedAs(u, WORDS.address, u);
});

// ── OU3 an IPv4 inside an IPv6 address is judged as that IPv4 ────────────────

test('OU3: mapped, compatible, SIIT, NAT64 and 6to4 forms are judged by the IPv4 they carry', () => {
    for (const u of ['https://[::ffff:127.0.0.1]/', 'https://[::ffff:7f00:1]/', 'https://[::127.0.0.1]/', 'https://[::ffff:a9fe:a9fe]/',
        'https://[::ffff:0:7f00:1]/', 'https://[64:ff9b::7f00:1]/', 'https://[64:ff9b::a9fe:a9fe]/', 'https://[2002:7f00:1::]/',
        'https://[2002:a00:5::1]/', 'https://[::1]/', 'https://[::]/']) refusedAs(u, WORDS.address, `REGRESSION (finding (c)): ${u}`);
    for (const u of ['https://[::ffff:8.8.8.8]/', 'https://[::ffff:808:808]/', 'https://[::808:808]/', 'https://[::ffff:0:808:808]/',
        'https://[64:ff9b::808:808]/', 'https://[2002:808:808::1]/']) assert.equal(checkDestination(u).ok, true, `a public IPv4 inside: ${u}`);
});

// ── OU4 the rest of IPv6: global unicast alone, less its special blocks ──────

test('OU4: only global unicast IPv6 is taken, less the IETF, documentation blocks', () => {
    for (const a of ['fe80::1', 'febf::1', 'fec0::1', 'fc00::1', 'fd00:ec2::254', 'ff02::1', '100::1', '5f00::1', '1fff:ffff::1', '4000::1',
        '2001::1', '2001:1ff::1', '2001:db8::1', '3fff::1', '3fff:fff::1']) {
        assert.equal(addressRefused(a), true, a);
        refusedAs(`https://[${a}]/`, WORDS.address, a);
    }
    for (const a of ['2606:4700:4700::1111', '2a00:1450:4001:80e::200e', '2620:4f:8000::1', '2001:200::1', '2001:db9::1', '3fff:1000::1', '2000::1', '3ffe::1']) {
        assert.equal(addressRefused(a), false, a);
        assert.equal(checkDestination(`https://[${a}]/`).ok, true, a);
    }
});

// ── OU5 names ────────────────────────────────────────────────────────────────

test('OU5: a local name, alone or as a suffix, a trailing dot, a single label and a malformed name are refused; lookalikes are taken', () => {
    for (const x of LOCAL_SUFFIXES) {
        refusedAs(`https://${x}/`, WORDS.local, x);
        refusedAs(`https://foo.${x}/`, WORDS.local, `foo.${x}`);
        refusedAs(`https://foo.${x}./`, WORDS.local, `foo.${x}.`);
    }
    for (const h of ['localhost.', 'LOCALHOST.', 'metadata.google.internal.', 'printer.local.', 'kubernetes.default.svc', 'foo.home.arpa',
        '1.0.0.127.in-addr.arpa']) refusedAs(`https://${h}/`, WORDS.local, `REGRESSION (a trailing dot): ${h}`);
    for (const h of ['metadata', 'metadata.', 'intranet-gw', 'instance-data']) refusedAs(`https://${h}/`, WORDS.single, h);
    for (const h of ['a..b.com', 'foo..', 'x'.repeat(64) + '.com', ('a'.repeat(60) + '.').repeat(5) + 'com']) refusedAs(`https://${h}/`, WORDS.invalid, h.slice(0, 20));
    for (const h of ['my-local.com', 'internal.example.com', 'local.example.com', 'hooks.example.com', 'example.com', 'localhost.example.net', 'x'.repeat(63) + '.com'])
        assert.equal(checkDestination(`https://${h}/`).ok, true, h);
    assert.equal(checkDestination('https://hooks.example.com./x').ok, true, 'one root dot on a public name');
});

// ── OU6 the address the one sender connects to ───────────────────────────────

test('OU6: an address as the resolver writes it; an unreadable one is refused', () => {
    for (const a of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '::1', '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a9fe:a9fe', '2001:db8::1',
        '', 'example.com', '1.2.3', '01.2.3.4', '1.2.3.256', '::ffff:1.2.3.999', '1::2::3', '1:2:3:4:5:6:7:8:9', 'gggg::1', 'fe80::1%eth0', null, undefined, 42])
        assert.equal(addressRefused(a), true, String(a));
    for (const a of ['8.8.8.8', '::ffff:8.8.8.8', '2606:4700::1111', '2002:0808:0808::1', '[2606:4700::1111]']) assert.equal(addressRefused(a), false, a);
    assert.equal(ipv4Of('192.168.1.1'), 0xc0a80101);
    assert.equal(ipv4Of('192.168.01.1'), null);
    assert.deepEqual(ipv6Of('::ffff:127.0.0.1'), [0, 0, 0, 0, 0, 0xffff, 0x7f00, 1]);
    assert.deepEqual(ipv6Of('1:2:3:4:5:6:7:8'), [1, 2, 3, 4, 5, 6, 7, 8]);
    assert.equal(ipv6Of('1:2:3:4:5:6:7'), null);
    assert.equal(ipv6Of('1::2:3:4:5:6:7:8'), null);
});

// ── OU7 the tables against Node's own BlockList ──────────────────────────────

test('OU7: the IPv4 table and the IPv6 rule agree with node:net BlockList on 10,000 seeded addresses each; ipv6Of with the URL parser', () => {
    const list = new BlockList();
    for (const [first, last] of RANGES) list.addRange(first, last, 'ipv4');
    let seed = 0x2545f491;
    const next = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed; };
    for (let i = 0; i < 10000; i++) {
        const a = dotted(i % 2 ? next() : (ipv4Of(RANGES[i % RANGES.length][i % 4 < 2 ? 0 : 1]) + (i % 4 === 0 ? -1 : i % 4 === 3 ? 1 : 0)) >>> 0);
        assert.equal(addressRefused(a), list.check(a, 'ipv4'), a);
    }
    const v6 = new BlockList();
    v6.addSubnet('2000::', 3, 'ipv6');
    const out = new BlockList();
    out.addSubnet('2001::', 23, 'ipv6'); out.addSubnet('2001:db8::', 32, 'ipv6'); out.addSubnet('3fff::', 20, 'ipv6'); out.addSubnet('2002::', 16, 'ipv6');
    for (let i = 0; i < 10000; i++) {
        const w = Array.from({ length: 8 }, (_, k) => (k === 0 ? [0x2001, 0x2002, 0x3fff, 0x2400, 0x1fff, 0x4000, 0xfe80][next() % 7] : k === 1 && i % 3 === 0 ? next() % 0x300 : next() & 0xffff));
        if (w[0] === 0x2002) continue;   // 6to4: judged as the IPv4 it carries (OU3)
        const a = w.map((x) => x.toString(16)).join(':');
        const parsed = new URL(`https://[${a}]/`).hostname.slice(1, -1);
        assert.deepEqual(ipv6Of(parsed), w, `ipv6Of(${parsed})`);
        assert.equal(addressRefused(a), !(v6.check(a, 'ipv6') && !out.check(a, 'ipv6')), a);
    }
});

// ── OU8 a held address, and the host a row names ─────────────────────────────

test('OU8: a held address named again in any spelling of it is the held one; a host is named without its path or query', () => {
    assert.equal(sameDestination('https://hooks.example.com/x', ' https://hooks.example.com/x '), true);
    assert.equal(sameDestination('HTTPS://HOOKS.example.com:443/x', 'https://hooks.example.com/x'), true);
    assert.equal(sameDestination('https://[::ffff:127.0.0.1]/x', 'https://[::ffff:7f00:1]/x'), true, 'a held refused address, re-sent, is still the held one');
    assert.equal(sameDestination('https://hooks.example.com/y', 'https://hooks.example.com/x'), false);
    assert.equal(sameDestination(undefined, 'https://hooks.example.com/x'), false);
    assert.equal(sameDestination('https://hooks.example.com/x', null), false);
    assert.equal(sameDestination('not a url', 'not a url'), true, 'the same text');
    assert.equal(sameDestination('not a url', 'not a urll'), false);
    // Held with a space inside (§0.358): refused at every send, so its corrected spelling is one named anew, asked and stored.
    assert.equal(sameDestination('https://hooks.example.com/x%20y', 'https://hooks.example.com/x y'), false, 'REGRESSION: the corrected address read as the held one and never stored');
    assert.equal(sameDestination('https://hooks.example.com/x y', ' https://hooks.example.com/x y'), true);
    assert.equal(hostOf('https://intake.example.com:8443/v1?dd-api-key=KEY#f'), 'intake.example.com:8443');
    assert.equal(hostOf('nonsense'), 'invalid url');
    assert.equal(hostOf(null), 'invalid url');
});

// ── OU9 one rule, readable by the screens ────────────────────────────────────

test('OU9: the rule imports nothing (the screens read it), and no other file holds a private range or a local name', () => {
    const own = read('src/utils/outboundUrl.js');
    assert.ok(!/^\s*import\s/m.test(own) && !/\brequire\(/.test(own), 'pure: the screens import it through Vite');
    const MARKS = [/169\.254/, /::ffff/, /\bfc00\b/, /\bfe80\b/, /['"]localhost['"]/, /isPrivateHost/,
        /['"`]127\.0\.0\.1/, /['"`]10\.\d+\./, /['"`]192\.168\./, /['"`]172\.(1[6-9]|2\d|3[01])\./, /\b(a|first|octet)\s*===\s*(10|127)\b/,
        /\.(endsWith|startsWith|includes)\(\s*['"`]\.?(local|internal|localhost|lan|home\.arpa)['"`]\s*\)/];
    for (const probe of ["h.endsWith('.local')", "h.startsWith('192.168.')", "a === 10 || a === 127", "host === '127.0.0.1'", "h.includes('.internal')"])
        assert.ok(MARKS.some((m) => m.test(probe)), probe);
    const walk = (dir) => readdirSync(new URL('../' + dir, import.meta.url), { recursive: true }).map((x) => dir + String(x).replace(/\\/g, '/'))
        .filter((f) => /\.(m?js|jsx|ts)$/.test(f));
    const found = [...walk('netlify/functions/'), ...walk('src/')].filter((f) => f !== 'src/utils/outboundUrl.js')
        .filter((f) => MARKS.some((m) => m.test(code(read(f)))));
    assert.deepEqual(found, [], 'REGRESSION: a second copy of the address rule — read checkDestination / addressRefused instead');
});
