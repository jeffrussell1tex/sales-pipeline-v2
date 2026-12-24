// tests/helpers/dispatchStore.mjs — the stand-in database of tests/job-create.test.mjs, tests/job-office-put.test.mjs and
// tests/dispatch-holds.test.mjs (state §0.444, §0.445, §0.446): the gate engine's, over a store that answers each statement by its
// own SQL — what it asks, of which org, over the rows as they stand (dispatchSql.mjs).
import { ask, load } from '../gates/engine.mjs';
import { answerOf } from './dispatchSql.mjs';

export const G = globalThis.__gates;
G.sql = true;
export const HANDLERS = {};
for (const f of ['dispatch-jobs', 'dispatch-customers', 'quote-to-job', 'dispatch-technicians', 'dispatch-schedule-blocks', 'dispatch-status', 'invoices',
    'dispatch-vehicles', 'dispatch-equipment', 'dispatch-service-plans', 'dispatch-plan-visits', 'settings']) HANDLERS[f] = await load(f);

export const A = { orgId: 'org_a' }, B = { orgId: 'org_b' };
export const settings = (over = {}) => [{ ...A, extra: { dispatchEnabled: true, repsCanUseDispatch: true, ...over } }];
export const USERS = [{ id: 'usr_me', ...A, clerkUserId: 'user_me', name: 'Rea Rep', role: 'User', active: true }];
export const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());

// The store: each table's rows, both orgs'. A statement is answered the rows its own WHERE names; a claim — `select 1 / …` — is
// worked out, and one that comes to nothing refuses its batch as Postgres does. What a batch writes or deletes is seen by the
// statements beside it, and by those after it unless the batch was refused. A batch's claims run before its other statements
// (engine.mjs): what stands before what is asked of its `list`.
const LINK_KEYS = ['customerId', 'locationId', 'accountId', 'opportunityId', 'assignedTechId', 'coTechIds', 'assignedVehicleId', 'assignedEquipmentIds', 'servicePlanId', 'followUpJobId', 'parentJobId'];
export const linksOf = (job) => JSON.stringify(LINK_KEYS.map((k) => job[k] ?? null));
export const storeOf = (tables, { execute, insert, update, delete: remove } = {}) => {
    // Read through to the caller's tables: one changed as a write runs is another member's, seen from there on.
    const seeds = { users: USERS, settings: settings() }, db = new Proxy({}, { get: (own, t) => own[t] ?? tables[t] ?? seeds[t] });
    const batches = () => G.ops.filter((o) => o.kind === 'batch').length;
    const made = [], edits = [], gone = [], refused = new Set();
    const stop = (fn, op) => { try { return fn?.(op, batches()); } catch (e) { refused.add(batches()); throw e; } };
    // A table's rows as they stand: what was seeded and made, each edit over it, less what was deleted.
    const standing = (table) => [...(db[table] || []), ...stood(table)]
        .filter((r) => !gone.some(([n, t, row]) => t === table && row === r.id && !refused.has(n)))
        .map((r) => edits.reduce((now, [n, t, id, set]) => (t === table && id === r.id && !refused.has(n) ? { ...now, ...set } : now), r));
    // The rows a table was given by a batch that landed, or by no batch.
    const stood = (table) => made.filter(([n, t]) => t === table && !refused.has(n)).flatMap(([, , r]) => r);
    const rows = (op) => {
        if (op.kind === 'insert') {
            stop(insert, op);
            let given = [].concat(op.given);
            // An id taken — by any org — writes nothing where the create says so (onConflictDoNothing).
            if (/ on conflict \("id"\) do nothing/.test(op.sql().text)) given = given.filter((v) => !standing(op.table).some((r) => r.id === v.id));
            made.push([batches(), op.table, given]);
            return given;
        }
        if (op.fields?.mark) return [{ mark: 'as read' }];   // the customers' mark: one value over them all
        const { rows: found, count, setOf } = answerOf(op.sql(), standing);
        if (count) return [{ n: found.length }];
        const hit = found.map((r) => (op.fields?.links ? { ...r, links: linksOf(r) } : r));   // a job's links, in one value
        if (op.kind === 'delete') { stop(remove, op); gone.push(...hit.map((r) => [batches(), op.table, r.id])); return hit; }
        if (op.kind !== 'update') return hit;
        // An edit: what it sets — of its SQL expressions, a `case` on the row's own id alone — over each row it names; the job it
        // replaced as it was.
        const plain = Object.fromEntries(Object.entries(op.given).filter(([, v]) => !v?.queryChunks));
        return (stop(update, op) || hit).map((r) => { const set = { ...plain, ...setOf(r) }; edits.push([batches(), op.table, r.id, set]); return { ...r, ...set, wasStatus: r.status, wasDate: r.scheduledDate, wasStart: r.scheduledStart, wasSlot: r.timeSlot }; });
    };
    const claim = (op) => { if (answerOf(op.sql(), standing).refused) lost('22012'); };
    return { rows, execute: (op) => { stop(execute, op); stop(claim, op); return []; }, db, stood, standing };
};
export const call = async (f, r, { role = 'Admin', tables = {}, ...hooks } = {}) => {
    const { rows, execute, stood, standing } = storeOf(tables, hooks);
    let res;
    await ask(async (e, c) => (res = await HANDLERS[f](e, c)), f, { qs: {}, ...r, rows, execute }, role);
    const ops = [...G.ops];
    const given = (table) => ops.filter((o) => o.kind === 'insert' && o.table === table).flatMap((o) => o.given);
    let body = res.body || null;
    try { body = JSON.parse(body); } catch { /* the status page's HTML */ }
    return { status: res.statusCode, body, ops, given, stood, standing, batches: ops.filter((o) => o.kind === 'batch'), wrote: ops.filter((o) => !['select', 'execute', 'batch'].includes(o.kind)).map((o) => `${o.kind} ${o.table}`) };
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
