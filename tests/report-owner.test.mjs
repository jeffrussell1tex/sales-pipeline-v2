// tests/report-owner.test.mjs — whose a report's records are (state §0.364, B11 of docs/design/rep-deals/DESIGN.md; guide
// §18b179).
//
// The report engine grouped and filtered by the name stored on each record, so a renamed member was two groups, two members
// of one name one group, and a name typed for nobody a member. Every owner field now reads the owner id on the org's roster.
// All of it is run; who is handed the roster is held by tests/report-scope.test.mjs and tests/report-delivery-runs.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runReport, chartData, listsReadBy, whereLabel, fieldsFor, filtersFor } from '../src/utils/reportQuery.js';
import { memberLabels, rosterById } from '../src/utils/recordOwner.js';
import { deliveryTable, deliveryText, deliveryHtmlTable } from '../src/utils/reportDelivery.js';

const M = (id, name, more) => ({ id, name, email: `${id}@own.test`, active: true, ...more });
const ONE = 'Karen Russell (member 1 of 2 of this name)', TWO = 'Karen Russell (member 2 of 2 of this name)';
const USERS = [M('usr_k2', 'Karen Russell'), M('usr_new', 'New Name'), M('usr_k1', 'karen russell '), M('usr_off', 'Ollie Off', { active: false })];
// One record of each kind: two members of one name, a renamed member's, a deactivated one's, a removed one's, a typed name's, none's.
const OWNED = [['usr_k1', 'Karen Russell'], ['usr_k2', 'Karen Russell'], ['usr_new', 'Old Name'], ['usr_off', 'Ollie Off'], ['usr_gone', 'New Name'], [null, 'New Name'], [null, '']];
const SOURCES = {
    Opportunities: ['opportunities', 'owner', 'salesRep', 'revenue', { stage: 'Proposal' }, 'arr'],
    Accounts: ['accounts', 'owner', 'accountOwner', 'accounts', { assignedRep: 'New Name' }, null],   // a typed Assign Rep is no owner (§0.356)
    Leads: ['leads', 'assigned_to', 'assignedTo', 'est_arr', { status: 'New' }, 'estimatedARR'],
    Activity: ['activities', 'rep', 'author', 'duration', { type: 'Call' }, 'duration'],
};
const dataFor = (source, users = USERS) => {
    const [list, , label, , more, amount] = SOURCES[source];
    return { opportunities: [], accounts: [], leads: [], activities: [], settings: { users }, [list]: OWNED.map(([ownerId, name], i) => ({ id: `r${i}`, orgId: 'o', ownerId, [label]: name, ...more, ...(amount ? { [amount]: 2 ** i } : {}) })) };
};
const runOf = (source, def = {}, users) => runReport({ source, dims: [SOURCES[source][1]], metrics: [SOURCES[source][3]], ...def }, dataFor(source, users));
const groups = (r) => Object.fromEntries(r.rows.map((x) => [x.keys[0], x.values[r.metrics[0].id]]));
const filtered = (source, op, value, users) => runOf(source, { where: [{ id: SOURCES[source][1], op, value }] }, users);

for (const source of Object.keys(SOURCES)) {
    test(`${source}: a group a member, by id — a renamed member one, two of one name two, and everything no member owns under one "Unassigned" — RUN`, () => {
        // 2 ** i tells which records a group holds; "# of accounts" counts them.
        const sums = source === 'Accounts' ? [1, 1, 1, 1, 3] : [1, 2, 4, 8, 16 + 32 + 64];
        assert.deepEqual(groups(runOf(source)), { [ONE.replace('Karen Russell', 'karen russell')]: sums[0], [TWO]: sums[1], 'New Name': sums[2], 'Ollie Off': sums[3], Unassigned: sums[4] });
    });
    test(`${source}: a filter by a member reads the name they have now — RUN`, () => {
        const count = (op, value) => filtered(source, op, value).count;
        assert.equal(count('eq', 'KAREN russell'), 2, 'two members hold the name: both are matched, never a group\'s label');
        assert.deepEqual([count('eq', 'New Name'), count('eq', 'Unassigned'), count('ne', 'New Name'), count('in', ['New Name', 'unassigned'])], [1, 3, 6, 4], 'the name typed for nobody, and a removed member\'s, are not hers');
        for (const [op, value] of [['eq', 'New Name'], ['eq', 'Unassigned'], ['in', ['New Name', 'unassigned']], ['eq', 'Ollie Off']]) assert.deepEqual([filtered(source, op, value).count > 0, filtered(source, op, value).warnings], [true, []], `${value}: "Unassigned" and a deactivated member are names a filter knows`);
        const gone = filtered(source, 'eq', 'Old Name');
        assert.deepEqual([gone.count, gone.warnings], [0, ['No member is named Old Name now — a filter reads members by the name they have today.']], 'a name nobody has now: none, and said');
        assert.deepEqual(filtered(source, 'in', ['Old Name', 'New Name', 'Nobody']).warnings, ['No member is named Old Name or Nobody now — a filter reads members by the name they have today.']);
        assert.deepEqual(filtered(source, 'eq', 'Old Name', []).warnings, [], 'no member list handed in: nothing is claimed about it');
    });
}

test('a filter that is no member\'s says nothing of members, and one in words keeps the name it was given', () => {
    assert.deepEqual(runOf('Opportunities', { where: [{ id: 'stage', op: 'eq', value: 'Nowhere' }] }).warnings, []);
    assert.equal(whereLabel('Opportunities', { id: 'owner', op: 'eq', value: 'Karen Russell' }), 'Owner is Karen Russell');
});

test('two members of one name stay two in every drawing — a bar, a stack, a table, a delivered one — and are named alike whatever order the members came in', () => {
    const stacked = chartData(runOf('Opportunities', { dims: ['stage', 'owner'] }), 'stacked');
    assert.deepEqual(stacked.series.map((s) => [s.name, s.values]).sort(), [['New Name', [4]], ['Ollie Off', [8]], ['Unassigned', [112]], [TWO, [2]], [ONE.replace('Karen Russell', 'karen russell'), [1]]].sort());
    assert.equal(chartData(runOf('Opportunities'), 'bar').labels.filter((l) => /of this name\)$/.test(l)).length, 2);
    const table = deliveryTable(runOf('Opportunities'));
    assert.ok(deliveryText(table).includes('karen russell (1 of 2) ') && !/@/.test(JSON.stringify(table) + deliveryHtmlTable(table)), 'told apart by their place, never an address');
    for (const users of [USERS, [...USERS].reverse()]) assert.deepEqual([...memberLabels(rosterById(users))].sort(), [['usr_k1', 'karen russell (member 1 of 2 of this name)'], ['usr_k2', TWO], ['usr_new', 'New Name'], ['usr_off', 'Ollie Off']], 'REGRESSION: the app and an email number them differently');
    assert.deepEqual([...memberLabels(rosterById([M('usr_a', ''), M('usr_b', null)]))], [['usr_a', '— (member 1 of 2 of this name)'], ['usr_b', '— (member 2 of 2 of this name)']], 'a member with no name');
});

test('members of one name are told apart in Slack\'s table however long the name is: the name is cut to the column, never their place — RUN', () => {
    const rows = (name) => {
        const result = runOf('Opportunities', {}, [M('usr_k1', name), M('usr_k2', name)]);
        assert.ok(deliveryHtmlTable(deliveryTable(result)).includes(`${name} (member 1 of 2 of this name)`), 'the email has the room: in full');
        return deliveryText(deliveryTable(result)).split('\n').filter((l) => / of 2/.test(l)).map((l) => l.replace(/ +\$.*$/, '')).sort();
    };
    assert.deepEqual(rows('Jonathan Fitzgerald'), ['Jonathan Fitzgerald (1 of 2)', 'Jonathan Fitzgerald (2 of 2)'], 'REGRESSION: two rows that read the same');
    assert.deepEqual(rows('Maximiliana Featherstonehaugh-Cholmondeley'), ['Maximiliana Feather (1 of 2)', 'Maximiliana Feather (2 of 2)']);
    assert.deepEqual(rows('\u{1F600}'.repeat(14)), ['\u{1F600}'.repeat(9) + ' (1 of 2)', '\u{1F600}'.repeat(9) + ' (2 of 2)'], 'a character of two halves');
});

test('what a report is worked out from: its own rows, and only the lists its fields and filters read', () => {
    const of = (source, def = {}) => listsReadBy({ source, ...def });
    assert.deepEqual(['owner', 'activities', 'last_activity_date'].map((id) => of('Opportunities', { dims: [id], metrics: [id] })), [['opportunities'], ['opportunities', 'activities'], ['opportunities', 'activities']]);
    assert.deepEqual(of('Opportunities', { where: [{ id: 'no_activity_days', op: 'gte', value: 14 }] }), ['opportunities', 'activities']);
    assert.deepEqual([of('Accounts'), of('Leads'), of('Activity')], [['accounts', 'opportunities'], ['leads'], ['activities']]);
    for (const id of ['account', 'contact']) assert.deepEqual(of('Activity', { where: [{ id, op: 'eq', value: 'x' }] }), ['activities', 'opportunities', 'accounts', 'contacts'], id);
    assert.deepEqual([of('Activity', { where: [{ id: 'deal', op: 'eq', value: 'x' }] }), of('Quotes'), of('Accounts', { where: [{ id: 'activities', op: 'eq', value: 1 }] })], [['activities'], ['opportunities'], ['accounts', 'opportunities']]);
});

test('THE GUARD: every field and filter of every source counts the same over those lists alone as over them all — a new one that reads another list fails here', () => {
    const day = (n) => `2026-11-0${n}`;
    const ALL = {
        opportunities: [{ id: 'o1', orgId: 'o', ownerId: 'usr_new', stage: 'Proposal', arr: 5, accountId: 'a1', account: 'Acme', contactIds: ['c1'], createdDate: day(1) }, { id: 'o2', orgId: 'o', ownerId: 'usr_k1', stage: 'Closed Won', arr: 7, account: 'Acme', wonDate: day(2), createdDate: day(1) }],
        accounts: [{ id: 'a1', orgId: 'o', ownerId: 'usr_new', name: 'Acme', createdAt: day(1) }],
        contacts: [{ id: 'c1', orgId: 'o', ownerId: 'usr_new', firstName: 'Lee', lastName: 'Ng', accountId: 'a1' }],
        leads: [{ id: 'l1', orgId: 'o', ownerId: 'usr_new', status: 'New', score: 50, createdAt: day(1) }],
        activities: [{ id: 'x1', orgId: 'o', ownerId: 'usr_new', type: 'Call', date: day(3), opportunityId: 'o1', duration: 5 }, { id: 'x2', orgId: 'o', ownerId: 'usr_k1', type: 'Email', date: day(4), contactId: 'c1' }, { id: 'x3', orgId: 'o', ownerId: 'usr_k1', type: 'Note', date: day(5), accountId: 'a1' }],
        settings: { users: USERS },
    };
    const value = (f) => ({ account: 'a1', contact: 'c1', deal: 'o1', status: 'open' }[f.id] ?? (f.kind === 'number' ? 1 : 'New Name'));
    let asked = 0;
    for (const source of Object.keys(SOURCES)) {
        const { dims, metrics } = fieldsFor(source);
        const defs = [...dims.map((d) => ({ dims: [d.id], metrics: metrics.map((m) => m.id).filter((id) => id !== 'activities') })), ...metrics.map((m) => ({ dims: [], metrics: [m.id] })), ...filtersFor(source).map((f) => ({ dims: [], metrics: [metrics[0].id], where: [{ id: f.id, op: f.ops[0], value: value(f) }] }))];
        for (const d of defs) {
            const def = { source, ...d }, reads = listsReadBy(def);
            const few = Object.fromEntries(Object.entries(ALL).map(([k, rows]) => [k, k === 'settings' || reads.includes(k) ? rows : []]));
            const [whole, narrow] = [ALL, few].map((data) => { const r = runReport(def, data, { fiscalStart: 1, today: new Date(2026, 10, 20) }); return [r.rows, r.totals, r.count]; });
            assert.deepEqual(narrow, whole, `${source} ${JSON.stringify(d)}: reads a list listsReadBy leaves out`);
            asked++;
        }
    }
    assert.ok(asked >= 70, `every field and filter: ${asked}`);
});
