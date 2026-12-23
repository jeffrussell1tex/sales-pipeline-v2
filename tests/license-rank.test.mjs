// tests/license-rank.test.mjs
//
// Crew scoring ranks licence levels by the org's own list (state §0.323, guide
// §18b155; OPEN_ITEMS "Left by §0.321" (e)). It ranked by the app's four names
// (`LICENSE_ORDER`): an org whose list named other levels read "License too low"
// for every technician on every job with a minimum. A level the list does not
// hold blocks, saying which (Jeff, 2 Dec: "Block, name it"). scoreTech lives
// inside DispatchTab, so it is lifted out of the source and run here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (src) => src.split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');
const s = code(read('src/Tabs/DispatchTab.jsx'));
const between = (src, a, b) => { const i = src.indexOf(a); assert.ok(i >= 0, a); const j = src.indexOf(b, i); assert.ok(j > i, b); return src.slice(i, j); };
const rank = await import('../src/utils/licenseRank.js').catch(() => ({}));
const { DEFAULT_SETTINGS } = await import('../src/utils/settingsDefaults.js');

// The scorer as the tab runs it; the old table rides along where it still stands, so HEAD's rule runs too.
const scoreTech = (() => {
    const old = (s.match(/const LICENSE_ORDER = [^\n]*;/) || [''])[0];
    const body = between(s, 'const scoreTech = (tech, job, allJobs, skills, avail = {}) => {', '\n};\n') + '\n};';
    return new Function('licenseFit', 'DOW', 'fromYmd', 'shiftForDate', 'blocksOnDate', 'fmt12', 'labelise', 'hoursInWeek', 'ymd', 'jobIsOver',
        `${old}\n${body}\nreturn scoreTech;`)(rank.licenseFit, [], () => new Date(), () => true, () => [], String, String, () => 0, String, () => false);   // the hours counted when scored (§0.444): none here
})();
const ORG = ['Helper', 'Tech', 'Senior'];
const licenceWords = (tech, job, avail) => {
    const r = scoreTech({ id: 't1', license: tech }, { id: 'j1', minLicense: job }, [], [], avail);
    return { blockers: r.blockers.filter(b => /licen[cs]e/i.test(b)), why: r.why.filter(w => /licen[cs]e/i.test(w)) };
};

test('L1 the rule: at or above the minimum by the list handed in; a level off it blocks, naming it', () => {
    assert.equal(typeof rank.licenseFit, 'function', 'src/utils/licenseRank.js licenseFit');
    assert.deepEqual(rank.licenseFit('Senior', 'Tech', ORG), { ok: true });
    assert.deepEqual(rank.licenseFit('Tech', 'Tech', ORG), { ok: true }, 'the same level meets it');
    assert.deepEqual(rank.licenseFit('Helper', 'Tech', ORG), { ok: false, blocker: 'License too low · need Tech' });
    assert.deepEqual(rank.licenseFit('Master', 'Tech', ORG), { ok: false, blocker: "License 'Master' not in your licence list" });
    assert.deepEqual(rank.licenseFit('Senior', 'Lead', ORG), { ok: false, blocker: "Job needs 'Lead' — not in your licence list" });
    assert.deepEqual(rank.licenseFit('Master', 'Lead', ORG), { ok: false, blocker: "Job needs 'Lead' — not in your licence list" },
        "the job's minimum asked first: it blocks every technician alike");
    assert.deepEqual(rank.licenseFit('Senior', 'Tech', undefined), { ok: false, blocker: "Job needs 'Tech' — not in your licence list" },
        'no list handed in is none — never the app\'s own names');
    assert.deepEqual(rank.licenseFit('Lead', 'Apprentice', ['Lead', 'Apprentice']), { ok: false, blocker: 'License too low · need Apprentice' },
        "the org's order, not the app's");
});

test("L2 the org's levels: the list it saved, an empty one too; the defaults only where it saved none", () => {
    assert.equal(typeof rank.licenseLevelsOf, 'function', 'src/utils/licenseRank.js licenseLevelsOf');
    assert.deepEqual(rank.licenseLevelsOf({ dispatchLicenses: ORG }), ORG);
    assert.deepEqual(rank.licenseLevelsOf({ dispatchLicenses: [] }), []);
    assert.deepEqual(rank.licenseLevelsOf({}), DEFAULT_SETTINGS.dispatchLicenses);
    assert.deepEqual(rank.licenseLevelsOf(null), DEFAULT_SETTINGS.dispatchLicenses);
    assert.deepEqual(rank.licenseLevelsOf({ dispatchLicenses: 'Senior' }), DEFAULT_SETTINGS.dispatchLicenses, 'a value that is no list');
});

test("L3 scoreTech ranks by the org's list handed in", () => {
    const org = { licenses: ORG };
    assert.deepEqual(licenceWords('Senior', 'Tech', org), { blockers: [], why: ['Senior license'] }, 'the higher level passes — it read "License too low"');
    assert.deepEqual(licenceWords('Helper', 'Tech', org).blockers, ['License too low · need Tech']);
    assert.deepEqual(licenceWords('Master', 'Tech', org).blockers, ["License 'Master' not in your licence list"]);
    assert.deepEqual(licenceWords('Senior', 'Master', org).blockers, ["Job needs 'Master' — not in your licence list"],
        'an unlisted minimum — it read as the lowest');
    assert.deepEqual(licenceWords(null, 'Tech', org).blockers, ['License not set · job needs Tech'], 'an unset licence as before');
    assert.deepEqual(licenceWords('Helper', null, org), { blockers: [], why: [] }, 'no minimum asks nothing');
    const dflt = { licenses: DEFAULT_SETTINGS.dispatchLicenses };
    assert.deepEqual(licenceWords('Journeyman', 'Master', dflt).blockers, ['License too low · need Master'], 'the defaults rank as they did');
    assert.deepEqual(licenceWords('Lead', 'Master', dflt).why, ['Lead license']);
    assert.deepEqual(licenceWords('Lead', 'Master', {}).blockers, ["Job needs 'Master' — not in your licence list"], 'no list handed in blocks');
    const score = (tech, avail) => scoreTech({ id: 't1', license: tech }, { id: 'j1', minLicense: 'Tech' }, [], [], avail).score;
    assert.equal(score('Senior', org) - score('Helper', org), 15, 'a fit adds its 15 points');
});

test("L4 every scorer hands in the org's levels; no table of the app's names remains", () => {
    assert.ok(!s.includes('LICENSE_ORDER'), 'the table is gone');
    assert.ok(s.includes("import { licenseLevelsOf, licenseFit } from '../utils/licenseRank.js';"));
    assert.ok(between(s, 'const scoreTech = (', '\n};\n').includes('        const fit = licenseFit(tech.license, job.minLicense, avail.licenses);'));
    assert.ok(s.includes('    const licLevels = licenseLevelsOf(settings);'), "the tab's levels are the org's");
    const calls = s.split('scoreTech(').slice(1).map(c => c.slice(0, c.indexOf('})') + 2));
    assert.equal(calls.length, 6, 'six scorers');   // §0.444: Schedule now judges its crew too
    for (const c of calls) assert.ok(/\{ blocks, blockTypes, licenses(: licLevels)?, vehicles, dateStr/.test(c), c);
    const builder = between(s, 'const CrewBuilderView = (', '=> {');
    assert.ok(builder.includes('blocks, blockTypes, licenses, '), 'the crew builder takes them');
    assert.ok(s.includes("blocks={blocks} blockTypes={settings?.dispatchBlockTypes || []} licenses={licLevels}"), 'and is handed them');
    assert.ok(between(s, 'const planWeek = (', '=> {').includes('blocks, blockTypes, licenses, '), 'the week planner takes them');
    assert.ok(s.includes('            blocks, blockTypes: settings?.dispatchBlockTypes || [], licenses: licLevels,'), 'and is handed them');
    // Each scorer's memo reads the levels too, so a saved list re-scores.
    assert.ok(s.includes('    }, [selectedJob, techs, allJobs, skills, blocks, blockTypes, licenses, scheduleDate, scheduleTime]);'));
    assert.ok(s.includes('    }, [selectedJob, roster, techs, candidates, allJobs, skills, blocks, blockTypes, licenses, scheduleDate]);'), "the preferred technician's note");
});

test('L5 the Settings panels read the levels by the one rule', () => {
    for (const f of ['src/Tabs/settings/dispatch/DispatchSkillsDetail.jsx', 'src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx']) {
        const p = code(read(f));
        assert.ok(!p.includes("['Apprentice','Journeyman','Master','Lead']"), f);
        assert.ok(/import \{ licenseLevelsOf[ ,][^}]*\} from '\.\.\/\.\.\/\.\.\/utils\/licenseRank\.js';/.test(p), f);   // Skills imports the save's rules too (§0.324)
        assert.ok(/= licenseLevelsOf\(settings\);/.test(p), f);
    }
});
