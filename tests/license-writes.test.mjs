// tests/license-writes.test.mjs
//
// A licence level a write names is one of its org's (state §0.325, guide §18b157; OPEN_ITEMS "Left by §0.324" (a); Jeff,
// 3 Dec: "Send changes + refuse", "All three"). A technician's level, a job's minimum and a job template's minimum are
// held by NAME, and every write took any name — so Dispatch → Technicians' form, opened before a rename (§0.324) and saved
// after for any edit, sent its whole draft and wrote the old name back, unsaid, and the technician then blocked in the crew
// builder naming it (§0.323). Now:
//   - a level a write names anew is one of the org's levels, exactly as crew scoring ranks it — else 400 naming the field,
//     nothing written; none ('' or null) is a pick; the one the row holds is never asked again (a job done under a level
//     since dropped keeps it) — the technicians' and jobs' creates and edits, and a job template's minimum in a settings
//     save, judged by the levels as that save leaves them;
//   - the technician form sends only what the member changed since it took the technician (the Jobs editor's way since
//     §0.286), so an untouched level, working week or zone list is never written back;
//   - the three licence selects draw a held level the list lacks as itself, disabled (§0.320's "Grey them out"); a job
//     template's minimum may be none, and a new template starts on none (OPEN_ITEMS "Left by §0.323" (b)).
// What each write stores is run on the test database (tests/integration/license-writes.itest.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const code = (p) => read(p).split(/\r?\n/).filter(l => !l.trim().startsWith('//')).join('\n');
const count = (s, x) => s.split(x).length - 1;
const before = (s, a, b, why) => assert.ok(s.includes(a) && s.includes(b) && s.indexOf(a) < s.indexOf(b), why || `${a.slice(0, 60)} before ${b.slice(0, 60)}`);
const L = await import('../src/utils/licenseRank.js').catch(() => ({}));
const C = await import('../src/utils/techChanges.js').catch(() => ({}));
const fn = (mod, file, name) => { assert.equal(typeof mod[name], 'function', `${file} ${name}`); return mod[name]; };
const LEVELS = ['Apprentice', 'Journeyman', 'Master', 'Lead'];
const no = (error, field) => ({ status: 400, error, field });

test('LW1 a level a write names: one of the org\'s, exactly — none a pick, the one held never asked again', () => {
    const refused = fn(L, 'src/utils/licenseRank.js', 'levelRefused');
    for (const none of [undefined, null, '']) assert.equal(refused(none, null, LEVELS, 'licenseLevel'), null, `none (${JSON.stringify(none)})`);
    for (const l of LEVELS) assert.equal(refused(l, null, LEVELS, 'licenseLevel'), null, l);
    assert.deepEqual(refused('Senior', null, LEVELS, 'licenseLevel'), no('"Senior" is not one of your licence levels — pick one from the list.', 'licenseLevel'));
    assert.deepEqual(refused('journeyman', null, LEVELS, 'minLicense'), no('"journeyman" is not one of your licence levels — pick one from the list.', 'minLicense'), 'exactly, as crew scoring ranks');
    assert.deepEqual(refused(' Master', null, LEVELS, 'minLicense'), no('" Master" is not one of your licence levels — pick one from the list.', 'minLicense'));
    for (const odd of [7, true, {}, ['Master']]) assert.deepEqual(refused(odd, null, LEVELS, 'licenseLevel'), no(L.LICENSE_PICK, 'licenseLevel'), JSON.stringify(odd));
    assert.equal(L.LICENSE_PICK, 'Pick a licence level from the list.');
    // The one the row holds stands: renamed away, or dropped while a closed job kept it.
    assert.equal(refused('Journeyman', 'Journeyman', ['Apprentice', 'Journeyperson'], 'licenseLevel'), null, 'held');
    assert.deepEqual(refused('Journeyman', 'Master', ['Apprentice', 'Journeyperson'], 'licenseLevel'), no('"Journeyman" is not one of your licence levels — pick one from the list.', 'licenseLevel'), 'another held is no hold of this');
    assert.deepEqual(refused('MASTER', 'Master', ['Apprentice'], 'licenseLevel'), no('"MASTER" is not one of your licence levels — pick one from the list.', 'licenseLevel'), 'held exactly: the held name in another case is named anew');
    assert.deepEqual(refused('Master ', 'Master', ['Apprentice'], 'licenseLevel'), no('"Master " is not one of your licence levels — pick one from the list.', 'licenseLevel'), 'held exactly: spacing too');
    // The org's own list, an empty one too: no level off it is taken.
    assert.equal(refused('Pro', null, ['Rookie', 'Pro'], 'minLicense'), null);
    assert.deepEqual(refused('Master', null, ['Rookie', 'Pro'], 'minLicense'), no('"Master" is not one of your licence levels — pick one from the list.', 'minLicense'));
    assert.deepEqual(refused('Master', null, [], 'minLicense'), no('"Master" is not one of your licence levels — pick one from the list.', 'minLicense'));
    assert.deepEqual(refused('Master', null, undefined, 'minLicense'), no('"Master" is not one of your licence levels — pick one from the list.', 'minLicense'), 'no list handed in is none');
    // A listed name the columns cannot hold (a list saved before §0.324) is refused in words, never the database's 500.
    const long = 'x'.repeat(51);
    assert.deepEqual(refused(long, null, [long], 'licenseLevel'), no(L.LICENSE_TOO_LONG, 'licenseLevel'));
    assert.equal(refused('x'.repeat(50), null, ['x'.repeat(50)], 'licenseLevel'), null, 'fifty fits');
});

test("LW2 a job template's minimum named anew is one of the levels as the save leaves them; one it holds stands", () => {
    const refused = fn(L, 'src/utils/licenseRank.js', 'templateLevelsRefused');
    const STORED = [{ id: 'tp_old', name: 'Old', minLicense: 'Senior' }, { id: 'tp_fit', name: 'Fit', minLicense: 'Journeyman' }];
    const field = 'dispatchJobTemplates';
    assert.equal(refused(STORED, STORED, LEVELS), null, 'as stored: a held level off the list stands');
    assert.equal(refused([...STORED, { id: 'tp_new', name: 'New', minLicense: '' }, { id: 'tp_n2', name: 'N2' }, { id: 'tp_n3', name: 'N3', minLicense: null }], STORED, LEVELS), null, 'none is a pick');
    assert.equal(refused([{ id: 'tp_fit', name: 'Fit', minLicense: 'Master' }], STORED, LEVELS), null, 'a listed one');
    assert.deepEqual(refused([{ id: 'tp_new', name: 'New', minLicense: 'Senior' }], STORED, LEVELS),
        no('Job template "New": "Senior" is not one of your licence levels — pick one from the list.', field), "another template's held level is no hold of this one");
    assert.deepEqual(refused([{ id: 'tp_fit', name: 'Fit', minLicense: 'Senior' }], STORED, LEVELS),
        no('Job template "Fit": "Senior" is not one of your licence levels — pick one from the list.', field), 'moved onto a level the list lacks');
    assert.deepEqual(refused([...STORED, { id: 'tp_new', name: 'New', minLicense: 'Master' }, { id: 'tp_last', name: 'Last', minLicense: 'Principal' }], STORED, LEVELS),
        no('Job template "Last": "Principal" is not one of your licence levels — pick one from the list.', field), 'every template is asked, the last too');
    assert.deepEqual(refused([{ id: 'tp_x', minLicense: 7 }], STORED, LEVELS), no(`Job template "Untitled template": ${L.LICENSE_PICK}`, field));
    assert.deepEqual(refused([{ name: 'No id', minLicense: 'Senior' }], STORED, LEVELS),
        no('Job template "No id": "Senior" is not one of your licence levels — pick one from the list.', field), 'a template with no id holds nothing');
    // What is no template, or no list, is the shape check's (listShapeRefused), not this.
    assert.equal(refused(['odd', null, 7, [1]], STORED, LEVELS), null);
    assert.equal(refused('not a list', STORED, LEVELS), null);
    assert.equal(refused([{ id: 'tp_new', name: 'New', minLicense: 'Master' }], 'not a list', LEVELS), null, 'stored that is no list holds nothing');
    // The levels as the save leaves them: one it adds is a pick; one it drops is not.
    assert.equal(refused([{ id: 'tp_new', name: 'New', minLicense: 'Principal' }], STORED, [...LEVELS, 'Principal']), null);
    assert.deepEqual(refused([{ id: 'tp_new', name: 'New', minLicense: 'Lead' }], STORED, ['Apprentice']),
        no('Job template "New": "Lead" is not one of your licence levels — pick one from the list.', field));
});

test('LW3 a technician edit sends only what the member changed since the form took the technician', () => {
    const changes = fn(C, 'src/utils/techChanges.js', 'techChanges');
    const OPENED = { id: 'dtech_1', orgId: 'org_x', userId: 'user_clerk_1', memberId: 'usr_1', firstName: 'Bob', lastName: 'Diaz', email: null, phone: '555', employmentType: 'employee',
        status: 'active', homeZip: null, licenseLevel: 'Journeyman', serviceZones: ['N'], skills: ['sk_1'], certifications: [], workingHours: { mon: { start: '08:00', end: '17:00' } },
        laborRate: '45.00', overtimeRate: null, assignedVehicleId: null, notes: null, avatarInitials: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-02T00:00:00.000Z' };
    // The body save() builds from an untouched draft: its overrides (trimmed names, '' as null) are no change.
    const untouched = { ...OPENED, userId: OPENED.userId || null, assignedVehicleId: OPENED.assignedVehicleId || null, laborRate: OPENED.laborRate, overtimeRate: OPENED.overtimeRate };
    assert.deepEqual(changes(untouched, OPENED), { id: 'dtech_1' }, 'nothing changed: the id alone');
    assert.deepEqual(changes({ ...untouched, phone: '556' }, OPENED), { id: 'dtech_1', phone: '556' });
    // The old level a form took before a rename is not sent when the member left it: the rename stands.
    assert.deepEqual(changes({ ...untouched, licenseLevel: 'Journeyman', notes: 'x' }, { ...OPENED }), { id: 'dtech_1', notes: 'x' });
    assert.deepEqual(changes({ ...untouched, licenseLevel: 'Master' }, OPENED), { id: 'dtech_1', licenseLevel: 'Master' }, 'a level picked is sent');
    assert.deepEqual(changes({ ...untouched, licenseLevel: '' }, OPENED), { id: 'dtech_1', licenseLevel: '' }, 'Not set picked is sent');
    // None is one value: '' and null and a key the row lacks.
    assert.deepEqual(changes({ ...untouched, email: '', homeZip: '', notes: '' }, OPENED), { id: 'dtech_1' });
    assert.deepEqual(changes({ ...untouched, licenseLevel: '' }, { ...OPENED, licenseLevel: null }), { id: 'dtech_1' });
    // A rate by its number: '45' and '45.00' are one.
    assert.deepEqual(changes({ ...untouched, laborRate: '45' }, OPENED), { id: 'dtech_1' });
    assert.deepEqual(changes({ ...untouched, laborRate: '46.5' }, OPENED), { id: 'dtech_1', laborRate: '46.5' });
    assert.deepEqual(changes({ ...untouched, laborRate: null }, OPENED), { id: 'dtech_1', laborRate: null }, 'a rate cleared');
    assert.deepEqual(changes({ ...untouched, overtimeRate: '60' }, OPENED), { id: 'dtech_1', overtimeRate: '60' }, 'a rate set');
    // A rate of 0 is a rate: cleared, or set from none, it is sent (none is not 0).
    assert.deepEqual(changes({ ...untouched, laborRate: null }, { ...OPENED, laborRate: '0.00' }), { id: 'dtech_1', laborRate: null }, 'a rate of 0 cleared');
    assert.deepEqual(changes({ ...untouched, overtimeRate: '0' }, OPENED), { id: 'dtech_1', overtimeRate: '0' }, 'a rate of 0 set from none');
    assert.deepEqual(changes({ ...untouched, laborRate: '0' }, { ...OPENED, laborRate: '0.00' }), { id: 'dtech_1' });
    // A list or a week by its content.
    assert.deepEqual(changes({ ...untouched, skills: ['sk_1'], workingHours: { mon: { start: '08:00', end: '17:00' } } }, OPENED), { id: 'dtech_1' });
    assert.deepEqual(changes({ ...untouched, skills: ['sk_1', 'sk_2'] }, OPENED), { id: 'dtech_1', skills: ['sk_1', 'sk_2'] });
    const week = { mon: { start: '07:00', end: '17:00' } };
    assert.deepEqual(changes({ ...untouched, workingHours: week }, OPENED), { id: 'dtech_1', workingHours: week });
    // A login picked by the member's app id is sent; the one held, as stored, is not.
    assert.deepEqual(changes({ ...untouched, userId: 'usr_2' }, OPENED), { id: 'dtech_1', userId: 'usr_2' });
    assert.deepEqual(changes({ ...untouched, userId: null }, OPENED), { id: 'dtech_1', userId: null }, 'unlinked');
    // The server's own fields are never sent as a change.
    assert.deepEqual(changes({ ...untouched, orgId: 'org_y', memberId: 'usr_9', createdAt: 'x', updatedAt: 'y' }, OPENED), { id: 'dtech_1' });
    // An earlier edit's fields whose answer proved nothing are sent again, as the body holds them, changed or not.
    assert.deepEqual(changes(untouched, OPENED, ['licenseLevel', 'phone']), { id: 'dtech_1', licenseLevel: 'Journeyman', phone: '555' });
    assert.deepEqual(changes({ ...untouched, notes: 'x' }, OPENED, ['licenseLevel']), { id: 'dtech_1', licenseLevel: 'Journeyman', notes: 'x' });
    assert.deepEqual(changes(untouched, OPENED, ['orgId', 'id']), { id: 'dtech_1' }, 'never the server\'s own');
    assert.deepEqual(changes(untouched, OPENED, undefined), { id: 'dtech_1' });
    assert.deepEqual(changes(untouched, OPENED, 'licenseLevel'), { id: 'dtech_1' }, 'no list is none');
    // No row taken (a create): the body whole.
    assert.deepEqual(changes(untouched, null), untouched);
});

test("LW4 the writes: a level named anew asked before any link or write, from the gate's own read of the org's list", () => {
    const REFUSE = 'if (badLevel) return { statusCode: badLevel.status, headers, body: JSON.stringify({ error: badLevel.error, field: badLevel.field }) };';
    const t = code('netlify/functions/dispatch-technicians.mjs');
    assert.equal(count(t, "import { licenseLevelsOf, levelRefused } from '../../src/utils/licenseRank.js';"), 1);
    const tPost = t.slice(t.indexOf("if (event.httpMethod === 'POST')"), t.indexOf("if (event.httpMethod === 'PUT')"));
    const tPut = t.slice(t.indexOf("if (event.httpMethod === 'PUT')"), t.indexOf("if (event.httpMethod === 'DELETE')"));
    const tCreate = "const badLevel = levelRefused(data.licenseLevel, null, licenseLevelsOf(gate.extra), 'licenseLevel');";
    const tEdit = "const badLevel = levelRefused(data.licenseLevel, current.licenseLevel, licenseLevelsOf(gate.extra), 'licenseLevel');";
    for (const [s, ask, after, first] of [[tPost, tCreate, 'if (landed) return landed;', 'const linked = await checkLinks(TECH_LINKS, data, null, orgId);'],
                                          [tPut, tEdit, "if (!current) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };", 'const linked = await checkLinks(TECH_LINKS, data, current, orgId);']]) {
        assert.equal(count(s, ask), 1, ask);
        assert.equal(count(s, REFUSE), 1, 'its refusal');
        before(s, after, ask, 'a create\'s held look first; an edit\'s row read in the org first');
        before(s, ask, REFUSE);
        before(s, REFUSE, first, 'before any link is asked');
    }
    assert.equal(count(tPut, 'const [current] = await db.select({ id: dispatchTechnicians.id, userId: dispatchTechnicians.userId, assignedVehicleId: dispatchTechnicians.assignedVehicleId, licenseLevel: dispatchTechnicians.licenseLevel,\n                skills: dispatchTechnicians.skills, certifications: dispatchTechnicians.certifications })'), 1, 'the edit reads the level it holds');

    const j = code('netlify/functions/dispatch-jobs.mjs');
    assert.equal(count(j, "import { licenseLevelsOf, levelRefused } from '../../src/utils/licenseRank.js';"), 1);
    const jPost = j.slice(j.indexOf("if (event.httpMethod === 'POST')"), j.indexOf("if (event.httpMethod === 'PUT')"));
    const jPut = j.slice(j.indexOf("if (event.httpMethod === 'PUT')"));
    const jCreate = "const badLevel = levelRefused(data.minLicense, null, licenseLevelsOf(gate.extra), 'minLicense');";
    const jEdit = "const badLevel = levelRefused(data.minLicense, current.minLicense, licenseLevelsOf(gate.extra), 'minLicense');";
    assert.equal(count(jPost, jCreate), 1, jCreate);
    before(jPost, 'if (landed) return landed;', jCreate);
    before(jPost, jCreate, REFUSE);
    before(jPost, REFUSE, 'const linked = await checkLinks(JOB_LINKS, data, null, orgId);');
    assert.equal(count(jPut, jEdit), 1, jEdit);
    // The office's write alone: a technician's own update names no minimum (TECH_WRITABLE) and is answered before it.
    before(jPut, 'if (tech) {', jEdit);
    before(jPut, "if ('status' in data && !JOB_STATUSES.includes(data.status)) {", jEdit);
    before(jPut, jEdit, REFUSE);
    before(jPut, REFUSE, 'const linked = await checkLinks(JOB_LINKS, data, current, orgId);');
    assert.equal(count(j, REFUSE), 2, 'one each');
    assert.ok(!/TECH_WRITABLE = \[[^\]]*minLicense/.test(j), "a technician's update names no minimum");

    // A job template's minimum, judged by the levels as the save leaves them, before any read.
    const s = code('netlify/functions/settings.mjs');
    const tpl = "const badTemplateLevel = 'dispatchJobTemplates' in data ? templateLevelsRefused(data.dispatchJobTemplates, existingExtra.dispatchJobTemplates, heldLicenses ? data.dispatchLicenses : licenseLevelsOf(existingExtra)) : null;";
    const tplRefuse = 'if (badTemplateLevel) return { statusCode: badTemplateLevel.status, headers, body: JSON.stringify({ error: badTemplateLevel.error, field: badTemplateLevel.field }) };';
    for (const x of [tpl, tplRefuse]) assert.equal(count(s, x), 1, x);
    before(s, 'if (heldLicenses) data.dispatchLicenses = licensesToStore(data.dispatchLicenses, heldLicenses);', tpl, 'the list as stored first');
    before(s, tpl, tplRefuse);
    before(s, tplRefuse, 'if (goneLicenses.length) {', 'before the holders are read');
    before(s, tplRefuse, 'const linked = await checkSettingsLinks(data, existingExtra, orgId);');
    // The keys those checks read without writing are compared in the write (the review): a templates save holds the list it
    // judged by, a drop the templates whose holders it counted — a save of either since is met there and tried again fresh.
    // Moved in §0.327: a job type's category judged by the stored categories is read too (written-selects.test.mjs WS4).
    const readAlso = "const readAlso = [...('dispatchJobTemplates' in data && !heldLicenses ? ['dispatchLicenses'] : []), ...(goneLicenses.length && !('dispatchJobTemplates' in data) ? ['dispatchJobTemplates'] : []),\n";
    const compared = 'const compared = [...new Set([...Object.keys(newRevs), ...sentKeys, ...readAlso])];';
    for (const x of [readAlso, compared]) assert.equal(count(s, x), 1, x);
    before(s, readAlso, compared);
    before(s, compared, 'setWhere: and(eq(settings.orgId, orgId), ...compared.map((k) => revUnchanged(k, readRevs[k] ?? null))),');
    assert.ok(/import \{[^}]*\btemplateLevelsRefused\b[^}]*\} from '\.\.\/\.\.\/src\/utils\/licenseRank\.js';/.test(s), 'settings.mjs imports templateLevelsRefused');
});

test('LW5 the screens: the technician form sends its changes; the three licence selects draw a held level greyed; a template may need none', () => {
    const d = code('src/Tabs/DispatchTab.jsx');
    const view = d.slice(d.indexOf('const TechniciansView = ('), d.indexOf('const InvoiceStatusPill = ('));
    assert.ok(d.includes('const TechniciansView = (') && d.indexOf('const TechniciansView = (') < d.indexOf('const InvoiceStatusPill = ('), 'the view, whole');
    assert.ok(/import \{ techChanges \} from '\.\.\/utils\/techChanges\.js';/.test(d), 'DispatchTab imports techChanges');
    const lines = [
        '    const opened = useRef(null);',
        '        setDraft(selected ? { ...selected } : null);',
        '        opened.current = selected;',
        // A form that takes the technician again forgets the unsure fields: it no longer holds what was sent (the second review).
        '        if (selected) delete unsure.current[selected.id];',
        '            delete body._isNew;',
        '            const sent = draft._isNew ? body : techChanges(body, opened.current, unsure.current[draft.id]);',
        '            if (!draft._isNew) sentEdit = sent;',
        '                body: JSON.stringify(sent),',
        '                opened.current = held;',
        '                setDraft(shown.draft); setSelectedId(held.id);',
        '            if (saved) opened.current = saved;',
        '            if (saved) delete unsure.current[saved.id];',
        '            if (saved) { onSaved(saved); setDraft({ ...saved }); setSelectedId(saved.id); }',
    ];
    for (const x of lines) assert.equal(count(view, x), 1, x);
    for (let i = 1; i < lines.length; i++) before(view, lines[i - 1], lines[i]);
    assert.equal(count(view, 'opened.current ='), 3, 'the row the form takes: picked, held by an earlier create, saved');
    assert.equal(count(view, 'JSON.stringify(body)'), 0, 'the edit never sends the whole draft');
    // An edit whose answer proved nothing: its fields kept as unsure — by the landed-unread and the thrown paths — and sent again.
    const unsureLines = ['    const unsure = useRef({});', '        let sentNew = null, sentEdit = null;',
        "        const keepUnsure = () => { if (sentEdit) unsure.current[sentEdit.id] = [...new Set([...(unsure.current[sentEdit.id] || []), ...Object.keys(sentEdit).filter((k) => k !== 'id')])]; };",
        '        const keepSentNew = () => { if (sentNew) (unproven.current[sentNew.id] = unproven.current[sentNew.id] || []).push(sentNew); keepUnsure(); };',
        '            if (!saved) keepSentNew();', '            if (unknownOf(e)) keepSentNew();'];
    for (const x of unsureLines) assert.equal(count(view, x), 1, x);
    for (let i = 1; i < unsureLines.length; i++) before(view, unsureLines[i - 1], unsureLines[i]);

    const HELD_TECH = '{draft.licenseLevel && !(licenseLevels || []).includes(draft.licenseLevel) && (';
    const HELD_JOB = '{draft.minLicense && !(licenseLevels || []).includes(draft.minLicense) && (';
    assert.equal(count(view, HELD_TECH), 1, "the technician's select");
    assert.equal(count(view, '<option value={draft.licenseLevel} disabled>{draft.licenseLevel} (not in your licence list)</option>'), 1);
    before(view, '<option value="">— Not set —</option>', HELD_TECH);
    assert.equal(count(d, HELD_JOB), 1, "the Jobs editor's select");
    assert.equal(count(d, '<option value={draft.minLicense} disabled>{draft.minLicense} (not in your licence list)</option>'), 1);
    before(d, "<select value={draft.minLicense || ''} onChange={e => set('minLicense', e.target.value)} style={custInput}>", HELD_JOB);

    const p = code('src/Tabs/settings/dispatch/DispatchJobTemplatesDetail.jsx');
    assert.equal(count(p, "<select value={selected.minLicense||''} onChange={e=>updateTemplate('minLicense',e.target.value)}"), 1, 'none is a value of its own');
    const opts = ['<option value="">— None —</option>', '{selected.minLicense && !licenses.includes(selected.minLicense) && (',
        '<option value={selected.minLicense} disabled>{selected.minLicense} (not in your licence list)</option>', '{licenses.map(l=><option key={l}>{l}</option>)}'];
    for (let i = 0; i < opts.length; i++) { assert.equal(count(p, opts[i]), 1, opts[i]); if (i) before(p, opts[i - 1], opts[i]); }
    assert.equal(count(p, 'licenses[0]'), 0, 'a new template, and the select, start on none — never the first level (Left by §0.323 (b))');
    assert.equal(count(p, "minLicense:'',vehicleType:''"), 1, 'a new template needs no level');
    assert.equal(count(p, 'ok: !selected.minLicense || licenses.includes(selected.minLicense),'), 1, 'the readiness row: none is ready');
    assert.equal(count(p, "' (copy)',minLicense:licenses.includes(t.minLicense)?t.minLicense:''};"), 1, 'a copy leaves off a level the list lacks (the review)');
});
