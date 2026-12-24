// tests/helpers/dispatchStore.mjs — the stand-in database of tests/job-create.test.mjs and tests/job-office-put.test.mjs
// (state §0.444, §0.445): the gate engine's, over a store that answers each statement by the ids and the org its own SQL names.
import { ask, load } from '../gates/engine.mjs';

export const G = globalThis.__gates;
G.sql = true;
export const HANDLERS = {};
for (const f of ['dispatch-jobs', 'dispatch-customers', 'quote-to-job', 'dispatch-technicians', 'dispatch-schedule-blocks', 'dispatch-status', 'invoices']) HANDLERS[f] = await load(f);

export const A = { orgId: 'org_a' }, B = { orgId: 'org_b' };
export const settings = (over = {}) => [{ ...A, extra: { dispatchEnabled: true, repsCanUseDispatch: true, ...over } }];
export const USERS = [{ id: 'usr_me', ...A, clerkUserId: 'user_me', name: 'Rea Rep', role: 'User', active: true }];
export const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());

// The store: each table's rows, both orgs'. A statement is answered the rows its own WHERE names — each `"t"."col" = $n` and
// `"col" in ($n, …)` read off drizzle's SQL. What a batch inserts is seen by the statements beside it, and by those after it
// unless the batch was refused.
const LINK_KEYS = ['customerId', 'locationId', 'accountId', 'opportunityId', 'assignedTechId', 'coTechIds', 'assignedVehicleId', 'assignedEquipmentIds', 'servicePlanId', 'followUpJobId', 'parentJobId'];
export const linksOf = (job) => JSON.stringify(LINK_KEYS.map((k) => job[k] ?? null));
export const storeOf = (tables, { execute, insert, update } = {}) => {
    const db = { users: USERS, settings: settings(), ...tables };
    const batches = () => G.ops.filter((o) => o.kind === 'batch').length;
    const made = [], edits = [], refused = new Set();
    const stop = (fn, op) => { try { return fn?.(op, batches()); } catch (e) { refused.add(batches()); throw e; } };
    const meets = (op, row) => {
        const { text, params } = op.sql();
        const at = text.lastIndexOf(' where ');
        if (at < 0) return true;
        const t = op.table;
        for (const [, table, col, n] of text.slice(at).matchAll(/"(\w+)"\."(\w+)" = \$(\d+)/g)) if (table === t && camel(col) in row && String(row[camel(col)] ?? '') !== String(params[n - 1])) return false;
        for (const [, table, col] of text.slice(at).matchAll(/"(\w+)"\."(\w+)" is not true/g)) if (table === t && row[camel(col)] === true) return false;
        for (const [, table, col, n] of text.slice(at).matchAll(/"(\w+)"\."(\w+)" <> \$(\d+)/g)) if (table === t && String(row[camel(col)] ?? '') === String(params[n - 1])) return false;
        for (const [, table, col, list] of text.slice(at).matchAll(/"(\w+)"\."(\w+)" in \(([$\d, ]+)\)/g)) if (table === t && camel(col) in row && !list.split(', ').some((p) => String(params[p.slice(1) - 1]) === String(row[camel(col)]))) return false;
        return true;
    };
    // The rows a table was given by a batch that landed, or by no batch.
    const stood = (table) => made.filter(([n, t]) => t === table && !refused.has(n)).flatMap(([, , r]) => r);
    const rows = (op) => {
        if (op.kind === 'insert') {
            stop(insert, op);
            const given = [].concat(op.given);
            made.push([batches(), op.table, given]);
            return given;
        }
        if (op.fields?.mark) return [{ mark: 'as read' }];   // the customers' mark: one value over them all
        const all = [...(db[op.table] || []), ...stood(op.table)]
            .map((r) => edits.reduce((now, [n, t, id, set]) => (t === op.table && id === r.id && !refused.has(n) ? { ...now, ...set } : now), r));
        const hit = all.filter((r) => meets(op, r)).map((r) => (op.fields?.links ? { ...r, links: linksOf(r) } : r));   // a job's links, in one value
        if (op.kind !== 'update') return hit;
        // An edit: what it sets, a SQL expression aside, over each row it names; the job it replaced as it was.
        const set = Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks));
        return (stop(update, op) || hit).map((r) => { edits.push([batches(), op.table, r.id, set]); return { ...r, ...set, wasStatus: r.status, wasDate: r.scheduledDate, wasStart: r.scheduledStart, wasSlot: r.timeSlot }; });
    };
    return { rows, execute: (op) => { stop(execute, op); return []; }, db, stood };
};
export const call = async (f, r, { role = 'Admin', tables = {}, ...hooks } = {}) => {
    const { rows, execute, stood } = storeOf(tables, hooks);
    let res;
    await ask(async (e, c) => (res = await HANDLERS[f](e, c)), f, { qs: {}, ...r, rows, execute }, role);
    const ops = [...G.ops];
    const given = (table) => ops.filter((o) => o.kind === 'insert' && o.table === table).flatMap((o) => o.given);
    let body = res.body || null;
    try { body = JSON.parse(body); } catch { /* the status page's HTML */ }
    return { status: res.statusCode, body, ops, given, stood, batches: ops.filter((o) => o.kind === 'batch'), wrote: ops.filter((o) => !['select', 'execute', 'batch'].includes(o.kind)).map((o) => `${o.kind} ${o.table}`) };
};
export const post = (body, opts) => call('dispatch-jobs', { method: 'POST', body: { id: 'j1', title: 'Tune-up', ...body } }, opts);
export const put = (body, opts) => call('dispatch-jobs', { method: 'PUT', qs: { id: 'j1' }, body }, opts);
export const askDeal = async (id, opts) => (await call('dispatch-jobs', { method: 'GET', qs: { dealCustomers: id } }, opts)).body;
export const said = (r) => [r.status, r.body?.field ?? null, r.wrote];
export const lost = (code, constraint) => { throw Object.assign(new Error(constraint ? `duplicate key value violates unique constraint "${constraint}"` : 'refused'), { code, constraint }); };
export const isMark = (op) => /string_agg/.test(op.sql().text);

export const ACC = (id, name, more = {}) => ({ id, ...A, name, mergeArchived: false, mergedIntoId: null, parentAccountId: null, ownerId: null, ...more });
export const CUS = (id, name, more = {}) => ({ id, ...A, name, customerNumber: `CUST-${id}`, accountId: null, ...more });
export const DEAL = (more = {}) => ({ id: 'opp1', ...A, opportunityName: 'Chiller', account: 'Acme', accountId: null, ownerId: 'usr_me', salesRep: 'Rea Rep', stage: 'Closed Won', ...more });
export const LOC = (id, customerId, more = {}) => ({ id, ...A, customerId, name: 'Dock', address: '1 Main St', city: 'Dallas', ...more });
export const NEW = { name: 'Beta Works' }, PLACE = { address: ' 9 Elm St ', city: 'Reno', state: 'NV', zip: '89501' };
