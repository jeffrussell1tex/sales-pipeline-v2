// tests/deal-people.test.mjs — a deal's contacts, one change at a time (state §0.364; guide §18b119).
//
// Reports' "Contacts on this deal" wrote the deal's whole contact list from the copy it had loaded: a second change undid
// the first, a colleague's change since was undone, and titles were lost. Here the rule (src/utils/dealPeople.js) is run,
// and opportunities.mjs is run on the gate engine's stand-in database (tests/gates/engine.mjs — nothing reaches a database
// or the network), whose deals table keeps one deal and takes a write only where the statement's own WHERE, as drizzle
// writes it, matches the deal as it stands. The screen is pressed in tests/history-screen.test.mjs; real rows and real
// races are tests/integration/deal-people.itest.mjs's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './gates/engine.mjs';
import { applyPeopleOp, peopleOpOf, removeOpOf, stillNames, PEOPLE_WORDS } from '../src/utils/dealPeople.js';
import { dealCommittee, listedContacts, NO_NAME } from '../src/utils/dealEngagement.js';

const person = (id, firstName, lastName, o) => ({ id, orgId: 'org_a', firstName, lastName, title: null, mergeArchived: false, mergedIntoId: null, ...o });
const PEOPLE = [
    person('c_ann', 'Ann', 'Lee', { title: 'VP, Operations' }), person('c_bob', 'Bob', 'Low'), person('c_kit', 'Kit', 'Kept', { title: 'Buyer' }),
    person('c_old', 'Olga', 'Merged', { mergeArchived: true, mergedIntoId: 'c_kit' }), person('c_dana', 'Dana', 'Whitaker'), person('c_blank', '', ''),
];
const add = (...contactIds) => ({ op: 'add', contactIds });
const off = (contactId) => ({ op: 'remove', contactId });
const offName = (name) => ({ op: 'remove', name });
const on = (contactIds, contacts) => ({ contactIds, contacts });

test('RUN: an add keeps every name and title the deal holds, the ones nobody here has among them, and writes its own as the deal window does', () => {
    const held = on(['c_bob', 'c_gone'], 'Bob Low (CFO), Zed Nine (Owner)');
    assert.deepEqual(applyPeopleOp(held, add('c_ann'), PEOPLE), on(['c_bob', 'c_gone', 'c_ann'], 'Bob Low (CFO), Zed Nine (Owner), Ann Lee (VP, Operations)'));
    assert.deepEqual(applyPeopleOp(held, add('c_ann', 'c_dana'), PEOPLE).contactIds, ['c_bob', 'c_gone', 'c_ann', 'c_dana']);
    for (const none of [on(null, null), on([], ''), on(undefined, undefined)]) assert.deepEqual(applyPeopleOp(none, add('c_bob'), PEOPLE), on(['c_bob'], 'Bob Low'));
});

test('RUN: someone already on the deal is not added again — by id, or by the record merged into them — and one merged away is added as the one kept', () => {
    assert.equal(applyPeopleOp(on(['c_bob'], 'Bob Low'), add('c_bob'), PEOPLE), null);
    assert.equal(applyPeopleOp(on(['c_old'], 'Olga Merged'), add('c_kit'), PEOPLE), null, 'REGRESSION: the kept contact added beside the one merged into it');
    assert.deepEqual(applyPeopleOp(on([], null), add('c_old'), PEOPLE), on(['c_kit'], 'Kit Kept (Buyer)'));
    assert.deepEqual(applyPeopleOp(on(['c_bob'], 'Bob Low'), add('c_bob', 'c_ann'), PEOPLE), on(['c_bob', 'c_ann'], 'Bob Low, Ann Lee (VP, Operations)'));
    assert.deepEqual(applyPeopleOp(on([], null), add('c_old', 'c_kit'), PEOPLE), on(['c_kit'], 'Kit Kept (Buyer)'), 'both records of one person: once');
});

test("RUN: a contact the deal's text already names is linked by their id, their entry as written at their id's place", () => {
    const now = applyPeopleOp(on(['c_ann'], 'Bob Low (Owner), Ann Lee'), add('c_bob'), PEOPLE);
    assert.deepEqual(now, on(['c_ann', 'c_bob'], 'Ann Lee, Bob Low (Owner)'));
    assert.deepEqual(dealCommittee(now, PEOPLE, []).map((p) => [p.id, p.name]), [['c_ann', 'Ann Lee'], ['c_bob', 'Bob Low']], 'one row each');
});

// What a viewer who holds nobody is drawn: each person linked by id, under the name their place in the text gives.
const unheld = (deal) => dealCommittee(deal, [], []).filter((p) => p.rawIds.length).map((p) => [p.id, p.name]);

test('RUN: after a change the names line up with the ids for a viewer who holds nobody, who then takes off the person shown', () => {
    const picked = [add('c_ann'), add('c_bob')].reduce((at, op) => applyPeopleOp(at, op, PEOPLE), on([], 'Bob Low (CFO), Ann Lee'));
    for (const deal of [picked, applyPeopleOp(on([], 'Bob Low (CFO), Ann Lee'), add('c_ann', 'c_bob'), PEOPLE)]) {
        assert.deepEqual(deal, on(['c_ann', 'c_bob'], 'Ann Lee, Bob Low (CFO)'));
        assert.deepEqual(unheld(deal), [['c_ann', 'Ann Lee'], ['c_bob', 'Bob Low']], "REGRESSION: two contacts under each other's name");
        const shown = dealCommittee(deal, [], []).find((p) => p.name === 'Ann Lee');
        assert.deepEqual(applyPeopleOp(deal, removeOpOf(shown), PEOPLE), on(['c_bob'], 'Bob Low (CFO)'), 'REGRESSION: the other person taken off');
    }
    // The same by taking off a third person, from a deal stored out of order.
    const left = applyPeopleOp(on(['c_bob', 'c_ann'], 'Xen Old, Ann Lee, Bob Low (CFO)'), offName('Xen Old'), PEOPLE);
    assert.deepEqual(left, on(['c_bob', 'c_ann'], 'Bob Low (CFO), Ann Lee'));
    assert.deepEqual(unheld(left), [['c_bob', 'Bob Low'], ['c_ann', 'Ann Lee']]);
    // Someone linked whom the text left out is named at their place; two records of one person are one id.
    assert.deepEqual(applyPeopleOp(on(['c_dana', 'c_bob'], 'Bob Low, Zed Nine'), off('c_bob'), PEOPLE), on(['c_dana'], 'Dana Whitaker, Zed Nine'));
    assert.deepEqual(applyPeopleOp(on(['c_old', 'c_kit'], 'Kit Kept, Olga Merged'), add('c_bob'), PEOPLE), on(['c_kit', 'c_bob'], 'Kit Kept, Bob Low'));
});

test('RUN: a contact deleted since stays on the deal by id, under the name the text gives them; one nobody can name holds their place, and reads as nobody named', () => {
    assert.deepEqual(applyPeopleOp(on(['c_gone', 'c_bob'], 'Zed Nine (Owner), Bob Low'), add('c_ann'), PEOPLE), on(['c_gone', 'c_bob', 'c_ann'], 'Zed Nine (Owner), Bob Low, Ann Lee (VP, Operations)'));
    // Two names, two ids, and which of the names is the deleted contact's cannot be told.
    const now = applyPeopleOp(on(['c_gone', 'c_bob'], 'Bob Low, Zed Nine, Yan Old'), offName('Yan Old'), PEOPLE);
    assert.deepEqual(now, on(['c_gone', 'c_bob'], `${NO_NAME}, Bob Low, Zed Nine`), 'their id kept: an Undo of the delete brings them back');
    assert.ok(!unheld(now).some(([id, name]) => id === 'c_gone' && name), "REGRESSION: a deleted contact under somebody else's name");
    const alone = applyPeopleOp(now, offName('Zed Nine'), PEOPLE);
    assert.deepEqual([alone, unheld(alone)], [on(['c_gone', 'c_bob'], `${NO_NAME}, Bob Low`), [['c_gone', ''], ['c_bob', 'Bob Low']]]);
    // A contact with no name of their own likewise; named since, by their name. Their place is never a person of its own.
    const blank = applyPeopleOp(on(['c_bob'], 'Bob Low, Zed Nine'), add('c_blank'), PEOPLE);
    assert.deepEqual(blank, on(['c_bob', 'c_blank'], `Bob Low, ${NO_NAME}, Zed Nine`));
    assert.deepEqual(dealCommittee(blank, PEOPLE, []).map((p) => p.name), ['Bob Low', '', 'Zed Nine']);
    const namedNow = PEOPLE.map((c) => (c.id === 'c_blank' ? { ...c, firstName: 'Bo' } : c));
    assert.deepEqual(dealCommittee(blank, namedNow, []).map((p) => p.name), ['Bob Low', 'Bo', 'Zed Nine']);
    assert.deepEqual(applyPeopleOp(blank, add('c_dana'), namedNow), on(['c_bob', 'c_blank', 'c_dana'], 'Bob Low, Bo, Dana Whitaker, Zed Nine'));
    assert.deepEqual(applyPeopleOp(blank, off('c_blank'), PEOPLE), on(['c_bob'], 'Bob Low, Zed Nine'));
});

test('RUN: a name with a comma of its own is one person, added and taken off whole; a bracket a title or a name leaves open is closed', () => {
    const SAM = person('c_sam', 'Sam', 'Low, Jr.', { title: 'CFO' }), PAT = person('c_pat', 'Pat', 'Roe,PhD'), UNA = person('c_una', 'Una', 'Vo', { title: 'VP (East' }), BO = person('c_bo', 'Bo', '(Bobby');
    const all = [...PEOPLE, SAM, PAT, UNA, BO], start = on(['c_bob'], 'Bob Low, Zed Nine');
    for (const [c, name] of [[SAM, 'Sam Low, Jr.'], [PAT, 'Pat Roe,PhD'], [UNA, 'Una Vo'], [BO, 'Bo (Bobby']]) {
        const now = applyPeopleOp(start, add(c.id), all);
        assert.deepEqual(dealCommittee(now, all, []).map((p) => p.name), ['Bob Low', name, 'Zed Nine'], `REGRESSION: ${name} is more than one row`);
        assert.deepEqual(applyPeopleOp(now, off(c.id), all), start, `REGRESSION: ${name} left on the deal`);
        assert.equal(dealCommittee(applyPeopleOp(now, add('c_dana'), all), all, []).length, 4, 'one more change: one more row');
    }
    const una = applyPeopleOp(on(['c_ann'], 'Ann Lee (VP, Operations)'), add('c_una'), all);
    assert.deepEqual(listedContacts(una.contacts).map((t) => [t.name, t.title]), [['Ann Lee', 'VP, Operations'], ['Una Vo', 'VP (East)']], "REGRESSION: an open bracket split a colleague's title");
});

test("RUN: 'Sam Low' and 'Sam Low, Jr.', named by the text before ids, linked one by one in any order or together: each at their own place, under their own name, for every viewer", () => {
    // The father's place was written as the son's — 'Sam Low, Jr. (CFO), Sam Low, Jr. (CFO)' — from a piece of the son's name.
    const SR = person('c_sr', 'Sam', 'Low', { title: 'CEO' }), JR = person('c_jr', 'Sam', 'Low, Jr.', { title: 'CFO' }), all = [...PEOPLE, SR, JR];
    const truth = { c_sr: ['Sam Low', 'Sam Low (CEO)'], c_jr: ['Sam Low, Jr.', 'Sam Low, Jr. (CFO)'], c_dana: ['Dana Whitaker', 'Dana Whitaker'] };
    const orders = (a) => (a.length < 2 ? [a] : a.flatMap((x, i) => orders([...a.slice(0, i), ...a.slice(i + 1)]).map((r) => [x, ...r])));
    const plans = [...orders(['c_sr', 'c_jr', 'c_dana']).map((ids) => ids.map((id) => add(id))), [add('c_jr', 'c_sr')], [add('c_sr', 'c_jr')], [add('c_dana'), add('c_sr', 'c_jr')]];
    let ran = 0;
    for (const start of ['Sam Low, Jr. (CFO), Sam Low (CEO)', 'Sam Low (CEO), Sam Low, Jr. (CFO)', 'Sam Low, Jr. (CFO), Sam Low (CEO), Zed Nine']) for (const plan of plans) {
        const steps = [on([], start)];
        for (const op of plan) steps.push(applyPeopleOp(steps.at(-1), op, all) || steps.at(-1));
        const now = steps.at(-1), why = JSON.stringify([start, plan, now]);
        const linked = plan.flatMap((op) => op.contactIds);
        assert.deepEqual(now.contactIds, linked, why);
        // The text: each linked person's own entry, in the ids' order; then the name no id accounts for.
        assert.equal(now.contacts, [...linked.map((id) => truth[id][1]), ...(start.includes('Zed') ? ['Zed Nine'] : [])].join(', '), `REGRESSION: ${why}`);
        for (const deal of steps.slice(1)) for (const holds of [[], [SR], [JR], [SR, JR], all]) {
            for (const p of dealCommittee(deal, holds, [])) if (p.rawIds.length && p.name) assert.equal(p.name, truth[p.id][0], `REGRESSION: ${p.id} drawn as ${p.name} — ${JSON.stringify([deal, holds.map((c) => c.id)])}`);
            ran++;
        }
        assert.deepEqual(dealCommittee(now, all, []).map((p) => [p.id, p.raws]), [...linked.map((id) => [id, [truth[id][1]]]), ...(start.includes('Zed') ? [[null, ['Zed Nine']]] : [])], why);
    }
    assert.ok(ran > 300, String(ran));
});

test("RUN: a linked person is written by an entry that names them whole, else their name now — one the caller may not read keeps the entry the text gives them", () => {
    // Dana Whit is Dana Whitaker now; the text names her at her own place by the old name.
    const held = on(['c_dana', 'c_bob'], 'Dana Whit (Ops), Bob Low');
    assert.deepEqual(applyPeopleOp(held, add('c_ann'), PEOPLE), on(['c_dana', 'c_bob', 'c_ann'], 'Dana Whitaker, Bob Low, Ann Lee (VP, Operations)'), 'REGRESSION: written by a name that is not hers');
    const colleagues = PEOPLE.map((c) => (c.id === 'c_dana' ? { ...c, unread: true } : c));
    assert.deepEqual(applyPeopleOp(held, add('c_ann'), colleagues), on(['c_dana', 'c_bob', 'c_ann'], 'Dana Whit (Ops), Bob Low, Ann Lee (VP, Operations)'), 'REGRESSION: a name the deal held taken off by a change that may not read her');
    // A merged-away record's name is theirs.
    assert.deepEqual(applyPeopleOp(on(['c_old'], 'Olga Merged (Buyer)'), add('c_bob'), PEOPLE), on(['c_old', 'c_bob'], 'Olga Merged (Buyer), Bob Low'));
});

test('RUN: a person the text alone names twice keeps both entries through a change to someone else; taken off, both go', () => {
    const deal = on(['c_bob'], 'Bob Low, Ned Nine, Ned Nine (VP)');
    assert.deepEqual(applyPeopleOp(deal, add('c_ann'), PEOPLE), on(['c_bob', 'c_ann'], 'Bob Low, Ann Lee (VP, Operations), Ned Nine, Ned Nine (VP)'), 'REGRESSION: an entry of theirs dropped');
    assert.deepEqual(applyPeopleOp(deal, off('c_bob'), PEOPLE), on([], 'Ned Nine, Ned Nine (VP)'), 'REGRESSION: an entry of theirs dropped');
    const ned = dealCommittee(deal, PEOPLE, []).find((p) => p.name === 'Ned Nine');
    assert.deepEqual(ned.raws, ['Ned Nine', 'Ned Nine (VP)']);
    assert.deepEqual(applyPeopleOp(deal, removeOpOf(ned), PEOPLE), on(['c_bob'], 'Bob Low'));
});

test("RUN: a linked contact none of whose records has a name keeps the entry the text gives them through another's add and remove, for a viewer holding everyone or nobody", () => {
    // c_blank has no name; the text names them at their place, title and all: written 'Zed Nine', the title was lost.
    const NAMELESS = person('c_blank2', '', '', { mergeArchived: true, mergedIntoId: 'c_blank' }), all = [...PEOPLE, NAMELESS];
    for (const deal of [on(['c_bob', 'c_blank'], 'Bob Low, Zed Nine (VP, East)'), on(['c_blank', 'c_ann'], 'Zed Nine (VP, East), Ann Lee (VP, Operations)')]) {
        for (const holds of [all, []]) for (const op of [add('c_dana'), add('c_bob'), off('c_bob'), off('c_ann')]) {
            const now = applyPeopleOp(deal, op, holds), why = JSON.stringify([deal, op, holds.length]);
            if (!now) continue;
            const at = now.contactIds.indexOf('c_blank');
            assert.equal(listedContacts(now.contacts)[at]?.raw, 'Zed Nine (VP, East)', `REGRESSION: their title lost — ${why}`);
            for (const viewer of [all, []]) assert.deepEqual(dealCommittee(now, viewer, []).filter((p) => p.id === 'c_blank').map((p) => [p.name, p.raws]), [['Zed Nine', ['Zed Nine (VP, East)']]], why);
        }
    }
    assert.deepEqual(applyPeopleOp(on(['c_bob', 'c_blank'], 'Bob Low, Zed Nine (VP, East)'), add('c_dana'), all), on(['c_bob', 'c_blank', 'c_dana'], 'Bob Low, Zed Nine (VP, East), Dana Whitaker'));
    // A name of one part is a name: a contact with a last name alone, or a first name alone, is written by it, never by an
    // entry the text gives their place that names somebody else.
    const LAST = person('c_ng', null, 'Nguyen', { title: 'VP' }), FIRST = person('c_fay', 'Fay', null, { title: 'Lead' }), named = [...PEOPLE, LAST, FIRST];
    for (const [c, label] of [[LAST, 'Nguyen (VP)'], [FIRST, 'Fay (Lead)']]) {
        assert.deepEqual(applyPeopleOp(on(['c_bob', c.id], 'Bob Low, Tran Old (CEO)'), add('c_dana'), named), on(['c_bob', c.id, 'c_dana'], `Bob Low, ${label}, Dana Whitaker`), `REGRESSION: ${label} read as nameless, written as Tran Old`);
        assert.deepEqual(applyPeopleOp(on([c.id, 'c_bob'], 'Tran Old (CEO), Bob Low'), off('c_bob'), named), on([c.id], label), `REGRESSION: ${label} read as nameless, written as Tran Old`);
    }
});

test("RUN: a contact deleted since keeps the entry the text gives them, though a record merged into them remains — never written under that record's name", () => {
    const WAS = person('c_was', 'Ivan', 'Away', { title: 'X', mergeArchived: true, mergedIntoId: 'c_gone' }), all = [...PEOPLE, WAS];
    const deal = on(['c_gone', 'c_bob'], 'Del Eted (VP), Bob Low');
    assert.deepEqual(applyPeopleOp(deal, add('c_ann'), all), on(['c_gone', 'c_bob', 'c_ann'], 'Del Eted (VP), Bob Low, Ann Lee (VP, Operations)'), "REGRESSION: written under the merged-away record's name");
    assert.deepEqual(applyPeopleOp(on(['c_bob', 'c_gone'], 'Bob Low, Del Eted (VP)'), off('c_bob'), all), on(['c_gone'], 'Del Eted (VP)'));
    // The text does not name them: their place holds nobody's name, as for any contact deleted since.
    assert.deepEqual(applyPeopleOp(on(['c_gone', 'c_bob'], 'Bob Low'), add('c_ann'), all), on(['c_gone', 'c_bob', 'c_ann'], `${NO_NAME}, Bob Low, Ann Lee (VP, Operations)`));
    // The text names them by that record's name: as it stands.
    assert.deepEqual(applyPeopleOp(on(['c_gone', 'c_bob'], 'Ivan Away (Owner), Bob Low'), off('c_bob'), all), on(['c_gone'], 'Ivan Away (Owner)'));
});

test("RUN: a deal that stores the merged-away record's own id of a contact deleted since is that contact's — kept as the text gives them, else nobody's name, never the record's", () => {
    // c_was (Ivan Away) was merged into c_gone, and c_gone deleted since; the deal stores c_was. The person is c_gone, deleted.
    const WAS = person('c_was', 'Ivan', 'Away', { title: 'X', mergeArchived: true, mergedIntoId: 'c_gone' }), all = [...PEOPLE, WAS];
    const why = "REGRESSION: a deleted contact written under the name of the record merged into them, the deal storing that record's id";
    assert.deepEqual(applyPeopleOp(on(['c_was', 'c_bob'], null), off('c_bob'), all), on(['c_was'], NO_NAME), why);
    assert.deepEqual(applyPeopleOp(on(['c_bob', 'c_was'], 'Bob Low'), add('c_ann'), all), on(['c_bob', 'c_was', 'c_ann'], `Bob Low, ${NO_NAME}, Ann Lee (VP, Operations)`), why);
    assert.deepEqual(applyPeopleOp(on(['c_was', 'c_bob'], 'Del Eted (VP), Bob Low'), add('c_ann'), all), on(['c_was', 'c_bob', 'c_ann'], 'Del Eted (VP), Bob Low, Ann Lee (VP, Operations)'), why);
});

test('RUN: a remove reads the text as the screen drew it — a piece of a comma name the directory holds, unlinked, is taken off by its entry, never refused as linked', () => {
    const SAM = person('c_sam', 'Sam', 'Low, Jr.', { title: 'CFO' }), all = [...PEOPLE, SAM];
    const deal = on(['c_bob'], 'Bob Low, Sam Low, Jr. (CFO)');
    const rows = dealCommittee(deal, all, []);
    assert.deepEqual(rows.map((p) => p.raws), [['Bob Low'], ['Sam Low'], ['Jr. (CFO)']], 'the rows the screen draws');
    const piece = rows.find((p) => p.raws[0] === 'Sam Low');
    assert.deepEqual(applyPeopleOp(deal, removeOpOf(piece), all), on(['c_bob'], 'Bob Low, Jr. (CFO)'), 'REGRESSION: the piece pressed not taken off');
    assert.deepEqual(applyPeopleOp(deal, offName('Jr. (CFO)'), all), on(['c_bob'], 'Bob Low, Sam Low'));
});

test("RUN: a colleague's comma-named contact the text alone names stays whole when someone whose name is one of its pieces is added", () => {
    const SR = person('c_sr', 'Sam', 'Low', { title: 'CEO' }), JR = person('c_jr', 'Sam', 'Low, Jr.', { title: 'CFO', unread: true }), all = [...PEOPLE, SR, JR];
    for (const [deal, want] of [[on([], 'Sam Low, Jr. (CFO)'), on(['c_sr'], 'Sam Low (CEO), Sam Low, Jr. (CFO)')], [on(['c_bob'], 'Bob Low, Sam Low, Jr. (CFO)'), on(['c_bob', 'c_sr'], 'Bob Low, Sam Low (CEO), Sam Low, Jr. (CFO)')]]) {
        assert.deepEqual(applyPeopleOp(deal, add('c_sr'), all), want, "REGRESSION: a piece of the colleague's contact's name taken as Sam Low's");
    }
});

test("RUN: whatever a deal holds, after one change no viewer is drawn a linked person under another's name, and nobody comes or goes but the one named", () => {
    const all = [...PEOPLE, person('c_sam', 'Sam', 'Low, Jr.'), person('c_ann2', 'Ann', 'Lee')];
    const ids = [[], ['c_bob', 'c_ann'], ['c_gone', 'c_bob'], ['c_bob', 'c_gone', 'c_gone2'], ['c_old', 'c_kit', 'c_ann'], ['c_sam', 'c_gone', 'c_blank'], ['c_ann', 'c_ann2'], [null, 7, 'c_bob']];
    const texts = [null, '', 'Bob Low', 'Ann Lee, Bob Low (CFO)', 'Zed Nine, Bob Low, Ann Lee', 'Sam Low, Jr. (CFO), Bob Low', 'Bob Low, Zed Nine, Bob Low', 'Ann Lee (Interim, Bob Low', 'Dana Whit, Bob Low', `${NO_NAME}, Bob Low`, 'Kit Kept, Olga Merged'];
    const bare = (p) => p.id || p.name.split(' (')[0], people = (d) => dealCommittee(d, all, []), keys = (d) => people(d).map(bare).sort();   // a bracket left open is closed: the name before it is the name
    let ran = 0;
    for (const i of ids) for (const t of texts) {
        const deal = on(i, t), ops = [...['c_bob', 'c_blank', 'c_sam', 'c_dana'].map((id) => add(id)), ...people(deal).map((p) => removeOpOf(p))];
        for (const op of ops) {
            const now = applyPeopleOp(deal, op, all), why = JSON.stringify([i, t, op, now]);
            if (!now) continue;
            ran++;
            const truth = new Map(people(now).filter((p) => p.rawIds.length).map((p) => [p.id, p.raws[0]]));
            for (const holds of [[], ...['c_bob', 'c_ann', 'c_sam', 'c_blank'].map((id) => all.filter((c) => c.id === id))])
                for (const p of dealCommittee(now, holds, [])) if (p.rawIds.length && p.name) assert.ok(!p.raws.length || p.raws[0] === truth.get(p.id), `REGRESSION: ${p.id} as ${p.raws[0]}, not ${truth.get(p.id)} — ${why}`);
            assert.deepEqual([...truth.values()].filter((raw) => !raw), [], `an id with no place — ${why}`);
            const gone = op.op === 'remove' ? people(deal).find((p) => (op.name ? p.raws.includes(op.name) && !p.rawIds.length : p.id === op.contactId)) : null;
            const want = new Set(keys(deal)); if (gone) want.delete(bare(gone)); else want.add(op.contactIds[0]);
            if (!t?.includes('Sam Low')) assert.deepEqual([...new Set(keys(now))], [...want].sort(), why);   // a comma's pieces are one person once they are linked
        }
    }
    assert.ok(ran > 300, String(ran));
});

test('RUN: a remove takes off every id and every name the person stands for, and nobody else', () => {
    const both = on(['c_kit', 'c_bob', 'c_old'], 'Kit Kept (Buyer), Bob Low (VP, Finance), Olga Merged');
    assert.deepEqual(applyPeopleOp(both, off('c_kit'), PEOPLE), on(['c_bob'], 'Bob Low (VP, Finance)'));
    assert.deepEqual(applyPeopleOp(both, off('c_old'), PEOPLE), on(['c_bob'], 'Bob Low (VP, Finance)'), 'asked by the record merged away');
    assert.deepEqual(applyPeopleOp(on(['c_bob'], 'Bob Low'), off('c_bob'), PEOPLE), on([], null), 'the last one: no name left is none');
    assert.deepEqual(applyPeopleOp(on(['c_gone', 'c_bob'], 'Zed Nine, Bob Low'), off('c_gone'), PEOPLE), on(['c_bob'], 'Bob Low'), 'one no list holds, by its place');
    assert.equal(applyPeopleOp(on(['c_bob'], 'Bob Low'), off('c_ann'), PEOPLE), null);
    assert.equal(applyPeopleOp(on([], 'Bob Low'), off('c_bob'), PEOPLE), null, 'no id of theirs is on it');
});

test("RUN: a person the text alone names is taken off by their entry as written, never an id; a renamed contact's old name goes in two presses", () => {
    const held = on(['c_bob'], 'Bob Low, Zed Nine (VP, Ops), Zed Nin');
    assert.deepEqual(applyPeopleOp(held, offName('Zed Nine (VP, Ops)'), PEOPLE), on(['c_bob'], 'Bob Low, Zed Nin'));
    for (const not of ['Zed Nine', 'zed nin', 'Zed']) assert.equal(applyPeopleOp(held, offName(not), PEOPLE), null, `${not}: not an entry as written`);
    assert.equal(applyPeopleOp(held, offName('Bob Low'), PEOPLE), null, "REGRESSION: a linked contact's id taken off by a name");
    assert.deepEqual([stillNames(held, offName('Bob Low')), stillNames(held, offName('Gone')), stillNames(held, off('c_ann'))], [true, false, false]);
    // Dana Whit is now Dana Whitaker, and the text is out of step with the ids.
    const drifted = on(['c_dana'], 'Dana Whit, Zed Nine');
    const once = applyPeopleOp(drifted, off('c_dana'), PEOPLE);
    assert.deepEqual(once, on([], 'Dana Whit, Zed Nine'));
    const left = dealCommittee(once, PEOPLE, []).find((p) => p.name === 'Dana Whit');
    assert.deepEqual(applyPeopleOp(once, removeOpOf(left), PEOPLE), on([], 'Zed Nine'));
});

test('RUN: a remove, then an add, ends with them last; the remove a row is taken off by is its id, else its entry', () => {
    const start = on(['c_bob', 'c_ann'], 'Bob Low, Ann Lee');
    assert.deepEqual(applyPeopleOp(applyPeopleOp(start, off('c_bob'), PEOPLE), add('c_bob'), PEOPLE), on(['c_ann', 'c_bob'], 'Ann Lee, Bob Low'));
    const deal = on(['c_old'], 'Olga Merged, Ned (VP)');
    assert.deepEqual(dealCommittee(deal, PEOPLE, []).map((p) => removeOpOf(p)), [off('c_kit'), offName('Ned (VP)')]);
});

test('RUN: what is not one add or one remove is refused in words', () => {
    assert.deepEqual(peopleOpOf({ op: 'add', contactIds: ['a', 'b', 'a'] }), add('a', 'b'));
    assert.deepEqual(peopleOpOf({ op: 'remove', contactId: 'a', more: 1 }), off('a'));
    assert.deepEqual(peopleOpOf({ op: 'remove', name: 'Ned (VP)' }), offName('Ned (VP)'));
    for (const bad of [null, 'add', [], {}, { op: 'set', contactIds: ['a'] }, { op: 'add' }, { op: 'add', contactIds: [] }, { op: 'add', contactIds: 'a' }, { op: 'add', contactIds: ['a', ' '] }, { op: 'add', contactIds: ['a', 7] },
        { op: 'remove' }, { op: 'remove', contactId: ' ' }, { op: 'remove', name: '' }, { op: 'remove', contactId: 'a', name: 'Ned' }]) assert.deepEqual(peopleOpOf(bad), { error: PEOPLE_WORDS.shape }, JSON.stringify(bad));
});

// ── The endpoint ─────────────────────────────────────────────────────────────

const G = globalThis.__gates;
G.sql = true;   // each statement as drizzle writes it
const handler = await load('opportunities');
const member = (id, name, o) => ({ id, clerkUserId: id.replace('usr_', 'user_'), orgId: 'org_a', name, email: `${id}@acme.test`, role: 'User', active: true, profile: { notificationPrefs: { opportunityUpdated: { enabled: true, mode: 'instant' } } }, ...o });
const USERS = [member('usr_rae', 'Rae Rep'), member('usr_olive', 'Olive Other')];
const DEAL = { id: 'd1', orgId: 'org_a', opportunityName: 'Acme renewal', account: 'Orchard Foods', stage: 'Proposal', arr: 5000, ownerId: 'usr_olive', salesRep: 'Olive Other', contactIds: ['c_bob'], contacts: 'Bob Low (CFO)', comments: [{ id: 'n1' }] };

// Whether a statement's own WHERE matches the deal as it stands: each column it compares, read from its SQL. A read and an
// update must name the deal and its org — with either left out, every deal of the org, or of the database, is theirs too.
const NEVER = Symbol('no row');
const matches = ({ text, params }, row, kind) => {
    const where = text.slice(text.indexOf(' where '));
    const of = (col) => (new RegExp(`"opportunities"\\."${col}" is null`).test(where) ? [null] : []);
    const given = (col) => [...where.matchAll(new RegExp(`"opportunities"\\."${col}" = \\$(\\d+)`, 'g'))].map((m) => params[Number(m[1]) - 1] ?? NEVER);   // `= null` is never true
    const ids = given('contact_ids').map((p) => (p === NEVER ? p : JSON.stringify(JSON.parse(p))));
    const holds = (asked, stored) => !asked.length || asked.includes(stored);
    const mustHold = (asked, stored) => asked.includes(stored) || (kind === 'insert' && !asked.length);   // an insert names its deal in its values
    const owner = /btrim\("opportunities"\."owner_id"\) = \$(\d+)/.exec(where);   // ownerWriteFilter: the caller's or nobody's
    // Nobody's only where the statement says so (ownerMayWrite's unassigned arm): narrowed to the caller's own where the read
    // rule hides unassigned deals from her (readHeldWrite, §0.365's review), it is not — changed in that review, the fake
    // read any owner filter as taking nobody's.
    const nobodys = /coalesce\(btrim\("opportunities"\."owner_id"\), ''\) = ''/.test(where);
    return mustHold(given('id'), row.id) && mustHold(given('org_id'), row.orgId) && (!owner || (nobodys && !row.ownerId) || row.ownerId === params[Number(owner[1]) - 1])
        && holds([...given('contacts'), ...of('contacts')], row.contacts ?? null) && holds([...ids, ...of('contact_ids')], row.contactIds == null ? null : JSON.stringify(row.contactIds));
};
// The rows of a table a read asks for: those whose id or sign-in id is among the values it names, when it names any.
const named = (op, rows) => {
    const { text, params } = op.sql(), where = text.slice(text.indexOf(' where '));
    const by = /"(?:id|clerk_user_id)" (?:=|in) /.test(where);
    return rows.filter((r) => r.orgId === 'org_a' && (!by || params.includes(r.id) || params.includes(r.clerkUserId)));
};
// What a write leaves the deal as: an update's values; of an insert that met the stored deal, the columns its DO UPDATE SET names.
const written = (op) => {
    if (op.kind === 'update') return op.given;
    const set = op.sql().text.split(' do update set ')[1].split(' where ')[0];
    const named = [...set.matchAll(/(?:^|, )"(\w+)" = /g)].map((m) => m[1].replace(/_(\w)/g, (_, c) => c.toUpperCase()));
    return Object.fromEntries(Object.entries(op.given).filter(([k]) => named.includes(k)));
};
// One request. `deal`: as stored; `between`: what each of the deal's writes meets — changes by others, one a write.
const ask = async (body, { deal = DEAL, between = [], role = 'Admin', user = 'rae', directory = PEOPLE, shown = false } = {}) => {
    const at = { deal: deal && { ...deal }, writes: 0 }, mails = [], was = [globalThis.fetch, process.env.RESEND_API_KEY];
    G.ops = [];
    G.auth = { userId: `user_${user}`, orgId: 'org_a', userRole: role, managedReps: [], orgRole: null, error: null };
    G.rows = (op) => {
        if (op.table === 'users') return named(op, USERS);
        if (op.table === 'contacts') return named(op, directory);
        // The Admin's switch (§0.365's read rule): unassigned deals shown to reps where `shown`, else hidden (none stored).
        if (op.table === 'settings') return shown ? [{ orgId: 'org_a', extra: { unassignedDealsVisibleToReps: true } }] : [];
        if (op.table !== 'opportunities') return [];
        if (op.kind === 'select') return at.deal && matches(op.sql(), at.deal, 'select') ? [at.deal] : [];
        const race = between[at.writes++];
        if (race) at.deal = race(at.deal);
        if (!at.deal || !matches(op.sql(), at.deal, op.kind)) return [];
        return [(at.deal = { ...at.deal, ...written(op) })];
    };
    process.env.RESEND_API_KEY = 'test';
    globalThis.fetch = async (url, o) => { mails.push(JSON.parse(o.body)); return { ok: true, status: 200, json: async () => ({ id: 'm1' }), text: async () => '{}' }; };
    try {
        const res = await handler({ httpMethod: 'PUT', headers: {}, queryStringParameters: { id: 'd1' }, path: '/.netlify/functions/opportunities', body: JSON.stringify({ id: 'd1', ...body }) }, {});
        return { status: res.statusCode, body: JSON.parse(res.body), deal: at.deal, writes: at.writes, mails, ops: [...G.ops] };
    } finally { globalThis.fetch = was[0]; if (was[1] === undefined) delete process.env.RESEND_API_KEY; else process.env.RESEND_API_KEY = was[1]; }
};
const peopleOf = (deal) => on(deal.contactIds, deal.contacts);

test("RUN, the endpoint: an add and a remove write the deal's people alone, answer the deal as stored, and the owner is emailed as before", async () => {
    const r = await ask({ people: add('c_ann') });
    assert.equal(r.status, 200);
    assert.deepEqual(peopleOf(r.deal), on(['c_bob', 'c_ann'], 'Bob Low (CFO), Ann Lee (VP, Operations)'));
    assert.deepEqual([peopleOf(r.body.opportunity), r.body.opportunity.stage], [peopleOf(r.deal), 'Proposal']);
    const wrote = r.ops.find((o) => o.kind === 'update' && o.table === 'opportunities');
    assert.deepEqual(Object.keys(wrote.given).sort(), ['contactIds', 'contacts', 'updatedAt'], 'nothing else of the deal');
    assert.deepEqual(r.mails.map((m) => [].concat(m.to)), [['usr_olive@acme.test']]);
    for (const said of ['Rae Rep', 'Orchard Foods', '?open=deal&id=d1']) assert.ok(JSON.stringify(r.mails[0]).replaceAll('&amp;', '&').includes(said), `REGRESSION: the email does not say ${said}`);   // who changed it, its account, the link that opens it
    const left = await ask({ people: off('c_bob') });
    assert.deepEqual([left.status, peopleOf(left.deal)], [200, on([], null)]);
    const named = await ask({ people: offName('Ned (VP)') }, { deal: { ...DEAL, contacts: 'Bob Low (CFO), Ned (VP)' } });
    assert.deepEqual([named.status, peopleOf(named.deal)], [200, on(['c_bob'], 'Bob Low (CFO)')]);
});

test("RUN, the endpoint: a colleague's change that lands first is kept — the write that meets it is tried again on what stands; three in a row, refused, nothing written", async () => {
    const theirs = (d) => ({ ...d, contactIds: [...d.contactIds, 'c_kit'], contacts: `${d.contacts}, Kit Kept (Buyer)` });
    const r = await ask({ people: add('c_ann') }, { between: [theirs] });
    assert.deepEqual([r.status, r.writes, peopleOf(r.deal)], [200, 2, on(['c_bob', 'c_kit', 'c_ann'], 'Bob Low (CFO), Kit Kept (Buyer), Ann Lee (VP, Operations)')], "REGRESSION: the colleague's contact undone");
    const typed = await ask({ people: off('c_bob') }, { between: [(d) => ({ ...d, contacts: `${d.contacts}, Zed Nine` })] });
    assert.deepEqual(peopleOf(typed.deal), on([], 'Zed Nine'), 'REGRESSION: a name typed since lost — the ids alone were compared');
    for (const stored of [on(null, null), on([], null), on(null, 'Zed Nine')]) {
        const first = await ask({ people: add('c_ann') }, { deal: { ...DEAL, ...stored } });
        assert.deepEqual([first.status, first.writes, first.deal.contactIds], [200, 1, ['c_ann']], JSON.stringify(stored));
    }
    let n = 0;
    const busy = (d) => ({ ...d, contacts: `Zed ${n++}` });
    const lost = await ask({ people: add('c_ann') }, { between: [busy, busy, busy] });
    assert.deepEqual([lost.status, lost.body.error, lost.writes, lost.deal.contactIds, lost.mails], [409, PEOPLE_WORDS.busy, 3, ['c_bob'], []]);
});

test("RUN, the endpoint: a save that does not name the deal's contacts leaves them — one added between its read and its write stands", async () => {
    const added = (d) => ({ ...d, contactIds: ['c_bob', 'c_ann'], contacts: 'Bob Low (CFO), Ann Lee' });
    for (const body of [{ stage: 'Negotiation/Review', stageChangedDate: '2026-12-16' }, { nextSteps: 'Call' }]) {
        const r = await ask(body, { between: [added] });
        assert.deepEqual([r.status, r.writes, peopleOf(r.deal)], [200, 1, peopleOf(added(DEAL))], `REGRESSION: a contact answered as added, undone by ${JSON.stringify(body)}`);
        assert.deepEqual(peopleOf(r.body.opportunity), peopleOf(r.deal), 'and the answer shows them');
        assert.equal(r.deal[Object.keys(body)[0]], Object.values(body)[0], 'what it names is written');
    }
    const one = await ask({ contactIds: [] }, { between: [added] });
    assert.deepEqual(peopleOf(one.deal), on([], 'Bob Low (CFO), Ann Lee'), 'the one list it names');
});

test("RUN, the endpoint: a rep puts no colleague's contact on their deal, nor reads its name by a change to it; their own and nobody's they may", async () => {
    const ours = { ownerId: 'usr_rae' }, theirs = { ownerId: 'usr_olive', title: 'CEO' };
    const directory = [...PEOPLE, person('c_mine', 'Mia', 'Mine', ours), person('c_secret', 'Sam', 'Secret', theirs), person('c_dup', 'Una', 'Dup', { ...ours, mergeArchived: true, mergedIntoId: 'c_secret' })];
    const mine = { ...DEAL, ownerId: 'usr_rae', salesRep: 'Rae Rep' };
    const rep = (people, deal = mine, role = 'User') => ask({ people }, { role, deal, directory });
    for (const people of [add('c_secret'), add('c_dup'), add('c_mine', 'c_secret')]) {
        const r = await rep(people);
        assert.deepEqual([r.status, r.body, r.writes], [404, { error: 'That contact is not in your organization — pick one from the list.', field: 'contactIds' }, 0], `REGRESSION: ${JSON.stringify(r.body)}`);
    }
    for (const people of [add('c_mine'), add('c_ann')]) assert.equal((await rep(people)).status, 200);
    for (const role of ['Admin', 'Manager']) assert.equal((await rep(add('c_secret'), mine, role)).deal.contacts, 'Bob Low (CFO), Sam Secret (CEO)');
    // One already linked stays, their name left out of what the rep's change writes; the next by who may read them names them.
    const linked = { ...mine, contactIds: ['c_secret', 'c_bob'], contacts: 'Bob Low (CFO)' };
    const r = await rep(add('c_mine'), linked);
    assert.deepEqual([r.status, peopleOf(r.deal)], [200, on(['c_secret', 'c_bob', 'c_mine'], `${NO_NAME}, Bob Low (CFO), Mia Mine`)]);
    assert.ok(!JSON.stringify(r.body).includes('Secret'), 'REGRESSION: a colleague\'s contact named to a rep');
    assert.equal((await rep(off('c_mine'), r.deal, 'Admin')).deal.contacts, 'Sam Secret (CEO), Bob Low (CFO)');
    assert.equal((await rep(add('c_secret'), linked)).status, 200, 'already on the deal: nothing to add');
});

test("RUN, the endpoint: a rep adding Sam Low leaves a colleague's 'Sam Low, Jr.' the text alone names whole; a piece of an unlinked comma name drawn as a row is taken off by its entry", async () => {
    const directory = [...PEOPLE, person('c_sr', 'Sam', 'Low', { title: 'CEO', ownerId: 'usr_rae' }), person('c_jr', 'Sam', 'Low, Jr.', { title: 'CFO', ownerId: 'usr_olive' })];
    const mine = { ...DEAL, ownerId: 'usr_rae', salesRep: 'Rae Rep', contacts: 'Bob Low (CFO), Sam Low, Jr. (CFO)' };
    const r = await ask({ people: add('c_sr') }, { role: 'User', deal: mine, directory });
    assert.deepEqual([r.status, peopleOf(r.deal)], [200, on(['c_bob', 'c_sr'], 'Bob Low (CFO), Sam Low (CEO), Sam Low, Jr. (CFO)')], "REGRESSION: a piece of the colleague's contact's name taken as Sam Low's");
    const piece = await ask({ people: offName('Sam Low') }, { deal: mine, directory });
    assert.deepEqual([piece.status, piece.writes, peopleOf(piece.deal)], [200, 1, on(['c_bob'], 'Bob Low (CFO), Jr. (CFO)')], 'REGRESSION: the piece pressed refused as a linked contact');
});

test("RUN, the endpoint: a deal handed on or deleted since the check is not written; another rep's is refused before anything is asked", async () => {
    const mine = { ...DEAL, ownerId: 'usr_rae', salesRep: 'Rae Rep' };
    const handed = await ask({ people: add('c_ann') }, { role: 'User', deal: mine, between: [(d) => ({ ...d, ownerId: 'usr_olive' })] });
    assert.deepEqual([handed.status, handed.writes, peopleOf(handed.deal)], [403, 1, peopleOf(DEAL)], 'REGRESSION: written on a deal no longer theirs');
    assert.deepEqual([(await ask({ people: add('c_ann') }, { role: 'User', deal: mine })).status, (await ask({ people: add('c_ann') }, { role: 'User', deal: { ...mine, ownerId: null }, shown: true })).status], [200, 200], "the rep's own, and nobody's where the org shows them");
    // §0.365 (OPEN_ITEMS "Left by §0.298" (e)): nobody's, where the org hides unassigned deals from its reps, is not found — nothing written.
    const hid = await ask({ people: add('c_ann') }, { role: 'User', deal: { ...mine, ownerId: null } });
    assert.deepEqual([hid.status, hid.writes, hid.body.error], [404, 0, 'Opportunity not found'], 'REGRESSION: a rep wrote on an unassigned deal the org hides from her');
    const other = await ask({ people: add('c_ann') }, { role: 'User' });
    assert.deepEqual([other.status, other.writes], [403, 0]);
    assert.deepEqual([(await ask({ people: add('c_ann') }, { deal: null })).status, (await ask({ people: off('c_bob') }, { between: [() => null] })).status], [404, 404]);
    for (const role of ['ReadOnly', 'Dispatcher', 'Technician']) assert.deepEqual([role, (await ask({ people: off('c_bob') }, { role })).status], [role, 403]);
});

test("RUN, the endpoint (the review of §0.365): a rep's deal whose owner is taken off between the read rule's check and the write, where the org hides unassigned deals from reps, is not written — the people, a note and a save alike; shown to reps, it is", async () => {
    const mine = { ...DEAL, ownerId: 'usr_rae', salesRep: 'Rae Rep' };
    const takenOff = (d) => ({ ...d, ownerId: null, salesRep: '' });
    for (const [what, body] of [['people', { people: add('c_ann') }], ['a note', { note: { op: 'add', text: 'Called them' } }], ['a save', { nextSteps: 'Call Friday' }]]) {
        const hid = await ask(body, { role: 'User', deal: mine, between: [takenOff] });
        assert.deepEqual([hid.status, hid.body.error, hid.writes], [404, 'Opportunity not found', 1], `REGRESSION (${what}): ${JSON.stringify(hid.body)}`);
        assert.deepEqual([peopleOf(hid.deal), hid.deal.comments, hid.deal.nextSteps], [peopleOf(DEAL), DEAL.comments, undefined], `${what}: nothing of it written on a deal she may no longer read`);
        assert.equal(JSON.stringify(hid.body).includes('Acme renewal'), false, `${what}: the deal not answered`);
        const shown = await ask(body, { role: 'User', deal: mine, between: [takenOff], shown: true });
        assert.equal(shown.status, 200, `${what}: shown to reps, nobody's deal is hers to write — ${JSON.stringify(shown.body)}`);
        // Handed to another rep instead: the ownership refusal, as before (§0.275).
        const handed = await ask(body, { role: 'User', deal: mine, between: [(d) => ({ ...d, ownerId: 'usr_olive' })] });
        assert.equal(handed.status, 403, `${what}: ${JSON.stringify(handed.body)}`);
    }
    // An Admin is held by nothing of this: no owner in the write.
    assert.equal((await ask({ people: add('c_ann') }, { deal: mine, between: [takenOff] })).status, 200);
});

test("RUN, the endpoint: an added contact is one of this org's, one merged away stored as the one kept; the names are read in this org", async () => {
    const none = await ask({ people: add('c_theirs') });
    assert.deepEqual([none.status, none.body.field, none.writes], [404, 'contactIds', 0], "REGRESSION: another org's contact put on the deal");
    const kept = await ask({ people: add('c_old') });
    assert.deepEqual(peopleOf(kept.deal), on(['c_bob', 'c_kit'], 'Bob Low (CFO), Kit Kept (Buyer)'));
    const reads = (await ask({ people: off('c_bob') })).ops.filter((o) => o.table === 'contacts').map((o) => o.sql());
    assert.equal(reads.length, 1);
    assert.match(reads[0].text, /from "contacts" where "contacts"\."org_id" = \$1$/);
    assert.deepEqual(reads[0].params, ['org_a']);
});

test('RUN, the endpoint: a change already made answers the deal, writes nothing and emails nobody; a name a linked contact holds is refused in words', async () => {
    for (const people of [add('c_bob'), off('c_ann'), offName('Nobody Here')]) {
        const r = await ask({ people });
        assert.deepEqual([r.status, r.writes, r.mails, peopleOf(r.body.opportunity)], [200, 0, [], peopleOf(DEAL)], JSON.stringify(people));
    }
    const linked = await ask({ people: offName('Bob Low (CFO)') });
    assert.deepEqual([linked.status, linked.body.error, linked.writes], [409, PEOPLE_WORDS.linked, 0], 'REGRESSION: a press that took nobody off answered as done');
});

test("RUN, the endpoint: the change is alone in its body and says what it does; an older screen's whole lists are still taken", async () => {
    const both = await ask({ people: add('c_ann'), nextSteps: 'Call' });
    assert.deepEqual([both.status, both.body.error, both.writes], [400, PEOPLE_WORDS.alone, 0]);
    const shapeless = await ask({ people: { op: 'add', contactIds: [] } });
    assert.deepEqual([shapeless.status, shapeless.body.error, shapeless.writes], [400, PEOPLE_WORDS.shape, 0]);
    const older = await ask({ contactIds: ['c_bob', 'c_ann'], contacts: 'Bob Low, Ann Lee' });
    assert.equal(older.status, 200);
    const given = older.ops.find((o) => o.kind === 'insert' && o.table === 'opportunities').given;
    assert.deepEqual([given.contactIds, given.contacts], [['c_bob', 'c_ann'], 'Bob Low, Ann Lee']);
});
