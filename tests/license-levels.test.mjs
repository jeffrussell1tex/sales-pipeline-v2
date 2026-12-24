// tests/license-levels.test.mjs
//
// A licence level renamed in Settings carries what holds it, and one held is not dropped (state §0.324, guide §18b156;
// OPEN_ITEMS "Left by §0.323" (a)). Settings → Dispatch → Skills renamed a level in place while each technician, job and
// job template held the old NAME — after §0.323 each then blocked in the crew builder, named. Now a renamed row is sent as
// { name, was } and the save carries its holders in its own batch, as a stage's rename does (§0.302); a level dropped
// while a technician, an open job or a job template holds it is refused, naming them (Jeff, 2 Dec: "Refuse, name holders"); and the list
// is one of names of its own that fit the columns holding one (varchar(50)). The statements' SQL is pinned here as it
// stands; what it writes is run on the test database (tests/integration/license-rename.itest.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (p) => read(p).split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');
const count = (s, x) => s.split(x).length - 1;
const before = (s, a, b, why) => assert.ok(s.includes(a) && s.includes(b) && s.indexOf(a) < s.indexOf(b), why || `${a.slice(0, 60)} before ${b.slice(0, 60)}`);
const L = await import('../src/utils/licenseRank.js').catch(() => ({}));
const fn = (name) => { assert.equal(typeof L[name], 'function', `src/utils/licenseRank.js ${name}`); return L[name]; };
const HELD = ['Apprentice', 'Journeyman', 'Master', 'Lead'];
const no = (error) => ({ status: 400, error, field: 'dispatchLicenses' });

test('LL1 what a sent list is refused for, nothing else', () => {
    const refused = fn('licensesRefused');
    assert.equal(refused(HELD, HELD), null, 'the list as stored');
    assert.equal(refused(['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Master', 'Lead', 'Senior'], HELD), null, 'a rename and a new level');
    assert.equal(refused([{ name: 'Journeyman', was: 'Master' }, { name: 'Master', was: 'Journeyman' }], HELD), null, 'two exchange names');
    assert.equal(refused([{ name: 'Master', was: 'Master' }, { name: ' Lead ', was: 'Lead' }], HELD), null, 'a row naming itself is no rename');
    assert.deepEqual(refused('Master', HELD), no(L.LICENSES_A_LIST));
    assert.deepEqual(refused(null, HELD), no(L.LICENSES_A_LIST));
    assert.deepEqual(refused([], HELD), no(L.KEEP_ONE_LICENSE));
    for (const blank of ['', '   ', 7, null, {}, { name: 3 }, { name: '  ', was: 'Lead' }]) assert.deepEqual(refused(['Master', blank], HELD), no(L.LICENSE_NEEDS_NAME), JSON.stringify(blank));
    assert.deepEqual(refused(['x'.repeat(51)], HELD), no(L.LICENSE_TOO_LONG));
    assert.equal(refused(['x'.repeat(50)], HELD), null, 'fifty fits');
    assert.equal(L.LICENSE_MAX, 50, "the columns' width");
    assert.deepEqual(refused(['Master', 'master'], HELD), no('Another licence level is named "master".'), 'one name in another case');
    assert.deepEqual(refused(['Master', ' Master '], HELD), no('Another licence level is named "Master".'), 'or with space round it');
    // Two names new to the list, one in another case: a held one is not what refuses it (the regrade — the held names seed the set).
    assert.deepEqual(refused(['Senior', 'senior'], HELD), no('Another licence level is named "senior".'), 'two new ones');
    assert.deepEqual(refused([{ name: 'Tech', was: 'Lead' }, 'TECH'], HELD), no('Another licence level is named "TECH".'), 'a rename, then a new one');
    assert.deepEqual(refused([{ name: 'Tech', was: 'Senior' }], HELD), no('"Senior" is not one of the licence levels as saved — load the page again.'));
    assert.deepEqual(refused([{ name: 'Tech', was: 'Master' }, { name: 'Boss', was: 'Master' }], HELD), no('"Master" is renamed twice — give it one name.'));
    assert.equal(refused(['Lead', 'Master'], HELD), null, 'an order of its own');
    // A level the stored list holds, sent as it is, is never asked again — as many times as it holds it (the review).
    assert.equal(refused(['Master', 'master'], ['Master', 'master']), null, 'two of one name in two cases, saved before: they stand');
    assert.equal(refused(['x'.repeat(60), 'Lead'], ['x'.repeat(60), 'Lead']), null, 'a long one saved before');
    assert.equal(refused(['', 'Lead'], ['', 'Lead']), null, 'a blank one saved before');
    assert.equal(refused([], []), null, 'an empty list saved before');
    assert.deepEqual(refused(['Master', 'Master'], HELD), no('Another licence level is named "Master".'), 'held once, sent twice');
    assert.deepEqual(refused(['master', 'Master', 'master'], ['Master', 'master']), no('Another licence level is named "master".'), 'one more than it holds');
    assert.deepEqual(refused(['Master', 'MASTER'], ['Master', 'master']), no('Another licence level is named "MASTER".'), 'a new one meeting a held pair');
    assert.deepEqual(refused(['Master', { name: 'master', was: 'Lead' }], HELD), no('Another licence level is named "master".'), "a rename onto a held one's name");
    assert.deepEqual(refused([{ name: 'x'.repeat(51), was: 'Lead' }], HELD), no(L.LICENSE_TOO_LONG), 'a rename is a name anew');
    // A renamed row onto a held name is asked as a rename — never taken as held (the second review).
    assert.deepEqual(refused([{ name: 'Master', was: 'Senior' }, 'Apprentice', 'Journeyman', 'Lead'], HELD), no('"Senior" is not one of the licence levels as saved — load the page again.'));
    assert.deepEqual(refused(['Apprentice', { name: 'Master', was: 'Journeyman' }, { name: 'Lead', was: 'Journeyman' }], HELD), no('"Journeyman" is renamed twice — give it one name.'));
    // A level saved twice is not renamed: its holders hold the name, not one of the two (the second review).
    const twice = ['Apprentice', 'New level', 'Journeyman', 'New level'];
    assert.deepEqual(refused(['Apprentice', 'New level', 'Journeyman', { name: 'Senior', was: 'New level' }], twice), no('"New level" is saved more than once — delete the other first, then rename it.'));
    assert.equal(refused(['Apprentice', 'New level', 'Journeyman', 'Senior'], twice), null, 'the other deleted and a new one added: no rename');
    assert.equal(refused(['Apprentice', { name: 'Senior', was: 'Journeyman' }, 'New level', 'New level'], twice), null, 'another level renamed beside them');
    // An entry that is no name, saved before these rules, stands as it was — sent again, and stored again (the second review).
    assert.equal(refused([null, 'Apprentice', 7], [null, 'Apprentice', 7]), null);
    assert.deepEqual(refused([null, null, 'Apprentice'], [null, 'Apprentice']), no(L.LICENSE_NEEDS_NAME), 'held once, sent twice');
    assert.deepEqual(fn('licensesToStore')([null, 'Apprentice', 7], [null, 'Apprentice', 7]), [null, 'Apprentice', 7]);
});

test('LL2 what a save stores, renames and drops', () => {
    const store = fn('licensesToStore'), renames = fn('licenseRenames'), removed = fn('removedLicenses');
    const sent = ['Apprentice', { name: ' Tech ', was: 'Journeyman' }, 'Lead', ' Senior '];
    assert.deepEqual(store(sent, HELD), ['Apprentice', 'Tech', 'Lead', 'Senior'], 'names, no space round a new one');
    assert.deepEqual(renames(sent, HELD), [{ from: 'Journeyman', to: 'Tech' }]);
    assert.deepEqual(removed(sent, HELD), ['Master'], 'a renamed one is not dropped; one left out is');
    const swap = [{ name: 'Journeyman', was: 'Master' }, { name: 'Master', was: 'Journeyman' }, 'Apprentice', 'Lead'];
    assert.deepEqual(renames(swap, HELD), [{ from: 'Master', to: 'Journeyman' }, { from: 'Journeyman', to: 'Master' }], 'every rename at once');
    assert.deepEqual(removed(swap, HELD), []);
    const anew = ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'Journeyman', 'Master', 'Lead'];
    assert.deepEqual(removed(anew, HELD), [], "a level of a renamed one's old name is a new level — its holders go with the rename");
    assert.deepEqual(renames(anew, HELD), [{ from: 'Journeyman', to: 'Tech' }]);
    assert.deepEqual(store([' Lead'], [' Lead', 'Master']), [' Lead'], 'a held name stays as it is');
    assert.deepEqual(renames([{ name: 'Master', was: 'Master' }], HELD), [], 'naming itself');
    assert.deepEqual(removed(['Master'], 'no list'), [], 'a held value that is no list drops nothing');
    assert.equal(fn('renamedLevel')('Journeyman', [{ from: 'Journeyman', to: 'Tech' }]), 'Tech');
    assert.equal(L.renamedLevel('Master', [{ from: 'Journeyman', to: 'Tech' }]), 'Master');
    assert.deepEqual(fn('templatesWithRenames')([{ id: 't1', minLicense: 'Journeyman' }, { id: 't2', minLicense: 'Lead' }, { id: 't3' }, null], [{ from: 'Journeyman', to: 'Tech' }]),
        [{ id: 't1', minLicense: 'Tech' }, { id: 't2', minLicense: 'Lead' }, { id: 't3' }, null]);
    assert.deepEqual(L.templatesWithRenames(undefined, []), []);
});

test('LL3 a drop of a level held is said, naming its holders', () => {
    const words = fn('licensesInUseWords'), by = fn('holdersByLevel');
    assert.deepEqual(by(['Master', 'Master', 'Lead', null, '']), { Master: 2, Lead: 1 });
    assert.equal(words(['Master'], { Master: 2 }, { Master: 1 }), '"Master" is held by 2 technicians and 1 open job. Move them to another level first.');
    assert.equal(words(['Master', 'Lead'], { Lead: 1 }, { Master: 3 }), '"Master" is held by 3 open jobs; "Lead" is held by 1 technician. Move them to another level first.');
    assert.equal(words(['Master'], {}, {}), null, 'none held: nothing in the way');
    assert.deepEqual(L.CLOSED_JOB_STATUSES, ['completed', 'cancelled'], 'a job done or called off holds no level');
    // A job template holds a level too (the review): each job made from it would need one the list no longer has.
    assert.equal(words(['Lead'], {}, {}, { Lead: 1 }), '"Lead" is held by 1 job template. Move them to another level first.');
    assert.equal(words(['Master'], { Master: 1 }, { Master: 2 }, { Master: 3 }), '"Master" is held by 1 technician, 2 open jobs and 3 job templates. Move them to another level first.');
    assert.equal(words(['Master'], {}, {}, {}), null);
    assert.deepEqual(fn('templateLevelsOf')([{ minLicense: 'Lead' }, { id: 't' }, 'odd', null, { minLicense: 3 }, { minLicense: 'Lead' }]), ['Lead', 'Lead']);
    assert.deepEqual(L.templateLevelsOf('no list'), []);
    assert.equal(L.LICENSE_RENAME_ALONE, 'Rename a licence level in a save of its own — the job templates follow it.');
});

const RENAME_SQL = [
    "const listOf = (v) => sql`(case when jsonb_typeof(${v}) = 'array' then ${v} else '[]'::jsonb end)`;",
    'const entries = (list) => sql`generate_series(0, jsonb_array_length(${list}) - 1) as g(n), lateral (select ${list} -> g.n as e) as t`;',
    '',
    'export function licenseRenameStatements({ orgId, renames, rev, templatesRev }) {',
    '    const map = sql`${JSON.stringify(Object.fromEntries(renames.map((r) => [r.from, r.to])))}::jsonb`;',
    "    const ours = sql`${settings.extra}->'revs'->>'dispatchLicenses' = ${rev}::text`;",
    '    const written = sql`exists (select 1 from ${settings} where ${settings.orgId} = ${orgId} and ${ours})`;',
    "    const templates = listOf(sql`${settings.extra}->'dispatchJobTemplates'`);",
    "    const carried = sql`(jsonb_typeof(e) = 'object' and jsonb_typeof(e->'minLicense') = 'string' and jsonb_exists(${map}, e->>'minLicense'))`;",
    '    return [',
    '        db.update(dispatchTechnicians).set({ licenseLevel: sql`${map}->>(${dispatchTechnicians.licenseLevel})` })',
    '            .where(and(eq(dispatchTechnicians.orgId, orgId), written, sql`jsonb_exists(${map}, ${dispatchTechnicians.licenseLevel})`))',
    '            .returning({ id: dispatchTechnicians.id }),',
    '        db.update(dispatchJobs).set({ minLicense: sql`${map}->>(${dispatchJobs.minLicense})` })',
    '            .where(and(eq(dispatchJobs.orgId, orgId), written, sql`jsonb_exists(${map}, ${dispatchJobs.minLicense})`))',
    '            .returning({ id: dispatchJobs.id }),',
    "        db.update(settings).set({ extra: sql`jsonb_set(jsonb_set(${settings.extra}, '{dispatchJobTemplates}',",
    "                (select jsonb_agg(case when ${carried} then jsonb_set(e, '{minLicense}', to_jsonb(${map}->>(e->>'minLicense'))) else e end order by g.n) from ${entries(templates)})),",
    "                '{revs,dispatchJobTemplates}', to_jsonb(${templatesRev}::text))` })",
    "            .where(and(eq(settings.orgId, orgId), ours, sql`exists (select 1 from jsonb_array_elements(${templates}) as t(e) where ${carried})`))",
    '            .returning({ id: settings.id }),',
    '    ];',
    '}',
];

test("LL4 the save: refused before any read or write, the holders read in the org, the renames in the save's own batch", () => {
    const r = code('netlify/functions/_licenseRename.mjs');
    assert.deepEqual(r.slice(r.indexOf('const listOf = ')).trimEnd().split('\n'), RENAME_SQL, 'the statements as the integration suite runs them');
    const s = code('netlify/functions/settings.mjs');
    const lines = [
        "const heldLicenses = 'dispatchLicenses' in data ? licenseLevelsOf(existingExtra) : null;",
        'const badLicenses = heldLicenses ? licensesRefused(data.dispatchLicenses, heldLicenses) : null;',
        'if (badLicenses) return { statusCode: badLicenses.status, headers, body: JSON.stringify({ error: badLicenses.error, field: badLicenses.field }) };',
        'const goneLicenses = heldLicenses ? removedLicenses(data.dispatchLicenses, heldLicenses) : [];',
        'const renamedLicenses = heldLicenses ? licenseRenames(data.dispatchLicenses, heldLicenses) : [];',
        // A rename carries the templates itself: a save naming them too is refused (the review).
        "if (renamedLicenses.length && 'dispatchJobTemplates' in data) return { statusCode: 400, headers, body: JSON.stringify({ error: LICENSE_RENAME_ALONE, field: 'dispatchJobTemplates' }) };",
        'if (heldLicenses) data.dispatchLicenses = licensesToStore(data.dispatchLicenses, heldLicenses);',
        '.where(and(eq(dispatchTechnicians.orgId, orgId), inArray(dispatchTechnicians.licenseLevel, goneLicenses)));',
        '.where(and(eq(dispatchJobs.orgId, orgId), inArray(dispatchJobs.minLicense, goneLicenses), notInArray(dispatchJobs.status, CLOSED_JOB_STATUSES)));',
        // The job templates hold a level too, as the save leaves them (the review).
        "const templateHolds = holdersByLevel(templateLevelsOf('dispatchJobTemplates' in data ? data.dispatchJobTemplates : existingExtra.dispatchJobTemplates));",
        'const held = licensesInUseWords(goneLicenses, holdersByLevel(techs.map((t) => t.level)), holdersByLevel(jobs.map((j) => j.level)), templateHolds);',
        "if (held) return { statusCode: 409, headers, body: JSON.stringify({ error: held, code: 'inUse', field: 'dispatchLicenses' }) };",
        'const levelCarrying = renamedLicenses.length ? licenseRenameStatements({ orgId, renames: renamedLicenses, rev: newRevs.dispatchLicenses, templatesRev: mintRev() }) : [];',
        // A dropped level asked again under the row's lock, before the renames, its answer set aside (state §0.446;
        // tests/dispatch-holds.test.mjs runs it).
        'const ungiven = goneLicenses.length ? [db.execute(sql`select 1 / (case when exists (select 1 from ${dispatchTechnicians} where ${dispatchTechnicians.orgId} = ${orgId} and ${inArray(dispatchTechnicians.licenseLevel, goneLicenses)})',
        '(await db.batch([...locked, upsert, ...ungiven, ...renaming, ...carrying, ...levelCarrying])).slice(locked.length); }',   // the stages lock first (repointed §0.376)
        'renamedRows.splice(0, ungiven.length);',
        'const [techsCarried, jobsCarried, templatesCarried] = renamedRows.splice(renaming.length + carrying.length).map((rows) => rows.length);',
        'const [dealsCarried, historiesCarried, rulesCarried, reportsCarried] = renamedRows.splice(renaming.length).map((rows) => rows.length);',
        "...(renamedLicenses.length ? { levelsRenamed: { technicians: techsCarried, jobs: jobsCarried, templates: templatesCarried > 0 } } : {}) }) };",
    ];
    for (const x of lines) assert.equal(count(s, x), 1, x);
    for (let i = 1; i < lines.length; i++) before(s, lines[i - 1], lines[i], `in order: ${lines[i].slice(0, 70)}`);
    const write = lines.find((x) => x.startsWith('const levelCarrying')), lastRefusal = lines.find((x) => x.startsWith('if (held) return'));
    before(s, 'const linked = await checkSettingsLinks(data, existingExtra, orgId);', write, 'every refusal before the write');
    before(s, lastRefusal, 'const linked = await checkSettingsLinks(data, existingExtra, orgId);', 'the licences judged with the other lists');
    assert.ok(s.includes("+ (renamedLicenses.length ? `; renamed licence levels ${renamedLicenses.map((r) => `\"${r.from}\" to \"${r.to}\"`).join(', ')} (${many(techsCarried, 'technician')}, ${many(jobsCarried, 'job')}${templatesCarried ? ', the job templates' : ''})` : ''),"), 'the audit row says what it carried');
});

test('LL5 the Skills panel sends a renamed row as what it was, says a refusal before sending, and keeps the copy as stored', () => {
    const p = code('src/Tabs/settings/dispatch/DispatchSkillsDetail.jsx');
    const lines = [
        '    const [licenses, setLicenses] = useState(() => savedLicenses.map((name) => ({ name, was: name })));',
        '        const sentLevels = licenses.map((l) => (l.was && l.was !== l.name ? { name: l.name, was: l.was } : l.name));',
        '        const words = licensesRefused(sentLevels, savedLicenses)?.error;',
        '        if (words) { setSaveError(words); throw new Error(words); }',
        '        setSaving(true);',
        '        const payload = { dispatchSkills: skills, dispatchCerts: certs, dispatchLicenses: sentLevels };',
        '            const answer = await putSettings(payload, opened);',
        '            const levels = licensesToStore(sentLevels, savedLicenses), renames = licenseRenames(sentLevels, savedLicenses);',
        '            setSettings(prev => ({ ...prev, ...payload, dispatchLicenses: levels, ...(renames.length ? { dispatchJobTemplates: templatesWithRenames(prev?.dispatchJobTemplates, renames) } : {}) }));',
        '            setLicenses(levels.map((name) => ({ name, was: name })));',
        '            landed(answer);',
    ];
    for (const x of lines) assert.equal(count(p, x), 1, x);
    for (let i = 1; i < lines.length; i++) before(p, lines[i - 1], lines[i]);
    assert.ok(p.includes("<input value={l.name} onChange={e=>{ const n=[...licenses]; n[i]={ ...n[i], name: e.target.value }; setLicenses(n); setDirty(true); }}"), 'a row keeps what it was as it is renamed');
    assert.ok(p.includes("<button onClick={()=>{ setLicenses(p=>[...p,{ name:'New level', was:null }]); setDirty(true); }}"), 'a row added is none');
    // The rows are locked while a save is out: the save puts them back as stored when it lands (the second review) — by the
    // page's one hold since §0.411 (tests/panel-drafts.test.mjs mounts it).
    assert.ok(p.includes("saving={saving}"), 'the page held while its save is out');
    assert.ok(p.includes('<button onClick={()=>{if(licenses.length<=1)return;setLicenses(p=>p.filter((_,ri)=>ri!==i));setDirty(true);setLicMenu(null);}} disabled={licenses.length<=1}'), 'Delete');
    // Cancel puts the rows back as rows and drops a refusal's words (the review: it put back bare names, and
    // every save after was refused "Give each licence level a name.").
    assert.ok(p.includes("setSkills(JSON.parse(JSON.stringify(savedSkills))); setCerts(JSON.parse(JSON.stringify(savedCerts))); setLicenses(savedLicenses.map((name) => ({ name, was: name }))); setSaveError(keptAfterCancel); setDirty(false);"), 'Cancel');
    assert.equal(count(p, 'setLicenses('), 5, 'every writer of the rows: the save, Cancel, a rename, Add, Delete — each named above');
    // The rows as the panel sends them, run: an untouched list is the names; a renamed row says what it was; a new one is its name.
    const sendOf = new Function(`return (licenses) => ${p.slice(p.indexOf('licenses.map((l) => (l.was'), p.indexOf('const words =')).trim().replace(/;$/, '')};`)();
    assert.deepEqual(sendOf([{ name: 'Apprentice', was: 'Apprentice' }, { name: 'Tech', was: 'Journeyman' }, { name: 'New level', was: null }]),
        ['Apprentice', { name: 'Tech', was: 'Journeyman' }, 'New level']);
});
