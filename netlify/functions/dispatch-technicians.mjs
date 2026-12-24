import { db } from '../../db/index.js';
import { dispatchTechnicians, dispatchVehicles, dispatchCustomers, dispatchEquipment, dispatchJobs, dispatchScheduleBlocks, users } from '../../db/schema.js';
import { eq, and, or, ne, inArray, isNull, exists, notExists, sql } from 'drizzle-orm';
import { verifyAuth, isTechnician } from './auth.mjs';
import { isRecordId, fitRefusal, shapeRefusal, blankRefusal } from './_inputs.mjs';   // an id that is an id, values their columns hold (state §0.419), lists that are lists (§0.439)
import { techSelf } from './_techView.mjs';   // what a Technician is told of their own row (state §0.439)
import { updateAudit } from './_audit.mjs';
import { dispatchGate } from './_dispatchGate.mjs';
import { serverErrorBody, auditAs, rowLock } from './_lib.mjs';
import { checkLinks, levelStill, namedAnew } from './_links.mjs';
import { stillThere } from './_jobDeal.mjs';
import { naming, keptReply, notDeleted, listed as listedIn, heldWrite, judgedAgain, pairsSettled, DELETE_LOST } from './_dispatchHolds.mjs';   // what a write stands on, what keeps a record (state §0.446)
import { licenseLevelsOf, levelRefused } from '../../src/utils/licenseRank.js';   // a level named anew is one of the org's (state §0.325)
import { listLinksDecided } from '../../src/utils/listLinks.js';   // a skill or certification named anew is one of the org's (state §0.410)
import { wordsRefused, TECH_WORDS } from '../../src/utils/dispatchWords.js';   // a fixed word named anew is one of its list (state §0.443)
import { loginAsked, loginDecided } from '../../src/utils/techLogin.js';

const techName = (t) => [t?.firstName, t?.lastName].filter(Boolean).join(' ') || t?.email || 'Technician';
import { defaultWorkWeek } from '../../src/utils/workWeek.js';
import { weekRefusal } from '../../src/utils/dayHours.js';

// A technician's vehicle: a live vehicle of this org when a write names it anew (state §0.201).
const TECH_LINKS = [{ key: 'assignedVehicleId', kind: 'vehicle' }];
const oneTech = (orgId, id, ...more) => db.select({ id: dispatchTechnicians.id }).from(dispatchTechnicians).where(and(eq(dispatchTechnicians.id, id), eq(dispatchTechnicians.orgId, orgId), ...more));
// What a save of a technician stands on, held to the end of its batch (state §0.446): the licence levels as the gate read them, where
// it names one anew, and the vehicle it names anew, still there; then, where it names a vehicle or none, the older pairs settled.
const standsOn = (orgId, extra, data, stored) => [
    ...levelStill(orgId, extra, data.licenseLevel, stored?.licenseLevel),
    ...namedAnew(TECH_LINKS, data, stored, 'vehicle').flatMap((id) => stillThere(dispatchVehicles, id, orgId)),
    ...('assignedVehicleId' in data ? [pairsSettled(orgId)] : []),
];
// A technician's vehicle is kept on both rows (state §0.446): Settings wrote the vehicle's alone and Dispatch the technician's, and
// the crew builder read the second. A save that names the vehicle names the technician on it, and on no other — only while their row
// holds what the save named, so a create that wrote nothing moves no vehicle. Another technician who has it keeps it on their own row.
const vehiclesFollow = (orgId, techId, data) => {
    if (!('assignedVehicleId' in data)) return [];
    const to = data.assignedVehicleId, theirs = eq(dispatchVehicles.assignedTechId, techId);
    return [db.update(dispatchVehicles).set({ assignedTechId: to ? sql`case when ${dispatchVehicles.id} = ${to} then ${techId}::text end` : null })
        .where(and(eq(dispatchVehicles.orgId, orgId), to ? or(theirs, eq(dispatchVehicles.id, to)) : theirs,
            exists(oneTech(orgId, techId, to ? eq(dispatchTechnicians.assignedVehicleId, to) : isNull(dispatchTechnicians.assignedVehicleId)))))
        .returning({ id: dispatchVehicles.id })];
};
// What keeps a technician (state §0.446; Jeff, Q99 A): every job they lead or are on, their time off, a unit checked out to them.
const heldBy = (id) => [
    { table: dispatchJobs, where: or(eq(dispatchJobs.assignedTechId, id), listedIn(dispatchJobs.coTechIds, id)), words: ['job', 'jobs'] },
    { table: dispatchScheduleBlocks, where: eq(dispatchScheduleBlocks.techId, id), words: ['time-off entry', 'time-off entries'] },
    { table: dispatchEquipment, where: and(eq(dispatchEquipment.status, 'checked_out'), eq(dispatchEquipment.checkedOutToId, id)), words: ['checked-out unit', 'checked-out units'] },
];
// Its skills and certifications: entries of the org's lists when a write names them anew (state §0.410). A certification may
// be an object, one from before the list with no id: it names none.
const TECH_LISTS = [{ key: 'skills', kind: 'skill', shape: 'many' }, { key: 'certifications', kind: 'certification', shape: 'chips' }];

// The shape of its lists: none of these columns refuses another (state §0.439).
const TECH_SHAPES = { serviceZones: 'words', skills: 'words', certifications: 'list', workingHours: 'records' };

const JSON_FIELDS = ['serviceZones', 'skills', 'certifications', 'workingHours'];
// A row with those columns as the values they are: rows from before §0.445 hold JSON text, and a list saved over its own text
// was audited as changed.
const asValues = (row) => ({ ...row, ...Object.fromEntries(JSON_FIELDS.filter((k) => typeof row[k] === 'string').map((k) => { try { return [k, JSON.parse(row[k])]; } catch { return [k, row[k]]; } })) });
// The 400 for a shift that ends before it starts, on a day named anew (state §0.445), or null.
const weekWrong = (data, stored) => {
    const words = 'workingHours' in data ? weekRefusal(data.workingHours, stored) : null;
    return words ? { statusCode: 400, headers, body: JSON.stringify({ error: words, field: 'workingHours' }) } : null;
};

// The login a write names (state §0.201): { keep } — the row keeps the one it holds — { userId } to store, or
// a refusal. A member of THIS org, by their app id (the screen's pick) or their Clerk identity; stored as the
// Clerk identity a Technician's sign-in is matched against; never one another technician of the org holds.
async function loginOf(orgId, techId, data, stored) {
    const asked = loginAsked(data, stored);
    if (asked.status || asked.keep) return asked;
    if (asked.clear) return { userId: null };
    const by = asked.member.by === 'id' ? users.id : users.clerkUserId;
    const [member] = await db.select({ id: users.id, name: users.name, clerkUserId: users.clerkUserId }).from(users)
        .where(and(eq(users.orgId, orgId), eq(by, asked.member.value)));
    const [taken] = member && member.clerkUserId
        ? await db.select({ firstName: dispatchTechnicians.firstName, lastName: dispatchTechnicians.lastName, email: dispatchTechnicians.email })
            .from(dispatchTechnicians)
            .where(and(eq(dispatchTechnicians.orgId, orgId), eq(dispatchTechnicians.userId, member.clerkUserId), ne(dispatchTechnicians.id, techId)))
        : [];
    return loginDecided(member || null, taken ? techName(taken) : null);
}

// The member a login names, by their app id, read in this org — what the screen's picker holds; a create's
// and an update's answer carry it as the list does (state §0.201).
async function memberIdOf(orgId, login) {
    if (!login) return null;
    const [member] = await db.select({ id: users.id }).from(users).where(and(eq(users.orgId, orgId), eq(users.clerkUserId, login)));
    return member ? member.id : null;
}

const headers = {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
};

function normalise(row) {
    return {
        id:               row.id,
        orgId:            row.orgId            ?? row.org_id,
        userId:           row.userId           ?? row.user_id           ?? null,
        // The member the login names, by their app id — what the screen's picker holds (state §0.201).
        memberId:         row.memberId         ?? null,
        firstName:        row.firstName        ?? row.first_name        ?? '',
        lastName:         row.lastName         ?? row.last_name         ?? '',
        email:            row.email            ?? null,
        phone:            row.phone            ?? null,
        employmentType:   row.employmentType   ?? row.employment_type   ?? 'employee',
        status:           row.status           ?? 'active',
        homeZip:          row.homeZip          ?? row.home_zip          ?? null,
        licenseLevel:     row.licenseLevel     ?? row.license_level     ?? null,
        serviceZones:     row.serviceZones     ?? row.service_zones     ?? [],
        skills:           row.skills           ?? [],
        certifications:   row.certifications   ?? [],
        workingHours:     row.workingHours     ?? row.working_hours     ?? {},
        laborRate:        row.laborRate        ?? row.labor_rate        ?? null,
        overtimeRate:     row.overtimeRate     ?? row.overtime_rate     ?? null,
        assignedVehicleId: row.assignedVehicleId ?? row.assigned_vehicle_id ?? null,
        notes:            row.notes            ?? null,
        avatarInitials:   row.avatarInitials   ?? row.avatar_initials   ?? null,
        createdAt:        row.createdAt        ?? row.created_at,
        updatedAt:        row.updatedAt        ?? row.updated_at,
    };
}

// A create's id this org holds already (state §0.291): an earlier press of the same create landed (its form keeps the id after
// an answer that proved nothing, §0.263), or two pressed at once — 409 code 'idInUse' with the technician as stored, for the
// screen to take; nothing written. It was an upsert of the whole row: a login linked, a leave, a licence
// set in between by another member was written over. null when this org holds none — another org's id is the words alone.
// Its callers await it: a failed read is the handler's 500, never an answer with no row.
async function heldTechnician(orgId, id) {
    const [held] = await db.select().from(dispatchTechnicians).where(and(eq(dispatchTechnicians.id, id), eq(dispatchTechnicians.orgId, orgId)));
    const memberId = held ? await memberIdOf(orgId, held.userId) : null;
    return held ? { statusCode: 409, headers, body: JSON.stringify({ error: 'That technician id is already in use.', code: 'idInUse', technician: normalise({ ...held, memberId }) }) } : null;
}

export const handler = async (event) => {
    if (event.httpMethod === 'OPTIONS') return { statusCode: 204, headers, body: '' };

    const auth = await verifyAuth(event);
    if (auth.error) return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    const { orgId, userId } = auth;

    // The one Dispatch gate (§0.152, guide §18b46): the module switch, then the
    // role — a sales rep only where the org lets reps use Dispatch; ReadOnly and a
    // Technician read. It replaces the write-only role gate (which let any rep write).
    const gate = await dispatchGate(auth, event, headers);
    if (gate.response) return gate.response;

    try {
        // ── GET: list all technicians for org ─────────────────────────────────
        if (event.httpMethod === 'GET') {
            const rows = await db.select().from(dispatchTechnicians)
                .where(isTechnician(auth.userRole)
                    // A technician sees only their own record — the roster carries
                    // colleagues' phone numbers, pay rates and home locations.
                    ? and(eq(dispatchTechnicians.orgId, orgId), eq(dispatchTechnicians.userId, userId))
                    : eq(dispatchTechnicians.orgId, orgId));
            // Each login's member, by their app id, read in this org (state §0.201).
            const logins = [...new Set(rows.map((r) => r.userId).filter(Boolean))];
            const members = logins.length
                ? await db.select({ id: users.id, clerkUserId: users.clerkUserId }).from(users)
                    .where(and(eq(users.orgId, orgId), inArray(users.clerkUserId, logins)))
                : [];
            const memberOf = new Map(members.map((m) => [m.clerkUserId, m.id]));
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({ technicians: rows.map((r) => normalise({ ...r, memberId: memberOf.get(r.userId) || null })).map((t) => (isTechnician(auth.userRole) ? techSelf(t) : t)) }),
            };
        }

        // ── POST: create technician ───────────────────────────────────────────
        if (event.httpMethod === 'POST') {
            const data = JSON.parse(event.body || '{}');
            if (!isRecordId(data?.id))        return { statusCode: 400, headers, body: JSON.stringify({ error: 'id required' }) };
            if (!data.firstName) return { statusCode: 400, headers, body: JSON.stringify({ error: 'firstName required' }) };
            if (!data.lastName)  return { statusCode: 400, headers, body: JSON.stringify({ error: 'lastName required' }) };

            // A create only (state §0.291): an id this org holds is answered with its row before any link is asked.
            const landed = await heldTechnician(orgId, data.id);
            if (landed) return landed;
            const shaped = shapeRefusal(TECH_SHAPES, data, headers) || weekWrong(data, null);
            if (shaped) return shaped;
            if (data.assignedVehicleId === '') data.assignedVehicleId = null;   // none, as it is stored
            const word = wordsRefused(TECH_WORDS, data, null);
            if (word) return { statusCode: 400, headers, body: JSON.stringify(word) };
            // A licence level it names is one of the org's, exactly as crew scoring ranks it (state §0.325): none is a pick; the
            // levels are the ones the gate read with the org's settings.
            const badLevel = levelRefused(data.licenseLevel, null, licenseLevelsOf(gate.extra), 'licenseLevel');
            if (badLevel) return { statusCode: badLevel.status, headers, body: JSON.stringify({ error: badLevel.error, field: badLevel.field }) };
            const listed = listLinksDecided(TECH_LISTS, data, null, gate.extra);
            if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
            const linked = await checkLinks(TECH_LINKS, data, null, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            const login = await loginOf(orgId, data.id, data, null);
            if (login.status) return { statusCode: login.status, headers, body: JSON.stringify({ error: login.error, field: login.field }) };

            const row = {
                id:               data.id,
                orgId,
                userId:           login.keep ? null : login.userId,
                firstName:        data.firstName,
                lastName:         data.lastName,
                email:            data.email            ?? null,
                phone:            data.phone            ?? null,
                employmentType:   data.employmentType   ?? 'employee',
                status:           data.status           ?? 'active',
                homeZip:          data.homeZip          ?? null,
                licenseLevel:     data.licenseLevel     ?? null,
                serviceZones:     data.serviceZones     ?? [],
                skills:           data.skills           ?? [],
                certifications:   data.certifications   ?? [],
                // A new technician starts rostered Mon–Fri 08:00–17:00 unless the
                // create carries a pattern; an explicit {} is "no working days" (§0.113).
                workingHours:     data.workingHours     ?? defaultWorkWeek(),
                laborRate:        data.laborRate        ?? null,
                overtimeRate:     data.overtimeRate     ?? null,
                assignedVehicleId: data.assignedVehicleId ?? null,
                notes:            data.notes            ?? null,
                avatarInitials:   data.avatarInitials   ?? null,
                createdAt:        new Date(),
                updatedAt:        new Date(),
            };
            const misfit = fitRefusal(dispatchTechnicians, row, headers);
            if (misfit) return misfit;
            // The member its login names, read before the write (state §0.268): nothing read after it.
            const memberId = await memberIdOf(orgId, row.userId);

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            let inserted;
            try {
                [inserted] = await heldWrite(standsOn(orgId, gate.extra, data, null),
                    db.insert(dispatchTechnicians).values(row).onConflictDoNothing({ target: dispatchTechnicians.id }).returning(), vehiclesFollow(orgId, row.id, data));
            } catch (lost) { return await judgedAgain(lost, event, handler, headers); }
            // Nothing written: the same create landed beside this one, or another org holds the id — the words alone (state §0.166).
            if (!inserted) {
                const beside = await heldTechnician(orgId, data.id);
                if (beside) return beside;
            }
            if (!inserted) return { statusCode: 409, headers, body: JSON.stringify({ error: 'That technician id is already in use.' }) };

            await auditAs(orgId, userId, { action: 'dispatch_technician.created', entityType: 'dispatch_technician', entityId: inserted.id, entityName: techName(inserted), detail: `${inserted.employmentType || 'employee'} · ${inserted.status || 'active'}${inserted.userId ? ' · sign-in linked' : ''}` });
            return { statusCode: 201, headers, body: JSON.stringify({ technician: normalise({ ...inserted, memberId }) }) };
        }

        // ── PUT: update technician ────────────────────────────────────────────
        if (event.httpMethod === 'PUT') {
            const params = event.queryStringParameters || {};
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id query param required' }) };

            const data = JSON.parse(event.body || '{}');
            const unfit = blankRefusal(data, ['firstName', 'lastName'], headers) || shapeRefusal(TECH_SHAPES, data, headers);
            if (unfit) return unfit;
            const updates = { updatedAt: new Date() };

            // Its vehicle and its login, named anew, are this org's; what it holds is held (state §0.201).
            const [current] = await db.select()
                .from(dispatchTechnicians).where(and(eq(dispatchTechnicians.id, id), eq(dispatchTechnicians.orgId, orgId)));
            if (!current) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            const badWeek = weekWrong(data, current.workingHours);
            if (badWeek) return badWeek;
            if (data.assignedVehicleId === '') data.assignedVehicleId = null;
            const word = wordsRefused(TECH_WORDS, data, current);
            if (word) return { statusCode: 400, headers, body: JSON.stringify(word) };
            // A licence level named anew is one of the org's; the one the technician holds is never asked again — a form opened
            // before a rename and sent whole names the old name anew, and is refused (state §0.325).
            const badLevel = levelRefused(data.licenseLevel, current.licenseLevel, licenseLevelsOf(gate.extra), 'licenseLevel');
            if (badLevel) return { statusCode: badLevel.status, headers, body: JSON.stringify({ error: badLevel.error, field: badLevel.field }) };
            const listed = listLinksDecided(TECH_LISTS, data, current, gate.extra);
            if (listed.error) return { statusCode: listed.status, headers, body: JSON.stringify({ error: listed.error, field: listed.field }) };
            const linked = await checkLinks(TECH_LINKS, data, current, orgId);
            if (linked.error) return { statusCode: linked.status, headers, body: JSON.stringify({ error: linked.error, field: linked.field }) };
            const login = await loginOf(orgId, id, data, current);
            if (login.status) return { statusCode: login.status, headers, body: JSON.stringify({ error: login.error, field: login.field }) };
            if (!login.keep) updates.userId = login.userId;

            const fields = [
                'firstName','lastName','email','phone','employmentType',
                'status','homeZip','licenseLevel','laborRate','overtimeRate','assignedVehicleId',
                'notes','avatarInitials',
            ];
            fields.forEach(f => { if (f in data) updates[f] = data[f]; });

            JSON_FIELDS.forEach(f => { if (f in data) updates[f] = data[f] ?? (f === 'workingHours' ? {} : []); });
            const misfit = fitRefusal(dispatchTechnicians, updates, headers);
            if (misfit) return misfit;
            // The member its login names, read before the write (state §0.268): nothing read after it.
            const memberId = await memberIdOf(orgId, 'userId' in updates ? updates.userId : current.userId);

            // Answered from its own write (state §0.268): a read after it could fail with the write landed, a 500 over a save that
            // took (census-D §2C).
            let updated;
            try {
                [updated] = await heldWrite(standsOn(orgId, gate.extra, data, current), db.update(dispatchTechnicians)
                    .set(updates)
                    .where(and(eq(dispatchTechnicians.id, id), eq(dispatchTechnicians.orgId, orgId))).returning(), vehiclesFollow(orgId, id, data));
            } catch (lost) { return await judgedAgain(lost, event, handler, headers); }

            if (!updated) return { statusCode: 404, headers, body: JSON.stringify({ error: 'Not found' }) };
            // What the save changed, by name (state §0.439): it read "employee · active" whatever moved. The sign-in in words of its
            // own — it is whose jobs, customers and addresses a member reads.
            const login0 = current.userId || null, login1 = updated.userId || null;
            // Only what this save wrote: another member's, landed between the read and the write, is on their own row.
            const said = updateAudit('dispatch_technician', asValues(current), asValues(updated), { keys: Object.keys(updates).filter((k) => k !== 'userId'), role: auth.userRole,
                more: [!('userId' in updates) || login0 === login1 ? null : !login0 ? 'sign-in linked' : !login1 ? 'sign-in unlinked' : 'sign-in moved to another member'] });
            if (said) await auditAs(orgId, userId, { ...said, action: 'dispatch_technician.updated' });
            // A login the save kept, moved by another save between this one's read and its write (§0.268 review): the member
            // read before is the old login's — read the one the row holds, an unread member answered as none (never a 500
            // over a save that landed).
            const memberNow = updated.userId === ('userId' in updates ? updates.userId : current.userId) ? memberId
                : await memberIdOf(orgId, updated.userId).catch(() => null);
            return { statusCode: 200, headers, body: JSON.stringify({ technician: normalise({ ...updated, memberId: memberNow }) }) };
        }

        // ── DELETE: remove technician ─────────────────────────────────────────
        if (event.httpMethod === 'DELETE') {
            const params = event.queryStringParameters || {};
            const id = params.id;
            if (!id) return { statusCode: 400, headers, body: JSON.stringify({ error: 'id query param required' }) };

            // Locked first, deleted while nothing names them (state §0.446), then what was only a link to them goes, only once they are
            // gone: a vehicle's technician, a unit no longer out, a customer's preferred technician.
            const holders = heldBy(id), techGone = notExists(oneTech(orgId, id));
            const cleared = (table, key) => db.update(table).set({ [key]: null }).where(and(eq(table.orgId, orgId), eq(table[key], id), techGone));
            let gone;
            try {
                [,, [gone]] = await db.batch([
                    rowLock(dispatchTechnicians, id, orgId),
                    pairsSettled(orgId),   // their own vehicle is no one's after, never one's an older row names
                    db.delete(dispatchTechnicians)
                        .where(and(eq(dispatchTechnicians.id, id), eq(dispatchTechnicians.orgId, orgId), ...holders.map((h) => notExists(naming(orgId, h)))))
                        .returning({ id: dispatchTechnicians.id, firstName: dispatchTechnicians.firstName, lastName: dispatchTechnicians.lastName, email: dispatchTechnicians.email, userId: dispatchTechnicians.userId }),
                    cleared(dispatchVehicles, 'assignedTechId'),
                    cleared(dispatchEquipment, 'checkedOutToId'),
                    cleared(dispatchCustomers, 'preferredTechId'),
                ]);
            } catch (lost) { return await judgedAgain(lost, event, handler, headers, DELETE_LOST); }
            const kept = gone ? null : await notDeleted(event, handler, headers, orgId, dispatchTechnicians, id, await keptReply(headers, 'technician', orgId, holders, 'they stay on record. Set their status to Inactive instead.'));
            if (kept) return kept;
            if (gone) await auditAs(orgId, userId, { action: 'dispatch_technician.deleted', entityType: 'dispatch_technician', entityId: gone.id, entityName: techName(gone), detail: gone.userId ? 'A sign-in was linked to it' : null });

            return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
        }

        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };

    } catch (err) {
        console.error('dispatch-technicians error:', err.message);
        return { statusCode: 500, headers, body: serverErrorBody(err, 'dispatch-technicians') };
    }
};
