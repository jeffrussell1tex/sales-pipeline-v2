// tests/restore-levels.test.mjs
//
// What a backup restore lands that the writes check (state §0.326, guide §18b158; OPEN_ITEMS "Left by §0.325" (b) and
// "Left by §0.321" (b); Jeff, 3 Dec: "Keep it, say it", "Dispatch + territory now").
//   - A restored technician's licence level, an open job's minimum and a restored settings row's job template minimums
//     that the org's licence list (as the restore leaves it) lacks land as the file holds them — nothing lowered, a job's
//     minimum never dropped to any technician — and the restore's answer and audit row count them, naming the levels and
//     where to fix them. A closed job's level is history (§0.325 rule 2), never counted; a row already here is none of
//     the restore's. A read that fails is said, never a count of none.
//   - A restore's clean-up that clears a territory's owner id (one naming no member of this org) clears the territory's
//     owner whole — its name, initials and status — as a member's removal does and as the Assign owner window writes one
//     with none: the page read the old name, Active, while Assign owner read "— Unassigned —".
// What the restore stores is run on the test database (tests/integration/restore-levels.itest.mjs,
// tests/integration/settings-links.itest.mjs RESTORE).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (p) => read(p).split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');
const before = (s, a, b, why) => assert.ok(s.includes(a) && s.includes(b) && s.indexOf(a) < s.indexOf(b), why || `${a.slice(0, 60)} before ${b.slice(0, 60)}`);
const L = await import('../src/utils/licenseRank.js').catch(() => ({}));
const K = await import('../src/utils/linkIds.js').catch(() => ({}));
const O = await import('../src/utils/territoryOwner.js').catch(() => ({}));
const fn = (mod, file, name) => { assert.equal(typeof mod[name], 'function', `${file} ${name}`); return mod[name]; };
const LEVELS = ['Apprentice', 'Journeyman', 'Master', 'Lead'];

test('RL1 the restored levels the list lacks: technicians, open jobs and job templates counted, the levels named once each', () => {
    const off = fn(L, 'src/utils/licenseRank.js', 'restoredLevelsOff');
    const none = { technicians: 0, jobs: 0, templates: 0, levels: [] };
    assert.deepEqual(off({}, LEVELS), none, 'nothing restored');
    assert.deepEqual(off({ technicians: [{ licenseLevel: 'Master' }, { licenseLevel: '' }, { licenseLevel: null }, {}], jobs: [{ minLicense: 'Lead', status: 'scheduled' }, { minLicense: null, status: 'new' }], templates: [{ minLicense: 'Apprentice' }, { minLicense: '' }] }, LEVELS),
        none, 'every listed level and none are fine');
    assert.deepEqual(off({
        technicians: [{ licenseLevel: 'Master II' }, { licenseLevel: 'Journeyman' }, { licenseLevel: 'Master II' }],
        jobs: [{ minLicense: 'Senior', status: 'scheduled' }, { minLicense: 'Senior', status: 'completed' }, { minLicense: 'Elder', status: 'cancelled' }, { minLicense: 'Apprentice', status: 'in_progress' }],
        templates: [{ id: 't1', minLicense: 'Lv9' }, { id: 't2', minLicense: 'Lead' }, 'no template', null, { id: 't3', minLicense: 7 }],
    }, LEVELS), { technicians: 2, jobs: 1, templates: 1, levels: ['Master II', 'Senior', 'Lv9'] },
        "each holder counted; a closed job's level is history — completed and cancelled not counted; a level named once");
    // Exactly, as crew scoring ranks (licenseFit): another case or a space is a level off the list.
    assert.deepEqual(off({ technicians: [{ licenseLevel: 'master' }, { licenseLevel: 'Lead ' }] }, LEVELS), { technicians: 2, jobs: 0, templates: 0, levels: ['master', 'Lead '] });
    // The org's own list: an empty one holds nothing; none handed in is none (never the app's own names).
    assert.deepEqual(off({ technicians: [{ licenseLevel: 'Pro' }] }, ['Rookie', 'Pro']), none);
    assert.deepEqual(off({ technicians: [{ licenseLevel: 'Apprentice' }] }, []).technicians, 1, 'an empty list');
    assert.deepEqual(off({ technicians: [{ licenseLevel: 'Apprentice' }] }, undefined).technicians, 1, 'no list handed in');
    // What is no list is none of either.
    assert.deepEqual(off({ technicians: null, jobs: 'x', templates: {} }, LEVELS), none);
    assert.deepEqual(L.CLOSED_JOB_STATUSES, ['completed', 'cancelled'], "the drop's own closed statuses (§0.324)");
});

test("RL2 the restore's words: who holds a level off the list, which levels, kept as filed and where to fix it", () => {
    const words = fn(L, 'src/utils/licenseRank.js', 'restoredLevelsWords');
    const where = 'Add the level in Settings → Dispatch → Skills & certifications, or pick another on each.';
    assert.equal(words({ technicians: 0, jobs: 0, templates: 0, levels: [] }), null, 'none: nothing said');
    assert.equal(words(undefined), null);
    assert.equal(words({ technicians: 1, jobs: 0, templates: 0, levels: ['Master II'] }),
        `1 technician restored holds a licence level not in your licence list ("Master II") — kept as filed. ${where}`);
    assert.equal(words({ technicians: 2, jobs: 1, templates: 0, levels: ['Master II', 'Senior'] }),
        `2 technicians and 1 open job restored hold a licence level not in your licence list ("Master II", "Senior") — kept as filed. ${where}`);
    assert.equal(words({ technicians: 1, jobs: 3, templates: 2, levels: ['A', 'B', 'C', 'D', 'E', 'F', 'G'] }),
        `1 technician, 3 open jobs and 2 job templates restored hold a licence level not in your licence list ("A", "B", "C", "D", "E" and 2 more) — kept as filed. ${where}`);
    assert.equal(words({ technicians: 0, jobs: 0, templates: 1, levels: ['Lv9'] }),
        `1 job template restored holds a licence level not in your licence list ("Lv9") — kept as filed. ${where}`);
    // The audit row's few words.
    const detail = fn(L, 'src/utils/licenseRank.js', 'restoredLevelsDetail');
    assert.equal(detail({ technicians: 0, jobs: 0, templates: 0, levels: [] }), '');
    assert.equal(detail(null), '');
    assert.equal(detail({ technicians: 2, jobs: 1, templates: 1, levels: ['X'] }), '4 with a licence level not in the list');
    assert.equal(detail({ technicians: 1, jobs: 0, templates: 0, levels: ['X'] }), '1 with a licence level not in the list');
});

test("RL3 a restore's clean-up that clears a territory's owner clears the owner whole, as a member's removal and the Assign owner window do", () => {
    const clear = fn(K, 'src/utils/linkIds.js', 'settingsLinksCleared');
    const off = fn(K, 'src/utils/linkIds.js', 'membersOffLists');
    const patchOf = fn(O, 'src/utils/territoryOwner.js', 'ownerPatchOf');
    const LIVE = new Map([['usr_live', true]]);
    const liveOf = (kind) => (kind === 'member' ? LIVE : new Map());
    const held = { id: 'terr_1', name: 'North', ownerId: 'usr_gone', owner: 'Old Owner', ownerInit: 'OL', status: 'Active', repIds: ['usr_live'], accounts: 3, pipeline: '—' };
    const kept = { id: 'terr_2', name: 'South', ownerId: 'usr_live', owner: 'Live Owner', ownerInit: 'LI', status: 'Active', repIds: [] };
    const none = { id: 'terr_3', name: 'West', ownerId: '', owner: 'Unassigned', ownerInit: null, status: 'Unassigned', repIds: [] };
    const done = clear({ territories: [held, kept, none] }, liveOf);
    const unowned = { ...held, ...patchOf('', held, []) };
    assert.deepEqual(unowned, { ...held, ownerId: '', ownerInit: null, owner: 'Unassigned', status: 'Unassigned' }, 'the window writes none so');
    assert.deepEqual(done.patch.territories, [unowned, kept, none], "REGRESSION: the owner's id cleared alone — the page read the old name, Active");
    assert.equal(done.cleared, 1, 'one link cleared, counted once');
    // A member's removal writes the same territory.
    assert.deepEqual(off({ territories: [held] }, ['usr_gone']).patch.territories, [unowned], "a member's removal: the same");
    // A team's manager is its id alone (no name is stored beside it): cleared to '' and nothing more; a rep off a list.
    const team = { id: 'team_1', name: 'East', managerId: 'usr_gone', repIds: ['usr_live', 'usr_gone'], color: '#2a2622' };
    assert.deepEqual(clear({ teams: [team] }, liveOf).patch.teams, [{ ...team, managerId: '', repIds: ['usr_live'] }]);
    // A territory's rep cleared leaves its owner be.
    const rep = { ...kept, repIds: ['usr_gone'] };
    assert.deepEqual(clear({ territories: [rep] }, liveOf).patch.territories, [{ ...rep, repIds: [] }], "a rep cleared: the owner as it was");
});

test("RL4 the restore: the levels read after its rows land, in the org, and said; a failed read said, never none", () => {
    const s = code('netlify/functions/backup.mjs');
    for (const x of ["import { licenseLevelsOf, restoredLevelsOff, restoredLevelsWords, restoredLevelsDetail } from '../../src/utils/licenseRank.js';",
        "import { eq, and, desc, getTableColumns, inArray, sql } from 'drizzle-orm';"]) assert.ok(s.includes(x), x);   // sql since §0.340
    const lines = [
        'swept = await clearStrayLinks(orgId, restored, waiting);',
        'const techIds = restored.get(dispatchTechnicians) || [], jobIds = restored.get(dispatchJobs) || [], settingsIds = restored.get(settingsTable) || [];',
        'if (!listsWait && (techIds.length || jobIds.length || settingsIds.length)) {',
        'const [held] = await db.select({ extra: settingsTable.extra }).from(settingsTable).where(eq(settingsTable.orgId, orgId)).limit(1);',
        'const techs = techIds.length ? await db.select({ licenseLevel: dispatchTechnicians.licenseLevel }).from(dispatchTechnicians).where(and(eq(dispatchTechnicians.orgId, orgId), inArray(dispatchTechnicians.id, techIds))) : [];',
        'const jobs = jobIds.length ? await db.select({ minLicense: dispatchJobs.minLicense, status: dispatchJobs.status }).from(dispatchJobs).where(and(eq(dispatchJobs.orgId, orgId), inArray(dispatchJobs.id, jobIds))) : [];',
        'levelsOff = restoredLevelsOff({ technicians: techs, jobs, templates: settingsIds.length ? extra.dispatchJobTemplates : [] }, licenseLevelsOf(extra));',
        'const said = restoredLevelsWords(levelsOff);',
        'if (said) notes.push(said);',
        "errs.push('licence levels: not checked — the restore stands, each level as the file had it.');",
        'try { await scoreOrgDeals(orgId, { train: false }); }',
        'const levelDetail = restoredLevelsDetail(levelsOff);',
        "${levelDetail ? ` · ${levelDetail}` : ''}",
    ];
    for (let i = 1; i < lines.length; i++) before(s, lines[i - 1], lines[i]);
    // The org's row as the restore leaves it — its own list, else the defaults (licenseLevelsOf) — never the file's alone.
    assert.ok(s.includes("const extra = held?.extra && typeof held.extra === 'object' && !Array.isArray(held.extra) ? held.extra : {};"));
    // This suite grades the batch's harness entries: it is in SUITES.
    const suites = read('scripts/mutate-import.mjs').match(/^const SUITES = '([^'\n]*)';$/m)?.[1].split(' ') ?? [];
    assert.ok(suites.includes('tests/restore-levels.test.mjs'), 'SUITES runs this file');
});
