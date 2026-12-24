// tests/inbound-and-form.test.mjs — THE GUARD of what comes in from outside (state §0.430, guide §18b243; the batch plan's
// step 83): the web form, the logged email, and the one rule for an email address — where one is stored, and where one is
// mailed. RUN: the real endpoints on the gate engine, and the pure rules they ask.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { ask, load, ROOT } from './gates/engine.mjs';
import { readsAsAddress, addressesRefused, oneAddress } from '../src/utils/orgIdentity.js';
import { reachable } from '../src/utils/approvalNotices.js';
import { recipientStanding } from '../src/utils/exportSchedule.js';
import { notifyAddressOk } from '../src/utils/backupSchedule.js';
import { billingRecipientOf, quoteRecipientOf } from '../src/utils/quoteRecipient.js';
import { addressCellRefusal } from '../src/utils/importCells.js';
import { planContactImport } from '../src/utils/importLinks.js';
import { planLeadImport } from '../src/utils/leadImport.js';
import { inboundContactOf, inboundDealOf } from '../src/utils/inboundLinks.js';
import { cleanWebToLead, thankYouRefused, webLeadIdRefused, formKeyOf } from '../src/utils/webToLead.js';

const G = globalThis.__gates;
const o = { orgId: 'org_a' };
const ME = { id: 'usr_me', ...o, clerkUserId: 'user_me', name: 'Ada Admin', role: 'Admin', active: true, email: 'ada@x.test', profile: {} };
const KEY = '3f2504e0-4f89-41d3-9a0c-0305e82c3301';
test.before(() => { G.sql = true; });
test.after(() => { G.sql = false; });

// One request answered whole: { status, body, headers, ops }.
async function asked(f, r, role = 'Admin') {
    const handler = await load(f);
    let res;
    await ask(async (e, c) => (res = await handler(e, c)), f, { qs: {}, ...r }, role);
    let body = res.body;
    try { body = JSON.parse(res.body); } catch { /* a page */ }
    return { status: res.statusCode, body, headers: res.headers || {}, ops: G.ops };
}
const inserted = (r, table) => r.ops.filter((op) => op.kind === 'insert' && op.table === table).flatMap((op) => [].concat(op.given || []));
const LISTS = ['a@b.co,c@d.co', 'a@b.co; c@d.co', 'Ann <a@b.co>', 'a b@c.co', 'n/a', 'a@b', 'a@@b.co', 'a@b..co', 'a@b.co.', 'a\u200b@b.co', 'a@b.co\nc@d.co'];

test('IF1 an address a record may hold is one address by its shape: a mark or a letter the app does not mail to is still an address; a list, a name, a space or a hidden character is none', () => {
    for (const v of LISTS) assert.deepEqual([readsAsAddress(v), oneAddress(v)], [false, null], JSON.stringify(v));
    for (const v of ['a@b.co', ' a@b.co ', "o'neil+x@mail.b.co"]) assert.deepEqual([readsAsAddress(v), oneAddress(v)], [true, v.trim()], v);
    for (const v of ['r&d@acme.com', 'jos\u00e9@acme.com', 'a#1@acme.com']) assert.deepEqual([readsAsAddress(v), oneAddress(v)], [true, null], `${v}: held, never mailed`);
    for (const v of [null, undefined, 7, {}, '']) assert.equal(readsAsAddress(v), false);
    const F = [['email', 'Email'], ['personalEmail', 'Email 2']];
    assert.equal(addressesRefused({ email: '', personalEmail: null }, F), null, 'a blank is none');
    assert.deepEqual(addressesRefused({ email: 'a@b.co', personalEmail: 'n/a' }, F), { error: 'Email 2: this is not one email address. Type one, like name@company.com, or leave it blank.', field: 'personalEmail' });
    assert.equal(addressesRefused({ email: ' n/a ' }, F, null, { email: 'n/a' }), null, 'what a record holds is never asked again');
    assert.equal(addressesRefused({ email: 'n/a' }, F, { email: 'tbd' })?.field, 'email');
});

test('IF2 the one sender mails one address that reaches someone, or makes no call — a list, a placeholder, a blank', async () => {
    const { sendEmail } = await import(new URL('netlify/functions/send-email.mjs', ROOT).href);
    const before = [globalThis.fetch, process.env.RESEND_API_KEY], sent = [];
    process.env.RESEND_API_KEY = 're_test';
    globalThis.fetch = async (url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 200, json: async () => ({ id: 'm1' }), text: async () => '{}' }; };
    try {
        const mail = { subject: 'S', html: '<p>x</p>', text: 'x' };
        for (const to of [...LISTS, 'x@placeholder.local', 'usr_1@no-email.invalid', '', null, undefined, [], ['a@b.co', 'n/a'], 'r&d@acme.com']) {
            await assert.rejects(sendEmail({ to, ...mail }), (e) => e.notSent === true && !/@/.test(e.message), `REGRESSION: handed to the mail service: ${JSON.stringify(to)}`);
        }
        assert.deepEqual(sent, []);
        await sendEmail({ to: ' a@b.co ', ...mail, replyTo: 'help@acme.com, me@acme.com' });
        await sendEmail({ to: ['a@b.co', 'c@d.co'], ...mail, replyTo: 'help@acme.com' });
        assert.deepEqual(sent.map((m) => [m.to, m.reply_to]), [[['a@b.co'], undefined], [['a@b.co', 'c@d.co'], 'help@acme.com']]);
    } finally { globalThis.fetch = before[0]; if (before[1] === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = before[1]; }
});

test('IF3 every list of recipients asks the same rule', () => {
    const at = (email, over = {}) => ({ id: 'usr_1', orgId: 'org_a', name: 'Ann', role: 'Admin', active: true, clerkUserId: 'user_1', email, ...over });
    const primary = (email) => { const people = [{ id: 'c1', firstName: 'Cy', email }]; return quoteRecipientOf({ contactIds: ['c1'] }, people, people); };
    for (const v of [...LISTS, 'x@placeholder.local', 'r&d@acme.com']) {
        assert.deepEqual([reachable(at(v)), notifyAddressOk(v), primary(v)], [false, false, /placeholder/.test(v) ? null : { refused: true, name: 'Cy' }], JSON.stringify(v));
        assert.equal(recipientStanding(at(v)), 'has no email address that reaches them', JSON.stringify(v));
    }
    assert.deepEqual([reachable(at('a@b.co')), reachable(at('a@b.co', { active: false })), reachable(null), notifyAddressOk('a@b.co'), notifyAddressOk(' a@b.co')], [true, false, false, true, false]);
    assert.deepEqual([primary('a@b.co')?.email, recipientStanding(at('a@b.co'))], ['a@b.co', null]);
    // A quote's own billing contact, as typed.
    assert.deepEqual(['Pat Lee <pat@acme.com>', 'pat@acme.com', 'Pat Lee', '', null].map(billingRecipientOf),
        [{ email: 'pat@acme.com', name: 'Pat Lee' }, { email: 'pat@acme.com', name: '' }, null, null, null]);
    for (const v of ['pat@acme.com, lee@acme.com', 'Pat <pat@acme>', 'Pat Lee pat@acme.com']) assert.deepEqual(billingRecipientOf(v), { refused: true }, v);
});

test('IF4 a quote whose billing contact is no one address is refused in words, and nobody is mailed in its place', async () => {
    const rows = { users: [ME], quotes: [{ id: 'q1', ...o, opportunityId: 'opp_1', name: 'Q', quoteNumber: 'Q-1', status: 'Approved', billingContact: 'pat@acme.com, lee@acme.com', lineItems: [{ productName: 'Pump', listPrice: 100, quantity: 1 }] }],
        opportunities: [{ id: 'opp_1', ...o, ownerId: 'usr_me', account: 'Acme', contactIds: ['c1'] }], contacts: [{ id: 'c1', ...o, firstName: 'Cy', email: 'cy@acme.com' }], settings: [{ ...o, extra: {} }] };
    const r = await asked('quote-email', { method: 'POST', body: { quoteId: 'q1' }, rows, env: { RESEND_API_KEY: 're_test' } });
    assert.deepEqual([r.status, r.body.error], [422, 'This quote’s billing contact is not one email address that reaches someone, so nothing was sent.']);
    // The primary contact's address, held and not one the app mails: said as that — of a contact the caller may read alone.
    const primary = (ownerId, role) => asked('quote-email', { method: 'POST', body: { quoteId: 'q1' }, env: { RESEND_API_KEY: 're_test' }, rows: { ...rows, users: [{ ...ME, role }], quotes: [{ ...rows.quotes[0], billingContact: null }], contacts: [{ id: 'c1', ...o, firstName: 'Cy', lastName: 'Lee', email: 'r&d@acme.com', ownerId }] } }, role);
    assert.deepEqual([(await primary('usr_me', 'User')).body.error, (await primary('usr_other', 'User')).body.error], [
        'The email address on file for Cy Lee is not one the app can send to, so nothing was sent. Change it on the contact, then send the quote again.',
        'No customer email found. Add an email address to the deal’s primary contact, then send the quote again.']);
});

// ── Where one is stored ──
const only = (table, rows, base = {}) => (op) => (op.table === table ? (op.kind === 'select' ? rows : op.kind === 'insert' ? [].concat(op.given || []) : rows) : { users: [ME], settings: [{ ...o, extra: { dispatchEnabled: true } }], ...base }[op.table] || []);
const no = (name) => `${name}: this is not one email address. Type one, like name@company.com, or leave it blank.`;
test('IF5 an address named anew on a contact, a lead or a customer is one address — a create, an edit, a file; the one held is never asked again', async () => {
    const C = { id: 'c1', ...o, firstName: 'Cy', lastName: 'Lee', email: 'tbd', ownerId: 'usr_me', mergeArchived: false }, L = { id: 'lead_1', ...o, firstName: 'Lee', lastName: 'Ray', email: 'tbd', ownerId: 'usr_me', status: 'New' },
        D = { id: 'dc1', ...o, name: 'Acme', contactEmail: 'tbd', customerNumber: 'CUST-0001' };
    const said = async (f, r) => { const a = await asked(f, r); return [a.status, a.body.error, a.body.field, a.ops.some((op) => ['insert', 'update', 'batch'].includes(op.kind))]; };
    for (const [f, table, row, key, name] of [['contacts', 'contacts', C, 'email', 'Email'], ['contacts', 'contacts', C, 'personalEmail', 'Email 2'], ['leads', 'leads', L, 'email', 'Email'], ['dispatch-customers', 'dispatch_customers', D, 'contactEmail', 'Email']]) {
        const fresh = { id: `${row.id}_new`, name: 'Acme', firstName: 'A', lastName: 'B' };
        assert.deepEqual(await said(f, { method: 'POST', body: { ...fresh, [key]: 'a@b.co; c@d.co' }, rows: only(table, []) }), [400, no(name), key, false], `${f} create`);
        assert.deepEqual(await said(f, { method: 'PUT', qs: { id: row.id }, body: { id: row.id, [key]: 'n/a' }, rows: only(table, [row]) }), [400, no(name), key, false], `${f} edit`);
        const kept = await asked(f, { method: 'PUT', qs: { id: row.id }, body: { id: row.id, [key]: row[key] ?? '', notes: 'x' }, rows: only(table, [row]) });
        assert.equal(kept.status, 200, `REGRESSION: ${f}: the address it holds, asked again: ${JSON.stringify(kept.body)}`);
    }
    // A file: refused whole, its rows named.
    for (const f of ['contacts', 'leads']) {
        const r = await asked(f, { method: 'POST', body: [{ id: 'n1', firstName: 'A', lastName: 'B', email: 'a@b.co' }, { id: 'n2', firstName: 'C', lastName: 'D', email: 'tbd' }], rows: only(f, []) });
        assert.deepEqual([r.status, r.body.ids, inserted(r, f)], [400, ['n2'], []], f);
    }
    const over = (email) => asked('contacts', { method: 'PUT', body: [{ id: 'c1', email }], rows: only('contacts', [C]) });
    assert.deepEqual([(await over('n/a')).status, (await over('tbd')).status], [400, 200], 'an Overwrite: named anew, and the one held');
    // A delete's Undo puts back what was held.
    const undo = await asked('contacts', { method: 'POST', body: { ...C, restore: true }, rows: only('contacts', []) });
    assert.notEqual(undo.status, 400, 'REGRESSION: the Undo of a contact deleted with an old address is refused');
    // Preview names the row's cell before anything is sent — but for the address the contact it overwrites holds.
    const HELD = [{ id: 'c1', firstName: 'Cy', lastName: 'Lee', email: 'cy@acme.com', personalEmail: 'a@b.co, c@d.co' }];
    const plan = (...rows) => { const p = planContactImport(rows, null, [], HELD); return [p.records.length, p.conflicts.length, p.refused.map((r) => [r.rowNumber, r.field, r.value, r.why])]; };
    const ROW = { firstName: 'Cy', lastName: 'Lee', email: 'cy@acme.com' }, NO = 'This is not one email address.';
    assert.deepEqual(plan({ ...ROW, personalEmail: ' a@b.co, c@d.co ' }), [1, 1, []], 'REGRESSION: an Overwrite carrying the address its contact holds is refused at Preview');
    assert.deepEqual(plan({ ...ROW, personalEmail: 'n/a' }, ROW), [1, 1, [[2, 'Email 2', 'n/a', NO]]], 'one named anew is, and takes no other row with it');
    assert.deepEqual(plan({ firstName: 'New', lastName: 'One', email: 'tbd' }, { firstName: 'Two', lastName: 'Two', email: 'tbd' }), [0, 0, [[2, 'Email', 'tbd', NO], [3, 'Email', 'tbd', NO]]], 'a new contact\'s');
    const NEW = { firstName: 'New', lastName: 'One', email: 'new@acme.com' };
    assert.deepEqual(plan({ ...NEW, personalEmail: 'n/a' }, NEW), [1, 0, [[2, 'Email 2', 'n/a', NO]]], 'a new row refused takes no other new row of its email with it');
    assert.deepEqual([addressCellRefusal('leads', { email: 'a@b.co, c@d.co' })?.field, addressCellRefusal('leads', { email: ' ' }), addressCellRefusal('accounts', { email: 'n/a' })], ['Email', null, null]);
    assert.deepEqual(planLeadImport([{ cells: ['A', 'B', 'n/a'], row: 4 }], { firstName: 0, lastName: 1, email: 2 }).refused, ['Row 4: Email “n/a” — This is not one email address.']);
});

test('IF5b a merge of two contacts takes either one\'s own address as it is, and no other that is none; a visit email is not sent to an address that is none, and the job says so', async () => {
    const who = (id, email) => ({ id, ...o, firstName: 'Cy', lastName: 'Lee', email, personalEmail: null, managers: [], directReports: [], mergeArchived: false, mergedIntoId: null });
    const merge = (email) => asked('merge', { method: 'POST', body: { entityType: 'contact', survivorId: 's', archivedId: 'a', performedBy: 'x', resolvedFields: { email } }, rows: (op) => ({ users: [ME], contacts: [who('s', 'cy@acme.com'), who('a', 'tbd')].filter((x) => op.kind !== 'select' || op.sql().params.includes(x.id)), settings: [{ ...o, extra: {} }] })[op.table] || [] });
    const bad = await merge('n/a');
    assert.deepEqual([bad.status, bad.body.error, bad.ops.some((op) => op.kind === 'batch')], [400, no('Email'), false]);
    assert.notEqual((await merge('tbd')).status, 400, 'the one merged away holds it');
    const { notifyCustomer } = await import(new URL('netlify/functions/_customerNotify.mjs', ROOT).href);
    const cfg = { enabled: true, confirmationEmail: true, confirmationSms: false, statusLink: false };
    const job = { id: 'j1', ...o, customerId: 'dc1', status: 'scheduled', title: 'Fix', scheduledDate: '2027-01-05', scheduledTime: '09:00' };
    G.rows = (op) => ({ settings: [{ ...o, companyName: 'Acme', extra: { customerNotifications: cfg } }], dispatch_jobs: [job], dispatch_customers: [{ id: 'dc1', ...o, name: 'Lee Co', contactEmail: 'a@b.co, c@d.co' }] })[op.table] || [];
    const real = globalThis.fetch, calls = [], key = process.env.RESEND_API_KEY;
    process.env.RESEND_API_KEY = 're_test'; globalThis.fetch = async (u) => { calls.push(u); return { ok: true, status: 200, json: async () => ({ id: 'm' }), text: async () => '{}' }; };
    try {
        const { sent } = await notifyCustomer({ orgId: 'org_a', before: null, after: job, actorName: 'Ada' });
        assert.deepEqual([sent.map((e) => [e.channel, e.ok, e.to, e.error]), calls], [[['email', false, 'a@b.co, c@d.co', 'the customer email on file is not one email address that reaches someone']], []]);
    } finally { globalThis.fetch = real; if (key === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = key; }
});

test('IF6 the company\'s support email and a member\'s address named anew are ones the app can mail; the web form\'s thank-you page is an https address', async () => {
    const extra = { companySupportEmail: 'old, two', webToLead: { enabled: true, token: 'T'.repeat(32), source: 'Web Form', thankYouUrl: null } };
    const put = (body) => asked('settings', { method: 'PUT', body, rows: only('settings', [{ id: 'org_a', ...o, extra }]) });
    const bad = await put({ companySupportEmail: 'help@acme.com, me@acme.com' });
    assert.deepEqual([bad.status, bad.body.field], [400, 'companySupportEmail']);
    assert.match(bad.body.error, /^Support email: /);
    for (const v of ['help@acme.com', '', 'old, two']) assert.notEqual((await put({ companySupportEmail: v })).status, 400, JSON.stringify(v));
    const thanks = await put({ webToLead: { ...extra.webToLead, thankYouUrl: 'yourcompany.com/thanks' } });
    assert.deepEqual([thanks.status, thanks.body.field], [400, 'webToLead'], 'REGRESSION: dropped, and nobody told');
    for (const [v, held, refused] of [['http://a.co/x', null, true], ['https://a.co/x y', null, true], ['https://localhost/x', null, true], ['javascript:alert(1)', null, true], [`https://a.co/${'x'.repeat(500)}`, null, true], ['https://intranet/thanks', null, true],
        ['https://a.co/x', null, false], ['', 'https://a.co/x', false], ['http://old.co', 'http://old.co', false]]) assert.equal(!!thankYouRefused({ thankYouUrl: v }, { thankYouUrl: held }), refused, v);
    assert.match(thankYouRefused({ thankYouUrl: `https://a.co/${'x'.repeat(500)}` }), /longer than 500 characters/, 'a true reason');
    assert.deepEqual([cleanWebToLead({ thankYouUrl: ' https://a.co/x ' }).thankYouUrl, cleanWebToLead({ thankYouUrl: 'http://a.co' }).thankYouUrl], ['https://a.co/x', null]);
    const HELD = { id: 'usr_2', ...o, name: 'Bo Rep', role: 'User', active: true, email: 'old, two', profile: { personalEmail: 'tbd' } };
    const user = (body) => asked('users', { method: 'PUT', body: { id: 'usr_2', ...body }, rows: only('users', [HELD, ME]) });
    const r = await user({ email: 'bo@acme.com, two@acme.com' });
    assert.deepEqual([r.status, r.body.field, r.body.error], [409, 'email', 'That is not one email address that reaches someone. Type one, like name@company.com.']);
    assert.equal((await user({ personalEmail: 'n/a' })).body.field, 'personalEmail');
    const kept = await user({ email: 'old, two', personalEmail: 'tbd', phone: '555-0100' });   // beside one real change: a save of none writes nothing, and asks nothing
    assert.deepEqual([kept.status, kept.ops.filter((op) => op.kind === 'update' && op.table === 'users').length], [200, 1], `the ones held are never asked again: ${JSON.stringify(kept.body)}`);
    // The address Clerk signs a member in with is stored whatever its shape: refused, their mail went on to the one they left.
    G.clerkCall = (name) => (name === 'getUser' ? { id: 'user_me', emailAddresses: [{ emailAddress: 'r&d@acme.com', verification: { status: 'verified' } }] } : { data: [] });
    try {
        const own = await asked('users', { method: 'PUT', qs: { me: 'true' }, body: { id: 'usr_me', email: 'r&d@acme.com' }, rows: only('users', [ME]) }, 'User');
        assert.notEqual(own.status, 409, JSON.stringify(own.body));
        assert.ok(own.ops.some((op) => op.kind === 'update' && op.table === 'users' && op.given?.email === 'r&d@acme.com'));
    } finally { delete G.clerkCall; }
});

// ── The web form ──
const token = (n) => `inboundformtoken0000000${String(n).padStart(3, '0')}`;
const orgOf = (t, over = {}, row = {}) => ({ ...o, companyName: '', extra: { companyDisplayName: 'Acme Air', webToLead: { enabled: true, token: t, source: 'Web Form', ...over } }, ...row });
const BODY = { firstName: 'Ann', lastName: 'Lee', company: 'Lee Co', email: 'ann@lee.co', phone: '555', message: 'Hi' };
const plain = (body) => new URLSearchParams(body).toString();
const form = (t, over, { leads = [], row, method = 'POST', body = BODY, json = false, env } = {}) => asked('lead-intake', { method, qs: { t }, env,
    headers: { 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded' }, body: json ? body : plain(body),
    rows: (op) => (op.table === 'settings' ? [orgOf(t, over, row)] : op.table === 'leads' ? (op.kind === 'insert' ? (typeof leads === 'function' ? leads(op) : [{ ...op.given }]) : typeof leads === 'function' ? leads(op) : leads) : []) }, null);

test('IF7 the same press of Send twice is one lead: thanked again, nothing made, nothing fired; other words, another page or no key is another lead', async () => {
    const kept = new Map();
    const leads = (op) => { if (op.kind !== 'insert') return []; const v = [].concat(op.given)[0]; if (kept.has(v.id)) return []; kept.set(v.id, v); return [v]; };
    const t = token(1);
    const one = await form(t, {}, { leads, body: { ...BODY, formKey: KEY } });
    assert.equal(one.status, 200);
    const [id] = [...kept.keys()];
    assert.match(id, /^lead_web_[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/);
    const fired = (r) => r.ops.filter((op) => op.kind === 'insert' && op.table !== 'leads').length + r.ops.filter((op) => ['automations', 'webhook_subscriptions'].includes(op.table)).length;
    assert.ok(fired(one) > 0, 'the first is recorded and its rules read');
    const two = await form(t, {}, { leads, body: { ...BODY, formKey: KEY } });
    assert.deepEqual([two.status, two.body, kept.size, fired(two)], [200, one.body, 1, 0], 'REGRESSION: a double press made two leads, or ran its rules twice');
    await form(t, {}, { leads, body: { ...BODY, message: 'Hi again', formKey: KEY } });
    await form(t, {}, { leads, body: { ...BODY, formKey: KEY.replace('3f', '4f') } });
    for (let i = 0; i < 2; i++) await form(t, {}, { leads });
    for (const formKey of ['x', 'x', '', 'z'.repeat(36)]) await form(t, {}, { leads, body: { ...BODY, formKey } });
    assert.equal(kept.size, 9, 'each its own lead');
    assert.ok([...kept.keys()].every((k) => k.startsWith('lead_web_')), 'every one marked as the form\'s');
    assert.ok([...kept.values()].every((v) => !('formKey' in v)), 'the key is no field of a lead');
    // Another org's form, the same key and words: another lead.
    await form(t, {}, { leads, body: { ...BODY, formKey: KEY }, row: { orgId: 'org_b' } });
    assert.equal(kept.size, 10);
    const page = (await form(t, {}, { method: 'GET' })).body, keys = [page, (await form(t, {}, { method: 'GET' })).body].map((h) => formKeyOf({ formKey: /name="formKey" value="([^"]+)"/.exec(h)?.[1] }));
    assert.ok(keys[0] && keys[1] && keys[0] !== keys[1], 'a key a page');
});

test('IF8 an org takes 30 web leads in 15 minutes whichever instance they reach: counted in its own rows; a count that failed is no yes', async () => {
    const t = token(2), counted = (n) => (op) => (op.kind === 'insert' ? [{ ...[].concat(op.given)[0] }] : [{ n }]);
    const full = await form(t, {}, { leads: counted(30), json: true });
    assert.deepEqual([full.status, inserted(full, 'leads')], [429, []]);
    const count = full.ops.find((op) => op.kind === 'select' && op.table === 'leads').sql();
    assert.ok(count.params.includes('org_a') && count.params.includes('lead_web_') && count.params.includes(15) && /"org_id" = \$\d/.test(count.text) && /make_interval/.test(count.text), count.text);
    assert.equal((await form(t, {}, { leads: counted(29), json: true })).status, 201);
    const err = console.error; console.error = () => {};
    try { const broke = await form(t, {}, { leads: () => { throw new Error('down'); }, json: true }); assert.deepEqual([broke.status, inserted(broke, 'leads')], [500, []]); } finally { console.error = err; }
    // Past the limit, the press whose lead is already here is thanked; a page drawn again keeps its key, so what is sent again is that lead.
    let id = null;
    const held = (op) => (op.kind === 'insert' ? [{ ...[].concat(op.given)[0] }] : 'n' in op.fields ? [{ n: id ? 30 : 0 }] : op.sql().params.includes(id) ? [{ id }] : []);
    const press = (body = BODY) => form(t, {}, { leads: held, body: { ...body, formKey: KEY } });
    id = inserted(await press(), 'leads')[0].id;
    const again = await press(), other = await press({ ...BODY, message: 'More' });
    assert.deepEqual([again.status, inserted(again, 'leads'), other.status], [200, [], 429], 'REGRESSION: a lead that was saved is said to be refused');
    assert.ok(other.body.includes(`name="formKey" value="${KEY}"`), 'REGRESSION: a new key — the retry is a second lead');
    const bot = await form(t, {}, { leads: counted(30), json: true, body: { ...BODY, website: 'http://bot.test' } });
    assert.equal(bot.status, 201, 'a bot is thanked as before');
});

test('IF9 the form names the org by the one identity rule, opens the thank-you page it was given, and answers a broken path as not found', async () => {
    const t = token(3), { thankYouUrl } = { thankYouUrl: 'https://acme.co/thanks' };
    assert.match((await form(t, {}, { method: 'GET' })).body, /Acme Air/);
    const unnamed = await form(t, {}, { method: 'GET', row: { companyName: 'Old Column', extra: { webToLead: orgOf(t).extra.webToLead } } });
    assert.ok(!/undefined|null/.test(unnamed.body) && unnamed.status === 200);
    G.clerkCall = () => ({ name: 'Clerk Name Co' });
    try { assert.match((await form(t, {}, { method: 'GET', row: { orgId: 'org_named', companyName: '', extra: { webToLead: orgOf(t).extra.webToLead } } })).body, /Clerk Name Co/); } finally { delete G.clerkCall; }
    const csp = async (over) => (await form(t, over, { method: 'GET' })).headers['Content-Security-Policy'];
    assert.deepEqual([(await csp({})).split('form-action ')[1], (await csp({ thankYouUrl })).split('form-action ')[1]], ["'self' https:", "'self' https:"], 'Chrome holds the redirect to it — one set after the page was drawn too');
    const sent = await form(t, { thankYouUrl }, {});
    assert.deepEqual([sent.status, sent.headers.Location], [303, thankYouUrl]);
    assert.equal((await form(t, { thankYouUrl }, { json: true })).status, 201, 'a program is answered');
    const wrong = await form(t, { thankYouUrl }, { body: { firstName: 'Ann' } });
    assert.ok(wrong.status === 400 && wrong.headers['Content-Security-Policy'].endsWith(' https:') && /Acme Air/.test(wrong.body), 'the form drawn again still opens it');
    const handler = await load('lead-intake');
    for (const httpMethod of ['GET', 'POST']) {
        const res = await handler({ httpMethod, path: '/lead-form/%zz', headers: {}, queryStringParameters: {}, body: '' }, {});
        assert.equal(res.statusCode, 404, `REGRESSION: ${httpMethod}: a broken path threw`);
    }
});

test('IF10 no member\'s create takes the web form\'s id — one, a file, or its check (Jeff, 15 Dec, Q78: "A")', async () => {
    assert.deepEqual([webLeadIdRefused('lead_web_1')?.field, webLeadIdRefused('lead_1'), webLeadIdRefused(null)], ['id', null, null]);
    const row = { firstName: 'A', lastName: 'B', email: 'a@b.co' };
    for (const [qs, body] of [[{}, { id: 'lead_web_1', ...row }], [{}, [{ id: 'lead_1', ...row }, { id: 'lead_web_2', ...row }]], [{ check: 'true' }, [{ id: 'lead_web_2', ...row }]]]) {
        const r = await asked('leads', { method: 'POST', qs, body, rows: only('leads', []) });
        assert.deepEqual([r.status, r.body.field, inserted(r, 'leads')], [400, 'id', []], JSON.stringify(body));
    }
});

// ── The logged email ──
const c = (id, over) => ({ id, email: null, personalEmail: null, ownerId: null, mergeArchived: false, mergedIntoId: null, createdAt: '2026-01-01', ...over });
test('IF11 an email is about the live contact of its address: the main email first, then the member\'s own, then the first made; a merged-away one, only where no live contact holds it, as the contact it was merged into', () => {
    const at = 'x@y.co', who = (list, me, on = [at]) => inboundContactOf(on, list, me)?.id ?? null;
    const gone = c('a', { email: at, mergeArchived: true, mergedIntoId: 'b' }), live = c('b', { email: 'b@y.co' });
    assert.equal(who([gone, live]), 'b', 'REGRESSION: filed on a contact merged away');
    assert.equal(who([gone]), null, 'its survivor gone: nobody');
    // A live contact who holds the address, its main one or the other, before the older survivor of one merged away.
    for (const over of [{ email: at }, { personalEmail: at }]) assert.equal(who([gone, c('b', { email: 'b@y.co', ownerId: 'usr_me' }), c('l', { ...over, createdAt: '2026-06-06' })], 'usr_me'), 'l', 'REGRESSION: filed on another person');
    assert.equal(who([c('p', { personalEmail: at }), c('m', { email: 'X@Y.co ', createdAt: '2026-05-05' })]), 'm');
    const twins = [c('t2', { email: at, createdAt: '2026-03-03' }), c('t1', { email: at, createdAt: '2026-02-02', ownerId: 'usr_o' }), c('t3', { email: at, createdAt: '2026-04-04', ownerId: 'usr_me' })];
    assert.deepEqual([who(twins, 'usr_me'), who(twins), who([...twins].reverse()), who([c('z', { email: at }), c('y', { email: at })])], ['t3', 't1', 't1', 'y']);
    assert.equal(who([c('second', { email: 'two@y.co' }), c('first', { email: at })], null, [at, 'two@y.co']), 'first', 'whom it was sent to first');
    assert.deepEqual([who([], null), who([c('n')], null, ['']), who(null)], [null, null, null]);
});
test('IF12 it is on the one open deal its contact is on, by link; none or several name none', () => {
    const d = (id, stage, ...contactIds) => ({ id, stage, contactIds });
    assert.equal(inboundDealOf('c1', [d('d1', 'Proposal', 'c1', 'c2'), d('d2', 'Closed Won', 'c1'), d('d3', 'Proposal', 'c2')]), 'd1');
    for (const deals of [[], null, [d('d2', 'Closed Lost', 'c1')], [d('d1', 'Proposal', 'c1'), d('d4', 'Discovery', 'c1')], [{ id: 'd5', stage: 'Proposal' }]]) assert.equal(inboundDealOf('c1', deals), null);
});
test('IF13 RUN: the activity holds the live contact, their account as it stands now and their open deal, whose score is worked out again', async () => {
    const env = { INBOUND_SHARED_SECRET: 's', BCC_SECRET: 'b', INBOUND_DOMAIN: 'in.test' };
    const to = `log-org_a-${createHmac('sha256', 'b').update('org_a').digest('hex').slice(0, 16)}@in.test`;
    const contacts = [c('c0', { ...o, email: 'carl@client.test', mergeArchived: true, mergedIntoId: 'c1', accountId: 'acc_old' }), c('c1', { ...o, email: 'carl@new.test', accountId: 'acc_1' })];
    const send = (accounts, deals) => asked('email-inbound', { method: 'POST', qs: { secret: 's' }, env, body: { from: 'x@x.test', to: [to, 'carl@client.test'], subject: 'Hi', text: 'Hello' },
        rows: (op) => ({ contacts, accounts: accounts.filter((x) => op.sql().params.includes(x.id)), opportunities: deals, activities: op.kind === 'insert' ? [{ ...op.given }] : [] })[op.table] || [] });
    const filed = async (accounts, deals) => { const r = await send(accounts, deals); assert.equal(r.status, 200, JSON.stringify(r.body)); const [a] = inserted(r, 'activities'); return { r, got: [a.contactId, a.contactIds, a.accountId, a.opportunityId] }; };
    const deal = { id: 'opp_1', ...o, stage: 'Proposal', contactIds: ['c1'] };
    const { r, got } = await filed([{ id: 'acc_1', ...o, mergeArchived: false }], [deal]);
    assert.deepEqual(got, ['c1', ['c1'], 'acc_1', 'opp_1']);
    const after = r.ops.slice(r.ops.findIndex((op) => op.kind === 'insert' && op.table === 'activities') + 1);
    assert.ok(after.some((op) => op.table === 'opportunities'), 'REGRESSION: the deal\'s score is not worked out again');
    const moved = await filed([{ id: 'acc_1', ...o, mergeArchived: true, mergedIntoId: 'acc_2' }, { id: 'acc_2', ...o, mergeArchived: false }], []);
    assert.equal(moved.got[2], 'acc_2', 'an account merged away is the one it was merged into');
    assert.deepEqual((await filed([], [])).got, ['c1', ['c1'], null, null], 'an account that is gone is none; the mail is still kept');
    const asks = r.ops.find((op) => op.kind === 'select' && op.table === 'opportunities').sql();
    assert.ok(asks.params.includes('org_a') && asks.params.includes('["c1"]'), 'this org\'s deals of that contact');
});

test('IF13b two contacts of one address: the sender\'s own is taken', async () => {
    const to = `log-org_a-${createHmac('sha256', 'b').update('org_a').digest('hex').slice(0, 16)}@in.test`, twin = (id, ownerId) => c(id, { ...o, email: 'pat@client.test', ownerId });
    const r = await asked('email-inbound', { method: 'POST', qs: { secret: 's' }, env: { INBOUND_SHARED_SECRET: 's', BCC_SECRET: 'b', INBOUND_DOMAIN: 'in.test' }, body: { from: 'ada@x.test', to: [to, 'pat@client.test'], subject: 'Hi', text: 'Hello' },
        rows: (op) => ({ users: [ME], contacts: [twin('a_first', 'usr_o'), twin('z_mine', 'usr_me')], activities: op.kind === 'insert' ? [{ ...op.given }] : [] })[op.table] || [] });
    assert.equal(inserted(r, 'activities')[0].contactId, 'z_mine');
});

test('IF13c an address that logs an email is handed only to a role that may write what it logs', async () => {
    for (const [role, status] of [['Admin', 200], ['User', 200], ['Dispatcher', 403], ['Technician', 403], ['ReadOnly', 403]]) {
        const r = await asked('email-inbound', { method: 'GET', env: { BCC_SECRET: 'b', INBOUND_DOMAIN: 'in.test', INBOUND_SHARED_SECRET: 's' }, rows: { users: [{ ...ME, role }] } }, role);
        assert.equal(r.status, status, role);
    }
});

test('IF14 the suites: this file is graded by the harness', () => {
    assert.match(readFileSync(new URL('scripts/mutate-import.mjs', ROOT), 'utf8'), /^const SUITES = '[^']*\btests\/inbound-and-form\.test\.mjs\b/m);
});
