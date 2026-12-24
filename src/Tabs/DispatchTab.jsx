import React, { useState, useMemo, useRef, useEffect, useLayoutEffect, useCallback } from 'react';
import { useApp } from '../AppContext';
import { useLocalLayer } from '../hooks/useLocalLayer';
// The leave guard (guide §18b225): what a view holds typed, told once a view; its form held while its save is out.
import { useRecordGuard } from './settings/shared/useRecordGuard.js';
import { useTyped } from './settings/shared/useTyped.js';
import { Held } from './settings/shared/Held.jsx';
import { leavesWork, stillSending, stillUnproven, LEAVE_SAVING, LEAVE_UNKNOWN } from './settings/shared/leaveGuard.js';
import AnchoredMenu from '../components/ui/AnchoredMenu.jsx';
import { useListKeys } from '../hooks/useListKeys';
import { DISCARD_LABELS } from '../utils/tabLayers';
import { calendarDays, todayLocal } from '../utils/dateLocal';
import { saveDroppingRefused } from '../utils/linkIds.js';
import { dbFetch, dbWrite, waitForToken, requestOrg, stillOrg } from '../utils/storage';
// A refusal in the server's words, a failure in plain words (guide §18b125 rule 5); time off's jobs not freed (§0.246).
import { readRefusal, failureWords, refusalWords, heardRefusal, maybeSaid, writeRefusalOf, refusalError, unknownOf, saidError, thrownSaid, landedBefore, alreadySaid } from '../utils/refusalWords.js';
// A create sent again with its id, answered with the row an earlier press made (state §0.290).
import { heldCreate, overStored, keptSaid } from '../utils/createResend.js';
import { notFreedWords, maybeFreedWords } from '../utils/dispatchUnassign.js';
// Plan recurrence and agreement renewals — pure, shared with the hourly
// pipeline-alerts job (state §0.110).
import { planVisitState, buildVisitQueue, buildRenewalQueue, renewedExpiry, coveredBy } from '../utils/planVisits.js';
import { vehicleIdOf, settledPairs } from '../utils/vehiclePair.js';   // whose vehicle is whose, one rule (state §0.446)
import { defaultWorkWeek, DEFAULT_SHIFT_HOURS } from '../utils/workWeek.js';
import { hoursRefusal, weekRefusal } from '../utils/dayHours.js';
import { to12h } from '../utils/customerNotifications.js';
// The week board's drop planner — the crew after a drop, the gates, the partial PUT (state §0.134).
import { planWeekDrop, dropTargetOf } from '../utils/weekDrop.js';
import { hoursInWeek } from '../utils/techHours.js';   // a technician's week, counted when drawn (state §0.444)
import { licenseLevelsOf, licenseFit } from '../utils/licenseRank.js';
import { entryIdOf, notListed } from '../utils/listLinks.js';   // what a row holds that the org's list lacks now (state §0.410)
import { propertyTypesOf } from '../utils/propertyTypes.js';
import { blockTypeLabel, blockTypeInWords } from '../utils/blockTypes.js';   // a time-off entry's reason, one label for every reader (state §0.443)
import { heldWords, heldEntry } from '../utils/heldWords.js';   // what a record holds that its list lacks, in words (guide §18b153)
import { EMPLOYMENT_TYPES, TECH_STATUSES, JOB_PRIORITIES, TIME_SLOTS } from '../utils/dispatchWords.js';   // the fixed lists, the server's too
import HeldSelect from '../components/ui/HeldSelect.jsx';
import { COLUMN_MAX } from '../utils/columnFit.js';   // the typed fields' lengths (state §0.420)
import { techChanges } from '../utils/techChanges.js';   // a technician's edit sends only what was changed (state §0.325), a customer's too (§0.392)
// An office save names only what it changed, a status move where it moved from (state §0.286).
import { jobChanges, scheduleFields, heldCrewFields, unassignFields, editorFields, rebaseDraft, appointmentDropped, jobAnswerOf, sentOf, seenOf, listOf, jobStatusLabel, jobHolds, jobNumbersRefused, JOB_STATUSES as KNOWN_STATUSES } from '../utils/jobChanges.js';
import { pressJob } from '../utils/jobSend.js';   // an office press on a job, its own earlier press never "someone else" (state §0.445)
import { ADDRESS, addressOf, sameAddress, sameText, shownAddress } from '../utils/jobAddress.js';
// Quote → job → invoice (state §0.149): the vocabulary, the arithmetic and the transitions.
import { INVOICE_STATUSES, invoiceStatusLabel, invoiceTotals, cleanInvoiceLines, isInvoiceEditable, isLiveInvoice,
    JOB_LINE_TYPES, todayYmd as invoiceToday, fmtMoney, sortInvoicesForList, dueDateFollowing } from '../utils/invoices.js';
import TimeDropdown from '../components/ui/TimeDropdown.jsx';
import { T as TOKENS } from '../tokens.js';
import { matchSearch, searchKey } from '../utils/searchMatch.js';
import { isMergeArchived, unarchived, heldAccountOption, accountForDeal } from '../utils/pickLink.js';
import { parentNote } from '../utils/accountParent.js';
import { customerForText, typedCustomerRefusal, refusalLeads, customerLabel } from '../utils/dispatchCustomer.js';
import { newJobBody, notSavedWords, standsForDeal } from '../utils/newJobBody.js';   // New Job as one request (state §0.444)

// ── Design tokens ─────────────────────────────────────────────────────────────
// Dispatch keeps its own base radius (4, not the app's 3) — the one deliberate
// divergence from src/tokens.js.
const T = { ...TOKENS, r: 4 };

const DSP_HOURS = [7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18];

// scheduledDate is a 'YYYY-MM-DD' varchar. Compare as strings and build dates
// from local parts — `new Date('2026-08-12')` parses as UTC and shifts a day in
// negative-offset timezones, which would put jobs on the wrong board column.
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromYmd = (str) => { const [y, m, d] = String(str).split('-').map(Number); return new Date(y, (m || 1) - 1, d || 1); };
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const startOfWeek = (d) => addDays(d, -d.getDay());              // Sunday
const startOfMonth = (d) => new Date(d.getFullYear(), d.getMonth(), 1);
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Inclusive date-range filter. Jobs with no scheduledDate are never in range —
// they belong in the unassigned tray, which stays unfiltered by design.
const jobsInRange = (jobs, fromStr, toStr) =>
    jobs.filter(j => j.scheduledDate && j.scheduledDate >= fromStr && j.scheduledDate <= toStr);

// ── Availability ─────────────────────────────────────────────────────────────
// Two layers: workingHours (recurring weekly pattern on the technician row) and
// dispatch_schedule_blocks (dated exceptions). Both existed in the schema but
// nothing consumed them, so the scheduler treated every tech as available
// 7a-6p, seven days a week.
const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DEFAULT_SHIFT = DEFAULT_SHIFT_HOURS;   // one default, shared with the new-technician draft and the server (§0.113)

const shiftForDate = (tech, dateStr) => {
    const wh = tech?.workingHours || {};
    const d = wh[DAY_KEYS[fromYmd(dateStr).getDay()]];
    if (!d || !d.start || !d.end) return null;         // not scheduled to work
    return d;
};

// A block covers a date when the date falls inside its inclusive range.
const blocksOnDate = (blocks, techId, dateStr) =>
    (blocks || []).filter(b => b.techId === techId && b.startDate <= dateStr && b.endDate >= dateStr);

const addDaysStr = (str, n) => { const d = fromYmd(str); d.setDate(d.getDate() + n); return ymd(d); };

const hhToNum = (t) => { const [h, m] = String(t || '').split(':').map(Number); return (h || 0) + (m || 0) / 60; };
// What a queue card's "◷" reads (§0.117): a SCHEDULED job with an exact time
// shows the time; anything else shows the date, and an unscheduled job with a
// preferred start says so as a note — before this, "◷ 08:00" on an unscheduled
// job read as a booking (Jeff's queue, 10 Sep).
const queueWindow = (j) => {
    if (j.status !== 'unscheduled' && j.timeSlot === 'exact' && j.scheduledStart) return j.scheduledStart;
    const day = j.scheduledDate || 'TBD';
    return j.scheduledStart ? `${day} · prefers ${to12h(j.scheduledStart) || j.scheduledStart}` : day;
};
// A won opportunity's crew size and duration come from its job template; with
// none matched they are null and must read as unset — the header read "null
// techs" / "nullh" and the cards "p × h" (Jeff's queue, 11 Sep).
const crewLine = (j, compact = false) => {
    const crew = j.crewSize > 0 ? j.crewSize : null;
    const hrs  = j.durationHrs > 0 ? j.durationHrs : null;
    if (crew == null && hrs == null) return 'crew and duration not set';
    const c = crew == null ? 'crew not set' : (compact ? `${crew}p` : `${crew} tech${crew > 1 ? 's' : ''}`);
    const h = hrs == null ? 'duration not set' : `${hrs}h`;
    return `${c} ${compact ? '×' : '·'} ${h}`;
};
// Still to schedule: no placed start, or no crew — a held crew (§0.115) and a
// won opportunity both count. The queue lists exactly these; the board sends a
// scheduled job to its record instead (Jeff, 11 Sep). A job done or cancelled is
// not to schedule, nor one under way with its crew, whatever start it holds; a
// start at midnight is a start (state §0.444).
const isUnscheduled = (j) => j.status !== 'completed' && j.status !== 'cancelled' && ((j.assignedTechIds || []).length === 0 || (j.start == null && !['en_route', 'on_site', 'paused'].includes(j.status)));
// No longer on anyone's day: neither clashes with another job (state §0.444).
const jobIsOver = (j) => j.status === 'cancelled' || j.status === 'completed';
// What a card calls a job (state §0.444): its title, and its customer under it where that says more — in the hover where
// the card has one line.
const jobNames = (j) => { const title = j.title || j.customer || 'Untitled job'; return { title, under: j.customer && j.customer !== title ? j.customer : '' }; };
const jobHover = (j) => { const { title, under } = jobNames(j); return under ? `${title} · ${under}` : title; };
// 'HH:MM' plus a duration in hours is the Jobs editor's end: jobChanges.js editorFields (state §0.286).

// Weekly capacity implied by the shift pattern. Falls back to 40 only when no
// pattern is set, rather than asserting 40 for everyone as before.
const capFromPattern = (wh) => {
    const days = Object.values(wh || {}).filter(d => d && d.start && d.end);
    if (!days.length) return 40;
    return Math.round(days.reduce((sum, d) => sum + Math.max(0, hhToNum(d.end) - hhToNum(d.start)), 0) * 10) / 10;
};
const fmt12 = (h) => h === 12 ? '12p' : h > 12 ? `${h-12}p` : `${h}a`;

// ── Priority color helper ─────────────────────────────────────────────────────
// Priority vocabulary — ONE set, matching the schema: low | normal | high | emergency.
// Three incompatible vocabularies previously coexisted (schema, these colour maps,
// and the create form), so every new consumer picked one at random. Stored values
// are normalised; legacy rows are translated on read by PRIORITY_ALIASES. The words: dispatchWords.js JOB_PRIORITIES.
// Legacy -> canonical. Applied at the read boundary only; nothing downstream
// should ever see 'urgent' or 'standard' again.
const PRIORITY_ALIASES = { urgent: 'emergency', standard: 'normal', medium: 'normal' };
const PRIORITY_RANK = { low: 0, normal: 1, high: 2, emergency: 3 };

// Display-only. Stored values remain lowercase snake_case; this only prettifies
// the label ('en_route' -> 'En route') — one rule, a job's status's (jobChanges.js).
const labelise = jobStatusLabel;
const normalisePriority = (p) => PRIORITY_ALIASES[p] || p || 'normal';
// A job template's, for the job it starts: none where it is no priority of ours — a job sent with one is refused (state §0.443).
const templatePriority = (p) => { const prio = normalisePriority(p); return JOB_PRIORITIES.some(x => x.value === prio) ? prio : null; };
const URGENT_PRIORITIES = ['emergency'];
const prioColor = (p) => ({ emergency: T.danger, high: T.warn, normal: T.inkMid, low: T.inkMuted }[normalisePriority(p)] || T.inkMuted);

// ── Job templates ────────────────────────────────────────────────────────────
// settings.dispatchJobTemplates records are { id, name, ctype, crew, hrs,
// skills[], minLicense, equip, autojob, priority, used }.
//
// Three fields are deliberately NOT written to the form:
//   • equip   — free text ("Recovery cart, spares"); the only job-side
//               counterpart is equipmentIds, which holds equipment CATEGORIES,
//               an older name (a job's units are assignedEquipmentIds).
//               It is shown to the dispatcher instead of being written.
//   • ctype   — populated from settings.customerTypes, which is the CRM account
//               vocabulary, not dispatch_customers.customerType (a fixed enum of
//               commercial/residential/industrial/government). The two never
//               match, so matching a template to a customer by type is not
//               possible until that vocabulary is reconciled.
//   • autojob — an older template's: no auto-create-on-Closed-Won exists anywhere
//               in the codebase, and since §0.446 no screen sets it.
//
// Values that no longer exist in the org's current vocabulary are reported as
// skipped rather than written. A minLicense the org has since renamed would
// otherwise fall through to the first <option> and silently downgrade the job's
// requirement from Master to Apprentice.
// The fields a template sets — applyJobTemplate's, every one. Its Undo, and a switch to another template, put back
// these alone from the form as it stood before it (prevForm) and keep the rest as it stands now (state §0.214): the
// customer a refused Save made and wrote into the form, its location, and whatever was typed since — they were lost
// to the old form, and the retry made the customer and the location again.
const TEMPLATE_FIELDS = ['crewSize', 'durationHrs', 'priority', 'minLicense', 'needSkills', 'equipCategories', 'requiredVehicleType'];
const withoutTemplate = (prevForm, form) => ({ ...form, ...Object.fromEntries(TEMPLATE_FIELDS.map(k => [k, prevForm[k]])) });

const applyJobTemplate = (form, tmpl, { skills = [], licLevels = [], equipCategories = [], vehicleTypes = [] } = {}) => {
    const applied = [];
    const skipped = [];
    const next = { ...form };

    const crew = parseInt(tmpl.crew, 10);
    if (crew > 0) { next.crewSize = crew; applied.push(`crew ${crew}`); }

    const hrs = parseFloat(tmpl.hrs);
    if (hrs > 0) { next.durationHrs = hrs; applied.push(`${hrs}h`); }

    const prio = templatePriority(tmpl.priority);
    if (prio) {
        next.priority = prio;
        applied.push(prio);
    } else if (tmpl.priority) {
        skipped.push(`priority "${tmpl.priority}" is not a current priority`);
    }

    if (tmpl.minLicense) {
        if (licLevels.includes(tmpl.minLicense)) {
            next.minLicense = tmpl.minLicense;
            applied.push(tmpl.minLicense);
        } else {
            skipped.push(`min licence "${tmpl.minLicense}" is no longer in your licence list`);
        }
    }

    const known = new Set((skills || []).map(s => s.id));
    const keep  = (tmpl.skills || []).filter(id => known.has(id));
    const lost  = (tmpl.skills || []).length - keep.length;
    if (keep.length) {
        next.needSkills = keep;
        applied.push(`${keep.length} skill${keep.length === 1 ? '' : 's'}`);
    }
    if (lost > 0) skipped.push(`${lost} required skill${lost === 1 ? '' : 's'} no longer defined`);

    const knownCats = new Set(equipCategories || []);
    const keepEq = (tmpl.equipCategories || []).filter(c => knownCats.has(c));
    const lostEq = (tmpl.equipCategories || []).length - keepEq.length;
    if (keepEq.length) {
        next.equipCategories = keepEq;
        applied.push(`${keepEq.length} item${keepEq.length === 1 ? '' : 's'}`);
    }
    if (lostEq > 0) skipped.push(`${lostEq} required equipment categor${lostEq === 1 ? 'y is' : 'ies are'} no longer stocked`);

    if (tmpl.vehicleType) {
        if ((vehicleTypes || []).includes(String(tmpl.vehicleType).toLowerCase())) {
            next.requiredVehicleType = String(tmpl.vehicleType).toLowerCase();
            applied.push(`${tmpl.vehicleType} required`);
        } else {
            skipped.push(`vehicle class "${tmpl.vehicleType}" is not in your fleet`);
        }
    }
    if ((tmpl.equipUnmatched || []).length) skipped.push(`unmatched template equipment: ${tmpl.equipUnmatched.join(', ')}`);

    return { next, applied, skipped };
};

const templateLabel = (t) => t.name || t.ctype || 'Untitled template';

// ── Equipment availability ───────────────────────────────────────────────────
// A job's equipCategories are KINDS of equipment required — `category` values on
// dispatch_equipment rows. They are not individual assets: asset-level checkout
// lives on that same table and points the other way, via checkedOutJobId.
//
// They persist in dispatch_jobs.equipment_ids, which no client has ever written
// (every POST sent []), so no migration was needed to give the column this
// meaning.
//
// Concurrency uses the same hour-overlap test as technician double-booking, so
// there is only one notion of "at the same time" in this file. A job with no
// start time cannot be overlap-tested, so it is treated as holding the item for
// the whole day rather than assumed not to clash.
const jobsOverlap = (a, b) => {
    if (a.start == null || b.start == null) return true;
    const as = a.start, ae = as + (a.durationHrs || 2);
    const bs = b.start, be = bs + (b.durationHrs || 2);
    return as < be && ae > bs;
};

// `units` are dispatch_equipment rows — one row per physical unit, grouped by
// `category`. A requirement names a category; availability is the count of units
// in it that are not out of service, minus the units committed to overlapping
// jobs. Counting rows rather than a quantity field is what lets one unit sit in
// maintenance while its twin stays bookable.
const equipmentConflicts = (job, allJobs, units = [], dateStr, probeOverride = null) => {
    const need = job?.equipCategories || [];
    if (!need.length || !dateStr) return [];
    const probe = probeOverride || { start: job.start, durationHrs: job.durationHrs };

    const rivals = overlappingRivals(job, allJobs, dateStr, probe);

    const out = [];
    need.forEach(kind => {
        // A requirement is a KIND — a category on the fleet (Jeff, §0.116: "If I
        // need a pressure tester and we have 10 of them I don't care which one I
        // get"). Capacity is the count of units of that kind not out of service,
        // minus the units already spoken for by overlapping jobs that day: a
        // scheduled rival counts its RESERVED units of this kind; a rival with no
        // reservation yet counts its requirement. Counting rows rather than a
        // quantity field is what lets one unit sit in maintenance while its twin
        // stays bookable.
        const all = (units || []).filter(u => (u.category || '').trim() === kind);
        if (!all.length) { out.push({ cat: kind, missing: true, usable: 0, owned: 0, committed: 0 }); return; }
        const usable = all.filter(u => {
            const st = u.status || 'available';
            return st !== 'maintenance' && st !== 'out_of_service';
        }).length;
        const committed = rivals.reduce((n, j) => n + committedOfKind(j, kind, units), 0);
        if (usable === 0 || committed >= usable) {
            out.push({ cat: kind, missing: false, usable, owned: all.length, committed });
        }
    });
    return out;
};

// Jobs that compete for equipment at this time: same day, not cancelled or
// completed, overlapping the probe, and either requiring or holding equipment.
const overlappingRivals = (job, allJobs, dateStr, probe) => (allJobs || []).filter(j =>
    j.id !== job.id &&
    j.scheduledDate === dateStr &&
    j.status !== 'cancelled' && j.status !== 'completed' &&
    ((j.equipCategories || []).length > 0 || (j.assignedEquipment || []).length > 0) &&
    jobsOverlap(probe, j));

// How many units of a kind a rival ties up: its reserved units of that kind when
// it has a reservation, else how many times it requires the kind.
const committedOfKind = (rival, kind, units = []) => {
    const reserved = rival.assignedEquipment || [];
    if (reserved.length) {
        return reserved.filter(id => ((units || []).find(u => u.id === id)?.category || '').trim() === kind).length;
    }
    return (rival.equipCategories || []).filter(k => k === kind).length;
};

// Reserve one unit per required kind for a job being scheduled: in service, not
// reserved by an overlapping job, first by name.
// → { picked: [unitId], short: [kind] } — a short kind is what the equipment
// gate already refused, so only Mass-schedule, which picks after its plan, reads it.
const pickEquipmentFor = (kinds, units = [], rivals = []) => {
    const taken = new Set(rivals.flatMap(j => j.assignedEquipment || []));
    const picked = [], short = [];
    for (const kind of kinds || []) {
        const u = (units || [])
            .filter(x => (x.category || '').trim() === kind)
            .filter(x => { const st = x.status || 'available'; return st !== 'maintenance' && st !== 'out_of_service'; })
            .filter(x => !taken.has(x.id) && !picked.includes(x.id))
            .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))[0];
        if (u) picked.push(u.id); else short.push(kind);
    }
    return { picked, short };
};

// The PUT every office press on a job is, as pressJob sends it.
const putJob = (id) => (body) => dbFetch('/.netlify/functions/dispatch-jobs?id=' + encodeURIComponent(id), {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
});

// An address filled in for the member goes in whole, one that has a street, and only where the form holds none of one
// (state §0.445): field by field, one address's street stood with another's city.
const withAddress = (form, at) => (!at.address || ADDRESS.some(k => (form[k] || '').trim()) ? form : { ...form, ...at });
const serviceOf = (c) => addressOf({ address: c?.serviceAddress, city: c?.serviceCity, state: c?.serviceState, zip: c?.serviceZip });

const describeConflict = (c) => {
    if (c.missing) return `${c.cat} — not a kind in Vehicles & equipment (remove it under Jobs, or set a unit's Category to it)`;
    if (c.usable === 0) return `${c.cat} — all ${c.owned} unit(s) are in maintenance or out of service`;
    return `${c.cat} — all ${c.usable} available unit(s) reserved by overlapping jobs that day`;
};

// A reserved unit, for readers: its name, then its asset tag if it has one.
const unitLabel = (id, units = []) => {
    const u = (units || []).find(x => x.id === id);
    return u ? (u.assetTag ? `${u.name} (${u.assetTag})` : u.name) : heldWords('A unit', 'not in your equipment');
};

// What a record names that this tab's lists lack — a row deleted, a skill removed in Settings — said in words, never by its
// bare id (state §0.443). Every list is loaded, or the tab draws none.
// A row it holds with no name is one with no name, not one it lacks.
const nameIn = (rows, id, noun, held, unnamed = noun) => {
    const row = (rows || []).find(x => x.id === id);
    return row ? row.name || `${unnamed} with no name` : heldWords(noun, held);
};
const techNameIn    = (techs, id) => nameIn(techs, id, 'A technician', 'not in your technicians');
const vehicleNameIn = (vehicles, id) => nameIn(vehicles, id, 'A vehicle', 'not in your vehicles');
const skillNameIn   = (skills, id) => nameIn(skills, id, heldEntry(id, 'A skill'), 'not in your skills', 'A skill');
const PLAN_GONE = heldWords('A plan', 'not in your service plans');

// ── Customer typeahead ───────────────────────────────────────────────
// A name typed and not picked is decided by one rule, in the field and at its Save (state §0.214;
// dispatchCustomer.js customerForText): the one customer of the name, or the one live account of it not yet in
// Dispatch, saves as that record; two or more refuse; a name only an account merged into another has refuses
// (state §0.209); no record of the name makes a new customer.
// What the line under the field says for a typed name the rule saves as a record.
const typedCustomerLine = (r) => r.how === 'customer'
    ? `Saves as the dispatch customer “${r.customer.name}”${r.customer.customerNumber ? ` (${r.customer.customerNumber})` : ''}`
    : r.how === 'account'
        ? `Saves as the CRM account “${r.account.name}” — a linked dispatch customer will be created`
        : 'New customer — will be created on save';

// Defined at module scope on purpose: a component declared inside DispatchTab
// would be a new type on every render, remounting the input and losing focus
// on each keystroke.
// A job needs a customer: the field finds one of the list, or offers to create the name typed — made with the job, in New Job's
// one request (state §0.444; newJobBody.js).
// A won deal's own customer is the server's to find, over the org's whole lists: while the form still stands for its deal
// (newJobBody.js standsForDeal — a keystroke in Customer, a pick or another deal ends it) the field shows the ask's answer
// ({ customer, makes, refusal }): the customer the job goes to, the name one is made under, or why none can be chosen.
// A deal two customers stand for makes no new customer (Jeff, 29 Oct: "No new customer"): the hold is the server's answer for any
// deal on the form, a won deal's own or one picked by hand (dealHoldOf; state §0.319).

// A deal on New Job whose hold is not read (state §0.319, its second review): never a pass — the field says so, offers
// no Create and no CRM account, and Save asks again at its press.
const DEAL_HOLD_READING = 'Reading which dispatch customers stand for this deal…';
const DEAL_HOLD_FAILED = "This deal's dispatch customers could not be read — Save will ask again.";
// The form's hold when none is read (New Job closed, or no deal asked yet).
const NO_DEAL_HOLD = { dealId: '', hold: null, deal: null, read: false, failed: false };

// What the field's list leads with when nothing does: no customer, no account, no hold.
const NO_LEADS = { customerIds: [], accountIds: [], hold: false };

const CustomerTypeahead = ({ customers, accounts, query, selectedId, selectedAccountId, dealSays, dealHold, holdNotRead, onQueryChange, onPick, onPickAccount, onCreateIntent }) => {
    const [open, setOpen] = React.useState(false);
    const q = (query || '').trim().toLowerCase();

    const byName = { text: x => x.name, limit: 6 };   // the shared matcher, six a group (Jeff, 9 Oct: "Keep 6 per group"), the rest announced (state §0.194)
    // Each row names what tells two of one name apart (state §0.214): a customer's number and its CRM account, an
    // account's parent ("unit of Shell", "site of Shell" — the account picker's words, accountParent.js parentNote).
    const byId = new Map((accounts || []).map(a => [a.id, a]));

    // The name as typed, by the one rule its Save reads (state §0.214): Create only where no record has the name; a
    // refusal — two of the name, or a name only an account merged into another has (state §0.209) — offers none and
    // says why under the field.
    const typed = q ? customerForText(query, customers, accounts) : null;
    // The refusal under the field: the won deal's own while the form stands for it; else the hold's, for any deal on the form
    // ({ customers, error }, state §0.319): one of its customers typed in full saves as itself; anything else is refused in
    // its words.
    const heldIds = dealHold ? dealHold.customers.map(c => c.id) : [];
    // A hold not read (`holdNotRead`: asking, or failed) refuses for now, in its own words (the second review: it read as none).
    const refusal = dealSays?.refusal?.error || holdNotRead || (dealHold && !heldIds.includes(typed?.customer?.id) ? dealHold.error : '');
    // The customer the won deal's job goes to, or the one made for it: Save's answer, so no Create beside it.
    const dealLine = refusal || !dealSays ? '' : dealSays.customer ? `This deal's dispatch customer — ${customerLabel(dealSays.customer)}`
        : dealSays.makes ? `A new dispatch customer “${dealSays.makes}” will be created on save` : '';
    const showCreate = !refusal && !dealLine && typed?.how === 'create';
    const typedRefusal = typed?.refusal ? typedCustomerRefusal(typed) : '';

    // Group 1 — existing dispatch customers (already have a customerNumber), found by their own name or — ranked
    // below every row its name answers — by their CRM account's: a refusal names the customers that stand for an
    // account under names of their own, and the list it points to holds them (the browser check, 28 Oct: a won deal's
    // two customers of other names, and the list empty under its refusal). Every record the line under the field
    // names leads — customers here, accounts below — by id, before the usual six (the reviews of that fix: past the
    // six, on an account the screen lacks, a twin held by a customer of another name, a merged-away name's survivor —
    // each was still not in the list): a won deal's own (the ask's answer — found on its account, which a rep's list or
    // a deleted account leaves this screen without, so no name finds them),
    // else the typed name's — the one customer it saves as, or what its refusal names (dispatchCustomer.js refusalLeads).
    const dealRows = dealSays ? (dealSays.refusal ? dealSays.refusal.customers || [] : dealSays.customer ? [dealSays.customer] : []) : [];
    const leads = dealRows.length ? { customerIds: dealRows.map(c => c.id), accountIds: [], hold: true }
        : dealSays?.refusal ? (typed?.refusal ? { ...refusalLeads(typed, customers, accounts), hold: false } : { ...NO_LEADS, accountIds: (dealSays.refusal.accounts || []).map(a => a.id) })
        : refusal ? (dealHold ? { customerIds: heldIds, accountIds: [], hold: true } : NO_LEADS)
        : typed?.how === 'customer' ? { ...NO_LEADS, customerIds: [typed.customer.id] }
        : typed?.refusal ? { ...refusalLeads(typed, customers, accounts), hold: false }
        : NO_LEADS;
    // A held customer the screen's list lacks — made since it loaded; the hold reads the org's as they stand — leads from the
    // hold's own row (id, name, number, account), so it can be picked (the second review: it could not be).
    const leadRows = leads.customerIds.map(id => (customers || []).find(c => c.id === id) || (leads.hold ? [...dealRows, ...(dealHold?.customers || [])].find(c => c.id === id) : null)).filter(Boolean);
    const leadSet = new Set(leadRows.map(c => c.id));
    const { shown: custFound, more: custMore } = matchSearch((customers || []).filter(c => !leadSet.has(c.id)), query, { ...byName, also: c => [byId.get(c.accountId)?.name] });
    const custMatches = [...leadRows, ...custFound];

    // Group 2 — CRM accounts with no dispatch customer yet. Picking one creates
    // the dispatch customer on save, linked back via accountId, so the same
    // company is not duplicated across the CRM and Dispatch. An account is in Dispatch when a customer links it by
    // id — never because a customer has its name, which hid an account's twin once the other was linked (state §0.214)
    // — or when a customer linked to no account has its name (searchKey), which stands for it by the rule Save reads
    // (dispatchCustomer.js rule 2): offered here, its pick skipped the refusal of two such customers and saved a third
    // (the second review of the browser check's fix).
    const linkedAccountIds = new Set((customers || []).map(c => c.accountId).filter(Boolean));
    const unlinkedKeys = new Set((customers || []).filter(c => !c.accountId).map(c => searchKey(c.name || '')).filter(Boolean));
    for (const a of accounts || []) if (unlinkedKeys.has(searchKey(a.name || ''))) linkedAccountIds.add(a.id);
    // None while New Job carries a won deal two customers stand for (`dealHold`; Jeff, 29 Oct: "No new customer"):
    // an account's pick makes a customer, which Save refuses — its own account, named otherwise than the deal's account
    // text, was offered and saved a third (the third review), and held while its customers are deleted since too (the
    // eighth). A refusal that names accounts — two twins, a merged-away name's survivor — leads with those not yet in
    // Dispatch, by id.
    const holdAccounts = !!dealHold || !!holdNotRead;
    const acctLead = holdAccounts ? [] : leads.accountIds.map(id => byId.get(id)).filter(a => a && !isMergeArchived(a) && !linkedAccountIds.has(a.id));
    const acctLeadSet = new Set(acctLead.map(a => a.id));
    const { shown: acctFound, more: acctMore } = matchSearch((accounts || [])
        .filter(a => !holdAccounts && !acctLeadSet.has(a.id) && !isMergeArchived(a) && !linkedAccountIds.has(a.id)), query, byName);
    const acctMatches = [...acctLead, ...acctFound];

    // The results list, nested in New Job (state §0.231): opened after it, the top of their place — Escape closes the list
    // alone, the query kept.
    const listShown = open && (custMatches.length > 0 || acctMatches.length > 0 || showCreate);
    useLocalLayer(listShown, { onClose: () => setOpen(false) });
    const keys = useListKeys({ open: listShown, query: query || '', onOpen: () => setOpen(true) });   // its Escape is the layer's above

    const inputSt = { width: '100%', padding: '8px 10px', border: `1px solid ${selectedId ? T.ok : T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' };
    const rowSt   = { padding: '7px 10px', fontSize: 13, color: T.ink, fontFamily: T.sans, cursor: 'pointer', borderBottom: `1px solid ${T.border}` };
    const hdrSt   = { padding: '6px 10px', fontSize: 10, fontWeight: 700, letterSpacing: 0.6, textTransform: 'uppercase', color: T.inkMuted, background: T.bg, fontFamily: T.sans };

    return (
        <div style={{ position: 'relative' }}>
            <input
                value={query}
                onKeyDown={keys.onKey} role="combobox" autoComplete="off" aria-autocomplete="list" aria-expanded={!!keys.listId} aria-controls={keys.listId} aria-activedescendant={keys.activeId}
                onFocus={() => setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 150)}
                onChange={e => { onQueryChange(e.target.value); setOpen(true); }}
                placeholder="Search customers, or type a new name"
                style={inputSt} />
            {/* A customer picked that is not one of a held deal's: Save refuses it, in the hold's words (state §0.319). */}
            {selectedId && (
                <div style={{ marginTop: 4, fontSize: 11, color: holdNotRead || (dealHold && !heldIds.includes(selectedId)) ? T.inkMuted : T.ok, fontWeight: holdNotRead || (dealHold && !heldIds.includes(selectedId)) ? 400 : 600, fontFamily: T.sans }}>
                    {holdNotRead || (dealHold && !heldIds.includes(selectedId) ? dealHold.error : 'Existing dispatch customer selected')}
                </div>
            )}
            {/* An account picked, then its won deal two customers stand for picked again: Save refuses it, in the deal's
                words (the ninth review: this line promised a customer). */}
            {!selectedId && selectedAccountId && (
                <div style={{ marginTop: 4, fontSize: 11, color: dealHold || holdNotRead ? T.inkMuted : T.info, fontWeight: dealHold || holdNotRead ? 400 : 600, fontFamily: T.sans }}>
                    {dealHold ? dealHold.error : holdNotRead || 'CRM account — a linked dispatch customer will be created on save'}
                </div>
            )}
            {/* A won deal's own answer until a customer is picked or the name typed over (state §0.214, §0.444); else the
                typed name's. */}
            {!selectedId && !selectedAccountId && query.trim() && (
                <div style={{ marginTop: 4, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                    {refusal || dealLine || typedRefusal || typedCustomerLine(typed)}
                </div>
            )}
            {/* Open only with a row to show (state §0.210): a near spelling of a merged-away name offers no Create, so
                it alone opened an empty box (§0.209's defect; Jeff, 23 Oct: "File it, fix in §0.210"). */}
            {listShown && (
                <div style={{ position: 'absolute', top: '100%', left: 0, right: 0, zIndex: 40, marginTop: 3,
                    background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                    boxShadow: '0 6px 18px rgba(0,0,0,0.10)', maxHeight: 220, overflowY: 'auto' }} {...keys.list}>
                    {custMatches.length > 0 && (
                        <div style={hdrSt}>Dispatch customers</div>
                    )}
                    {custMatches.map(c => { const acct = c.accountId ? byId.get(c.accountId) : null; return (
                        <div key={c.id} style={rowSt} {...keys.row(`c:${c.id}`)}
                            onMouseDown={e => { e.preventDefault(); onPick(c); setOpen(false); }}>
                            <span style={{ fontWeight: 500 }}>{c.name}</span>
                            {c.customerNumber && (
                                <span style={{ marginLeft: 8, fontSize: 11, color: T.inkMuted }}>{c.customerNumber}</span>
                            )}
                            {acct && (
                                <span style={{ marginLeft: 8, fontSize: 11, color: T.inkMuted }}>{`${acct.name}${parentNote(acct, byId)}`}</span>
                            )}
                        </div>
                    ); })}
                    {custMore > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{custMore} more — keep typing</div>}
                    {acctMatches.length > 0 && (
                        <div style={hdrSt}>CRM accounts — not yet in Dispatch</div>
                    )}
                    {acctMatches.map(a => (
                        <div key={a.id} style={rowSt} {...keys.row(`a:${a.id}`)}
                            onMouseDown={e => { e.preventDefault(); onPickAccount(a); setOpen(false); }}>
                            <span style={{ fontWeight: 500 }}>{a.name}</span>
                            {a.parentAccountId && byId.has(a.parentAccountId) && (
                                <span style={{ fontSize: 11, color: T.inkMuted }}>{parentNote(a, byId)}</span>
                            )}
                            {(a.city || a.state) && (
                                <span style={{ marginLeft: 8, fontSize: 11, color: T.inkMuted }}>
                                    {[a.city, a.state].filter(Boolean).join(', ')}
                                </span>
                            )}
                        </div>
                    ))}
                    {acctMore > 0 && <div onMouseDown={e => e.preventDefault()} style={{ padding: '6px 10px', fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{acctMore} more — keep typing</div>}
                    {showCreate && (
                        <div style={{ ...rowSt, borderBottom: 'none', color: T.info, fontWeight: 600 }} {...keys.row('create')}
                            onMouseDown={e => { e.preventDefault(); onCreateIntent(); setOpen(false); }}>
                            + Create “{query.trim()}”
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

// ── Score badge ───────────────────────────────────────────────────────────────
const ScoreBadge = ({ score }) => {
    const color = score >= 90 ? T.ok : score >= 70 ? T.warn : T.danger;
    return (
        <div style={{ width: 40, height: 40, borderRadius: '50%', border: `2.5px solid ${color}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <span style={{ fontSize: 13, fontWeight: 700, color, fontFamily: T.serif, fontStyle: 'italic' }}>{score}</span>
        </div>
    );
};

// What a row holds of a list that the org's list lacks now — an id removed since, a certification from before the list —
// drawn as itself, for a press to take it off (state §0.410); an untouched Save keeps it.
const HeldChips = ({ held, list, noun, listName, onRemove }) => {
    const strays = notListed(held, list);
    return strays.length === 0 ? null : (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, marginTop: 5 }}>
            {strays.map((x, i) => (
                <span key={i} onClick={() => onRemove(x)}
                    style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                        border: `1px dashed ${T.inkMuted}`, color: T.inkMid, fontFamily: T.sans }}
                    role="checkbox" aria-checked={true} title="Click to remove">
                    ✓ {heldWords(typeof x === 'object' ? x.name || (x.id ? heldEntry(x.id, noun) : 'Unnamed') : heldEntry(x, noun), `not in your ${listName}`)}
                </span>
            ))}
        </div>
    );
};

// ── Skill pill ────────────────────────────────────────────────────────────────
const SkillPill = ({ skill }) => (
    <span style={{ fontSize: 10, padding: '2px 7px', borderRadius: 8,
        background: `${skill.color}14`, border: `1px solid ${skill.color}40`,
        color: skill.color, fontWeight: 600, fontFamily: T.sans }}>
        {skill.name}
    </span>
);
// A job's required skills: one the list lacks is drawn too, in grey — it blocks every technician (state §0.443).
const SkillPills = ({ ids, skills }) => (ids || []).map(id => (
    <SkillPill key={id} skill={{ color: T.inkMuted, ...(skills || []).find(s => s.id === id), name: skillNameIn(skills, id) }}/>
));

// ── Avatar ────────────────────────────────────────────────────────────────────
const Avatar = ({ name, size = 32 }) => {
    const initials = (name || '?').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
    return (
        <div style={{ width: size, height: size, borderRadius: '50%', background: T.ink,
            color: '#fbf8f3', display: 'flex', alignItems: 'center', justifyContent: 'center',
            fontSize: size * 0.35, fontWeight: 700, flexShrink: 0, fontFamily: T.sans }}>
            {initials}
        </div>
    );
};

// ── Hours bar ─────────────────────────────────────────────────────────────────
const HoursBar = ({ used, cap }) => {
    const pct = Math.min(used / cap, 1) * 100;
    const over = used > cap;
    const near = used >= cap * 0.9;
    const barColor = over ? T.danger : near ? T.warn : T.ok;
    return (
        <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
            <div style={{ flex: 1, height: 4, background: T.surface2, borderRadius: 2, overflow: 'hidden' }}>
                <div style={{ height: '100%', width: `${pct}%`, background: barColor, borderRadius: 2 }}/>
            </div>
            <span style={{ fontSize: 9, fontFamily: T.mono, color: over ? T.danger : T.inkMid, fontWeight: 600 }}>{used}/{cap}</span>
        </div>
    );
};

// ── Match scoring engine ──────────────────────────────────────────────────────
const scoreTech = (tech, job, allJobs, skills, avail = {}) => {
    if (!tech || !job) return { score: 0, why: [], blockers: [] };
    const why = [], blockers = [];
    let score = 0;

    // Required-skill coverage (30pts)
    const techSkillIds = new Set(tech.dispatchSkills || []);
    const jobSkillIds = job.needSkills || [];
    const covered = jobSkillIds.filter(s => techSkillIds.has(s));
    if (jobSkillIds.length === 0 || covered.length === jobSkillIds.length) {
        score += 30;
        if (jobSkillIds.length > 0) why.push(`All skills${tech.license ? ` · ${tech.license}` : ''}`);
    } else {
        const missing = jobSkillIds.filter(s => !techSkillIds.has(s))
            .map(s => skillNameIn(skills, s));
        blockers.push(`Missing skill · ${missing.join(', ')}`);
        score += (covered.length / jobSkillIds.length) * 20;
    }

    // Away or no longer working here, in the technician form's words (state §0.444): both were offered as anyone else.
    if (tech.status === 'on_leave' || tech.status === 'inactive') blockers.push(labelise(tech.status));

    // Availability (day level). A technician who is not rostered that day, or is
    // marked out for the whole day, cannot take the job at all. Partial-day blocks
    // are handled where a time is actually chosen (the planner's slot search and
    // handleSchedule), since scoring runs before a start time exists.
    const availDate = avail.dateStr || job.scheduledDate || null;
    if (availDate) {
        const dayName = DOW[fromYmd(availDate).getDay()];
        if (!shiftForDate(tech, availDate)) {
            blockers.push(`Not rostered on ${dayName}`);
        }
        const dayBlocks = blocksOnDate(avail.blocks, tech.id, availDate);
        const allDayBlock = dayBlocks.find(b => b.allDay !== false);
        if (allDayBlock) {
            blockers.push(`Off · ${blockTypeLabel(avail.blockTypes, allDayBlock.blockType)}`);
        }
    }

    // License level (15pts). An unset licence BLOCKS any job that specifies a
    // minimum — an incomplete technician record must not dispatch someone to
    // work they may not be qualified for. The blocker names the real cause so
    // the dispatcher fixes the record rather than hunting a phantom mismatch.
    // Ranked by the org's own list (avail.licenses, lowest first — state
    // §0.323): a level the list does not hold blocks, naming it.
    if (job.minLicense && !tech.license) {
        blockers.push(`License not set · job needs ${job.minLicense}`);
    } else if (job.minLicense) {
        const fit = licenseFit(tech.license, job.minLicense, avail.licenses);
        if (fit.ok) {
            score += 15;
            why.push(`${tech.license} license`);
        } else {
            blockers.push(fit.blocker);
        }
    }

    // Cert currency (15pts)
    const certs = tech.dispatchCerts || [];
    if (certs.length > 0) {
        const expired = certs.filter(c => calendarDays(todayLocal(), c?.expiresAt) < 0);   // good through its last day (state §0.427)
        if (expired.length === 0) {
            score += 15;
            why.push(`${certs.length} cert${certs.length > 1 ? 's' : ''} current`);
        } else {
            blockers.push(`Expired cert · ${expired.length} need renewal`);
            score += 8;
        }
    } else {
        score += 10;
    }

    // Hours cap (10pts): the week of the day being scored, the job itself left out (state §0.444).
    const hoursUsed = hoursInWeek(allJobs, tech.id, availDate || ymd(new Date()), { except: job.id });
    const hoursCap = tech.hoursCap || 40;
    if (hoursUsed <= hoursCap * 0.8) {
        score += 10;
    } else if (hoursUsed > hoursCap) {
        blockers.push(`Over-hours · ${hoursUsed}/${hoursCap} ${availDate ? 'that' : 'this'} week`);
    } else {
        score += 5;
        why.push(`Near cap · ${hoursUsed}/${hoursCap}`);
    }

    // Availability - no overlap with existing jobs (15pts). SAME DAY only, and
    // only when a start time is actually known. This used to assume an
    // unscheduled job began at 9 AM and compared start hours against every job
    // the technician had ever held, on ANY date — so a September job read
    // "Double-booked at 9a" because of two August ones (state §0.112; Jeff:
    // "where is the 9AM assumption coming from?"). The probe is the builder's
    // chosen start, else the job's preferred start, else nothing to compare.
    const probeStart = avail.start ?? job.start ?? null;
    const sameDayJobs = availDate
        ? allJobs.filter(j => j.id !== job.id && !jobIsOver(j) && (j.assignedTechIds || []).includes(tech.id) && j.start != null && j.scheduledDate === availDate)
        : [];
    if (probeStart == null) {
        score += 15;   // no evidence of a clash; the time gate re-checks once a start exists
        if (sameDayJobs.length) why.push(`${sameDayJobs.length} other job${sameDayJobs.length === 1 ? '' : 's'} that day — pick a start to check`);
    } else {
        const ne = probeStart + (job.durationHrs || 2);
        const overlaps = sameDayJobs.filter(j => j.start < ne && j.start + (j.durationHrs || 2) > probeStart);
        if (overlaps.length === 0) score += 15;
        else blockers.push(`Double-booked at ${fmt12(overlaps[0].start)}`);
    }

    // Customer preference (7pts)
    if (job.preferredTechId === tech.id) {
        score += 7;
        why.push('Preferred by customer');
    }

    // Vehicle class (3pts).
    //
    // Unlike equipment, a vehicle requirement is NOT a job-level shortage — a
    // vehicle attaches to a technician (their own assignedVehicleId, else the
    // vehicle's assignedTechId: src/utils/vehiclePair.js), so
    // "needs a bucket truck" filters WHO can serve the job. That makes it a
    // per-technician blocker, which is why it lives here and equipment does not.
    //
    // The bare `if (tech.vehicle) score += 3` this replaces rewarded having any
    // vehicle at all, which never distinguished a bucket truck from a hatchback.
    const myVehicle = (avail.vehicles || []).find(v => v.id === tech.vehicle) || null;
    if (job.requiredVehicleType) {
        const want = String(job.requiredVehicleType).toLowerCase();
        if (!myVehicle) {
            blockers.push(`No vehicle assigned · job needs a ${labelise(job.requiredVehicleType)}`);
        } else if (String(myVehicle.type || '').toLowerCase() !== want) {
            blockers.push(`${myVehicle.name} is a ${labelise(myVehicle.type || 'vehicle')} · job needs a ${labelise(job.requiredVehicleType)}`);
        } else if ((myVehicle.status || 'available') !== 'available') {
            blockers.push(`${myVehicle.name} is ${labelise(myVehicle.status)}`);
        } else {
            score += 3;
            why.push(`${labelise(myVehicle.type)} · ${myVehicle.name}`);
        }
    } else if (myVehicle) {   // one that was deleted earns nothing (state §0.446)
        score += 3;
    }

    return { score: Math.round(Math.min(score, 100)), why, blockers };
};

// ── Unassigned job card (left rail on board) ──────────────────────────────────
const UnassignedCard = ({ job, skills, onClick }) => {
    const pc = prioColor(job.priority);
    const { title, under } = jobNames(job);
    return (
        <div onClick={onClick} style={{ padding: '10px 12px', background: T.surface,
            border: `1px solid ${T.border}`, borderLeft: `3px solid ${pc}`,
            borderRadius: T.r, cursor: 'pointer', marginBottom: 8,
            transition: 'box-shadow 120ms' }}
            onMouseEnter={e => e.currentTarget.style.boxShadow = '0 2px 8px rgba(42,38,34,0.1)'}
            onMouseLeave={e => e.currentTarget.style.boxShadow = 'none'}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 }}>
                <span style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, flex: 1 }}>{title}</span>
                <span style={{ fontFamily: T.serif, fontStyle: 'italic', fontSize: 13, fontWeight: 700, color: T.ink }}>
                    ${((job.value || 0) / 1000).toFixed(1)}k
                </span>
            </div>
            {under && <div style={{ fontSize: 11.5, color: T.inkMid, marginBottom: 2 }}>{under}</div>}
            <div style={{ fontSize: 10.5, color: T.inkMuted, marginBottom: 6 }}>{job.address}</div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginBottom: 6 }}>
                <SkillPills ids={job.needSkills} skills={skills}/>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 10.5, color: T.inkMid }}>
                <span>{job.window}</span>
                <span style={{ color: T.inkMuted }}>·</span>
                <span>{crewLine(job)}</span>
                <span style={{ flex: 1 }}/>
                <span style={{ fontSize: 10.5, color: T.goldInk, fontWeight: 600 }}>Build crew →</span>
            </div>
        </div>
    );
};

// ── Timeline job block ────────────────────────────────────────────────────────
const TimelineBlock = ({ job, conflict, colWidth, onClick, lane, laneCount }) => {
    const pc = prioColor(job.priority);
    const left = (job.start - 7) * colWidth + 4;
    const width = job.durationHrs * colWidth - 8;
    const LANE_H = 56; // height per lane
    const PAD = 4;
    const top  = PAD + lane * LANE_H;
    const height = LANE_H - PAD * 2;
    const { title, under } = jobNames(job);
    return (
        <div onClick={onClick} title={jobHover(job)} style={{
            position: 'absolute', left, top, width, height,
            background: `${pc}18`, border: `1.5px solid ${conflict ? T.danger : pc}`,
            borderRadius: T.r, padding: '5px 7px', cursor: 'pointer', overflow: 'hidden',
            boxShadow: conflict ? `0 0 0 2px ${T.danger}33` : 'none', zIndex: 1,
        }}>
            <div style={{ fontSize: 11, fontWeight: 700, color: T.ink, marginBottom: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {title}
            </div>
            <div style={{ fontSize: 10, color: T.inkMuted, marginTop: 2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {job.durationHrs}h · {fmt12(job.start + job.durationHrs)}{under ? ` · ${under}` : ''}
            </div>
        </div>
    );
};

// Assign lanes to jobs so overlapping jobs stack vertically instead of painting over each other.
// Returns an array of { job, lane } in the same order as the input jobs array.
function assignLanes(jobs) {
    // Sort by start time so earlier jobs get lower lanes
    const sorted = [...jobs].sort((a, b) => (a.start || 0) - (b.start || 0));
    const lanes = []; // lanes[i] = end time of last job in lane i
    const result = new Map();

    for (const job of sorted) {
        const jobEnd = (job.start || 0) + (job.durationHrs || 0);
        let placed = false;
        for (let l = 0; l < lanes.length; l++) {
            if (lanes[l] <= (job.start || 0)) {
                lanes[l] = jobEnd;
                result.set(job.id, l);
                placed = true;
                break;
            }
        }
        if (!placed) {
            result.set(job.id, lanes.length);
            lanes.push(jobEnd);
        }
    }
    return { laneMap: result, laneCount: Math.max(1, lanes.length) };
}

// ── DISPATCH BOARD VIEW ───────────────────────────────────────────────────────
// A board with no technician to draw a row for: none yet, or none the filters leave (state §0.445).
const NoRows = ({ words }) => (
    <div style={{ padding: 24, fontSize: 13, color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic' }}>{words}</div>
);

// allJobs: every loaded job, for the hours — `jobs` is what the filters left of the day (state §0.444).
const BoardView = ({ jobs, allJobs = jobs, techs, noRows, skills, blocks, blockTypes, dateStr, onJobClick }) => {
    const COL_W  = 80;
    const RAIL_W = 220;
    const LANE_H = 56; // must match TimelineBlock
    const MIN_ROW_H = LANE_H; // single-lane row height

    const assignedJobs   = jobs.filter(j => j.start != null && (j.assignedTechIds || []).length > 0);
    const unassignedJobs = jobs.filter(isUnscheduled);

    // Pre-compute lane assignments per tech
    const techLanes = useMemo(() => {
        const map = {};
        techs.forEach(tech => {
            const tj = assignedJobs.filter(j => (j.assignedTechIds || []).includes(tech.id));
            map[tech.id] = assignLanes(tj);
        });
        return map;
    }, [assignedJobs, techs]);

    const techConflicts = useMemo(() => {
        const conflicts = new Set();
        techs.forEach(tech => {
            const techJobs = assignedJobs.filter(j => !jobIsOver(j) && (j.assignedTechIds || []).includes(tech.id));
            for (let i = 0; i < techJobs.length; i++) {
                for (let j = i + 1; j < techJobs.length; j++) {
                    const a = techJobs[i], b = techJobs[j];
                    const ae = a.start + a.durationHrs, be = b.start + b.durationHrs;
                    if (a.start < be && ae > b.start) {
                        conflicts.add(a.id); conflicts.add(b.id);
                    }
                }
            }
        });
        return conflicts;
    }, [assignedJobs, techs]);

    const hoursOf          = new Map(techs.map(t => [t.id, hoursInWeek(allJobs, t.id, dateStr)]));   // the week of the day shown
    const overHours        = new Set(techs.filter(t => hoursOf.get(t.id) > (t.hoursCap || 40)).map(t => t.id));
    const urgentUnassigned = unassignedJobs.filter(j => URGENT_PRIORITIES.includes(j.priority)).length;
    const overbookings     = techConflicts.size;   // the jobs that overlap another (state §0.444: it said 1, however many)

    return (
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            {/* Alert strip */}
            {(overbookings > 0 || urgentUnassigned > 0) && (
                <div style={{ background: `${T.danger}14`, borderBottom: `1px solid ${T.danger}40`,
                    padding: '6px 16px', display: 'flex', gap: 16, alignItems: 'center', flexShrink: 0 }}>
                    {overbookings > 0 && (
                        <span style={{ fontSize: 12, color: T.danger, fontWeight: 600, fontFamily: T.sans, display: 'flex', alignItems: 'center', gap: 5 }}>
                            ⚠ {overbookings} job{overbookings === 1 ? '' : 's'} overbooked — review schedule
                        </span>
                    )}
                    {urgentUnassigned > 0 && (
                        <span style={{ fontSize: 12, color: T.danger, fontWeight: 600, fontFamily: T.sans, display: 'flex', alignItems: 'center', gap: 5 }}>
                            ● {urgentUnassigned} urgent unassigned
                        </span>
                    )}
                </div>
            )}

            <div style={{ display: 'flex', flex: 1, overflow: 'hidden' }}>
                {/* Left rail — unassigned jobs */}
                <div style={{ width: RAIL_W, flexShrink: 0, borderRight: `1px solid ${T.border}`,
                    display: 'flex', flexDirection: 'column', background: T.bg, overflow: 'hidden' }}>
                    <div style={{ padding: '10px 12px', borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.7, fontFamily: T.sans }}>
                            Unassigned · {unassignedJobs.length}
                        </div>
                    </div>
                    <div style={{ flex: 1, overflowY: 'auto', padding: '10px 10px' }}>
                        {unassignedJobs.length === 0 ? (
                            <div style={{ fontSize: 12, color: T.inkMuted, textAlign: 'center', padding: '2rem 0', fontStyle: 'italic', fontFamily: T.sans }}>
                                All jobs assigned ✓
                            </div>
                        ) : unassignedJobs.map(j => (
                            <UnassignedCard key={j.id} job={j} skills={skills} onClick={() => onJobClick(j)}/>
                        ))}
                    </div>
                </div>

                {/* Timeline grid */}
                <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
                    {/* Hour header */}
                    <div style={{ display: 'flex', flexShrink: 0, borderBottom: `1px solid ${T.border}`,
                        background: T.surface, position: 'sticky', top: 0, zIndex: 3 }}>
                        <div style={{ width: 190, flexShrink: 0, borderRight: `1px solid ${T.border}` }}/>
                        {DSP_HOURS.map(h => (
                            <div key={h} style={{ width: COL_W, flexShrink: 0, padding: '6px 0',
                                textAlign: 'center', fontSize: 11, fontWeight: 600, color: T.inkMuted,
                                fontFamily: T.sans, borderRight: `1px solid ${T.border}` }}>
                                {fmt12(h)}
                            </div>
                        ))}
                    </div>

                    {techs.length === 0 && <NoRows words={noRows}/>}

                    {/* Tech rows — height expands to fit lane count */}
                    {techs.map(tech => {
                        const techJobs  = assignedJobs.filter(j => (j.assignedTechIds || []).includes(tech.id));
                        const { laneMap, laneCount } = techLanes[tech.id] || { laneMap: new Map(), laneCount: 1 };
                        const rowH = Math.max(MIN_ROW_H, laneCount * LANE_H);
                        const over = overHours.has(tech.id);
                        // Availability for the day on screen: no shift = not rostered,
                        // an all-day block = out. Both shade the whole lane so a
                        // dispatcher never drops a job onto someone who is away.
                        const dayShift  = dateStr ? shiftForDate(tech, dateStr) : null;
                        const dayBlocks = dateStr ? blocksOnDate(blocks, tech.id, dateStr) : [];
                        const allDayOff = dayBlocks.find(b => b.allDay !== false);
                        const offLabel  = allDayOff
                            ? blockTypeLabel(blockTypes, allDayOff.blockType)
                            : (dateStr && !dayShift ? 'Not rostered' : null);
                        return (
                            <div key={tech.id} style={{ display: 'flex', borderBottom: `1px solid ${T.border}`,
                                height: rowH, flexShrink: 0, background: T.surface,
                                ...(over ? { boxShadow: `inset 3px 0 0 ${T.danger}` } : {}) }}>
                                {/* Tech header cell */}
                                <div style={{ width: 190, flexShrink: 0, borderRight: `1px solid ${T.border}`,
                                    padding: '8px 10px', display: 'flex', alignItems: 'center', gap: 8,
                                    background: T.surface, position: 'sticky', left: 0, zIndex: 2 }}>
                                    <Avatar name={tech.name} size={30}/>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontSize: 12, fontWeight: 700, color: T.ink, fontFamily: T.sans,
                                            display: 'flex', alignItems: 'center', gap: 4 }}>
                                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tech.name}</span>
                                            <span style={{ fontSize: 9, color: T.inkMuted, fontWeight: 600, flexShrink: 0 }}>{tech.license || '—'}</span>
                                            {offLabel && (
                                                <span style={{ fontSize: 8.5, fontWeight: 700, padding: '1px 5px', borderRadius: 8,
                                                    background: `${T.warn}1e`, color: T.warn, flexShrink: 0, whiteSpace: 'nowrap' }}>
                                                    {offLabel}
                                                </span>
                                            )}
                                        </div>
                                        <div style={{ fontSize: 9.5, color: T.inkMuted, marginTop: 1, fontFamily: T.sans,
                                            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                            {(tech.dispatchSkills || []).slice(0, 3).map(id => skillNameIn(skills, id)).join(' · ')}
                                        </div>
                                        <div style={{ marginTop: 3 }}>
                                            <HoursBar used={hoursOf.get(tech.id)} cap={tech.hoursCap || 40}/>
                                        </div>
                                    </div>
                                </div>

                                {/* Hour cells + job blocks */}
                                <div style={{ position: 'relative', display: 'flex', flex: 1 }}>
                                    {DSP_HOURS.map(h => {
                                        // Hours outside the shift, or covered by time off, are shaded.
                                        const outside = dateStr && (!dayShift || h < hhToNum(dayShift.start) || h >= hhToNum(dayShift.end));
                                        const partial = !allDayOff && dayBlocks.some(b =>
                                            b.allDay === false && b.startTime && b.endTime &&
                                            h < hhToNum(b.endTime) && (h + 1) > hhToNum(b.startTime));
                                        return (
                                            <div key={h} style={{ width: COL_W, flexShrink: 0, height: '100%',
                                                borderRight: `1px solid ${T.border}`, position: 'relative',
                                                background: allDayOff || outside ? `${T.borderStrong}44`
                                                    : partial ? `${T.warn}18` : 'transparent' }}/>
                                        );
                                    })}
                                    {techJobs.map(j => (
                                        <TimelineBlock key={j.id} job={j} conflict={techConflicts.has(j.id)}
                                            colWidth={COL_W} onClick={() => onJobClick(j)}
                                            lane={laneMap.get(j.id) || 0}
                                            laneCount={laneCount}/>
                                    ))}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </div>
    );
};

// ── CREW BUILDER VIEW ─────────────────────────────────────────────────────────
// Queue sort. These three were rendered as spans with a hardcoded `i === 0`
// highlight and no onClick — decorative, never wired.
const QUEUE_SORTS = {
    Priority: (a, b) => (PRIORITY_RANK[normalisePriority(b.priority)] ?? 1) - (PRIORITY_RANK[normalisePriority(a.priority)] ?? 1),
    // Undated jobs sort last rather than leading the list.
    Date:     (a, b) => (a.scheduledDate || '9999-12-31').localeCompare(b.scheduledDate || '9999-12-31'),
    Value:    (a, b) => (b.value || 0) - (a.value || 0),
};

// ── Next step after choosing a crew (§0.115) ─────────────────────────────────
// Jeff added a technician and never saw the Schedule crew button — the action
// bar sat below the fold of a 40" monitor. The moment a slot is filled this card
// asks, at the top of the panel where the eye already is: schedule now, or hold
// the crew for Mass-schedule next week. Module scope, data as props.
const CrewNextStep = ({ crewNames, addedCount, crewSlots, held, dateStr, onDate, time, onTime, onScheduleNow, onHold, onClear, saving }) => {
    const more = Math.max(0, crewSlots - addedCount);
    const names = crewNames.join(', ');
    return (
        <div role="region" aria-label="Next step" style={{ margin: '0 0 14px', padding: '12px 14px', background: T.surface,
            border: `2px solid ${held ? T.ok : T.ink}`, borderRadius: T.r + 2 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: T.ink, marginBottom: 4 }}>
                {held ? `Crew held for group schedule — ${names}` : `Crew chosen — ${names}`}
                <span style={{ fontSize: 11.5, fontWeight: 500, color: T.inkMid, marginLeft: 8 }}>
                    {addedCount} of {crewSlots}{more ? ` · ${more} more needed, or schedule with ${addedCount}` : ''}
                </span>
            </div>
            <div style={{ fontSize: 12, color: T.inkMid, marginBottom: 10 }}>
                {held
                    ? 'Saved without a time. Pick a date and start to schedule now, or leave it for Mass-schedule next week.'
                    : 'Nothing is saved yet. Schedule now, or hold this crew for the group schedule.'}
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: T.inkMid }}>Date
                    <input type="date" value={dateStr} onChange={e => onDate(e.target.value)}
                        style={{ padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}/>
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: T.inkMid }}>Start
                    <div style={{ width: 132 }}>
                        <TimeDropdown value={time} onChange={onTime} stepMinutes={30} ariaLabel="Next step start time"/>
                    </div>
                </div>
                <button disabled={saving} onClick={onScheduleNow}
                    style={{ padding: '7px 16px', background: saving ? T.borderStrong : T.ink, color: '#fbf8f3', border: 'none',
                        borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: saving ? 'default' : 'pointer', fontFamily: T.sans }}>
                    {saving ? 'Saving…' : 'Schedule now'}
                </button>
                {!held && (
                    <button disabled={saving} onClick={onHold}
                        style={{ padding: '7px 14px', background: T.surface, color: T.ink, border: `1px solid ${T.borderStrong}`,
                            borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: saving ? 'default' : 'pointer', fontFamily: T.sans }}>
                        Wait for group schedule
                    </button>
                )}
                <button disabled={saving} onClick={onClear}
                    style={{ padding: '7px 10px', background: 'transparent', color: T.inkMuted, border: 'none', fontSize: 12, cursor: 'pointer', fontFamily: T.sans }}>
                    {held ? 'Release crew' : 'Clear crew'}
                </button>
            </div>
        </div>
    );
};

// allJobs and allTechs: every loaded one, for who is busy and what is reserved — the filters decide only what is offered
// (state §0.444: a job the filters hid was booked over). filterWords: the filters in force, said above the queue.
const CrewBuilderView = ({ jobs, allJobs = jobs, techs, allTechs, filterWords = '', onClearFilters, skills, equipUnits = [], vehicles = [], blocks, blockTypes, licenses, selectedJobId, onSelectJob, onBack, onScheduled, onHeld, onAdopt, kept, onCreateBridgeJob, onOpenJob }) => {
    const [queueSort, setQueueSort] = useState('Priority');
    // The list is what its heading says (Jeff, 11 Sep: "Doesn't it make more
    // sense to only show unscheduled jobs under that list"): jobs still to
    // schedule, nothing else. A first cut also listed a scheduled job opened here
    // from the board; Jeff saw it join the list and called it a bug — a scheduled
    // job now opens its record in Jobs (handleJobClick), so a selection that
    // points at a scheduled job is ignored here. The default selection is the
    // first job to schedule; none leaves the builder's "Select a job" state.
    const chosen = jobs.find(j => j.id === selectedJobId);
    const selectedJob = (chosen && isUnscheduled(chosen)) ? chosen : (jobs.find(isUnscheduled) || null);
    const sortedQueue = useMemo(() => jobs.filter(isUnscheduled).sort(QUEUE_SORTS[queueSort] || QUEUE_SORTS.Priority), [jobs, queueSort]);
    const [addedTechs, setAddedTechs] = useState({});
    // Pending override: { asked: [{ tech, blockers }], at, schedule }. Assigning a blocked technician is a
    // deliberate act (licence, expired cert, over-hours, double-booking), so it
    // takes a confirmation that names the blockers rather than a single click. `schedule`: asked by Schedule now, which
    // goes on once accepted; otherwise by a card's Override, which adds the technician.
    const [overridePrompt, setOverridePrompt] = useState(null);
    // What was accepted, by technician: the blockers, and the date and start they were accepted for (state §0.444).
    // Schedule now asks about any other — a held technician off or booked that day passed unasked and unrecorded.
    const accepted = useRef({});
    const acceptBlockers = (asked, at) => asked.forEach(({ tech, blockers }) => {
        const had = accepted.current[tech.id];
        accepted.current[tech.id] = { at, blockers: had?.at === at ? [...had.blockers, ...blockers] : blockers };
    });
    const [scheduleTime,   setScheduleTime]   = useState('');   // 'HH:MM'
    const [scheduleDate,   setScheduleDate]   = useState('');   // 'YYYY-MM-DD'
    const [scheduleError,  setScheduleError]  = useState('');
    // "Scheduled — …" after a successful write. The job leaves the unscheduled
    // list and the selection clears, so without this the dispatcher saw nothing
    // happen; with "+ Add" reading as done, the difference between a filled slot
    // and a saved schedule was invisible (state §0.114). Timed, not tied to the
    // selection, because the selection moves to the next job on success.
    const [scheduleNotice, setScheduleNotice] = useState('');
    const noticeTimer = useRef(null);
    const showNotice = (text) => {
        if (noticeTimer.current) clearTimeout(noticeTimer.current);
        setScheduleNotice(text);
        noticeTimer.current = setTimeout(() => setScheduleNotice(''), 10000);
    };
    useEffect(() => () => { if (noticeTimer.current) clearTimeout(noticeTimer.current); }, []);
    const [saving, setSaving] = useState(false);
    // A press refused because the job moved (state §0.289, the review): the picks and the start are the job's again — kept,
    // they stood as the member's own over another member's crew, and the next press wrote them back.
    const [reseed, setReseed] = useState(0);
    useEffect(() => { setScheduleDate(''); }, [reseed]);   // the day chosen too: beside the job's new start it was a time nobody chose
    // "Assign anyway?" closes on Escape as its Cancel does (state §0.231).
    useLocalLayer(!!overridePrompt, { onClose: () => setOverridePrompt(null) });

    useEffect(() => {
        const sel = selectedJob;
        // A crew held for the group schedule (§0.115) comes back as the added
        // crew, so the dispatcher sees who was chosen instead of an empty list.
        const held = sel && sel.start == null ? (sel.assignedTechIds || []) : [];
        setAddedTechs(Object.fromEntries(held.map(id => [id, true])));
        // The job's preferred start (Jobs → Preferred start time, §0.112) seeds
        // the builder's Start, so a dispatcher who set one is not asked again.
        setScheduleTime(sel?.scheduledStart || '');
        accepted.current = {};   // another job, another question
    }, [selectedJob?.id, reseed]);   // eslint-disable-line react-hooks/exhaustive-deps

    const candidates = useMemo(() => {
        if (!selectedJob) return [];
        return techs
            .map(t => ({ tech: t, ...scoreTech(t, selectedJob, allJobs, skills, { blocks, blockTypes, licenses, vehicles, dateStr: scheduleDate || selectedJob.scheduledDate,
                start: scheduleTime ? hhToNum(scheduleTime) : (selectedJob.start ?? null) }) }))
            .filter(c => c.score >= 50)
            // Blocked candidates sort below every clean one regardless of score.
            // Score answers "how good a fit is this?"; blockers answer "may this
            // person work this job at all?" — a tech who is close by and free can
            // out-score a qualified one, which put an ineligible tech at the top.
            .sort((a, b) => {
                const aBlocked = a.blockers.length > 0, bBlocked = b.blockers.length > 0;
                if (aBlocked !== bBlocked) return aBlocked ? 1 : -1;
                return b.score - a.score;
            })
            .slice(0, 5);
    }, [selectedJob, techs, allJobs, skills, blocks, blockTypes, licenses, scheduleDate, scheduleTime]);

    // Full roster, independent of the board filters, so the preference note can
    // tell "filtered out of this view" apart from "not on the roster".
    const roster = (allTechs && allTechs.length) ? allTechs : techs;
    const crewNameOf = (id) => techNameIn(roster, id);   // a crew member the filter hides is named too (state §0.443: by raw id, the Audit log's entry with it)

    // Why the customer's preferred technician is not the top suggestion. The
    // preference is worth 7 points and never blocks, so without this the tech
    // the customer asked for is quietly out-ranked with no explanation.
    const preferredNote = useMemo(() => {
        if (!selectedJob || !selectedJob.preferredTechId) return null;
        const pt = roster.find(t => t.id === selectedJob.preferredTechId);
        if (!pt) return { tone: 'warn', text: 'The preferred technician on this customer is not in your technicians.' };

        const topId = candidates[0]?.tech.id;
        if (topId === pt.id) return null;

        const inPool = techs.some(t => t.id === pt.id);
        if (!inPool) return { tone: 'muted', text: `${pt.name} is preferred by this customer but is hidden by the current board filter.` };

        const s = scoreTech(pt, selectedJob, allJobs, skills,
            { blocks, blockTypes, licenses, vehicles, dateStr: scheduleDate || selectedJob.scheduledDate });
        if (s.blockers.length) return { tone: 'warn', text: `${pt.name} is preferred by this customer but is blocked — ${s.blockers.join('; ')}.` };
        if (!candidates.some(c => c.tech.id === pt.id)) return { tone: 'muted', text: `${pt.name} is preferred by this customer but did not reach the shortlist (match ${s.score}).` };
        return { tone: 'muted', text: `${pt.name} is preferred by this customer; another technician scores higher on this job.` };
    }, [selectedJob, roster, techs, candidates, allJobs, skills, blocks, blockTypes, licenses, scheduleDate]);

    // Live equipment read for the job on screen, so the shortage is visible while
    // the dispatcher is still choosing a date rather than only on the failed save.
    const equipNote = useMemo(() => {
        if (!selectedJob) return null;
        const dateStr = scheduleDate || selectedJob.scheduledDate || '';
        if (!dateStr) return null;
        const probe = scheduleTime
            ? { start: hhToNum(scheduleTime), durationHrs: selectedJob.durationHrs }
            : null;
        const conf = equipmentConflicts(selectedJob, allJobs, equipUnits, dateStr, probe);
        if (!conf.length) return null;
        return conf.map(describeConflict).join('; ');
    }, [selectedJob, allJobs, equipUnits, scheduleDate, scheduleTime]);

    // Persist the crew and record the assignment. The lead is the first tech
    // added; the rest become coTechIds (the schema is singular + co-techs, and
    // the read mapping already collapses both back into assignedTechIds).
    // Any tech added despite blockers is named in the audit detail — that is the
    // point of gating the override behind a confirmation.
    const handleSchedule = async () => {
        const addedIds = Object.entries(addedTechs).filter(([, v]) => v).map(([k]) => k);
        if (!selectedJob || addedIds.length === 0) return;
        const refuse = (why) => setScheduleError(`Not scheduled — ${why}`);   // here, not on the banner: it is the hold's too (state §0.445)
        const dateStr = scheduleDate || selectedJob.scheduledDate || '';
        if (!dateStr)      { refuse('Set a date before scheduling.'); return; }
        if (!scheduleTime) { refuse('Set a start time before scheduling.'); return; }

        // Partial-day time off and shift bounds can only be checked once a start
        // time exists, so this is the last gate before the write.
        const [vh, vm] = scheduleTime.split(':').map(Number);
        const startNum = vh + vm / 60;
        const endNum   = startNum + (selectedJob.durationHrs || 2);
        // Everyone on the crew, a held one the filters hide too — against the whole roster (state §0.444: one this view
        // did not hold was passed over).
        for (const id of addedIds) {
            const t = roster.find(x => x.id === id);
            if (!t) { refuse(`${crewNameOf(id)} is on this job’s crew. Take the crew off and choose again.`); return; }
            const shift = shiftForDate(t, dateStr);
            if (shift && (startNum < hhToNum(shift.start) || endNum > hhToNum(shift.end))) {
                refuse(`${t.name} works ${shift.start}–${shift.end} that day — the job runs outside their shift.`);
                return;
            }
            const clash = blocksOnDate(blocks, id, dateStr)
                .filter(b => b.allDay === false && b.startTime && b.endTime)
                .find(b => startNum < hhToNum(b.endTime) && endNum > hhToNum(b.startTime));
            if (clash) {
                refuse(`${t.name} is out (${blockTypeInWords(blockTypes, clash.blockType)}) ${clash.startTime}–${clash.endTime} that day.`);
                return;
            }
        }

        // Equipment is a job-level constraint, not a per-technician one — every
        // candidate would carry the identical blocker — so it gates here, where
        // the start time that defines the overlap window is finally known.
        // A bridge row has no dispatch_jobs record, so the PUT below would 404.
        // Previously it reached the endpoint and failed with a bare HTTP error;
        // now it says what to do instead.
        if (selectedJob.isBridge) {
            refuse('This is a won opportunity, not a job yet. Use "Create job" on it first.');
            return;
        }

        const eqConf = equipmentConflicts(selectedJob, allJobs, equipUnits, dateStr,
            { start: startNum, durationHrs: selectedJob.durationHrs });
        if (eqConf.length) {
            refuse(`Equipment unavailable — ${eqConf.map(describeConflict).join('; ')}.`);
            return;
        }

        // One unit of each required kind, reserved for this job at this time (§0.116).
        const reservedUnits = pickEquipmentFor(
            selectedJob.equipCategories, equipUnits,
            overlappingRivals(selectedJob, allJobs, dateStr, { start: startNum, durationHrs: selectedJob.durationHrs })).picked;

        // What stands against each of them on this day at this start, by the card's own rule (state §0.444): not rostered,
        // out, already booked, over hours, the licence, on leave. Any not accepted for this day and start is asked first.
        const at = `${dateStr} ${scheduleTime}`;
        const judged = addedIds.map(id => roster.find(x => x.id === id)).map(tech => ({ tech,
            blockers: scoreTech(tech, selectedJob, allJobs, skills, { blocks, blockTypes, licenses, vehicles, dateStr, start: startNum }).blockers }))
            .filter(c => c.blockers.length > 0);
        const asked = judged.filter(({ tech, blockers }) => {
            const had = accepted.current[tech.id];
            return !had || had.at !== at || !blockers.every(b => had.blockers.includes(b));
        });
        setScheduleError('');
        if (asked.length) { setOverridePrompt({ asked, at, schedule: true }); return; }

        setScheduleNotice('');
        setSaving(true);
        try {
            const [leadId, ...coIds] = addedIds;
            const durMin   = Math.round((selectedJob.durationHrs || 2) * 60);
            const [hh, mm] = scheduleTime.split(':').map(Number);
            const endMins  = hh * 60 + mm + durMin;
            const endStr   = `${String(Math.floor(endMins / 60) % 24).padStart(2, '0')}:${String(endMins % 60).padStart(2, '0')}`;

            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            // Only what the schedule changes from the job as this screen holds it, the status it moves from named (state
            // §0.286): a screen behind another member's move is refused, never writing its copy back.
            const sent = await pressJob({ id: selectedJob.id, base: selectedJob._raw, kept, put: putJob(selectedJob.id), forbidden: 'Your role cannot schedule jobs.', still: () => stillOrg(askedOrg),
                bodyOf: (base) => jobChanges(base, scheduleFields({ leadId, coIds, date: dateStr, start: scheduleTime, end: endStr, units: reservedUnits }), selectedJob.id, { checkStatus: true }) });
            if (!stillOrg(askedOrg)) return;
            if (sent.kind === 'stale') {
                // The job moved since this screen read it: the job as stored takes its place, the words said, naming it — the
                // queue may move on from it while the words stay.
                onAdopt(sent.job, sent.location); setReseed(n => n + 1);
                throw refusalError(`${selectedJob.title || selectedJob.customer}: ${sent.words}`, true);
            }

            // Blockers ignored by an explicit override, named for the audit trail: every one accepted above, by member —
            // a held technician's too (state §0.444: it read the shortlist's five).
            const overridden = judged.map(c => `${c.tech.name}: ${c.blockers.join('; ')}`);
            const crewNames = addedIds.map(crewNameOf);

            // The parent owns jobs state and the audit logger.
            onScheduled({
                jobId:     selectedJob.id,
                serverJob: sent.job || null,
                location:  sent.location,
                sent:      sent.body ? sentOf(sent.body) : null,   // kept as sent when the answer cannot be read (state §0.286)
                jobName:   selectedJob.title || selectedJob.customer,
                techIds:   addedIds,
                crewNames,
                startHr:   hh + mm / 60,
                startTime: scheduleTime,
                startDate: dateStr,
                overridden,
                assignedEquipment: reservedUnits,
            });

            showNotice(`Scheduled — ${crewNames.join(', ')} on ${dateStr} at ${to12h(scheduleTime) || scheduleTime}.`
                + (reservedUnits.length ? ` Reserved: ${reservedUnits.map(id => unitLabel(id, equipUnits)).join(', ')}.` : '')
                + ' It is on the Job Board now.');
            setAddedTechs({});
            setScheduleTime('');
            setScheduleDate('');
        } catch (e) {
            // An answer that proves nothing may have scheduled it (state §0.263, the unknown-save rule): said so, the picks kept.
            const said = thrownSaid(e, 'The job', 'scheduled');
            if (unknownOf(e)) setScheduleError(said); else refuse(said);
        } finally {
            setSaving(false);
        }
    };

    // "Wait for group schedule" (§0.115): persist the chosen crew on the job with
    // no time and the status unchanged, so it survives leaving the page and
    // Mass-schedule next week places exactly these people. Release undoes it.
    const writeHeldCrew = async (ids) => {
        if (!selectedJob) return;
        const refuse = (why) => setScheduleError(`${ids.length ? 'Not held' : 'Not released'} — ${why}`);
        if (selectedJob.isBridge) {
            refuse('This is a won opportunity, not a job yet. Use "Create job" on it first.');
            return;
        }
        setScheduleError('');
        setScheduleNotice('');
        setSaving(true);
        try {
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            // Only what the hold changes, the status it moves from named (state §0.286); its units released by name.
            const sent = await pressJob({ id: selectedJob.id, base: selectedJob._raw, kept, put: putJob(selectedJob.id), forbidden: 'Your role cannot schedule jobs.', still: () => stillOrg(askedOrg),
                bodyOf: (base) => jobChanges(base, heldCrewFields(ids), selectedJob.id, { checkStatus: true }) });
            if (!stillOrg(askedOrg)) return;
            if (sent.kind === 'stale') {   // as the schedule's
                onAdopt(sent.job, sent.location); setReseed(n => n + 1);
                throw refusalError(`${selectedJob.title || selectedJob.customer}: ${sent.words}`, true);
            }
            const crewNames = ids.map(crewNameOf);
            if (onHeld) onHeld({ jobId: selectedJob.id, jobName: selectedJob.title || selectedJob.customer, techIds: ids, crewNames, serverJob: sent.job || null, location: sent.location, sent: sent.body ? sentOf(sent.body) : null });
            setAddedTechs(Object.fromEntries(ids.map(id => [id, true])));
            showNotice(ids.length
                ? `Crew held — ${crewNames.join(', ')}. The job stays in Jobs to schedule; Mass-schedule next week will place them, or come back and Schedule now.`
                : 'Held crew released. The job is back to needing a crew.');
        } catch (e) {
            const said = thrownSaid(e, ids.length ? 'The held crew' : 'The release', 'saved');   // maybe (state §0.263)
            if (unknownOf(e)) setScheduleError(said); else refuse(said);
        } finally {
            setSaving(false);
        }
    };
    const handleHoldCrew = () => writeHeldCrew(Object.entries(addedTechs).filter(([, v]) => v).map(([k]) => k));

    const crewSlots = selectedJob?.crewSize || 2;
    const addedCount = Object.values(addedTechs).filter(Boolean).length;
    const heldIds = selectedJob && selectedJob.start == null ? (selectedJob.assignedTechIds || []) : [];
    const addedIdsNow = Object.entries(addedTechs).filter(([, v]) => v).map(([k]) => k);
    const isHeld = heldIds.length > 0 && addedIdsNow.length === heldIds.length && addedIdsNow.every(id => heldIds.includes(id));
    const handleClearCrew = () => { if (isHeld) writeHeldCrew([]); else setAddedTechs({}); };
    // The day chosen for the job on screen, and the start: what the cards' hours and Day impact are of (state §0.444).
    const chosenDay = scheduleDate || selectedJob?.scheduledDate || '';
    const chosenStart = scheduleTime ? hhToNum(scheduleTime) : (selectedJob?.start ?? null);
    const shownUnder = selectedJob ? jobNames(selectedJob).under : '';

    return (
        <div style={{ display: 'flex', height: '100%', overflow: 'hidden', fontFamily: T.sans }}>
            {/* Left — job queue */}
            <div style={{ width: 260, flexShrink: 0, borderRight: `1px solid ${T.border}`,
                display: 'flex', flexDirection: 'column', background: T.bg, overflow: 'hidden' }}>
                <div style={{ padding: '10px 12px', borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 6 }}>
                        Jobs to schedule
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                        {['Priority', 'Date', 'Value'].map(l => (
                            <span key={l} onClick={() => setQueueSort(l)}
                                style={{ fontSize: 11, padding: '3px 8px', borderRadius: T.r,
                                    background: queueSort === l ? T.ink : T.surface,
                                    color: queueSort === l ? '#fbf8f3' : T.inkMid,
                                    fontWeight: 600, cursor: 'pointer', userSelect: 'none' }}>{l}</span>
                        ))}
                    </div>
                    {/* The board's filters hold here too, and their bar is the board's (state §0.444). The job on screen stays the
                        one on screen: with none picked it was the filtered list's first, and its crew went to another's. */}
                    {filterWords && (
                        <div style={{ marginTop: 8, fontSize: 11, color: T.warn, fontWeight: 600, lineHeight: 1.4 }}>
                            Filtered: {filterWords} ·{' '}
                            <button onClick={() => { if (selectedJob) onSelectJob(selectedJob.id); onClearFilters(); }}
                                style={{ padding: 0, background: 'none', border: 'none', fontSize: 11, fontWeight: 600, color: T.info, cursor: 'pointer', fontFamily: T.sans }}>
                                Clear
                            </button>
                        </div>
                    )}
                </div>
                <div style={{ flex: 1, overflowY: 'auto', padding: '8px 10px' }}>
                    {sortedQueue.map(j => {
                        const pc = prioColor(j.priority);
                        const { title, under } = jobNames(j);
                        const isSel = j.id === selectedJob?.id;
                        // Each side by itself: a changed `border` shorthand overwrote the
                        // priority edge when a job was selected (state §0.179).
                        const edge = `1.5px solid ${isSel ? T.goldInk : T.border}`;
                        return (
                            <div key={j.id} onClick={() => { if (!saving) onSelectJob(j.id); }}   // held while a press is out: its answer seeds the picks of the job shown
                                style={{ padding: '10px 12px', marginBottom: 6,
                                    background: T.surface, borderRadius: T.r, cursor: saving ? 'default' : 'pointer',
                                    borderTop: edge, borderRight: edge, borderBottom: edge,
                                    borderLeft: `4px solid ${pc}`,
                                    boxShadow: isSel ? '0 2px 8px rgba(42,38,34,0.08)' : 'none' }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginBottom: 4 }}>
                                    <span style={{ fontSize: 9.5, fontWeight: 700, padding: '1px 6px', borderRadius: 999,
                                        background: `${pc}22`, color: pc, textTransform: 'uppercase', letterSpacing: 0.5 }}>
                                        {j.priority}
                                    </span>
                                    <span style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, flex: 1,
                                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={title}>
                                        {title}
                                    </span>
                                    <span style={{ fontFamily: T.serif, fontStyle: 'italic', fontSize: 13, fontWeight: 700, color: T.ink }}>
                                        ${((j.value || 0)/1000).toFixed(1)}k
                                    </span>
                                </div>
                                {under && <div style={{ fontSize: 11.5, color: T.inkMid, marginBottom: 5 }}>{under}</div>}
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 3, marginBottom: 5 }}>
                                    <SkillPills ids={j.needSkills} skills={skills}/>
                                </div>
                                <div style={{ fontSize: 10.5, color: T.inkMid, display: 'flex', gap: 6 }}>
                                    <span>◷ {j.window}</span>
                                    <span style={{ color: T.inkMuted }}>·</span>
                                    <span>{crewLine(j, true)}</span>
                                    {/* Click-through to the job record (Jeff: "these are static right now"). The
                                        card itself still SELECTS the job for the builder; this opens it in Jobs. */}
                                    {onOpenJob && !j.isBridge && (
                                        <span onClick={e => { e.stopPropagation(); onOpenJob(j.id); }} title="Open the job record"
                                            style={{ marginLeft: 'auto', color: T.info, fontWeight: 600, cursor: 'pointer' }}>
                                            Open →
                                        </span>
                                    )}
                                    {/* A won opportunity has no record to open; the job is created
                                        from it, and its details are edited in that form. */}
                                    {onCreateBridgeJob && j.isBridge && (
                                        <span onClick={e => { e.stopPropagation(); onCreateBridgeJob(j); }} title="Create the job from this won opportunity"
                                            style={{ marginLeft: 'auto', color: T.info, fontWeight: 600, cursor: 'pointer' }}>
                                            Create job →
                                        </span>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Center — crew builder */}
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden', background: T.bg }}>
                {selectedJob ? (
                    <>
                        {/* Selected job header */}
                        <div style={{ padding: '14px 18px', background: T.surface,
                            borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 8 }}>
                                <span style={{ fontSize: 10, fontWeight: 700, padding: '2px 9px', borderRadius: 999,
                                    background: `${prioColor(selectedJob.priority)}22`, color: prioColor(selectedJob.priority),
                                    textTransform: 'uppercase', letterSpacing: 0.6 }}>
                                    {selectedJob.priority}
                                </span>
                                <span onClick={() => { if (onOpenJob && !selectedJob.isBridge) onOpenJob(selectedJob.id); }}
                                    title={selectedJob.isBridge ? undefined : 'Open the job record'}
                                    style={{ fontSize: 17, fontWeight: 700, color: T.ink, cursor: (onOpenJob && !selectedJob.isBridge) ? 'pointer' : 'default' }}>
                                    {jobNames(selectedJob).title}
                                </span>
                                <span style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.mono }}>{selectedJob.id}</span>
                                {onOpenJob && !selectedJob.isBridge && (
                                    <button onClick={() => onOpenJob(selectedJob.id)} title="Open the job record to edit its details"
                                        style={{ padding: '3px 10px', background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r,
                                            fontSize: 11, fontWeight: 600, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                                        Edit job →
                                    </button>
                                )}
                                {/* Jeff (11 Sep): "I can't edit the selected job beyond scheduling" — on a
                                    won opportunity there is nothing to edit yet; creating the job is where
                                    its details are filled in, so the button sits where Edit job would. */}
                                {onCreateBridgeJob && selectedJob.isBridge && (
                                    <button onClick={() => onCreateBridgeJob(selectedJob)} title="Create the job from this won opportunity and fill in its details"
                                        style={{ padding: '3px 10px', background: T.ink, color: '#fbf8f3', border: 'none', borderRadius: T.r,
                                            fontSize: 11, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                        Create job →
                                    </button>
                                )}
                                <span style={{ flex: 1 }}/>
                                <span style={{ fontFamily: T.serif, fontStyle: 'italic', fontSize: 22, fontWeight: 700, color: T.ink }}>
                                    ${((selectedJob.value || 0)/1000).toFixed(1)}k
                                </span>
                            </div>
                            <div style={{ fontSize: 12, color: T.inkMid, marginBottom: 10 }}>{[shownUnder, selectedJob.address].filter(Boolean).join(' · ')}</div>
                            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 10, marginBottom: 10 }}>
                                {[
                                    { l: 'Window',      v: selectedJob.window },
                                    { l: 'Crew size',   v: selectedJob.crewSize > 0 ? `${selectedJob.crewSize} tech${selectedJob.crewSize > 1 ? 's' : ''}` : 'Not set' },
                                    { l: 'Duration',    v: selectedJob.durationHrs > 0 ? `${selectedJob.durationHrs}h` : 'Not set' },
                                    { l: 'Min license', v: selectedJob.minLicense || 'Not set' },
                                    { l: 'Vehicle',     v: selectedJob.requiredVehicleType ? labelise(selectedJob.requiredVehicleType) : 'Any' },
                                    { l: 'Preferred',   v: selectedJob.preferredTechId ? roster.find(t => t.id === selectedJob.preferredTechId)?.name?.split(' ')[0] || crewNameOf(selectedJob.preferredTechId) : '—' },
                                ].map(s => (
                                    <div key={s.l}>
                                        <div style={{ fontSize: 9.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 3 }}>{s.l}</div>
                                        <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink }}>{s.v}</div>
                                    </div>
                                ))}
                            </div>
                            <CustomerNotifyTrail job={selectedJob}/>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4, alignItems: 'center', marginTop: 10 }}>
                                <span style={{ fontSize: 10.5, fontWeight: 600, color: T.inkMid, marginRight: 4 }}>Required:</span>
                                <SkillPills ids={selectedJob.needSkills} skills={skills}/>
                                {(selectedJob.equipCategories || []).length > 0 && <>
                                    <span style={{ fontSize: 10.5, fontWeight: 600, color: T.inkMid, marginLeft: 12, marginRight: 4 }}>Equip:</span>
                                    <span style={{ fontSize: 11, color: T.inkMid }}>
                                        {(selectedJob.equipCategories || []).map((kind, ci) => {
                                            const known = (equipUnits || []).some(u => (u.category || '').trim() === kind);
                                            return <span key={kind}>{ci ? ', ' : ''}{kind}{known ? '' : <span style={{ color: T.warn, fontWeight: 600 }}> (not a kind in Vehicles &amp; equipment — remove it under Jobs)</span>}</span>;
                                        })}
                                        {(selectedJob.assignedEquipment || []).length > 0 && (
                                            <span style={{ color: T.ok, fontWeight: 600 }}> · reserved: {(selectedJob.assignedEquipment || []).map(id => unitLabel(id, equipUnits)).join(', ')}</span>
                                        )}
                                    </span>
                                </>}
                            </div>
                        </div>

                        {/* Crew suggestions */}
                        <div style={{ flex: 1, overflowY: 'auto', padding: '14px 18px' }}>
                            {scheduleError && (
                                <div role="alert" style={{ margin: '0 0 10px', padding: '10px 14px', background: 'rgba(156,58,46,0.08)',
                                    border: `1px solid ${T.danger}`, borderRadius: T.r, color: T.danger, fontSize: 12.5, fontWeight: 600, fontFamily: T.sans }}>
                                    {scheduleError}
                                </div>
                            )}
                            {scheduleNotice && !scheduleError && (
                                <div role="status" style={{ margin: '0 0 10px', padding: '10px 14px', background: 'rgba(77,107,61,0.08)',
                                    border: `1px solid ${T.ok}`, borderRadius: T.r, color: T.ok, fontSize: 12.5, fontWeight: 600, fontFamily: T.sans }}>
                                    {scheduleNotice}
                                </div>
                            )}
                            {addedCount > 0 && (
                                <CrewNextStep
                                    crewNames={addedIdsNow.map(crewNameOf)}
                                    addedCount={addedCount} crewSlots={crewSlots} held={isHeld}
                                    dateStr={scheduleDate || selectedJob.scheduledDate || ''}
                                    onDate={v => { setScheduleDate(v); setScheduleError(''); }}
                                    time={scheduleTime}
                                    onTime={v => { setScheduleTime(v || ''); setScheduleError(''); }}
                                    onScheduleNow={handleSchedule} onHold={handleHoldCrew} onClear={handleClearCrew}
                                    saving={saving}/>
                            )}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                                <span style={{ fontSize: 13, fontWeight: 700, color: T.ink }}>Suggested crew — ranked by match</span>
                                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: addedCount > 0 ? (isHeld ? T.ok : T.warn) : T.inkMid, fontWeight: addedCount > 0 ? 600 : 400 }}>
                                    {addedCount} of {crewSlots} crew slots filled{addedCount > 0 ? (isHeld ? ' — held for group schedule' : ' — not saved yet: Schedule now or Wait for group schedule above') : ''}
                                </span>
                            </div>

                            {selectedJob.isBridge && (
                                <div style={{ padding: '11px 13px', marginBottom: 12, borderRadius: T.r,
                                    background: `${T.goldInk}12`, borderLeft: `3px solid ${T.goldInk}`,
                                    display: 'flex', alignItems: 'center', gap: 12 }}>
                                    <div style={{ flex: 1, minWidth: 0, fontSize: 11.5, fontFamily: T.sans, lineHeight: 1.45, color: T.ink }}>
                                        <strong>Won opportunity — not a job yet.</strong>{' '}
                                        {selectedJob.templateName
                                            ? `Defaults shown come from the "${selectedJob.templateName}" template.`
                                            : 'No template matched, so crew, duration and licence are unset.'}
                                        {' '}Create job (beside the name above) to fill in its details and schedule it.
                                    </div>
                                </div>
                            )}

                            {equipNote && (
                                <div style={{ padding: '7px 11px', marginBottom: 12, borderRadius: T.r,
                                    fontSize: 11.5, fontFamily: T.sans, lineHeight: 1.45,
                                    background: `${T.danger}12`, borderLeft: `3px solid ${T.danger}`, color: T.ink }}>
                                    <strong>Equipment unavailable</strong> — {equipNote}. Scheduling is blocked until a unit frees up or the requirement is removed.
                                </div>
                            )}

                            {preferredNote && (
                                <div style={{ padding: '7px 11px', marginBottom: 12, borderRadius: T.r,
                                    fontSize: 11.5, fontFamily: T.sans, lineHeight: 1.45,
                                    background: preferredNote.tone === 'warn' ? `${T.warn}14` : T.surface2,
                                    borderLeft: `3px solid ${preferredNote.tone === 'warn' ? T.warn : T.borderStrong}`,
                                    color: preferredNote.tone === 'warn' ? T.ink : T.inkMid }}>
                                    {preferredNote.text}
                                </div>
                            )}

                            {candidates.length === 0 ? (
                                <div style={{ textAlign: 'center', padding: '2rem', color: T.inkMuted, fontSize: 13, fontStyle: 'italic' }}>
                                    {roster.length === 0 ? 'No techs configured. Add tech profiles in Settings → People & Teams.'
                                        : techs.length === 0 && filterWords ? `No technician matches the filter: ${filterWords}.`
                                        : 'No technician is a fit for this job.'}
                                </div>
                            ) : candidates.map((c, i) => {
                                const isAdded = addedTechs[c.tech.id];
                                // Blockers are authoritative. Previously this was score-only,
                                // so a blocked tech scoring >= 70 got the normal "+ Add"
                                // button — the warning rendered but nothing enforced it.
                                // Applies to missing skills, expired certs, over-hours and
                                // double-booking too, not just licence.
                                const canAdd = c.blockers.length === 0 && c.score >= 70;
                                return (
                                    <div key={c.tech.id} style={{ display: 'flex', alignItems: 'center', gap: 12,
                                        padding: '12px 14px', background: T.surface, borderRadius: T.r,
                                        border: `1px solid ${isAdded ? T.ok : T.border}`,
                                        marginBottom: 8,
                                        boxShadow: isAdded ? `0 0 0 1px ${T.ok}40` : 'none' }}>
                                        <div style={{ fontSize: 13, fontWeight: 700, color: T.inkMuted, width: 16, flexShrink: 0 }}>{i+1}</div>
                                        <ScoreBadge score={c.score}/>
                                        <Avatar name={c.tech.name} size={34}/>
                                        <div style={{ flex: 1, minWidth: 0 }}>
                                            <div style={{ fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 4 }}>
                                                {c.tech.name}
                                                <span style={{ fontSize: 10.5, color: T.inkMuted, fontWeight: 500, marginLeft: 8 }}>
                                                    {c.tech.license || 'No licence'} · {c.tech.vehicle ? vehicleNameIn(vehicles, c.tech.vehicle) : 'No vehicle'}
                                                </span>
                                            </div>
                                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                                                {c.why.map((w, wi) => (
                                                    <span key={wi} style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 8,
                                                        background: 'rgba(77,107,61,0.1)', color: T.ok, fontWeight: 600 }}>{w}</span>
                                                ))}
                                                {c.blockers.map((b, bi) => (
                                                    <span key={bi} style={{ fontSize: 10.5, padding: '1px 7px', borderRadius: 8,
                                                        background: 'rgba(156,58,46,0.1)', color: T.danger, fontWeight: 600 }}>⚠ {b}</span>
                                                ))}
                                            </div>
                                        </div>
                                        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 4, flexShrink: 0 }}>
                                            <span style={{ fontSize: 10, fontFamily: T.mono, color: T.inkMid }}>{hoursInWeek(allJobs, c.tech.id, chosenDay || ymd(new Date()), { except: selectedJob.id })}/{c.tech.hoursCap || 40} hrs</span>
                                            {isAdded ? (
                                                <button onClick={() => setAddedTechs(prev => ({ ...prev, [c.tech.id]: false }))} disabled={saving}
                                                    style={{ padding: '5px 12px', background: T.ok, color: '#fbf8f3', border: 'none',
                                                        borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                    ✓ Added
                                                </button>
                                            ) : canAdd ? (
                                                <button onClick={() => setAddedTechs(prev => ({ ...prev, [c.tech.id]: true }))} disabled={saving}
                                                    style={{ padding: '5px 12px', background: T.ink, color: '#fbf8f3', border: 'none',
                                                        borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                    + Add
                                                </button>
                                            ) : (
                                                // Held while a schedule saves (state §0.231): a crew changed then was wiped by the save's
                                                // success, an override with it.
                                                <button onClick={() => setOverridePrompt({ asked: [{ tech: c.tech, blockers: c.blockers }], at: `${chosenDay} ${scheduleTime}`, schedule: false })} disabled={saving}
                                                    style={{ padding: '5px 12px', background: 'transparent', color: T.warn,
                                                        border: `1px solid ${T.warn}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                    Override
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}

                            {overridePrompt && (
                                <div onClick={() => setOverridePrompt(null)}
                                    style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.45)', zIndex: 99998,
                                        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <div onClick={e => e.stopPropagation()}
                                        style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                                            padding: 20, width: 420, maxWidth: '92vw', boxShadow: '0 12px 40px rgba(0,0,0,0.22)' }}>
                                        <div style={{ fontSize: 15, fontWeight: 700, color: T.danger, fontFamily: T.sans, marginBottom: 8 }}>
                                            Assign anyway?
                                        </div>
                                        {overridePrompt.asked.map(({ tech, blockers }) => (
                                            <div key={tech.id}>
                                                <div style={{ fontSize: 13, color: T.inkMid, fontFamily: T.sans, lineHeight: 1.55, marginBottom: 12 }}>
                                                    <strong>{tech.name}</strong> does not meet the requirements for this job:
                                                </div>
                                                <ul style={{ margin: '0 0 14px 0', paddingLeft: 18 }}>
                                                    {blockers.map((b, bi) => (
                                                        <li key={bi} style={{ fontSize: 12.5, color: T.danger, fontFamily: T.sans, marginBottom: 4 }}>{b}</li>
                                                    ))}
                                                </ul>
                                            </div>
                                        ))}
                                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                                            <button onClick={() => setOverridePrompt(null)}
                                                style={{ padding: '7px 14px', background: 'transparent', color: T.inkMid,
                                                    border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                Cancel
                                            </button>
                                            <button onClick={() => {
                                                    const { asked, at, schedule } = overridePrompt;
                                                    acceptBlockers(asked, at);
                                                    setOverridePrompt(null);
                                                    if (schedule) handleSchedule();
                                                    else setAddedTechs(prev => ({ ...prev, [asked[0].tech.id]: true }));
                                                }}
                                                style={{ padding: '7px 14px', background: T.danger, color: '#fbf8f3',
                                                    border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                                                Override and assign
                                            </button>
                                        </div>
                                    </div>
                                </div>
                            )}

                            {candidates.length > 0 && (
                                <div style={{ fontSize: 12, color: T.inkMuted, marginTop: 8, lineHeight: 1.5 }}>
                                    Score = weighted match of required skills, cert status, license level, hours-this-week, distance from job, and customer preference.
                                </div>
                            )}
                        </div>

                        {/* A refused schedule — no start time, a shift or time-off clash,
                            equipment, a won-opportunity placeholder — says why in a banner
                            here, not in an 11.5px line among the controls: Jeff's first
                            crew-builder schedule was refused pre-flight and he read the
                            board as broken (state §0.111; guide §18b32). */}
                        {/* Action bar. The refusal and success banners sit at the top of the
                            crew section beside the next-step card (§0.115), not here. */}
                        <div style={{ padding: '12px 18px', borderTop: `1px solid ${T.border}`,
                            background: T.surface, flexShrink: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                            <div style={{ fontSize: 12, color: T.inkMid, flex: 1 }}>
                                {selectedJob.start != null ? `${fmt12(selectedJob.start)} – ${fmt12(selectedJob.start + selectedJob.durationHrs)}` : 'No time set'}
                                {selectedJob.preferredTechId && (
                                    <span style={{ marginLeft: 8, fontSize: 11, color: T.inkMuted }}>
                                        Preferred: {crewNameOf(selectedJob.preferredTechId)}
                                    </span>
                                )}
                            </div>
                            {addedCount > 0 && (
                                <span style={{ fontSize: 11.5, color: isHeld ? T.ok : T.warn, fontWeight: 600, fontFamily: T.sans }}>
                                    {addedCount}/{crewSlots} {isHeld ? 'held for group schedule' : 'added — not scheduled yet'}
                                </span>
                            )}
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: T.inkMid, fontFamily: T.sans }}>
                                <span>Date</span>
                                <input type="date"
                                    value={scheduleDate || selectedJob.scheduledDate || ''}
                                    onChange={e => { setScheduleDate(e.target.value); setScheduleError(''); }}
                                    style={{ padding: '6px 8px', border: `1px solid ${T.border}`, borderRadius: T.r,
                                        fontSize: 12.5, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}/>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: T.inkMid, fontFamily: T.sans }}>
                                <span>Start</span>
                                <div style={{ width: 132 }}>
                                    <TimeDropdown
                                        value={scheduleTime}
                                        onChange={v => { setScheduleTime(v || ''); setScheduleError(''); }}
                                        stepMinutes={30}
                                        ariaLabel="Crew start time"/>
                                </div>
                            </div>
                            {/* SMS is stubbed until the Twilio A2P campaign clears carrier review.
                                Scheduling persists regardless; notification is a separate step. */}
                            <button disabled title="SMS notification is not enabled yet"
                                style={{ padding: '7px 14px', background: T.surface, border: `1px solid ${T.border}`,
                                    borderRadius: T.r, fontSize: 12.5, fontWeight: 500, color: T.inkMuted, cursor: 'default', fontFamily: T.sans }}>
                                Notify techs (SMS)
                            </button>
                            <button disabled={addedCount === 0 || saving} onClick={handleSchedule}
                                style={{ padding: '7px 16px', background: (addedCount > 0 && !saving) ? T.ink : T.borderStrong,
                                    color: '#fbf8f3', border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                                    cursor: (addedCount > 0 && !saving) ? 'pointer' : 'default', fontFamily: T.sans, transition: 'background 120ms' }}>
                                {saving ? 'Scheduling…' : addedCount > 0 ? `Schedule crew (${addedCount})` : 'Schedule crew'}
                            </button>
                        </div>
                    </>
                ) : (
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1,
                        color: T.inkMuted, fontSize: 14, fontStyle: 'italic' }}>
                        Select a job from the queue to build a crew.
                    </div>
                )}
            </div>

            {/* Right rail — day impact */}
            {selectedJob && (
                <div style={{ width: 220, flexShrink: 0, borderLeft: `1px solid ${T.border}`,
                    background: T.surface, overflowY: 'auto', padding: '14px 14px' }}>
                    <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 10 }}>
                        Day Impact{chosenDay ? ` · ${fromYmd(chosenDay).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}
                    </div>
                    <div style={{ fontSize: 11, color: T.inkMid, marginBottom: 16 }}>
                        {chosenDay ? `${fmt12(7)} – ${fmt12(18)}` : 'Choose a date to see who is busy that day.'}
                    </div>
                    {chosenDay && candidates.slice(0, 3).map(c => {
                        const isAdded = addedTechs[c.tech.id];
                        return (
                            <div key={c.tech.id} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                                <span style={{ fontSize: 11, fontWeight: 600, color: T.ink, width: 28 }}>{c.tech.name.split(' ')[0].slice(0, 2)}</span>
                                <div style={{ flex: 1, height: 8, background: T.surface2, borderRadius: 2, overflow: 'hidden', position: 'relative' }}>
                                    {/* Existing jobs: that day's alone (state §0.444: every day's were drawn on it) */}
                                    {allJobs.filter(j => j.scheduledDate === chosenDay && j.id !== selectedJob.id && j.status !== 'cancelled' && (j.assignedTechIds || []).includes(c.tech.id) && j.start != null).map(j => {
                                        const left = ((j.start - 7) / 11) * 100;
                                        const width = (j.durationHrs / 11) * 100;
                                        return <div key={j.id} style={{ position: 'absolute', left: `${left}%`, width: `${width}%`, height: '100%', background: T.inkMuted, opacity: 0.5 }}/>;
                                    })}
                                    {/* Proposed */}
                                    {isAdded && chosenStart != null && (
                                        <div style={{ position: 'absolute',
                                            left: `${((chosenStart - 7) / 11) * 100}%`,
                                            width: `${(selectedJob.durationHrs / 11) * 100}%`,
                                            height: '100%', background: T.ok, opacity: 0.8 }}/>
                                    )}
                                </div>
                                {isAdded && <span style={{ fontSize: 9, color: T.ok, fontWeight: 700 }}>+</span>}
                            </div>
                        );
                    })}

                    {/* Customer history */}
                    <div style={{ borderTop: `1px solid ${T.border}`, paddingTop: 12, marginTop: 12 }}>
                        <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.7, marginBottom: 8 }}>
                            Customer History
                        </div>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, marginBottom: 4 }}>{selectedJob.customer}</div>
                        <div style={{ fontSize: 11, color: T.inkMid }}>{selectedJob.address}</div>
                    </div>
                </div>
            )}
        </div>
    );
};


// Board/CrewBuilder shape for a technician row. Hoisted to module scope so the
// Technicians editor can re-normalise a single saved row without duplicating it.
// Note this mapping intentionally drops userId, rates and notes — the board does
// not need them — which is why the editor works off the raw rows instead.
const normaliseTech = (t) => ({
    id:             t.id,
    name:           `${t.firstName} ${t.lastName}`.trim(),
    firstName:      t.firstName,
    lastName:       t.lastName,
    email:          t.email,
    phone:          t.phone,
    // The stored credential, never inferred. This used to be fabricated from
    // employmentType/skills, which silently promoted a tech with one skill to
    // Journeyman and demoted a real Master with none — while the board matched
    // job eligibility against that invented value.
    license:        t.licenseLevel || null,
    dispatchSkills: t.skills        || [],
    dispatchCerts:  t.certifications || [],
    // The weekly shift pattern itself, not just the cap derived from it. This
    // was dropped here, so every consumer of shiftForDate on the board shape
    // (scoreTech, the day board's lane shading, the time gate, the planner)
    // read a technician with a full Mon–Fri pattern as "Not rostered" on every
    // day, while Work Schedules — which reads the raw rows — showed the pattern
    // (state §0.112; Jeff: "is this not being referenced in the rostering process").
    workingHours:   t.workingHours || {},
    hoursCap:       capFromPattern(t.workingHours),
    vehicle:        t.assignedVehicleId || null,
    baseLocation:   t.homeZip || null,
    status:         t.status,
    employmentType: t.employmentType,
    avatarInitials: t.avatarInitials || `${t.firstName?.[0] || ''}${t.lastName?.[0] || ''}`.toUpperCase(),
});


// ── Week board: technician rows x 7 day columns ───────────────────────────────
// Keeps the "who is loaded" read of the day board. An hour axis does not extend
// to a week (12 columns becomes 84), so the cell is the unit instead of the hour.
// A job card DRAGS to another cell (state §0.134): another day on the same row
// moves its date; another technician's row hands that seat of the crew over;
// the parent's onMove runs the gates and the write, and moveState is its answer
// (busy / error / notice), shown in the strip above the grid. Four places take a
// drop beside the cells (state §0.444; weekDrop.js dropTargetOf says what each
// means): a technician's name, a day's header, the empty space under the last
// technician and the "Needs a crew" label.
const WeekBoardView = ({ jobs, allJobs = jobs, techs, noRows, skills, blocks, blockTypes, anchor, onJobClick, onMove, moveState, onDismiss }) => {
    const weekStart = startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const todayStr = ymd(new Date());
    const RAIL_W = 190;
    const busy = !!moveState?.busy;

    // The card in hand and the cell under it. HTML5 drag: the id travels in
    // dataTransfer for Firefox's sake; the job itself is read from props on drop.
    const [drag, setDrag] = useState(null);   // { jobId, fromTechId, fromDate }
    const [over, setOver] = useState(null);   // the key of the place under the card, one to a place
    const startDrag = (e, j, fromTechId) => {
        if (busy || j.isBridge) { e.preventDefault(); return; }
        e.dataTransfer.effectAllowed = 'move';
        try { e.dataTransfer.setData('text/plain', j.id); } catch { /* older engines */ }
        setDrag({ jobId: j.id, fromTechId, fromDate: j.scheduledDate });
    };
    const endDrag = () => { setDrag(null); setOver(null); };
    const placeHandlers = (place, key) => ({
        onDragOver: (e) => {
            if (!drag) return;
            e.preventDefault();
            e.dataTransfer.dropEffect = 'move';
            if (over !== key) setOver(key);
        },
        onDragLeave: () => { if (over === key) setOver(null); },
        onDrop: (e) => {
            e.preventDefault();
            if (!drag) return;
            const job = jobs.find(x => x.id === drag.jobId);
            endDrag();
            if (job && onMove) onMove({ job, fromTechId: drag.fromTechId, ...dropTargetOf(place, job, drag.fromTechId, drag.fromDate) });
        },
    });
    const cellKey = (techId, dateStr) => `cell|${techId || ''}|${dateStr}`;
    const cellHandlers = (techId, dateStr) => placeHandlers({ kind: 'cell', techId, date: dateStr }, cellKey(techId, dateStr));
    const cardStyle = (j, base) => ({ ...base,
        cursor: busy ? 'default' : drag ? 'grabbing' : 'grab',
        opacity: drag?.jobId === j.id ? 0.45 : 1 });
    const overStyle = (on) => on ? { outline: `2px dashed ${T.goldInk}`, outlineOffset: -2, background: `${T.gold}33` } : null;
    const dismissBtn = { padding: '3px 8px', background: 'transparent', border: `1px solid ${T.border}`,
        borderRadius: T.r, fontSize: 12, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans, lineHeight: 1 };

    return (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            {moveState?.error ? (
                <div role="alert" style={{ flexShrink: 0, display: 'flex', alignItems: 'center', gap: 10, padding: '7px 12px',
                    background: `${T.danger}12`, borderBottom: `1px solid ${T.border}`, borderLeft: `3px solid ${T.danger}` }}>
                    <span style={{ flex: 1, fontSize: 12.5, color: T.danger, fontWeight: 600, fontFamily: T.sans }}>{moveState.error}</span>
                    <button onClick={onDismiss} style={dismissBtn}>Dismiss</button>
                </div>
            ) : moveState?.notice ? (
                <div role="status" style={{ flexShrink: 0, padding: '7px 12px', fontSize: 12.5, color: T.ok, fontWeight: 600, fontFamily: T.sans,
                    background: `${T.ok}12`, borderBottom: `1px solid ${T.border}`, borderLeft: `3px solid ${T.ok}` }}>
                    {moveState.notice}
                </div>
            ) : (
                <div style={{ flexShrink: 0, padding: '5px 12px', fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans,
                    borderBottom: `1px solid ${T.border}` }}>
                    {busy ? 'Moving…' : 'Drag a job to another day to reschedule it, onto another technician’s row to hand it over, or onto “Needs a crew” to take its crew off.'}
                </div>
            )}
            <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column' }}>
            <div style={{ display: 'flex', flexShrink: 0, position: 'sticky', top: 0, zIndex: 3,
                background: T.surface, borderBottom: `1px solid ${T.border}` }}>
                <div style={{ width: RAIL_W, flexShrink: 0, borderRight: `1px solid ${T.border}` }}/>
                {days.map(d => {
                    const ds = ymd(d);
                    return (
                        <div key={ds} {...placeHandlers({ kind: 'day', date: ds }, `day|${ds}`)}
                            style={{ flex: 1, minWidth: 120, padding: '7px 0', textAlign: 'center',
                            borderRight: `1px solid ${T.border}`,
                            background: ds === todayStr ? `${T.gold}22` : 'transparent', ...overStyle(over === `day|${ds}`) }}>
                            <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, fontFamily: T.sans,
                                textTransform: 'uppercase', letterSpacing: 0.5 }}>{DOW[d.getDay()]}</div>
                            <div style={{ fontSize: 13, fontWeight: ds === todayStr ? 700 : 500, color: T.ink, fontFamily: T.sans }}>
                                {d.getDate()}
                            </div>
                        </div>
                    );
                })}
            </div>

            {techs.length === 0 && <NoRows words={noRows}/>}

            {/* Jobs with a date but no crew. Week renders jobs inside technician
                rows, so without this row an uncrewed job is invisible here while
                still showing in the month grid — the two views disagreed. A card
                here drags to another day (a date move) or onto a technician's
                row (that technician becomes its crew, held with no time). Drawn
                with no job on it too: a job dropped here gives up its crew
                (state §0.444). */}
            {(() => {
                const uncrewed = jobs.filter(j => isUnscheduled(j) && (j.assignedTechIds || []).length === 0);
                return (
                    <div style={{ display: 'flex', flexShrink: 0, borderBottom: `2px solid ${T.borderStrong}`, minHeight: 68, background: `${T.warn}0a` }}>
                        <div {...placeHandlers({ kind: 'needsCrew' }, 'needsCrew')}
                            style={{ width: RAIL_W, flexShrink: 0, borderRight: `1px solid ${T.border}`, padding: '10px 12px', ...overStyle(over === 'needsCrew') }}>
                            <div style={{ fontSize: 12.5, fontWeight: 700, color: T.warn, fontFamily: T.sans }}>Needs a crew</div>
                            <div style={{ fontSize: 10.5, fontFamily: T.mono, color: T.inkMuted }}>
                                {uncrewed.length} job{uncrewed.length === 1 ? '' : 's'}
                            </div>
                        </div>
                        {days.map(d => {
                            const ds = ymd(d);
                            const cellJobs = uncrewed.filter(j => j.scheduledDate === ds);
                            return (
                                <div key={ds} {...cellHandlers(null, ds)}
                                    style={{ flex: 1, minWidth: 120, borderRight: `1px solid ${T.border}`,
                                        padding: 5, display: 'flex', flexDirection: 'column', gap: 4, ...overStyle(over === cellKey(null, ds)) }}>
                                    {cellJobs.map(j => (
                                        <div key={j.id} onClick={() => onJobClick(j)} title={jobHover(j)}
                                            draggable={!busy && !j.isBridge}
                                            onDragStart={e => startDrag(e, j, null)} onDragEnd={endDrag}
                                            style={cardStyle(j, { padding: '4px 6px', borderRadius: T.r,
                                                background: T.surface, border: `1px dashed ${T.warn}` })}>
                                            <div style={{ fontSize: 11, fontWeight: 600, color: T.ink, fontFamily: T.sans,
                                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {jobNames(j).title}
                                            </div>
                                            <div style={{ fontSize: 10, color: T.warn, fontFamily: T.sans }}>Build crew →</div>
                                        </div>
                                    ))}
                                </div>
                            );
                        })}
                    </div>
                );
            })()}

            {techs.map(tech => {
                const techJobs = jobs.filter(j => (j.assignedTechIds || []).includes(tech.id));
                const weekHours = hoursInWeek(allJobs, tech.id, ymd(weekStart));   // every job's, not what the filters left (state §0.444)
                const cap = tech.hoursCap || 40;
                return (
                    <div key={tech.id} style={{ display: 'flex', flexShrink: 0, borderBottom: `1px solid ${T.border}`, minHeight: 68 }}>
                        <div {...placeHandlers({ kind: 'tech', techId: tech.id }, `tech|${tech.id}`)}
                            style={{ width: RAIL_W, flexShrink: 0, borderRight: `1px solid ${T.border}`,
                            padding: '10px 12px', background: T.surface, ...overStyle(over === `tech|${tech.id}`) }}>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>{tech.name}</div>
                            <div style={{ fontSize: 10.5, fontFamily: T.mono,
                                color: weekHours > cap ? T.danger : T.inkMuted }}>
                                {weekHours}/{cap} hrs
                            </div>
                        </div>
                        {days.map(d => {
                            const ds = ymd(d);
                            const cellJobs   = techJobs.filter(j => j.scheduledDate === ds);
                            const cellBlocks = blocksOnDate(blocks, tech.id, ds);
                            const cellOff    = cellBlocks.find(b => b.allDay !== false);
                            return (
                                <div key={ds} {...cellHandlers(tech.id, ds)}
                                    style={{ flex: 1, minWidth: 120, borderRight: `1px solid ${T.border}`,
                                        padding: 5, display: 'flex', flexDirection: 'column', gap: 4,
                                        background: cellOff ? `${T.borderStrong}44`
                                            : ds === todayStr ? `${T.gold}12` : 'transparent',
                                        ...overStyle(over === cellKey(tech.id, ds)) }}>
                                    {cellBlocks.map(b => {
                                        const bt = (blockTypes || []).find(t => t.id === b.blockType);
                                        const col = bt?.color || T.warn;
                                        return (
                                            <div key={b.id} style={{ padding: '2px 6px', borderRadius: T.r,
                                                background: `${col}1e`, borderLeft: `3px solid ${col}` }}>
                                                <div style={{ fontSize: 10, fontWeight: 700, color: col, fontFamily: T.sans }}>
                                                    {blockTypeLabel(blockTypes, b.blockType)}
                                                    {b.allDay === false && b.startTime ? ` ${b.startTime}–${b.endTime}` : ''}
                                                </div>
                                            </div>
                                        );
                                    })}
                                    {cellJobs.map(j => (
                                        <div key={j.id} onClick={() => onJobClick(j)} title={jobHover(j)}
                                            draggable={!busy && !j.isBridge}
                                            onDragStart={e => startDrag(e, j, tech.id)} onDragEnd={endDrag}
                                            style={cardStyle(j, { padding: '4px 6px', borderRadius: T.r,
                                                background: T.surface2, borderLeft: `3px solid ${prioColor(j.priority)}` })}>
                                            <div style={{ fontSize: 11, fontWeight: 600, color: T.ink, fontFamily: T.sans,
                                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {jobNames(j).title}
                                            </div>
                                            <div style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.mono,
                                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                {j.start != null ? fmt12(Math.floor(j.start)) : 'TBD'} · {j.durationHrs || 0}h{jobNames(j).under ? ` · ${jobNames(j).under}` : ''}
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            );
                        })}
                    </div>
                );
            })}

            {/* The space under the last row: a drop there is a drop on that day, the crew as it is (state §0.444). */}
            <div style={{ display: 'flex', flex: '1 0 60px' }}>
                <div style={{ width: RAIL_W, flexShrink: 0 }}/>
                {days.map(d => {
                    const ds = ymd(d);
                    return <div key={ds} data-day-space={ds} {...placeHandlers({ kind: 'day', date: ds }, `space|${ds}`)}
                        style={{ flex: 1, minWidth: 120, ...overStyle(over === `space|${ds}`) }}/>;
                })}
            </div>
            </div>
        </div>
    );
};

// ── Month board: calendar grid ────────────────────────────────────────────────
// Per-tech rows are unreadable at month scale, so this drops that dimension.
// The question changes from "who is free" to "how heavy is that week".
const MonthBoardView = ({ jobs, techs, anchor, onJobClick, onPickDay }) => {
    const first = startOfMonth(anchor);
    const gridStart = startOfWeek(first);
    const weeks = 6;
    const todayStr = ymd(new Date());
    const monthIdx = anchor.getMonth();

    return (
        <div style={{ flex: 1, overflow: 'auto', padding: 10 }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: 1, background: T.border }}>
                {DOW.map(d => (
                    <div key={d} style={{ background: T.surface, padding: '6px 0', textAlign: 'center',
                        fontSize: 10.5, fontWeight: 700, color: T.inkMuted, fontFamily: T.sans,
                        textTransform: 'uppercase', letterSpacing: 0.5 }}>{d}</div>
                ))}
                {Array.from({ length: weeks * 7 }, (_, i) => {
                    const d = addDays(gridStart, i);
                    const ds = ymd(d);
                    const dayJobs = jobs.filter(j => j.scheduledDate === ds);
                    const outside = d.getMonth() !== monthIdx;
                    const hours = dayJobs.reduce((sum, j) => sum + (j.durationHrs || 0), 0);
                    return (
                        <div key={ds} onClick={() => onPickDay && onPickDay(ds)}
                            style={{ background: T.surface, minHeight: 92, padding: 6, cursor: 'pointer',
                                opacity: outside ? 0.45 : 1,
                                outline: ds === todayStr ? `2px solid ${T.gold}` : 'none', outlineOffset: -2 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 4 }}>
                                <span style={{ fontSize: 12, fontWeight: ds === todayStr ? 700 : 500, color: T.ink, fontFamily: T.sans }}>
                                    {d.getDate()}
                                </span>
                                {dayJobs.length > 0 && (
                                    <span style={{ fontSize: 9.5, fontFamily: T.mono, color: T.inkMuted }}>
                                        {dayJobs.length} · {Math.round(hours * 10) / 10}h
                                    </span>
                                )}
                            </div>
                            {dayJobs.slice(0, 2).map(j => (
                                <div key={j.id} onClick={e => { e.stopPropagation(); onJobClick(j); }} title={jobHover(j)}
                                    style={{ padding: '2px 5px', marginBottom: 3, borderRadius: T.r,
                                        background: T.surface2, borderLeft: `3px solid ${prioColor(j.priority)}`,
                                        fontSize: 10.5, color: T.ink, fontFamily: T.sans,
                                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {jobNames(j).title}
                                </div>
                            ))}
                            {dayJobs.length > 2 && (
                                <div style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans }}>
                                    +{dayJobs.length - 2} more
                                </div>
                            )}
                        </div>
                    );
                })}
            </div>
        </div>
    );
};

// ── Dispatch customers view ───────────────────────────────────────────────────
// Until now nothing in the app could list, create, or edit dispatch customers —
// rows existed only in the database. This is the missing admin surface, and the
// place where the accountId link back to a CRM account is actually managed.
//
// Deliberately no delete: a customer with jobs would orphan dispatch_jobs.customerId
// (an FK with no cascade). Use "Do not service" to retire a customer instead.
// Property types are org-configurable (Settings → Dispatch → Property types),
// the four defaults while the org saved none (src/utils/propertyTypes.js).
// Configured list, plus any value still written on a customer record but no
// longer configured — an unlisted type stays visible and filterable rather than
// silently vanishing from the rail and taking its customers with it.
const propertyTypesFor = (settings, customers) => {
    const configured = propertyTypesOf(settings?.dispatchPropertyTypes);
    const known = new Set(configured.map(t => t.id));
    const orphans = [...new Set((customers || []).map(c => c.customerType || 'commercial'))]
        .filter(id => !known.has(id))
        .map(id => ({ id, label: labelise(id), icon: 'building', unlisted: true }));
    return [...configured, ...orphans];
};
// A type as a label: one the org's list has lost says so, as its held option does (state §0.443).
const NOT_A_TYPE = 'not in your property types';
const propertyTypeShown = (t) => (t.unlisted ? heldWords(t.label, NOT_A_TYPE) : t.label);
const CustFieldRow = ({ label, children }) => (
    <div style={{ marginBottom: 12 }}>
        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid,
            textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5, fontFamily: T.sans }}>{label}</label>
        {children}
    </div>
);

const custInput = {
    width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r,
    fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none',
};

// ── Closed Won → Dispatch bridge ─────────────────────────────────────────────
// A won opportunity appears in dispatch as a SYNTHETIC row (`auto_` prefix). It
// is computed, never written: nothing exists in dispatch_jobs until a dispatcher
// creates the job. Two consequences worth stating, because they are why this
// approach was chosen:
//
//   • A CRM-only org (settings.dispatchEnabled false) needs no special handling.
//     The Dispatch tab does not render, so the derivation never runs and no rows
//     are created. Toggling the flag on or off cannot strand data.
//   • Deleting or re-opening the opportunity simply removes the row next render.
//
// If auto-create is ever moved server-side — a webhook or scheduled function that
// WRITES a job on stage change — it must check settings.dispatchEnabled first.
// That is the one place the flag becomes load-bearing rather than cosmetic.

// Previously these rows carried hardcoded crewSize 1, durationHrs 4 and
// minLicense 'Journeyman' — fabricated numbers that looked like decisions. The
// values now come from a job template, and anything a template does not supply is
// left null so the UI can say "not set" instead of inventing a figure.
//
// Template matching uses `ctype`, which is populated from settings.customerTypes
// (the CRM account vocabulary) and is compared against the account's own
// customerTypes. Whether that is the right axis — CRM relationship tier vs.
// dispatch premises segment — is still an open decision; see the state doc. Until
// it is settled, an unmatched opportunity gets no template rather than a guess.
// A template declares two optional filters — `ctypes` (CRM account types) and
// `propertyTypes` (dispatch premises segments). An empty filter means "any".
//
// A template APPLIES when every filter it specifies matches. Where several apply,
// the MOST SPECIFIC wins: a template naming both axes beats one naming a single
// axis, which beats a catch-all. That is what lets an org keep a general "Install"
// template alongside a "Residential install" override without them fighting.
//
// Ties are not resolved by guessing. If two templates are equally specific, none
// is chosen — the same rule as before, because a wrong template silently supplies
// wrong crew, hours and licence, which is worse than supplying none.
const matchTemplateForOpp = (opp, account, templates, customer) => {
    const list = (templates || []).filter(t => t && t.id);
    if (!list.length) return null;

    const norm  = (x) => String(x || '').trim().toLowerCase();
    const tiers = (account?.customerTypes || []).map(norm).filter(Boolean);
    const prem  = norm(customer?.customerType);

    const scored = list.map(t => {
        const wantTiers = (t.ctypes || []).map(norm).filter(Boolean);
        const wantPrem  = (t.propertyTypes || []).map(norm).filter(Boolean);

        // A filter the record cannot answer is a MISS, not a pass. An opportunity
        // whose account has no type set does not match a tier-restricted template.
        if (wantTiers.length && !wantTiers.some(x => tiers.includes(x))) return null;
        if (wantPrem.length  && !(prem && wantPrem.includes(prem)))      return null;

        return { t, specificity: (wantTiers.length ? 1 : 0) + (wantPrem.length ? 1 : 0) };
    }).filter(Boolean);

    if (!scored.length) return null;
    const best = Math.max(...scored.map(x => x.specificity));
    const top  = scored.filter(x => x.specificity === best);
    return top.length === 1 ? top[0].t : null;
};

const buildWonBridgeJobs = ({ opportunities, jobs, customers, accounts, templates }) => {
    const claimed = new Set((jobs || []).map(j => j.opportunityId).filter(Boolean));
    return (opportunities || [])
        .filter(o => o.stage === 'Closed Won' && !claimed.has(o.id))
        .map(o => {
            // The deal's account by its id — by its name only for a deal with none, and then only the one live
            // account of the name; never the first of a name (state §0.214; pickLink.js accountForDeal).
            const account = accountForDeal(o, accounts);
            // Its customer is drawn only where this screen can say who: the one customer linked to that account by id (state
            // §0.444). Any other finding is the server's, over the org's whole lists — New Job shows it (?dealCustomers).
            const linked = account ? (customers || []).filter(c => c.accountId === account.id) : [];
            const cust = linked.length === 1 ? linked[0] : null;
            const tmpl = matchTemplateForOpp(o, account, templates, cust);

            const crew = parseInt(tmpl?.crew, 10);
            const hrs  = parseFloat(tmpl?.hrs);

            return {
                id:              'auto_' + o.id,
                opportunityId:   o.id,
                isBridge:        true,          // synthetic — not a dispatch_jobs row
                templateId:      tmpl?.id || null,
                templateName:    tmpl ? (tmpl.name || tmpl.ctype || 'Untitled template') : null,
                customerId:      cust?.id || null,
                customer:        cust?.name || o.account || o.opportunityName || 'Unknown',
                title:           o.opportunityName || 'Won opportunity',
                address:         cust?.serviceAddress || '',
                city:            cust?.serviceCity    || '',
                state:           cust?.serviceState   || '',
                zip:             cust?.serviceZip     || '',
                needSkills:      (tmpl?.skills || []).slice(),
                equipCategories: (tmpl?.equipCategories || []).slice(),
                requiredVehicleType: tmpl?.vehicleType || null,
                crewSize:        crew > 0 ? crew : null,
                durationHrs:     hrs  > 0 ? hrs  : null,
                minLicense:      tmpl?.minLicense || null,
                priority:        templatePriority(tmpl?.priority) || 'normal',
                window:          'Not scheduled',
                value:           parseFloat(o.arr || o.revenue || 0) || 0,
                preferredTechId: cust?.preferredTechId || null,
                assignedTechIds: [],
                scheduledDate:   null,
                start:           null,
                status:          'unscheduled',
                _raw:            null,
            };
        });
};

// ── Service plan recurrence ──────────────────────────────────────────────────
// Visits are COMPUTED, not generated. planVisitState and buildVisitQueue live in
// src/utils/planVisits.js (state §0.110) so the Service Due queue, the customer
// list's overdue counts and the hourly renewal alert share one arithmetic — and
// so a recorded exception (a skipped or deferred occurrence, dispatch_plan_visits)
// is honoured everywhere at once. `leadDays` on the plan is still the only thing
// that decides when work becomes visible.

// ── Service Due ──────────────────────────────────────────────────────────────
// Plan visits inside their lead window, plus any already scheduled so the queue
// reads as the full picture rather than only the outstanding half. Every row is
// computed; nothing here exists in the database until "Create visit" is used.
// ── Customer notifications on a job (state §0.111) ───────────────────────────
// What the customer was told and when, from the job's trail, plus the private
// status link to copy. Module scope: a component defined inside the detail pane
// would remount on every keystroke there (CLAUDE.md).
const NOTIFY_TYPE_LABEL = { confirmation: 'Appointment confirmation', on_the_way: 'Technician on the way' };
const CustomerNotifyTrail = ({ job }) => {
    const [copied, setCopied] = useState(false);
    const trail = Array.isArray(job?.customerNotifications) ? job.customerNotifications : [];
    const link = job?.publicToken ? `${window.location.origin}/status/${encodeURIComponent(job.publicToken)}` : null;
    const copy = async () => {
        if (!link) return;
        try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 1800); }
        catch { setCopied(false); }
    };
    const when = (iso) => { const d = new Date(iso); return isNaN(d) ? '' : d.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }); };
    return (
        <div style={{ marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <span style={{ fontSize: 9.5, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.7 }}>Customer notifications</span>
                {link && (
                    <button onClick={copy} title={link}
                        style={{ marginLeft: 'auto', padding: '3px 9px', background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r,
                            fontSize: 11, fontWeight: 600, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                        {copied ? 'Link copied' : 'Copy status link'}
                    </button>
                )}
            </div>
            {trail.length === 0 ? (
                <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                    Nothing sent yet. Confirmations go out when the job is scheduled and "on the way" when it starts travel — if Customer notifications are on under Settings → Dispatch.
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    {[...trail].reverse().slice(0, 6).map((n, i) => (
                        <div key={i} style={{ fontSize: 11.5, color: n.ok ? T.inkMid : T.danger, fontFamily: T.sans }}>
                            <span style={{ fontWeight: 600, color: n.ok ? T.ink : T.danger }}>{NOTIFY_TYPE_LABEL[n.type] || n.type}</span>
                            {' · '}{n.channel === 'sms' ? 'text' : 'email'}{n.to ? ` to ${n.to}` : ''}
                            {' · '}{n.ok ? 'sent' : n.unknown ? n.error : `not sent — ${n.error || 'unknown reason'}`}
                            {n.at ? <span style={{ color: T.inkMuted }}>{' · '}{when(n.at)}</span> : null}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
};

const VISIT_TONE = {
    overdue:   { bg: 'danger', label: 'Overdue' },
    due:       { bg: 'warn',   label: 'Due' },
    scheduled: { bg: 'ok',     label: 'Scheduled' },
};

const ServiceDueView = ({ rows, renewals, exceptions, today, onStart, onOpenJob, onOpenCustomer, onSkip, onDefer, onUndo, onRenew, busy = false, actionError, onCloseActionError }) => {
    const tone = (k) => ({ danger: T.danger, warn: T.warn, ok: T.ok }[k] || T.inkMuted);
    const outstanding = rows.filter(r => r.state === 'overdue' || r.state === 'due');
    const booked      = rows.filter(r => r.state === 'scheduled');
    // One inline editor at a time: { key, mode: 'skip' | 'defer', date, reason }.
    const [pending, setPending] = useState(null);
    const [showHidden, setShowHidden] = useState(false);
    const rowKey = (r) => `${r.customer.id}:${r.plan.id}:${r.occurrence || r.due}`;
    const pressed = useRef(null);   // the editor whose skip or defer is out, as pressed: what is typed since is not on its way
    const ended = useRecordGuard([[pending?.key || null, !!pending && !!(pending.reason.trim() || pending.date), busy && pressed.current === pending]]);
    // Recorded exceptions the queue itself does not show: every skip (retired),
    // and a deferral whose new date is outside the plan's lead window — Jeff
    // deferred the test visit three weeks out and it "became unviewable"
    // (state §0.110). A deferral still in the queue is shown on its row instead.
    const exceptionKey = (e) => `${e.visit.customerId}:${e.visit.planId}:${e.visit.dueDate}`;
    const queued = new Set(rows.map(rowKey));
    const hidden = (exceptions || []).filter(e => e.visit.action === 'skipped' || !queued.has(exceptionKey(e)));

    const smallBtn = { padding: '6px 10px', background: T.surface, border: `1px solid ${T.borderStrong}`,
        borderRadius: T.r, fontSize: 12, fontWeight: 600, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' };
    const inkBtn = { padding: '6px 12px', background: T.ink, color: '#fbf8f3', border: 'none',
        borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' };
    const inp = { padding: '5px 8px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, color: T.ink,
        background: T.surface, fontFamily: T.sans };

    const submitPending = async () => {
        if (!pending || pressed.current) return;
        const row = rows.find(r => rowKey(r) === pending.key);
        if (!row) { setPending(null); return; }
        pressed.current = pending;
        const ok = pending.mode === 'skip'
            ? await onSkip(row, { reason: pending.reason })
            : await onDefer(row, { deferredTo: pending.date, reason: pending.reason });
        pressed.current = null;
        ended(ok ? 'landed' : ok === null ? 'unknown' : true, pending.key);   // null: its answer proved nothing
        if (ok) setPending(p => (p?.key === pending.key ? null : p));   // another row's, opened meanwhile, stays
    };

    return (
        <div style={{ flex: 1, overflowY: 'auto', paddingRight: 4 }}>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>Service due</span>
                <span style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                    {outstanding.length} to book{booked.length ? ` · ${booked.length} already scheduled` : ''}
                </span>
            </div>
            <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans, marginBottom: 14 }}>
                A visit appears here once it is within its plan&rsquo;s lead window. Change how early that happens
                under Settings &rarr; Dispatch &rarr; Service plans. Skip an occurrence the customer declined; defer one to a new date.
            </div>

            {/* Kept until its Close (state §0.248, docs/design/refusal-sweep Part 11): the next action clears it too. */}
            {actionError && (
                <div role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 14px', marginBottom: 14, background: 'rgba(156,58,46,0.08)',
                    border: `1px solid ${T.danger}`, borderRadius: T.r, color: T.danger, fontSize: 12.5, fontFamily: T.sans }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{actionError}</span>
                    <button onClick={onCloseActionError}
                        style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer',
                            fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                        Close
                    </button>
                </div>
            )}

            {rows.length === 0 && (
                <div style={{ padding: '18px 2px', fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                    Nothing due. Customers on a plan will appear as their next visit comes into range.
                </div>
            )}

            {rows.map(r => {
                const t = VISIT_TONE[r.state] || VISIT_TONE.due;
                const key = rowKey(r);
                const editing = pending && pending.key === key ? pending : null;
                const when = r.state === 'overdue'
                    ? `${Math.abs(r.daysUntil)} day${Math.abs(r.daysUntil) === 1 ? '' : 's'} overdue`
                    : r.state === 'due'
                        ? (r.daysUntil === 0 ? 'due today' : `in ${r.daysUntil} day${r.daysUntil === 1 ? '' : 's'}`)
                        : 'booked';
                return (
                    <div key={key}
                        style={{ padding: '11px 12px', border: `1px solid ${T.border}`, borderLeft: `3px solid ${tone(t.bg)}`,
                            borderRadius: T.r, marginBottom: 8, background: T.surface }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <div style={{ flex: 1, minWidth: 0 }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                    <span onClick={onOpenCustomer}
                                        style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans, cursor: 'pointer' }}>
                                        {r.customer.name}
                                    </span>
                                    <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, fontWeight: 700,
                                        background: `${tone(t.bg)}14`, color: tone(t.bg), fontFamily: T.sans }}>{t.label}</span>
                                    {r.missed > 0 && (
                                        <span title="Earlier occurrences on this plan were never completed"
                                            style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, fontWeight: 700,
                                                background: `${T.danger}14`, color: T.danger, fontFamily: T.sans }}>
                                            {r.missed} earlier visit{r.missed === 1 ? '' : 's'} missed
                                        </span>
                                    )}
                                    {r.deferredFrom && (
                                        <span title="This occurrence was deferred from its plan date"
                                            style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, fontWeight: 700,
                                                background: `${T.info}14`, color: T.info, fontFamily: T.sans }}>
                                            deferred from {r.deferredFrom}
                                            {onUndo && r.state !== 'scheduled' && (
                                                <span onClick={() => onUndo(r)} style={{ marginLeft: 6, textDecoration: 'underline', cursor: busy ? 'default' : 'pointer', opacity: busy ? 0.5 : 1 }}>undo</span>
                                            )}
                                        </span>
                                    )}
                                </div>
                                <div style={{ marginTop: 3, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                    {r.plan.name}
                                    <span style={{ fontFamily: T.mono, marginLeft: 8 }}>due {r.due}</span>
                                    <span style={{ marginLeft: 8 }}>· {when}</span>
                                    {r.customer.customerNumber && (
                                        <span style={{ fontFamily: T.mono, marginLeft: 8, opacity: 0.7 }}>{r.customer.customerNumber}</span>
                                    )}
                                </div>
                            </div>
                            {r.state === 'scheduled' ? (
                                <button onClick={() => onOpenJob(r.job.id)} style={smallBtn}>Open job</button>
                            ) : (
                                <div style={{ display: 'flex', gap: 6 }}>
                                    <button onClick={() => setPending(editing?.mode === 'skip' ? null : { key, mode: 'skip', date: '', reason: '' })}
                                        style={smallBtn} title="Retire this occurrence without a visit">Skip</button>
                                    <button onClick={() => setPending(editing?.mode === 'defer' ? null : { key, mode: 'defer', date: '', reason: '' })}
                                        style={smallBtn} title="Make this occurrence fall due on another date">Defer</button>
                                    <button onClick={() => onStart(r)} style={inkBtn}>Create visit</button>
                                </div>
                            )}
                        </div>
                        {editing && (
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginTop: 10, paddingTop: 10, borderTop: `1px solid ${T.border}` }}>
                                <span style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>
                                    {editing.mode === 'skip' ? 'Skip this occurrence' : 'Defer this occurrence to'}
                                </span>
                                {editing.mode === 'defer' && (
                                    <input type="date" value={editing.date} min={today}
                                        onChange={e => setPending(p => ({ ...p, date: e.target.value }))} style={inp}/>
                                )}
                                <input type="text" value={editing.reason} placeholder="Reason (optional)"
                                    onChange={e => setPending(p => ({ ...p, reason: e.target.value }))} style={{ ...inp, flex: 1, minWidth: 160 }}/>
                                <button onClick={submitPending}
                                    disabled={busy || (editing.mode === 'defer' && (!editing.date || editing.date === (r.occurrence || r.due)))}
                                    style={{ ...inkBtn, opacity: (busy || (editing.mode === 'defer' && (!editing.date || editing.date === (r.occurrence || r.due)))) ? 0.5 : 1 }}>
                                    {editing.mode === 'skip' ? 'Confirm skip' : 'Confirm defer'}
                                </button>
                                <button onClick={() => setPending(null)} style={smallBtn}>Cancel</button>
                            </div>
                        )}
                    </div>
                );
            })}

            {hidden.length > 0 && (
                <div style={{ marginTop: 6, marginBottom: 18 }}>
                    <button onClick={() => setShowHidden(v => !v)}
                        style={{ background: 'none', border: 'none', padding: 0, fontSize: 11.5, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans, textDecoration: 'underline' }}>
                        {showHidden ? 'Hide' : 'Show'} {hidden.length} skipped or deferred occurrence{hidden.length === 1 ? '' : 's'} not in the queue
                    </button>
                    {showHidden && hidden.map(s => {
                        const deferred = s.visit.action === 'deferred';
                        const lead = Number.isFinite(parseInt(s.plan?.leadDays, 10)) ? parseInt(s.plan.leadDays, 10) : 14;
                        return (
                            <div key={s.visit.id} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px', marginTop: 6,
                                border: `1px dashed ${T.border}`, borderRadius: T.r, fontSize: 11.5, color: T.inkMid, fontFamily: T.sans }}>
                                <span style={{ flex: 1 }}>
                                    <strong style={{ color: T.ink }}>{s.customer?.name || heldWords('A customer', 'not in your customers')}</strong>
                                    {` · ${s.plan?.name || PLAN_GONE}`}
                                    <span style={{ fontFamily: T.mono, marginLeft: 8 }}>{s.visit.dueDate}</span>
                                    {deferred
                                        ? <> · deferred to <span style={{ fontFamily: T.mono }}>{s.visit.deferredTo}</span> — back in the queue {lead} day{lead === 1 ? '' : 's'} before</>
                                        : ' · skipped'}
                                    {s.visit.reason ? ` · ${s.visit.reason}` : ''}
                                    {s.visit.byName ? ` · by ${s.visit.byName}` : ''}
                                </span>
                                {onUndo && <button onClick={() => onUndo(null, s.visit)} disabled={busy} style={{ ...smallBtn, opacity: busy ? 0.5 : 1 }}>{deferred ? 'Undo deferral' : 'Undo skip'}</button>}
                            </div>
                        );
                    })}
                </div>
            )}

            {/* Agreement renewals (state §0.110): inside the plan's renewal window, or past it. */}
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginTop: 22, marginBottom: 4 }}>
                <span style={{ fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>Agreement renewals</span>
                <span style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                    {renewals.length === 0 ? 'none due' : `${renewals.filter(r => r.state === 'expired').length} expired · ${renewals.filter(r => r.state === 'expiring').length} expiring`}
                </span>
            </div>
            <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans, marginBottom: 14 }}>
                A customer appears here once their agreement is within the plan&rsquo;s renewal window. Renewing keeps the
                anniversary: twelve months from the current end date.
            </div>
            {renewals.length === 0 && (
                <div style={{ padding: '10px 2px 18px', fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                    No agreements are up for renewal.
                </div>
            )}
            {renewals.map(r => {
                const expired = r.state === 'expired';
                const n = Math.abs(r.daysLeft);
                const when = expired ? `expired ${n} day${n === 1 ? '' : 's'} ago` : r.daysLeft === 0 ? 'expires today' : `expires in ${n} day${n === 1 ? '' : 's'}`;
                const k = expired ? 'danger' : 'warn';
                return (
                    <div key={`renew:${r.customer.id}`}
                        style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '11px 12px',
                            border: `1px solid ${T.border}`, borderLeft: `3px solid ${tone(k)}`,
                            borderRadius: T.r, marginBottom: 8, background: T.surface }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                <span onClick={onOpenCustomer}
                                    style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans, cursor: 'pointer' }}>
                                    {r.customer.name}
                                </span>
                                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, fontWeight: 700,
                                    background: `${tone(k)}14`, color: tone(k), fontFamily: T.sans }}>{expired ? 'Expired' : 'Expiring'}</span>
                            </div>
                            <div style={{ marginTop: 3, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                {r.plan ? r.plan.name : (r.customer.serviceAgreement || 'Agreement')}
                                <span style={{ fontFamily: T.mono, marginLeft: 8 }}>ends {r.expiry}</span>
                                <span style={{ marginLeft: 8 }}>· {when}</span>
                                {r.customer.customerNumber && (
                                    <span style={{ fontFamily: T.mono, marginLeft: 8, opacity: 0.7 }}>{r.customer.customerNumber}</span>
                                )}
                            </div>
                        </div>
                        <div style={{ display: 'flex', gap: 6 }}>
                            <button onClick={onOpenCustomer} style={smallBtn}>Open customer</button>
                            <button onClick={() => onRenew(r)} disabled={busy} style={{ ...inkBtn, opacity: busy ? 0.5 : 1 }}>Renew 12 months</button>
                        </div>
                    </div>
                );
            })}
        </div>
    );
};

// Have the visible fields of a draft diverged from the record it was loaded from?
// Compared field-by-field rather than by JSON string: the draft carries UI-only
// keys (_isNew) and the record carries server keys (updatedAt) that would make a
// whole-object comparison report a difference on every open form.
const draftIsDirty = (draft, original) => {
    if (!draft) return false;
    if (draft._isNew) {
        // A new draft counts as dirty once anything has actually been typed.
        return Object.entries(draft).some(([k, v]) =>
            !k.startsWith('_') && k !== 'id' && v !== '' && v !== null && v !== false &&
            !(Array.isArray(v) && v.length === 0) &&
            !(k === 'customerType' || k === 'employmentType' || k === 'status' || k === 'serviceAgreement') &&
            // a new technician's default week is not typed (state §0.201: every untouched '+ New' read unsaved)
            !(k === 'workingHours' && JSON.stringify(v) === JSON.stringify(defaultWorkWeek())));
    }
    if (!original) return false;
    return Object.keys(draft).some(k => {
        if (k.startsWith('_')) return false;
        const a = draft[k], b = original[k];
        if (Array.isArray(a) || Array.isArray(b)) return JSON.stringify(a || []) !== JSON.stringify(b || []);
        return (a ?? '') !== (b ?? '');
    });
};

const UNSAVED_MSG = 'You have unsaved changes. Discard them?';

// ── Dispatch customer segmentation ───────────────────────────────────────────
// Service history is derived from jobs rather than stored on the customer: a
// denormalised "jobCount" would need maintaining on every job write and would be
// wrong the moment one was deleted. Nothing here needs a schema change.
// Coverage has two eras. `servicePlanId` points at a dispatch_service_plans row;
// `serviceAgreement` is the pre-plan varchar label, kept because it is the only
// record of what a customer was on before plans existed. A customer on neither is
// uncovered; a customer on the legacy string alone is covered but unmapped, and
// that state is shown rather than quietly treated as "no plan".
const coverageOf = (c, plans) => {
    if (c.servicePlanId) {
        const plan = (plans || []).find(p => p.id === c.servicePlanId);
        return plan
            ? { kind: 'plan', id: plan.id, label: plan.name, plan }
            : { kind: 'missing', id: c.servicePlanId, label: PLAN_GONE, plan: null };
    }
    if (c.serviceAgreement && c.serviceAgreement !== 'none') {
        return { kind: 'legacy', id: 'legacy:' + c.serviceAgreement, label: labelise(c.serviceAgreement), plan: null };
    }
    return { kind: 'none', id: 'none', label: 'No plan', plan: null };
};

const custStats = (customer, jobs, todayStr) => {
    const mine = (jobs || []).filter(j => j.customerId === customer.id && j.status !== 'cancelled');
    const done = mine.filter(j => j.status === 'completed');
    const dated = done.map(j => j.scheduledDate).filter(Boolean).sort();
    const upcoming = mine.filter(j => j.scheduledDate && j.scheduledDate >= todayStr && j.status !== 'completed');
    return {
        total:      mine.length,
        completed:  done.length,
        lastServed: dated.length ? dated[dated.length - 1] : null,
        upcoming:   upcoming.length,
        nextDate:   upcoming.map(j => j.scheduledDate).sort()[0] || null,
    };
};

const activityBucket = (st) => {
    if (st.upcoming > 0)    return 'active';
    if (st.completed === 0) return 'never';
    if (st.completed === 1) return 'once';
    return 'repeat';
};

const daysBetween = (fromStr, toStr) => Math.round(
    (fromYmd(toStr).getTime() - fromYmd(fromStr).getTime()) / 86400000);

// ── Dispatch → Customers ─────────────────────────────────────────────────────
// Three-column master–detail: an organised facet rail, the list, and a real
// service-customer record. Replaces a wall of unlabelled chips and a detail pane
// that was empty until something was selected.
//
// Contract tier in the reference design was a fixed four-value enum. Here it is
// a dispatch_service_plans row, so the "tiers" are whatever plans the org has
// defined. Rank, colour and fill are therefore DERIVED (by annual value, then
// name) rather than stored — see planPresentation.

const PLAN_SWATCHES = ['#7a6a48', '#3a5a7a', '#5a544c', '#4d6b3d', '#b87333', '#7a5a3c'];
const NO_PLAN_COLOR = '#8a8378';

const hexFill = (hex, alpha) => {
    const h = hex.replace('#', '');
    const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
};

// Annualised so plans on different billing periods can sit in one column and be
// summed. `per_visit` multiplies by the derived visit count, which is why that
// field is kept consistent with intervalDays server-side.
const annualPlanValue = (plan) => {
    const p = parseFloat(plan?.price);
    if (!Number.isFinite(p)) return 0;
    switch (plan.billingPeriod) {
        case 'monthly':   return p * 12;
        case 'quarterly': return p * 4;
        case 'per_visit': return p * (parseInt(plan.visitsPerYear, 10) || 1);
        default:          return p;
    }
};

const planSlaText = (plan) => {
    const h = parseInt(plan?.responseHours, 10);
    if (!Number.isFinite(h)) return 'No response target set';
    if (h % 24 === 0) return `${h / 24}-day response`;
    return `${h}-hour response`;
};

const planPmText = (plan) => {
    if (!plan) return 'Time & materials';
    const cad = { monthly: 'Monthly', quarterly: 'Quarterly', semiannual: 'Twice-yearly', annual: 'Annual', custom: 'Scheduled' }[plan.cadence] || 'Scheduled';
    const hrs = parseFloat(plan.includedHours);
    return `${cad} PM` + (Number.isFinite(hrs) && hrs > 0 ? ` · ${hrs} hrs included` : '');
};

// Ordered, coloured presentation of every coverage state actually reachable:
// active plans, plans still held by a customer even if retired, and "No plan".
// Built from the customers as well as the plan list so a retired plan someone is
// still on cannot become unfilterable.
const planPresentation = (plans, customers) => {
    const inUse = new Set((customers || []).map(c => c.servicePlanId).filter(Boolean));
    const rows = (plans || [])
        .filter(p => p.active !== false || inUse.has(p.id))
        .map(p => ({ id: p.id, label: p.name, plan: p, value: annualPlanValue(p) }))
        .sort((a, b) => (b.value - a.value) || a.label.localeCompare(b.label));
    rows.forEach((r, i) => {
        r.color = PLAN_SWATCHES[i % PLAN_SWATCHES.length];
        r.fill  = hexFill(r.color, 0.14);
    });
    // A plan a customer holds that the list lacks (state §0.443): it read as "No plan", its customers in no row of the rail.
    const known = new Set((plans || []).map(p => p.id));
    [...inUse].filter(id => !known.has(id)).forEach(id => rows.push({ id, label: PLAN_GONE, plan: null, value: 0,
        color: NO_PLAN_COLOR, fill: hexFill(NO_PLAN_COLOR, 0.10) }));
    rows.push({ id: 'none', label: 'No plan', plan: null, value: 0,
        color: NO_PLAN_COLOR, fill: hexFill(NO_PLAN_COLOR, 0.10) });
    return rows;
};

const presentationFor = (customer, presentation) =>
    presentation.find(p => p.id === (customer.servicePlanId || 'none'))
    || presentation[presentation.length - 1];

// Only the glyphs this screen needs. Kept at module scope so they are one shape
// each — the reference handoff is explicit that a name must render one picture.
const DIcon = ({ name, size = 14, color = 'currentColor', sw = 1.5 }) => {
    const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: color,
        strokeWidth: sw, strokeLinecap: 'round', strokeLinejoin: 'round' };
    switch (name) {
        case 'shield':   return <svg {...p}><path d="M12 3l7 3v6c0 4.5-3 7.6-7 9-4-1.4-7-4.5-7-9V6z"/></svg>;
        case 'pin':      return <svg {...p}><path d="M12 21s7-5.5 7-11a7 7 0 10-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>;
        case 'link':     return <svg {...p}><path d="M10 13a5 5 0 007.5.5l3-3a5 5 0 00-7-7l-1.5 1.5"/><path d="M14 11a5 5 0 00-7.5-.5l-3 3a5 5 0 007 7L12 19"/></svg>;
        case 'calendar': return <svg {...p}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/></svg>;
        case 'wrench':   return <svg {...p}><path d="M15 3a5 5 0 00-4.3 7.6L4 17.3V20h2.7l6.7-6.7A5 5 0 1015 3z"/></svg>;
        case 'check':    return <svg {...p}><path d="M20 6L9 17l-5-5"/></svg>;
        case 'alert':    return <svg {...p}><path d="M12 3l9 16H3z"/><path d="M12 9v5M12 17.5v.01"/></svg>;
        case 'renew':    return <svg {...p}><path d="M3 12a9 9 0 1015.5-6.3M21 4v5h-5"/></svg>;
        case 'building': return <svg {...p}><rect x="4" y="3" width="16" height="18" rx="1"/><path d="M9 7h2M13 7h2M9 11h2M13 11h2M9 15h2M13 15h2"/></svg>;
        case 'home':     return <svg {...p}><path d="M4 11l8-7 8 7v9a1 1 0 01-1 1h-4v-6H9v6H5a1 1 0 01-1-1z"/></svg>;
        case 'factory':  return <svg {...p}><path d="M3 21V10l5 3V10l5 3V8l6 3v10z"/><path d="M7 17h1M12 17h1M17 17h1"/></svg>;
        case 'gov':      return <svg {...p}><path d="M3 21h18M4 21V10M20 21V10M12 3l9 5H3z"/><path d="M8 21v-7M12 21v-7M16 21v-7"/></svg>;
        default:         return null;
    }
};

const eyebrow = (color, size) => ({ fontSize: size || 9.5, fontWeight: 600, color: color || T.inkMuted,
    letterSpacing: 0.8, textTransform: 'uppercase', fontFamily: T.sans });

const PlanBadge = ({ pres, small }) => (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, whiteSpace: 'nowrap',
        padding: small ? '2px 7px' : '3px 9px', fontSize: small ? 10 : 10.5, fontWeight: 700,
        letterSpacing: 0.4, textTransform: 'uppercase', color: pres.color, background: pres.fill,
        borderRadius: 2, fontFamily: T.sans }}>
        {pres.id !== 'none' && <DIcon name="shield" size={small ? 9 : 10} color={pres.color}/>}
        {pres.label}
    </span>
);

const PropertyTag = ({ type, types }) => {
    const ptype = (types || []).find(x => x.id === (type || 'commercial'));
    return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: 11, color: ptype?.unlisted ? T.warn : T.inkMid, fontFamily: T.sans }}>
        <DIcon name={ptype?.icon || 'building'} size={11} color={ptype?.unlisted ? T.warn : T.inkMuted}/>{ptype ? propertyTypeShown(ptype) : labelise(type || 'commercial')}
    </span>
    );
};

const FacetGroup = ({ label, note, first, children }) => (
    <div style={{ marginBottom: 18, borderTop: first ? 'none' : `1px solid ${T.border}`, paddingTop: first ? 0 : 16 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 7, marginBottom: 8 }}>
            <div style={eyebrow(T.ink)}>{label}</div>
            {note && <div style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans }}>{note}</div>}
        </div>
        {children}
    </div>
);

const TierFacet = ({ pres, count, value, active, onClick }) => (
    <div onClick={onClick}
        style={{ display: 'flex', alignItems: 'center', gap: 9, padding: '7px 9px', borderRadius: T.r,
            cursor: 'pointer', marginBottom: 3, fontFamily: T.sans,
            background: active ? pres.fill : 'transparent',
            boxShadow: active ? `inset 2px 0 0 ${pres.color}` : 'none' }}>
        <span style={{ width: 8, height: 8, borderRadius: 2, background: pres.color, flexShrink: 0 }}/>
        <span style={{ flex: 1, fontSize: 12.5, fontWeight: active ? 700 : 600,
            color: active ? pres.color : T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{pres.label}</span>
        {pres.id !== 'none' && value > 0 && (
            <span style={{ fontSize: 10.5, color: T.inkMuted, fontVariantNumeric: 'tabular-nums' }}>{money(value)}</span>
        )}
        <span style={{ fontSize: 11, fontWeight: 700, color: active ? pres.color : T.inkMid,
            minWidth: 18, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{count}</span>
    </div>
);

const CheckFacet = ({ label, count, checked, dim, onClick }) => (
    <div onClick={dim ? undefined : onClick}
        style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '5px 9px', borderRadius: T.r,
            cursor: dim ? 'default' : 'pointer', opacity: dim ? 0.42 : 1, fontFamily: T.sans }}>
        <span style={{ width: 14, height: 14, borderRadius: 3, flexShrink: 0,
            background: checked ? T.ink : T.surface,
            border: `1.5px solid ${checked ? T.ink : T.borderStrong}`,
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {checked && <DIcon name="check" size={10} color={T.surface}/>}
        </span>
        <span style={{ flex: 1, fontSize: 12, fontWeight: checked ? 600 : 500, color: T.ink }}>{label}</span>
        <span style={{ fontSize: 10.5, color: T.inkMuted, fontVariantNumeric: 'tabular-nums' }}>{count}</span>
    </div>
);

const MiniStat = ({ label, value, tone }) => (
    <div style={{ flex: 1, minWidth: 0, padding: '9px 11px', background: T.surface,
        border: `1px solid ${T.border}`, borderRadius: T.r }}>
        <div style={eyebrow(null, 9)}>{label}</div>
        <div style={{ fontSize: 16, fontWeight: 700, color: tone || T.ink, marginTop: 3,
            fontFamily: T.sans, fontVariantNumeric: 'tabular-nums',
            overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{value}</div>
    </div>
);

const WorkRow = ({ icon, label, meta }) => (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '9px 11px',
        background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, marginBottom: 6 }}>
        <DIcon name={icon} size={14} color={T.inkMid}/>
        <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans,
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</div>
            <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 1, fontFamily: T.sans }}>{meta}</div>
        </div>
    </div>
);

const money = (n) => n >= 1000 ? '$' + Math.round(n / 1000) + 'K' : '$' + Math.round(n);
const shortDate = (iso) => iso ? fromYmd(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : null;

// The edit form, unchanged in content from the previous single-column view — the
// redesign replaces the LAYOUT, not the ability to edit a customer. It is hoisted
// to module scope so it is one component type across renders rather than a new
// one per keystroke.
// linkedAccount and copyFromAccount are PROPS, not closure reads. This form used
// to be declared inside CustomersView and picked them up from the parent scope;
// hoisting it to module scope (correct — it was remounting on every keystroke)
// left those two references dangling, and `copyFromAccount` never existed at all.
// A "Linked CRM account" option (state §0.214): the account's name, its parent where it has one — twins told
// apart ("Shell - Port Allen · site of Shell") — and, for an account another customer already stands for, that
// customer: the option is disabled, as the server refuses a second customer for one account (Jeff, 28 Oct: "Refuse it").
const accountOptionLabel = (a, byId, takenBy) => {
    const other = takenBy.get(a.id);
    return `${a.name}${parentNote(a, byId)}${other ? ` — in Dispatch as ${other.customerNumber || other.name}` : ''}`;
};

const CustomerEditForm = ({ draft, set, accounts, accountsById, takenBy, techs, plans, propertyTypes, planOnDraft, linkedAccount, heldLink, copyFromAccount,
    prefTech, prefMissing, prefOptions, saving, status, onSave, onCancel }) => (
    <Held saving={saving} style={{ maxWidth: 620 }}>
            <CustFieldRow label="Name *">
                <input maxLength={COLUMN_MAX['dispatch_customers.name']} value={draft.name || ''} onChange={e => set('name', e.target.value)} style={custInput}/>
            </CustFieldRow>

            <CustFieldRow label="Linked CRM account">
                <select value={draft.accountId || ''} onChange={e => set('accountId', e.target.value)} style={custInput}>
                    <option value="">— Not linked —</option>
                    {/* A link the options leave out — an account merged into another, one you can't open, one deleted — shows as
                        itself, disabled, never as "— Not linked —" (guide §16, §18b24.3); an untouched Save keeps it (state §0.209). */}
                    {heldLink && <option value={draft.accountId} disabled>{heldLink.label}</option>}
                    {unarchived(accounts).map(a => <option key={a.id} value={a.id} disabled={takenBy.has(a.id)}>{accountOptionLabel(a, accountsById, takenBy)}</option>)}
                </select>
                {heldLink?.note && <div style={{ marginTop: 5, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>{heldLink.note}</div>}
                {linkedAccount && (
                    <div style={{ marginTop: 5, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                        {[linkedAccount.address, linkedAccount.city, linkedAccount.state, linkedAccount.zip].filter(Boolean).join(', ') || 'No address on the account'}
                        {' · '}
                        <span onClick={copyFromAccount} style={{ color: T.info, cursor: 'pointer', fontWeight: 600 }}>copy address</span>
                    </div>
                )}
            </CustFieldRow>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <CustFieldRow label="Customer type">
                    <select value={draft.customerType || 'commercial'} onChange={e => set('customerType', e.target.value)} style={custInput}>
                        {/* A type removed from settings must not fall through to the
                            first option — that silently reassigns the customer. Asked of the types this select lists:
                            propertyTypesFor lists one still on a customer, this one's among them, `unlisted` for the rail.
                            Drawn as itself, disabled — seen, never picked anew (guide §18b24.3, state §0.320). */}
                        {draft.customerType && !(propertyTypes || []).some(t => !t.unlisted && t.id === draft.customerType) && (
                            <option value={draft.customerType} disabled>{heldWords(labelise(draft.customerType), NOT_A_TYPE)}</option>
                        )}
                        {(propertyTypes || []).filter(t => !t.unlisted).map(t => <option key={t.id} value={t.id}>{t.label}</option>)}
                    </select>
                </CustFieldRow>
                <CustFieldRow label="Service plan">
                    <select value={draft.servicePlanId || ''} onChange={e => set('servicePlanId', e.target.value || null)} style={custInput}>
                        <option value="">— No plan —</option>
                        {/* A plan the list lacks must not fall through to "No plan":
                            that clears real coverage on the next save. Disabled: seen, never picked anew (§0.320) — as an inactive
                            plan the customer holds is (state §0.443; Jeff: greyed, not pickable). */}
                        {draft.servicePlanId && !(plans || []).some(p => p.id === draft.servicePlanId) && (
                            <option value={draft.servicePlanId} disabled>{PLAN_GONE}</option>
                        )}
                        {(plans || [])
                            .filter(p => p.active !== false || p.id === draft.servicePlanId)
                            .map(p => (
                                <option key={p.id} value={p.id} disabled={p.active === false}>
                                    {p.name}{p.active === false ? ' (inactive)' : ''}
                                </option>
                            ))}
                    </select>
                    {planOnDraft && (
                        <div style={{ marginTop: 5, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                            {[
                                planOnDraft.visitsPerYear ? `${planOnDraft.visitsPerYear} visit${planOnDraft.visitsPerYear === 1 ? '' : 's'}/yr` : null,
                                planOnDraft.includedHours ? `${planOnDraft.includedHours} hrs included` : null,
                                planOnDraft.responseHours ? `${planOnDraft.responseHours}h response` : null,
                            ].filter(Boolean).join(' · ') || 'No terms recorded on this plan.'}
                        </div>
                    )}
                </CustFieldRow>
            </div>

            {/* Legacy coverage. `serviceAgreement` predates plans and is the
                only record of what this customer was on beforehand, so it is
                shown rather than silently overwritten when a plan is chosen. */}
            {draft.serviceAgreement && draft.serviceAgreement !== 'none' && (
                <div style={{ padding: '7px 10px', marginBottom: 12, borderRadius: T.r,
                    background: draft.servicePlanId ? T.surface2 : `${T.warn}12`,
                    borderLeft: `3px solid ${draft.servicePlanId ? T.borderStrong : T.warn}`,
                    fontSize: 11.5, fontFamily: T.sans, color: T.inkMid }}>
                    Legacy agreement label: <strong style={{ color: T.ink }}>{labelise(draft.serviceAgreement)}</strong>
                    {draft.servicePlanId
                        ? ' — superseded by the plan above, kept for reference.'
                        : ' — not yet mapped to a service plan. Pick one above, or leave it if this customer is genuinely uncovered.'}
                    {' '}
                    <span onClick={() => set('serviceAgreement', 'none')}
                        style={{ color: T.info, fontWeight: 600, cursor: 'pointer' }}>Clear label</span>
                </div>
            )}

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <CustFieldRow label="Plan starts">
                    <input type="date" value={draft.planStartDate || ''}
                        onChange={e => set('planStartDate', e.target.value || null)}
                        disabled={!draft.servicePlanId}
                        style={{ ...custInput, opacity: draft.servicePlanId ? 1 : 0.5,
                            border: (draft.servicePlanId && !draft.planStartDate) ? `1px solid ${T.warn}` : undefined }}/>
                    {/* This date is the anchor every visit is counted from. Without
                        it the customer is simply absent from Service Due — silently,
                        which is exactly the failure mode worth shouting about. */}
                    {draft.servicePlanId && !draft.planStartDate && (
                        <div style={{ marginTop: 5, fontSize: 11, color: T.warn, fontFamily: T.sans }}>
                            Required — visits are counted from this date. Without it no visit will ever come due.
                        </div>
                    )}
                </CustFieldRow>
                {/* agreementExpiry existed on the record from the start with no
                    control to set it, so every renewal warning was unreachable. */}
                <CustFieldRow label="Coverage ends">
                    <input type="date" value={draft.agreementExpiry || ''}
                        onChange={e => set('agreementExpiry', e.target.value || null)}
                        disabled={coverageOf(draft, plans).kind === 'none'}
                        style={{ ...custInput, opacity: coverageOf(draft, plans).kind === 'none' ? 0.5 : 1 }}/>
                </CustFieldRow>
            </div>

            <CustFieldRow label="Preferred technician">
                <HeldSelect value={draft.preferredTechId || ''} label="A technician" held="not in your technicians" onChange={e => set('preferredTechId', e.target.value || null)} style={custInput}>
                    <option value="">— No preference —</option>
                    {/* One held who is not active is disabled: seen, never picked anew (state §0.443). */}
                    {prefOptions.map(t => (
                        <option key={t.id} value={t.id} disabled={t.status !== 'active'}>
                            {t.name}{t.status !== 'active' ? ` (${labelise(t.status || 'inactive')})` : ''}
                        </option>
                    ))}
                </HeldSelect>
                {prefMissing && (
                    <div style={{ marginTop: 5, fontSize: 11, fontFamily: T.sans, color: T.danger }}>
                        This technician is not in your technicians. Pick another, or set no preference and save to clear it.
                    </div>
                )}
                {prefTech && prefTech.status !== 'active' && (
                    <div style={{ marginTop: 5, fontSize: 11, fontFamily: T.sans, color: T.warn }}>
                        {prefTech.name} is {labelise(prefTech.status)}. The crew builder will still favour them when they return.
                    </div>
                )}
            </CustFieldRow>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                {[['contactName', 'Contact', COLUMN_MAX['dispatch_customers.contact_name']], ['contactPhone', 'Phone'], ['contactEmail', 'Email']].map(([k, l, most]) => (
                    <CustFieldRow key={k} label={l}>
                        <input maxLength={most} value={draft[k] || ''} onChange={e => set(k, e.target.value)} style={custInput}/>
                    </CustFieldRow>
                ))}
            </div>

            <CustFieldRow label="Service address">
                <input value={draft.serviceAddress || ''} onChange={e => set('serviceAddress', e.target.value)} style={custInput}/>
            </CustFieldRow>
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
                {[['serviceCity', 'City', COLUMN_MAX['dispatch_customers.service_city']], ['serviceState', 'State', COLUMN_MAX['dispatch_customers.service_state']], ['serviceZip', 'Zip']].map(([k, l, most]) => (
                    <CustFieldRow key={k} label={l}>
                        <input maxLength={most} value={draft[k] || ''} onChange={e => set(k, e.target.value)} style={custInput}/>
                    </CustFieldRow>
                ))}
            </div>

            <CustFieldRow label="Notes">
                <textarea value={draft.notes || ''} onChange={e => set('notes', e.target.value)} rows={3}
                    style={{ ...custInput, resize: 'vertical' }}/>
            </CustFieldRow>

            <div style={{ padding: '10px 12px', border: `1px solid ${draft.doNotService ? T.danger : T.border}`,
                borderRadius: T.r, marginBottom: 16, background: draft.doNotService ? `${T.danger}0a` : 'transparent' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, color: T.ink, fontFamily: T.sans }}>
                    <input type="checkbox" checked={!!draft.doNotService} onChange={e => set('doNotService', e.target.checked)}/>
                    Do not service
                </label>
                {draft.doNotService && (
                    <input value={draft.doNotServiceReason || ''} onChange={e => set('doNotServiceReason', e.target.value)}
                        placeholder="Reason" style={{ ...custInput, marginTop: 8 }}/>
                )}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                <button onClick={onSave} disabled={saving}
                    style={{ padding: '8px 18px', background: saving ? T.inkMuted : T.ink, color: T.surface,
                        border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 600,
                        cursor: saving ? 'default' : 'pointer', fontFamily: T.sans }}>
                    {saving ? 'Saving…' : (draft._isNew ? 'Create customer' : 'Save changes')}
                </button>
                {status && (
                    <span style={{ fontSize: 12, fontWeight: 600, fontFamily: T.sans,
                        color: status.kind === 'ok' ? T.ok : T.danger }}>{status.msg}</span>
                )}
            </div>
        <div style={{ marginTop: 4 }}>
            <button onClick={onCancel}
                style={{ padding: '8px 14px', background: T.surface, border: `1px solid ${T.borderStrong}`,
                    borderRadius: T.r, fontSize: 13, fontWeight: 600, color: T.inkMid,
                    cursor: 'pointer', fontFamily: T.sans }}>
                {draft._isNew ? 'Discard' : 'Done editing'}
            </button>
        </div>
    </Held>
);

const CustomersView = ({ customers, accounts, techs, jobs, plans, planVisits, propertyTypes, onSaved, onSaid, onScheduleJob, onGoToDue, confirmDiscard }) => {
    const [query,      setQuery]      = React.useState('');
    const [selectedId, setSelectedId] = React.useState(null);
    const [draft,      setDraft]      = React.useState(null);
    const [editing,    setEditing]    = React.useState(false);
    const [saving,     setSaving]     = React.useState(false);
    const [status,     setStatus]     = React.useState(null);
    const [showEmpty,  setShowEmpty]  = React.useState(false);

    // Multi-select within a group (OR), AND across groups — the reference
    // behaviour. Sets rather than a single value, which the old chips used.
    const [fPlans,     setFPlans]     = React.useState(() => new Set());
    const [fTypes,     setFTypes]     = React.useState(() => new Set());
    const [fHistory,   setFHistory]   = React.useState(() => new Set());
    const [fAttention, setFAttention] = React.useState(() => new Set());

    const todayStr = React.useMemo(() => ymd(new Date()), []);
    const soonStr  = React.useMemo(() => { const d = new Date(); d.setDate(d.getDate() + 30); return ymd(d); }, []);

    const stats = React.useMemo(() => {
        const m = {};
        (customers || []).forEach(c => { m[c.id] = custStats(c, jobs, todayStr); });
        return m;
    }, [customers, jobs, todayStr]);

    // Overdue PM count per customer, straight from the recurrence model — the
    // same numbers the Service Due queue shows, so the two can never disagree.
    const overdueBy = React.useMemo(() => {
        const m = {};
        (customers || []).forEach(c => {
            const plan = (plans || []).find(p => p.id === c.servicePlanId);
            if (!plan) { m[c.id] = 0; return; }
            const st = planVisitState(c, plan, jobs, todayStr, planVisits);
            m[c.id] = st.state === 'overdue' ? 1 + (st.missed || 0) : (st.missed || 0);
        });
        return m;
    }, [customers, plans, jobs, todayStr, planVisits]);

    const presentation = React.useMemo(() => planPresentation(plans, customers), [plans, customers]);
    const presOf = (c) => presentationFor(c, presentation);

    const planOf = (c) => (plans || []).find(p => p.id === c.servicePlanId);
    const renewalDays = (c) => {
        if (!coveredBy(c, planOf(c)) || !c.agreementExpiry) return null;
        return daysBetween(todayStr, c.agreementExpiry);
    };

    const q = query.trim().toLowerCase();
    const textMatch = (c) => !q
        || (c.name || '').toLowerCase().includes(q)
        || (c.customerNumber || '').toLowerCase().includes(q);

    const attentionHit = (c, key) => {
        if (key === 'renewal')   { const d = renewalDays(c); return d != null && d <= 30; }
        if (key === 'overdue')   return (overdueBy[c.id] || 0) > 0;
        if (key === 'unsched')   return !(stats[c.id] || {}).nextDate;
        return false;
    };

    const matches = (c) => {
        if (!textMatch(c)) return false;
        if (fPlans.size     && !fPlans.has(c.servicePlanId || 'none')) return false;
        if (fTypes.size     && !fTypes.has(c.customerType || 'commercial')) return false;
        if (fHistory.size   && !fHistory.has(activityBucket(stats[c.id] || { upcoming: 0, completed: 0 }))) return false;
        if (fAttention.size && ![...fAttention].some(k => attentionHit(c, k))) return false;
        return true;
    };

    // Sorted by renewal urgency: the thing the "Needs attention" group exists for
    // should also be the default reading order. Customers with no renewal date
    // fall to the bottom rather than sorting as zero.
    const list = (customers || []).filter(matches).slice().sort((a, b) => {
        const ra = renewalDays(a), rb = renewalDays(b);
        if (ra == null && rb == null) return (a.name || '').localeCompare(b.name || '');
        if (ra == null) return 1;
        if (rb == null) return -1;
        return ra - rb;
    });

    // Counts ignore their OWN group so a facet's number answers "what would I get
    // if I clicked this", not "what is left after everything already applied".
    const countExcluding = (group, predicate) => (customers || []).filter(c => {
        if (!textMatch(c)) return false;
        if (group !== 'plan'      && fPlans.size     && !fPlans.has(c.servicePlanId || 'none')) return false;
        if (group !== 'type'      && fTypes.size     && !fTypes.has(c.customerType || 'commercial')) return false;
        if (group !== 'history'   && fHistory.size   && !fHistory.has(activityBucket(stats[c.id] || { upcoming: 0, completed: 0 }))) return false;
        if (group !== 'attention' && fAttention.size && ![...fAttention].some(k => attentionHit(c, k))) return false;
        return predicate(c);
    }).length;

    const toggle = (setter) => (key) => setter(prev => {
        const next = new Set(prev);
        if (next.has(key)) next.delete(key); else next.add(key);
        return next;
    });

    const anyFilter = fPlans.size || fTypes.size || fHistory.size || fAttention.size;
    const clearAll = () => { setFPlans(new Set()); setFTypes(new Set()); setFHistory(new Set()); setFAttention(new Set()); };

    // Header ledger.
    const underContract = (customers || []).filter(c => coveredBy(c, planOf(c)));
    const contractARR = underContract.reduce((s, c) => {
        const p = planOf(c);
        return s + (p ? annualPlanValue(p) : 0);
    }, 0);

    // The record pane must never sit empty the way the old one did — EXCEPT while
    // a new customer is being created. `startNew` clears selectedId to mean "no row
    // is selected", which this effect read as "nothing selected, select the first
    // one", immediately re-pointing at an existing customer; the editing effect
    // below then overwrote the blank draft with that customer's data. Pressing
    // "+ New customer" opened an existing record.
    const creating = !!(draft && draft._isNew);
    React.useEffect(() => {
        if (creating || (editing && selectedId)) return;   // a filter that hides the record being edited moved the form to another
        if (selectedId && list.some(c => c.id === selectedId)) return;
        if (list.length) setSelectedId(list[0].id);
        else setSelectedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [list.map(c => c.id).join(','), selectedId, creating, editing]);

    const selected = (customers || []).find(c => c.id === selectedId) || null;

    // An edit sends what its form changed, over the customer as the form took them, and again each field an edit whose answer
    // proved nothing sent (state §0.392): the whole form wrote back what somebody else had changed since.
    const opened = React.useRef(null);
    const unsure = React.useRef({});
    const adopting = React.useRef(null);   // a new customer's form become an edit of the one stored (save, state §0.290): its draft is set there
    React.useEffect(() => {
        if (adopting.current && adopting.current === selectedId) { adopting.current = null; return; }
        if (!editing) return;
        // A new customer has no row to load from, and loading `null` over it would
        // blank the form the moment the user started typing.
        if (draft && draft._isNew) return;
        const c = (customers || []).find(x => x.id === selectedId);
        setDraft(c ? { ...c } : null);
        opened.current = c || null;
        if (c) delete unsure.current[c.id];
        setStatus(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [editing, selectedId]);

    const set = (k, v) => setDraft(d => ({ ...d, [k]: v }));

    // Everything that abandons an in-progress form goes through here, so there is
    // one place deciding whether to warn — not a confirm bolted onto each call
    // site, which is how one of them ends up missing it.
    // Held while a Save is out (state §0.290): its answer acted on whatever form was open by then.
    const savingRef = React.useRef(false);
    const edited = draftIsDirty(draft, (customers || []).find(c => c.id === draft?.id));
    const ended = useRecordGuard([[editing && draft ? draft.id : null, edited, saving]]);
    const guarded = (action) => {
        if (saving) return;
        if (edited) {
            if (confirmDiscard) { confirmDiscard(UNSAVED_MSG, () => { if (!savingRef.current) action(); }); return; }
        }
        action();
    };

    const startNew = () => guarded(() => {
        setSelectedId(null);
        setDraft({ _isNew: true, id: 'cust_' + crypto.randomUUID(), name: '', accountId: '',
            contactName: '', contactPhone: '', contactEmail: '',
            customerType: (propertyTypes || [])[0]?.id || 'commercial',
            serviceAddress: '', serviceCity: '', serviceState: '', serviceZip: '',
            serviceAgreement: 'none', servicePlanId: '', planStartDate: '', preferredTechId: '',
            doNotService: false, doNotServiceReason: '', notes: '' });
        setEditing(true);
        setStatus(null);
    });

    const planOnDraft = draft && draft.servicePlanId ? (plans || []).find(p => p.id === draft.servicePlanId) : null;
    const prefTech    = draft && draft.preferredTechId ? (techs || []).find(t => t.id === draft.preferredTechId) : null;
    const prefMissing = !!(draft && draft.preferredTechId) && !prefTech;
    const prefOptions = (techs || [])
        .filter(t => t.status === 'active' || t.id === (draft && draft.preferredTechId))
        .sort((a, b) => (a.name || '').localeCompare(b.name || ''));

    // A new customer's bodies whose answer proved nothing, by its id (state §0.290): any may be the one stored.
    const unproven = useRef({});
    const shownRef = useRef(true);   // the view tabs stay live while a Save is out: a form gone is said above every view
    React.useEffect(() => { shownRef.current = true; return () => { shownRef.current = false; }; }, []);

    const save = async () => {
        if (!draft || !(draft.name || '').trim()) { setStatus({ kind: 'err', msg: 'Name is required.' }); return; }
        setSaving(true); savingRef.current = true; setStatus(null);
        const sayLeft = (msg) => onSaid(`${draft.name.trim()}: ${msg}`);   // the view gone: how it ended, above every view (state §0.445)
        let sentNew = null, sentEdit = null, told = false;
        try {
            const body = { ...draft, name: draft.name.trim(), accountId: draft.accountId || null,
                preferredTechId: draft.preferredTechId || null,
                servicePlanId:   draft.servicePlanId   || null,
                planStartDate:   draft.planStartDate   || null };
            const isNew = body._isNew; delete body._isNew;
            if (isNew) sentNew = body;
            const sent = isNew ? body : techChanges(body, opened.current, unsure.current[draft.id]);
            if (!isNew) sentEdit = sent;
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            const res = await dbFetch('/.netlify/functions/dispatch-customers'
                + (isNew ? '' : '?id=' + encodeURIComponent(draft.id)), {
                method: isNew ? 'POST' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(sent),
            });
            // The ok check first, the house words; a 403 the role's sentence (state §0.248, Q13) — it said "HTTP N".
            let held = null;
            if (!res.ok) {
                const r = await writeRefusalOf(res, 'Your role cannot change customers.');
                if (!stillOrg(askedOrg)) return;
                held = isNew ? heldCreate(res.status, r.body, 'customer', draft.id) : null;
                if (!held) throw refusalError(r.words, r.heard);
                // An earlier press of this create landed (state §0.290): the customer as stored — another member may have changed it
                // since. What this member changed since shows over it, as an edit to save knowingly; never written by itself.
                const bodies = unproven.current[draft.id] || [];
                const shown = overStored(body, held, bodies);
                delete unproven.current[draft.id];
                if (shown.mine.length && !shownRef.current) {
                    onSaved(held);
                    sayLeft('The customer was already created by an earlier press. What you changed since was not saved — open the customer to change it.');
                    return;
                }
                if (shown.mine.length) {
                    onSaved(held);
                    adopting.current = held.id;
                    opened.current = held;
                    setSelectedId(held.id);
                    setDraft(d => (d && d.id === held.id ? overStored({ ...d, name: (d.name || '').trim() }, held, bodies).draft : d));
                    ended('landed', held.id);   // made, and known: what was changed since is typed work like any other
                    setStatus({ kind: 'err', msg: keptSaid('The customer') });
                    return;
                }
                if (shown.differs) { sayLeft(alreadySaid('The customer', 'created')); told = true; }
            }
            const data = held ? {} : await res.json().catch(() => ({}));   // landed: an answer that cannot be read keeps the copy sent
            if (!stillOrg(askedOrg)) return;
            const saved = data.customer || held || body;
            delete unproven.current[saved.id];
            delete unsure.current[saved.id];
            onSaved(saved);
            ended('landed', saved.id);
            if (!shownRef.current) { if (!told) sayLeft('Saved.'); return; }
            // Clear the draft so `creating` goes false again — otherwise the
            // auto-select guard above stays disabled for the rest of the session.
            setDraft(null);
            setSelectedId(saved.id);
            setEditing(false);
            setStatus({ kind: 'ok', msg: 'Saved.' });
        } catch (err) {
            // An answer that proves nothing may have saved it (state §0.263): said so, the form kept with its id — a press
            // again sends the same create, answered with the customer it made (state §0.290).
            if (sentNew && unknownOf(err)) (unproven.current[sentNew.id] = unproven.current[sentNew.id] || []).push(sentNew);
            if (sentEdit && unknownOf(err)) unsure.current[sentEdit.id] = Object.keys(sentEdit);   // with each still unsure from before: it was sent again
            ended(unknownOf(err) ? 'unknown' : true, draft.id);
            const msg = thrownSaid(err, 'The customer', 'saved');
            if (shownRef.current) setStatus({ kind: 'err', msg }); else sayLeft(msg);
        } finally {
            setSaving(false); savingRef.current = false;
        }
    };

    const st  = selected ? (stats[selected.id] || {}) : {};
    const pres = selected ? presOf(selected) : null;
    const selPlan = selected ? (plans || []).find(p => p.id === selected.servicePlanId) : null;
    const rDays = selected ? renewalDays(selected) : null;
    const linkedAccount = selected && selected.accountId ? (accounts || []).find(a => a.id === selected.accountId) : null;

    // Resolved against the DRAFT, not the selected row: while editing, the account
    // being pointed at is whichever one the picker currently shows.
    const draftAccount = draft && draft.accountId ? (accounts || []).find(a => a.id === draft.accountId) : null;
    // The link the "Linked CRM account" options leave out — an account merged into another, one you can't open, one
    // deleted — shown as itself, disabled, on the form and the record view (state §0.209; guide §16, §18b24.3).
    const draftHeld = draft ? heldAccountOption(draft.accountId, accounts) : null;
    const selHeld = selected ? heldAccountOption(selected.accountId, accounts) : null;
    // The options' words (state §0.214): each account's parent, found by id, and the account another customer
    // already stands for — not the one being edited.
    const accountsById = new Map((accounts || []).map(a => [a.id, a]));
    const takenBy = new Map((customers || []).filter(c => c.accountId && c.id !== draft?.id).map(c => [c.accountId, c]));

    // Copies the CRM account's address onto the service address. Never overwrites
    // silently — a service address that is already filled in is usually a site
    // address that deliberately differs from the billing account.
    // Whole, or not at all (state §0.445): one address's street stood with another's city.
    const copyFromAccount = () => {
        if (!draftAccount) return;
        const at = addressOf(draftAccount);
        setDraft(d => (Object.values(serviceOf(d)).some(Boolean) ? d
            : { ...d, serviceAddress: at.address, serviceCity: at.city, serviceState: at.state, serviceZip: at.zip }));
    };

    const custJobs = selected ? (jobs || []).filter(j => j.customerId === selected.id) : [];
    const upcoming = custJobs
        .filter(j => j.scheduledDate && j.scheduledDate >= todayStr && j.status !== 'completed' && j.status !== 'cancelled')
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate)).slice(0, 4);
    const recent = custJobs
        .filter(j => j.status === 'completed' && j.scheduledDate)
        .sort((a, b) => b.scheduledDate.localeCompare(a.scheduledDate)).slice(0, 4);
    // `jobs` are the board's, a crew each, its lead first: read as `assignedTechId`, every one read "Unassigned" (state §0.443).
    const techName = (id) => (id ? techNameIn(techs, id) : 'Unassigned');

    const HIST = [
        { k: 'repeat', label: 'Repeat (2+)' },
        { k: 'once',   label: 'Served once' },
        { k: 'never',  label: 'Never served' },
    ];

    return (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {/* Ledger line + actions */}
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 16, padding: '0 0 12px', flexShrink: 0 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 20, fontFamily: T.serif, fontStyle: 'italic', color: T.ink, lineHeight: 1.15 }}>
                        Service customers
                    </div>
                    <div style={{ fontSize: 12, color: T.inkMid, marginTop: 4, fontFamily: T.sans }}>
                        {(customers || []).length} customer{(customers || []).length === 1 ? '' : 's'}
                        {' · '}{underContract.length} under contract
                        {contractARR > 0 && ` · ${money(contractARR)} contract value`}
                    </div>
                </div>
                <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search name or CUST-…"
                    style={{ ...custInput, width: 190, padding: '7px 9px', fontSize: 12.5 }}/>
                {onGoToDue && (
                    <button onClick={onGoToDue}
                        style={{ padding: '8px 14px', fontSize: 12.5, fontWeight: 600, color: T.ink, whiteSpace: 'nowrap',
                            background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r,
                            cursor: 'pointer', fontFamily: T.sans }}>
                        Mass-schedule PM visits
                    </button>
                )}
                <button onClick={startNew}
                    style={{ padding: '8px 15px', fontSize: 12.5, fontWeight: 700, color: T.surface, whiteSpace: 'nowrap',
                        background: T.ink, border: 'none', borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                    + New customer
                </button>
            </div>

            <div style={{ flex: 1, minHeight: 0, display: 'grid', gridTemplateColumns: '236px 336px 1fr',
                border: `1px solid ${T.border}`, borderRadius: T.r, background: T.bg, overflow: 'hidden' }}>

                {/* ── LEFT: organised facets ─────────────────────────────── */}
                <div style={{ borderRight: `1px solid ${T.border}`, minHeight: 0, overflow: 'auto', padding: '16px 14px' }}>
                    <FacetGroup label="Service contract" note="primary" first>
                        {presentation.map(p => {
                            const n = countExcluding('plan', c => (c.servicePlanId || 'none') === p.id);
                            if (n === 0 && !showEmpty && !fPlans.has(p.id)) return null;
                            const value = (customers || [])
                                .filter(c => (c.servicePlanId || 'none') === p.id)
                                .reduce((s) => s + (p.plan ? annualPlanValue(p.plan) : 0), 0);
                            return <TierFacet key={p.id} pres={p} count={n} value={value}
                                active={fPlans.has(p.id)} onClick={() => toggle(setFPlans)(p.id)}/>;
                        })}
                    </FacetGroup>

                    <FacetGroup label="Property type">
                        {(propertyTypes || []).map(t => {
                            const n = countExcluding('type', c => (c.customerType || 'commercial') === t.id);
                            if (n === 0 && !showEmpty && !fTypes.has(t.id)) return null;
                            return <CheckFacet key={t.id} label={propertyTypeShown(t)}
                                count={n} dim={n === 0}
                                checked={fTypes.has(t.id)} onClick={() => toggle(setFTypes)(t.id)}/>;
                        })}
                    </FacetGroup>

                    <FacetGroup label="Service history">
                        {HIST.map(h => {
                            const n = countExcluding('history', c => activityBucket(stats[c.id] || { upcoming: 0, completed: 0 }) === h.k);
                            if (n === 0 && !showEmpty && !fHistory.has(h.k)) return null;
                            return <CheckFacet key={h.k} label={h.label} count={n} dim={n === 0}
                                checked={fHistory.has(h.k)} onClick={() => toggle(setFHistory)(h.k)}/>;
                        })}
                    </FacetGroup>

                    <FacetGroup label="Needs attention">
                        {[
                            { k: 'renewal', label: 'Renewal ≤ 30 days' },
                            { k: 'overdue', label: 'Overdue PM visits' },
                            { k: 'unsched', label: 'No visit scheduled' },
                        ].map(a => {
                            const n = countExcluding('attention', c => attentionHit(c, a.k));
                            if (n === 0 && !showEmpty && !fAttention.has(a.k)) return null;
                            return <CheckFacet key={a.k} label={a.label} count={n} dim={n === 0}
                                checked={fAttention.has(a.k)} onClick={() => toggle(setFAttention)(a.k)}/>;
                        })}
                    </FacetGroup>

                    <button onClick={() => setShowEmpty(v => !v)}
                        style={{ width: '100%', marginTop: 4, padding: '6px 0', fontSize: 11, fontWeight: 600,
                            color: T.goldInk, background: 'transparent', border: `1px dashed ${T.borderStrong}`,
                            borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                        {showEmpty ? 'Hide empty options' : 'Show empty options'}
                    </button>
                    {anyFilter > 0 && (
                        <button onClick={clearAll}
                            style={{ width: '100%', marginTop: 6, padding: '6px 0', fontSize: 11, fontWeight: 600,
                                color: T.inkMid, background: 'transparent', border: 'none', cursor: 'pointer', fontFamily: T.sans }}>
                            Clear all filters
                        </button>
                    )}
                </div>

                {/* ── MIDDLE: the list ───────────────────────────────────── */}
                <div style={{ borderRight: `1px solid ${T.border}`, minHeight: 0, overflow: 'auto', background: T.surface }}>
                    <div style={{ padding: '11px 14px', borderBottom: `1px solid ${T.border}`, display: 'flex',
                        alignItems: 'baseline', gap: 8, position: 'sticky', top: 0, background: T.surface, zIndex: 1 }}>
                        <span style={{ fontSize: 11.5, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>
                            {fPlans.size === 1
                                ? (presentation.find(p => fPlans.has(p.id)) || {}).label
                                : anyFilter ? 'Filtered' : 'All customers'}
                        </span>
                        <span style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                            {list.length} of {(customers || []).length} · sorted by renewal
                        </span>
                    </div>
                    {list.length === 0 && (
                        <div style={{ padding: '16px 14px', fontSize: 12.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>
                            No customers match these filters.
                        </div>
                    )}
                    {list.map(c => {
                        const p  = presOf(c);
                        const cs = stats[c.id] || {};
                        const on = c.id === selectedId;
                        const od = overdueBy[c.id] || 0;
                        const rd = renewalDays(c);
                        return (
                            <div key={c.id} onClick={() => guarded(() => { setDraft(null); setSelectedId(c.id); setEditing(false); })}
                                style={{ padding: '11px 14px', borderBottom: `1px solid ${T.border}`, cursor: 'pointer',
                                    background: on ? 'rgba(200,185,154,0.16)' : 'transparent',
                                    boxShadow: on ? `inset 3px 0 0 ${p.color}` : 'none' }}>
                                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                    <span style={{ flex: 1, fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans,
                                        overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{c.name}</span>
                                    <span style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.mono }}>{c.customerNumber || '—'}</span>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 5, flexWrap: 'wrap' }}>
                                    <PlanBadge pres={p} small/><PropertyTag type={c.customerType} types={propertyTypes}/>
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 5, fontSize: 11,
                                    color: T.inkMuted, fontFamily: T.sans, flexWrap: 'wrap' }}>
                                    <span>{cs.completed ? `${cs.completed} visit${cs.completed === 1 ? '' : 's'}` : 'Never served'}</span>
                                    <span>·</span>
                                    <span>{cs.nextDate ? `Next ${shortDate(cs.nextDate)}` : 'Unscheduled'}</span>
                                    {od > 0 && <><span>·</span><span style={{ color: T.warn, fontWeight: 700 }}>{od} overdue</span></>}
                                    {rd != null && rd <= 30 && <><span>·</span><span style={{ color: T.danger, fontWeight: 700 }}>{rd}d</span></>}
                                    {c.doNotService && <><span>·</span><span style={{ color: T.danger, fontWeight: 700 }}>do not service</span></>}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {/* ── RIGHT: the service-customer record ─────────────────── */}
                <div style={{ minHeight: 0, overflow: 'auto', padding: '18px 24px 24px' }}>
                    {editing && draft ? (
                        <CustomerEditForm draft={draft} set={set} accounts={accounts} accountsById={accountsById} takenBy={takenBy} techs={techs} plans={plans}
                            propertyTypes={propertyTypes}
                            heldLink={draftHeld} linkedAccount={draftAccount && !isMergeArchived(draftAccount) ? draftAccount : null} copyFromAccount={copyFromAccount}
                            planOnDraft={planOnDraft} prefTech={prefTech} prefMissing={prefMissing} prefOptions={prefOptions}
                            saving={saving} status={status} onSave={save}
                            onCancel={() => guarded(() => { setEditing(false); setDraft(null); setStatus(null); })}/>
                    ) : !selected ? (
                        <div style={{ fontSize: 13, color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic' }}>
                            No customers yet. Use <strong style={{ color: T.ink }}>+ New customer</strong> to add the first one.
                        </div>
                    ) : (
                        <>
                            {/* Identity */}
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: 14 }}>
                                <div style={{ flex: 1, minWidth: 0 }}>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 9, flexWrap: 'wrap' }}>
                                        <div style={{ fontSize: 22, fontFamily: T.serif, fontStyle: 'italic', color: T.ink, lineHeight: 1.15 }}>
                                            {selected.name}
                                        </div>
                                        <PlanBadge pres={pres}/>
                                        {selected.doNotService && (
                                            <span style={{ fontSize: 10.5, fontWeight: 700, color: T.danger, fontFamily: T.sans,
                                                background: `${T.danger}1a`, padding: '2px 8px', borderRadius: 999 }}>Do not service</span>
                                        )}
                                    </div>
                                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 6, fontSize: 12,
                                        color: T.inkMid, fontFamily: T.sans, flexWrap: 'wrap' }}>
                                        <span style={{ fontFamily: T.mono, fontSize: 11 }}>{selected.customerNumber || '—'}</span>
                                        <span>·</span>
                                        <PropertyTag type={selected.customerType} types={propertyTypes}/>
                                        {(selected.serviceAddress || selected.serviceCity) && <>
                                            <span>·</span>
                                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                                                <DIcon name="pin" size={11} color={T.inkMuted}/>
                                                {[selected.serviceAddress, selected.serviceCity, selected.serviceState].filter(Boolean).join(', ')}
                                            </span>
                                        </>}
                                    </div>
                                    {(linkedAccount || selHeld) && (
                                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 8, fontSize: 11.5,
                                            fontWeight: 600, color: T.goldInk, background: T.surface, padding: '4px 9px',
                                            border: `1px solid ${T.border}`, borderRadius: 999, fontFamily: T.sans }}>
                                            <DIcon name="link" size={11} color={T.goldInk}/>Linked to account · {selHeld ? selHeld.label : linkedAccount.name}
                                        </div>
                                    )}
                                </div>
                                <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
                                    <button onClick={() => setEditing(true)}
                                        style={{ padding: '7px 13px', fontSize: 12, fontWeight: 600, color: T.inkMid,
                                            background: T.surface, border: `1px solid ${T.borderStrong}`, borderRadius: T.r,
                                            cursor: 'pointer', fontFamily: T.sans }}>Edit details</button>
                                    {onScheduleJob && (
                                        <button onClick={() => onScheduleJob(selected)}
                                            style={{ padding: '7px 13px', fontSize: 12, fontWeight: 700, color: T.surface,
                                                background: T.ink, border: 'none', borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                                            Schedule job
                                        </button>
                                    )}
                                </div>
                            </div>

                            {/* Contract card */}
                            <div style={{ marginTop: 18, padding: '14px 16px', background: pres.fill,
                                borderLeft: `3px solid ${pres.color}`, borderRadius: T.r }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                                    <DIcon name="shield" size={15} color={pres.color}/>
                                    <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: 0.4, textTransform: 'uppercase',
                                        color: pres.color, fontFamily: T.sans }}>
                                        {selPlan ? `${pres.label} contract` : selected.servicePlanId ? pres.label : 'No service contract'}
                                    </span>
                                    <div style={{ flex: 1 }}/>
                                    {rDays != null && rDays <= 30 && (
                                        <span style={{ fontSize: 10.5, fontWeight: 700, color: T.danger, fontFamily: T.sans,
                                            background: `${T.danger}1a`, padding: '2px 8px', borderRadius: 999 }}>
                                            {rDays < 0 ? `Expired ${Math.abs(rDays)} days ago` : `Renews in ${rDays} days`}
                                        </span>
                                    )}
                                </div>
                                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginTop: 12 }}>
                                    <div>
                                        <div style={eyebrow(null, 9)}>Response SLA</div>
                                        <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, marginTop: 2, fontFamily: T.sans }}>
                                            {selPlan ? planSlaText(selPlan) : 'Best effort'}
                                        </div>
                                    </div>
                                    <div>
                                        <div style={eyebrow(null, 9)}>Preventive maintenance</div>
                                        <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, marginTop: 2, fontFamily: T.sans }}>
                                            {planPmText(selPlan)}
                                        </div>
                                    </div>
                                    <div>
                                        <div style={eyebrow(null, 9)}>Annual value</div>
                                        <div style={{ fontSize: 12.5, fontWeight: 700, color: T.ink, marginTop: 2,
                                            fontFamily: T.sans, fontVariantNumeric: 'tabular-nums' }}>
                                            {selPlan && annualPlanValue(selPlan) > 0
                                                ? '$' + Math.round(annualPlanValue(selPlan)).toLocaleString()
                                                : '—'}
                                        </div>
                                    </div>
                                </div>
                                {selected.servicePlanId && !selected.planStartDate && (
                                    <div style={{ marginTop: 10, fontSize: 11.5, fontWeight: 600, color: T.warn, fontFamily: T.sans }}>
                                        No plan start date — visits are counted from it, so none will ever come due.
                                    </div>
                                )}
                            </div>

                            {/* Service stats */}
                            <div style={{ display: 'flex', gap: 9, marginTop: 16 }}>
                                <MiniStat label="Visits to date" value={st.completed ?? 0}/>
                                <MiniStat label="Open jobs"     value={st.upcoming ?? 0}/>
                                <MiniStat label="Last service"
                                    value={st.lastServed ? `${daysBetween(st.lastServed, todayStr)}d ago` : 'Never'}/>
                                <MiniStat label="Overdue PM" value={overdueBy[selected.id] || 0}
                                    tone={(overdueBy[selected.id] || 0) > 0 ? T.warn : undefined}/>
                            </div>

                            {/* Upcoming + recent */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 20 }}>
                                <div>
                                    <div style={{ ...eyebrow(T.ink), marginBottom: 9 }}>Upcoming work</div>
                                    {upcoming.length === 0 && (
                                        <div style={{ fontSize: 11.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>Nothing scheduled.</div>
                                    )}
                                    {upcoming.map(j => (
                                        <WorkRow key={j.id} icon="calendar" label={j.title || 'Job'}
                                            meta={`${shortDate(j.scheduledDate)} · ${techName(j.assignedTechIds?.[0])}`}/>
                                    ))}
                                </div>
                                <div>
                                    <div style={{ ...eyebrow(T.ink), marginBottom: 9 }}>Recent service</div>
                                    {recent.length === 0 && (
                                        <div style={{ fontSize: 11.5, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>No completed visits yet.</div>
                                    )}
                                    {recent.map(j => (
                                        <WorkRow key={j.id} icon="wrench" label={j.title || 'Job'}
                                            meta={`${shortDate(j.scheduledDate)} · ${techName(j.assignedTechIds?.[0])}`}/>
                                    ))}
                                </div>
                            </div>
                        </>
                    )}
                </div>
            </div>
        </div>
    );
};


// ── Technicians view ──────────────────────────────────────────────────────────
// dispatch_technicians is the source of truth for who can be dispatched. userId
// is a nullable FK to users: an employee tech who needs the mobile app gets one,
// a subcontractor who never logs in does not — so being schedulable never costs
// a Clerk seat. The old settings.users[].dispatch* fields are a separate, board-
// invisible store and are being retired in favour of this table.
const TechniciansView = ({ techsRaw, users, vehicles, skills, certs, licenseLevels, onSaved, onSaid, confirmDiscard }) => {
    const [query,      setQuery]      = React.useState('');
    const [selectedId, setSelectedId] = React.useState(null);
    const [draft,      setDraft]      = React.useState(null);
    const [saving,     setSaving]     = React.useState(false);
    const [status,     setStatus]     = React.useState(null);

    const q = query.trim().toLowerCase();
    const list = (techsRaw || [])
        .filter(t => !q || `${t.firstName} ${t.lastName}`.toLowerCase().includes(q))
        .slice()
        .sort((a, b) => `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`));

    const selected = (techsRaw || []).find(t => t.id === selectedId) || null;
    // The technician as the form took them (state §0.325): an edit sends only what was changed since, so a form opened before
    // another member's change — a rename of its level (§0.324), a working week set from the week view — never writes it back.
    const opened = useRef(null);
    // An edit's fields whose answer proved nothing, by the technician's id (state §0.325): the PUT may have written them, so
    // the next save of that draft sends each again, whatever the form took — a change put back is never read as none. A form
    // that takes the technician again from the list forgets them: it no longer holds what was sent (its second review).
    const unsure = useRef({});

    React.useEffect(() => {
        // `startNew` clears selectedId and then sets a blank draft. Without this
        // guard the effect fired on that same change, found no matching row, and
        // set the draft back to null — so with a technician selected, "+ New"
        // produced NO FORM AT ALL. So a new draft stands while nothing is selected — a technician picked
        // from the list replaces it (it stood over every pick) — and a draft already that row's stands: a
        // save puts the server's answer in it (state §0.201).
        if (draft && ((draft._isNew && selectedId == null) || draft.id === selectedId)) return;
        setDraft(selected ? { ...selected } : null);
        opened.current = selected;
        if (selected) delete unsure.current[selected.id];
        setStatus(null);
    }, [selectedId]);   // eslint-disable-line react-hooks/exhaustive-deps

    // While a save is out the form holds still and stays on this technician — no field, chip or pick changes it,
    // and no list pick or '+ New' leaves it — so its answer is this form's, taken whole (state §0.201: a change
    // typed meanwhile was overwritten, a technician re-opened got its old values back, 'Saved' landed elsewhere).
    const set = (k, v) => { if (saving) return; setDraft(d => ({ ...d, [k]: v })); };
    // The hold as it is now, for what a discard prompt runs later: a save begun behind the open prompt (from the
    // keyboard) let a confirmed pick move the form mid-save.
    const savingRef = React.useRef(false);

    const edited = draftIsDirty(draft, (techsRaw || []).find(t => t.id === draft?.id));
    const ended = useRecordGuard([[draft?.id || null, edited, saving]]);
    const guarded = (action) => {
        if (saving) return;
        if (edited) {
            if (confirmDiscard) { confirmDiscard(UNSAVED_MSG, () => { if (!savingRef.current) action(); }); return; }
        }
        action();
    };

    const startNew = () => guarded(() => {
        setSelectedId(null);
        setStatus(null);
        setDraft({ id: 'dtech_' + crypto.randomUUID(), _isNew: true, firstName: '', lastName: '',
            userId: '', email: '', phone: '', employmentType: 'employee', status: 'active',
            homeZip: '', skills: [], laborRate: '', overtimeRate: '', assignedVehicleId: '', notes: '', workingHours: defaultWorkWeek(),
            licenseLevel: null, certifications: [], memberId: null });   // every field the form shows: another member's is told by it (§0.291)
    });

    // A new technician's bodies whose answer proved nothing, by its id (state §0.291): any may be the one stored.
    const unproven = useRef({});
    const shownRef = useRef(true);   // the view tabs stay live while a Save is out: a form gone is said above every view
    React.useEffect(() => { shownRef.current = true; return () => { shownRef.current = false; }; }, []);

    const save = async () => {
        if (!draft || !(draft.firstName || '').trim() || !(draft.lastName || '').trim()) {
            setStatus({ kind: 'err', msg: 'First and last name are required.' }); return;
        }
        setSaving(true); savingRef.current = true; setStatus(null);
        const sayLeft = (msg) => onSaid(`${draft.firstName.trim()} ${draft.lastName.trim()}: ${msg}`);   // the view gone: how it ended, above every view (state §0.445)
        let sentNew = null, sentEdit = null;
        const keepUnsure = () => { if (sentEdit) unsure.current[sentEdit.id] = [...new Set([...(unsure.current[sentEdit.id] || []), ...Object.keys(sentEdit).filter((k) => k !== 'id')])]; };
        const keepSentNew = () => { if (sentNew) (unproven.current[sentNew.id] = unproven.current[sentNew.id] || []).push(sentNew); keepUnsure(); };
        try {
            const body = { ...draft,
                firstName: draft.firstName.trim(),
                lastName:  draft.lastName.trim(),
                userId:    draft.userId || null,
                assignedVehicleId: draft.assignedVehicleId || null,
                laborRate:    draft.laborRate    === '' ? null : draft.laborRate,
                overtimeRate: draft.overtimeRate === '' ? null : draft.overtimeRate,
            };
            delete body._isNew;
            if (draft._isNew) sentNew = body;
            const sent = draft._isNew ? body : techChanges(body, opened.current, unsure.current[draft.id]);
            if (!draft._isNew) sentEdit = sent;
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            const url = draft._isNew
                ? '/.netlify/functions/dispatch-technicians'
                : '/.netlify/functions/dispatch-technicians?id=' + encodeURIComponent(draft.id);
            const res = await dbFetch(url, {
                method: draft._isNew ? 'POST' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(sent),
            });
            if (!res.ok) {   // the ok check first, the house words; a 403 the role's sentence (state §0.248, Q13)
                const r = await writeRefusalOf(res, 'Your role cannot change technicians.');
                if (!stillOrg(askedOrg)) return;
                const held = sentNew ? heldCreate(res.status, r.body, 'technician', draft.id) : null;
                if (!held) throw refusalError(r.words, r.heard);
                // An earlier press of this create landed (state §0.291): the technician as stored, and what this member changed since
                // over it, as an edit to save. A login is picked by the member's app id and stored as their Clerk identity: one value.
                const asStored = (b) => (b && b.userId && b.userId === held.memberId ? { ...b, userId: held.userId } : b);
                const shown = overStored(asStored(body), held, (unproven.current[draft.id] || []).map(asStored));
                delete unproven.current[draft.id];
                onSaved(held);
                if (!shownRef.current) {
                    sayLeft(shown.mine.length ? 'The technician was already created by an earlier press. What you changed since was not saved — open the technician to change it.'
                        : shown.differs ? alreadySaid('The technician', 'created') : 'Technician created.');
                    return;
                }
                opened.current = held;
                ended('landed', held.id);
                setDraft(shown.draft); setSelectedId(held.id);
                setStatus(shown.mine.length ? { kind: 'err', msg: keptSaid('The technician') }
                    : { kind: 'ok', msg: shown.differs ? alreadySaid('The technician', 'created') : 'Technician created' });
                return;
            }
            const data = await res.json().catch(() => ({}));
            if (!stillOrg(askedOrg)) return;
            const saved = data.technician;
            if (!saved) keepSentNew();   // landed, its answer unreadable: the next press is answered with it
            else delete unproven.current[saved.id];
            // The form takes the server's answer (state §0.201): the login stored is the member's Clerk identity
            // (the pick sent their app id), the row's updatedAt moved, a create is new no more — the form read as
            // unsaved after every save. Nothing changed it while the save was out (set, the picker and guarded
            // hold still), so the answer is this form's.
            // Their vehicle is the tab's to say: the vehicle's own side may name them, which this row does not say (state §0.446).
            const has = saved ? onSaved(saved, 'assignedVehicleId' in sent) : null;
            const taken = saved && { ...saved, assignedVehicleId: has || null };
            if (saved) opened.current = taken;
            if (saved) delete unsure.current[saved.id];   // proved: the row it answered is what the next save reads against
            if (saved) { setDraft({ ...taken }); setSelectedId(saved.id); }
            ended('landed', draft.id);
            const msg = draft._isNew ? 'Technician created' : 'Saved';
            if (shownRef.current) setStatus({ kind: 'ok', msg }); else sayLeft(`${msg}.`);
        } catch (e) {
            if (unknownOf(e)) keepSentNew();
            ended(unknownOf(e) ? 'unknown' : true, draft.id);
            const msg = thrownSaid(e, 'The technician', 'saved');   // maybe (state §0.263)
            if (shownRef.current) setStatus({ kind: 'err', msg }); else sayLeft(msg);
        } finally {
            setSaving(false); savingRef.current = false;
        }
    };

    // The login is a member's Clerk identity, which the screen never sees; the server says which member it names
    // (memberId, their app id), and a pick is sent as the member's app id — the server stores their login and
    // refuses a member not of this org, one not signed in yet, or one another technician holds (state §0.201).
    // Re-picking the member the row already names restores the row's own login: nothing changed.
    const linkedUser = draft && draft.memberId ? (users || []).find(u => u.id === draft.memberId) : null;
    // A member the list this page loaded lacks: one who joined since (state §0.443: the login read "No login").
    const loginOff = !!draft?.memberId && !linkedUser;

    // While a save is out the hold is shown: the list and the form dimmed and out of the pointer's reach, a wait
    // cursor (state §0.201 — it was silent: typing and clicks did nothing, with no sign why).
    const held = saving ? { opacity: 0.6, pointerEvents: 'none' } : null;

    return (
        <div style={{ display: 'flex', height: '100%', overflow: 'hidden', cursor: saving ? 'wait' : undefined }} aria-busy={saving}>
            <div style={{ width: 300, borderRight: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', background: T.surface, ...held }}>
                <div style={{ padding: 12, borderBottom: `1px solid ${T.border}`, display: 'flex', gap: 8 }}>
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search technicians"
                        style={{ ...custInput, padding: '7px 9px', fontSize: 12.5 }}/>
                    <button onClick={startNew}
                        style={{ padding: '7px 12px', background: T.ink, color: T.surface, border: 'none',
                            borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                        + New
                    </button>
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                    {list.length === 0 && (
                        <div style={{ padding: 16, fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans }}>
                            No technicians{q ? ' match that search' : ' yet'}.
                        </div>
                    )}
                    {list.map(t => (
                        <div key={t.id} onClick={() => guarded(() => setSelectedId(t.id))}
                            style={{ padding: '10px 12px', borderBottom: `1px solid ${T.border}`, cursor: 'pointer',
                                background: t.id === selectedId ? T.surface2 : 'transparent' }}>
                            <div style={{ fontSize: 13, fontWeight: t.id === selectedId ? 700 : 500, color: T.ink, fontFamily: T.sans }}>
                                {t.firstName} {t.lastName}
                            </div>
                            <div style={{ marginTop: 3, display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans }}>{labelise(t.employmentType)}</span>
                                {t.memberId
                                    ? <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${T.ok}14`, color: T.ok, fontWeight: 700 }}>app user</span>
                                    : t.userId
                                        ? <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${T.warn}14`, color: T.warn, fontWeight: 700 }}>unknown login</span>
                                        : <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${T.inkMuted}14`, color: T.inkMuted, fontWeight: 700 }}>no login</span>}
                                {t.status !== 'active' && (
                                    <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${T.warn}14`, color: T.warn, fontWeight: 700 }}>{labelise(t.status)}</span>
                                )}
                                {!t.licenseLevel && (
                                    <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8, background: `${T.danger}14`, color: T.danger, fontWeight: 700 }}>no license</span>
                                )}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
                {!draft ? (
                    <div style={{ fontSize: 13, color: T.inkMuted, fontFamily: T.sans }}>
                        Select a technician, or create one.
                    </div>
                ) : (
                    <div style={{ maxWidth: 620, ...held }}>
                        <div style={{ fontSize: 20, fontStyle: 'italic', fontWeight: 300, color: T.ink, fontFamily: T.serif, marginBottom: 16 }}>
                            {draft._isNew ? 'New technician' : `${draft.firstName} ${draft.lastName}`}
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="First name *">
                                <input maxLength={COLUMN_MAX['dispatch_technicians.first_name']} value={draft.firstName || ''} onChange={e => set('firstName', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="Last name *">
                                <input maxLength={COLUMN_MAX['dispatch_technicians.last_name']} value={draft.lastName || ''} onChange={e => set('lastName', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                        </div>

                        <CustFieldRow label="Linked app user">
                            <HeldSelect value={draft.memberId || (draft.userId ? '__held__' : '')} label="A member" held="not in your member list"
                                onChange={e => { if (saving) return; const v = e.target.value; setDraft(d => { const row = (techsRaw || []).find(t => t.id === d.id);
                                    return { ...d, userId: v && row && row.memberId === v ? row.userId : v, memberId: v || null }; }); }}
                                style={custInput}>
                                <option value="">— No login (subcontractor) —</option>
                                {draft.userId && !draft.memberId && <option value="__held__" disabled>Unknown login — no member of this organization has it</option>}
                                {(users || []).map(u => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
                            </HeldSelect>
                            <div style={{ marginTop: 5, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                {linkedUser
                                    ? 'Signs in to the app. Required for mobile access to their own jobs.'
                                    : loginOff
                                    ? 'Signs in to the app as a member who is not in the member list this page loaded. Reload the page to see their name.'
                                    : draft.userId && !draft.memberId
                                        ? 'No member of your organization has this login, so no one signs in as this technician. Pick a member, or No login to clear it.'
                                        : 'Schedulable without an app login — no seat is consumed.'}
                            </div>
                        </CustFieldRow>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="Email">
                                <input value={draft.email || ''} onChange={e => set('email', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="Phone">
                                <input value={draft.phone || ''} onChange={e => set('phone', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                        </div>

                        <CustFieldRow label="License level">
                            <select value={draft.licenseLevel || ''} onChange={e => set('licenseLevel', e.target.value)} style={custInput}>
                                <option value="">— Not set —</option>
                                {draft.licenseLevel && !(licenseLevels || []).includes(draft.licenseLevel) && (
                                    <option value={draft.licenseLevel} disabled>{draft.licenseLevel} (not in your licence list)</option>
                                )}
                                {(licenseLevels || []).map(l => <option key={l} value={l}>{l}</option>)}
                            </select>
                            <div style={{ marginTop: 5, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                {draft.licenseLevel
                                    ? 'Matched against each job\u2019s minimum licence requirement.'
                                    : 'Unset — this technician is blocked from any job that specifies a minimum licence.'}
                            </div>
                        </CustFieldRow>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="Employment">
                                <HeldSelect value={draft.employmentType || 'employee'} label={labelise(draft.employmentType)} held="not an employment type"
                                    onChange={e => set('employmentType', e.target.value)} style={custInput}>
                                    {EMPLOYMENT_TYPES.map(t => <option key={t} value={t}>{labelise(t)}</option>)}
                                </HeldSelect>
                            </CustFieldRow>
                            <CustFieldRow label="Status">
                                <HeldSelect value={draft.status || 'active'} label={labelise(draft.status)} held="not a technician status"
                                    onChange={e => set('status', e.target.value)} style={custInput}>
                                    {TECH_STATUSES.map(s => <option key={s} value={s}>{labelise(s)}</option>)}
                                </HeldSelect>
                            </CustFieldRow>
                            <CustFieldRow label="Home zip">
                                <input value={draft.homeZip || ''} onChange={e => set('homeZip', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                        </div>

                        {/* Skills and certifications are always shown. Hiding them when the
                            catalogue is empty made it look as though there was nowhere to set
                            them; the empty state now says where the catalogue is configured. */}
                        <CustFieldRow label="Skills">
                            {(skills || []).length === 0 ? (
                                <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                                    No skills defined yet — add them under Settings → Dispatch → Skills &amp; certifications.
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                    {(skills || []).map(s => {
                                        const on = (draft.skills || []).includes(s.id);
                                        return (
                                            <span key={s.id}
                                                onClick={() => set('skills', on
                                                    ? (draft.skills || []).filter(x => x !== s.id)
                                                    : [...(draft.skills || []), s.id])}
                                                style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                    border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : 'transparent',
                                                    color: on ? T.surface : T.inkMid, fontFamily: T.sans }}
                                                role="checkbox" aria-checked={!!on} title={on ? 'Click to remove' : 'Click to add'}>
                                                {on ? '✓ ' : '+ '}{s.name}
                                            </span>
                                        );
                                    })}
                                </div>
                            )}
                            <HeldChips held={draft.skills} list={skills} noun="A skill" listName="skills" onRemove={x => set('skills', draft.skills.filter(y => y !== x))}/>
                        </CustFieldRow>

                        <CustFieldRow label="Certifications">
                            {(certs || []).length === 0 ? (
                                <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                                    No certifications defined yet — add them under Settings → Dispatch → Skills &amp; certifications.
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                    {(certs || []).map(c => {
                                        const on = (draft.certifications || []).some(x => entryIdOf(x) === c.id);   // an older row holds an object
                                        // Turned on again, it is the entry they were opened with: its expiry is what crew scoring reads.
                                        // A new technician's form opened with none — the ref still holds whoever was picked before.
                                        const was = opened.current?.id !== draft.id ? [] : (opened.current.certifications || []).filter(x => entryIdOf(x) === c.id);
                                        return (
                                            <span key={c.id}
                                                onClick={() => set('certifications', on
                                                    ? (draft.certifications || []).filter(x => entryIdOf(x) !== c.id)
                                                    : [...(draft.certifications || []), ...(was.length ? was : [c.id])])}
                                                style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                    border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : 'transparent',
                                                    color: on ? T.surface : T.inkMid, fontFamily: T.sans }}>
                                                {c.name}
                                            </span>
                                        );
                                    })}
                                </div>
                            )}
                            <HeldChips held={draft.certifications} list={certs} noun="A certification" listName="certifications" onRemove={x => set('certifications', draft.certifications.filter(y => y !== x))}/>
                        </CustFieldRow>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="Labor rate / hr">
                                <input type="number" step="0.01" min="0" value={draft.laborRate ?? ''} onChange={e => set('laborRate', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="Overtime rate / hr">
                                <input type="number" step="0.01" min="0" value={draft.overtimeRate ?? ''} onChange={e => set('overtimeRate', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="Assigned vehicle">
                                <HeldSelect value={draft.assignedVehicleId || ''} label="A vehicle" held="not in your vehicles"
                                    onChange={e => set('assignedVehicleId', e.target.value)} style={custInput}>
                                    <option value="">— None —</option>
                                    {(vehicles || []).map(v => <option key={v.id} value={v.id}>{v.name || 'Unnamed vehicle'}</option>)}
                                </HeldSelect>
                            </CustFieldRow>
                        </div>

                        <CustFieldRow label="Notes">
                            <textarea value={draft.notes || ''} onChange={e => set('notes', e.target.value)} rows={3}
                                style={{ ...custInput, resize: 'vertical' }}/>
                        </CustFieldRow>

                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <button onClick={save} disabled={saving}
                                style={{ padding: '8px 18px', background: saving ? T.inkMuted : T.ink, color: T.surface,
                                    border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 600,
                                    cursor: saving ? 'default' : 'pointer', fontFamily: T.sans }}>
                                {saving ? 'Saving…' : (draft._isNew ? 'Create technician' : 'Save changes')}
                            </button>
                            {status && (
                                <span style={{ fontSize: 12, fontWeight: 600, fontFamily: T.sans,
                                    color: status.kind === 'ok' ? T.ok : T.danger }}>{status.msg}</span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};


// ── Jobs view ─────────────────────────────────────────────────────────────────
// Every job, editable. Until now a job could be created and crewed but never
// corrected — priority, title, duration, crew size, licence, skills and the
// service address were all frozen after create, even though the PUT endpoint
// supported all of them.
//
// The address lives on dispatch_service_locations (the job only holds locationId) and
// goes with the job in its one Save (state §0.445): it is this job's, and the server
// corrects the row or gives the job another, never moving another job at the same address.
// The statuses this screen sets: every one of the app's but the follow-up, which only the API sets — a job holding it draws it
// disabled, and the list's filter offers it while a loaded job has it (state §0.443).
const JOB_STATUSES = KNOWN_STATUSES.filter(s => s !== 'requires_follow_up');
const heldStatusWords = (status) => (KNOWN_STATUSES.includes(status) ? 'not one to pick here' : 'not a job status');

// Types are scoped to a category. A type with no categoryId is shared and shows
// under every category, so partially-categorised lists still work.
const typesForCategory = (allTypes, categoryId) =>
    (allTypes || []).filter(t => !t.categoryId || t.categoryId === categoryId);
// A type a job holds that its category does not offer: another category's, or one the org no longer has.
const heldJobTypeLabel = (allTypes, id, categoryId) => {
    const type = (allTypes || []).find(t => t.id === id);
    if (!type) return heldWords(heldEntry(id, 'A job type'), 'not in your job types');
    return `${type.name} (${categoryId ? 'not in this job category' : 'pick its job category first'})`;
};

// ── Invoice on a job (state §0.149) ───────────────────────────────────────────
// The job's live invoice — draft → issued → paid, or void — raised from the
// job's line items and editable only as a draft. Every write goes to
// invoices.mjs FIRST and the panel adopts the server's row; the job's mirrored
// value comes back on the same response and is handed up (onJobMirror) so the
// board's figure follows. A refusal is shown in the panel, never logged
// (§18b32). Module scope: a component defined inside JobsView would remount on
// every keystroke there (CLAUDE.md).
const invoiceTone = (s) => ({ draft: T.inkMuted, issued: T.info, paid: T.ok, void: T.inkMuted }[s] || T.inkMuted);

const InvoiceStatusPill = ({ status }) => {
    const c = invoiceTone(status);
    return (
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '2px 8px', borderRadius: 999, fontSize: 10.5, fontWeight: 700,
            background: `${c}18`, color: c, fontFamily: T.sans, letterSpacing: 0.3, textTransform: 'uppercase' }}>
            <span style={{ width: 6, height: 6, borderRadius: '50%', background: c }}/>{invoiceStatusLabel(status)}
        </span>
    );
};

const invoiceInput = { ...custInput, padding: '6px 8px', fontSize: 12.5 };

// The draft's lines: description, kind, quantity, unit price, taxable, remove.
// Strings while typing; cleanInvoiceLines coerces on save (and for the preview).
const InvoiceLineEditor = ({ lines, onChange }) => {
    const setLine = (i, k, v) => onChange(lines.map((l, j) => j === i ? { ...l, [k]: v } : l));
    return (
        <div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 96px 64px 90px 56px 28px', gap: 6, marginBottom: 4, fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontFamily: T.sans }}>
                <span>Description</span><span>Kind</span><span>Qty</span><span>Unit price</span><span>Taxable</span><span/>
            </div>
            {lines.map((l, i) => (
                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 96px 64px 90px 56px 28px', gap: 6, marginBottom: 6, alignItems: 'center' }}>
                    <input value={l.description ?? ''} onChange={e => setLine(i, 'description', e.target.value)} placeholder="What was done or supplied" style={invoiceInput} aria-label={`Line ${i + 1} description`}/>
                    <select value={JOB_LINE_TYPES.includes(l.itemType) ? l.itemType : 'part'} onChange={e => setLine(i, 'itemType', e.target.value)} style={invoiceInput} aria-label={`Line ${i + 1} kind`}>
                        {JOB_LINE_TYPES.map(t => <option key={t} value={t}>{labelise(t)}</option>)}
                    </select>
                    <input type="number" step="0.01" min="0" value={l.quantity ?? 1} onChange={e => setLine(i, 'quantity', e.target.value)} style={invoiceInput} aria-label={`Line ${i + 1} quantity`}/>
                    <input type="number" step="0.01" value={l.unitPrice ?? 0} onChange={e => setLine(i, 'unitPrice', e.target.value)} style={invoiceInput} aria-label={`Line ${i + 1} unit price`}/>
                    <input type="checkbox" checked={l.taxable !== false} onChange={e => setLine(i, 'taxable', e.target.checked)} aria-label={`Line ${i + 1} taxable`} style={{ justifySelf: 'center' }}/>
                    <button onClick={() => onChange(lines.filter((_, j) => j !== i))} title="Remove line" aria-label={`Remove line ${i + 1}`}
                        style={{ background: 'transparent', border: 'none', color: T.inkMuted, cursor: 'pointer', fontSize: 14, padding: 0, fontFamily: T.sans }}>×</button>
                </div>
            ))}
            <button onClick={() => onChange([...lines, { description: '', itemType: 'part', quantity: 1, unitPrice: 0, taxable: true }])}
                style={{ width: '100%', marginTop: 2, background: T.surface2, border: `1px solid ${T.borderStrong}`, color: T.ink, padding: '8px 12px', fontSize: 12.5, fontWeight: 600, borderRadius: T.r, cursor: 'pointer', fontFamily: T.sans }}>
                + Add line
            </button>
        </div>
    );
};

const InvoiceTotals = ({ lines, taxRate, invoice }) => {
    const t = invoiceTotals(lines, taxRate);
    const row = (label, value, bold) => (
        <div key={label} style={{ display: 'flex', justifyContent: 'space-between', padding: '2px 0', fontSize: bold ? 13 : 12, fontWeight: bold ? 700 : 400, color: bold ? T.ink : T.inkMid, fontFamily: T.sans }}>
            <span>{label}</span><span>{value}</span>
        </div>
    );
    return (
        <div style={{ marginTop: 8, paddingTop: 8, borderTop: `1px solid ${T.border}`, maxWidth: 280, marginLeft: 'auto' }}>
            {row('Subtotal', fmtMoney(t.subtotal))}
            {row(`Tax (${t.taxRate}%)`, fmtMoney(t.taxAmount))}
            {row('Total', fmtMoney(t.total), true)}
            {invoice?.status === 'paid' && row(`Paid ${invoice.paidAt || ''}`, fmtMoney(invoice.amountPaid ?? t.total))}
        </div>
    );
};

const JobInvoicePanel = ({ job, showConfirm, onJobMirror, onSaid, onWork, onEnded }) => {
    const [invoice, setInvoice] = React.useState(null);   // the live invoice, else the latest
    const [history, setHistory] = React.useState([]);     // every invoice on the job, newest first
    const [loading, setLoading] = React.useState(false);
    const [err,     setErr]     = React.useState('');
    const [busy,    setBusy]    = React.useState(false);
    const [draft,   setDraft]   = React.useState(null);   // the editing copy of a draft invoice
    const [paying,  setPaying]  = React.useState(null);   // { paidAt, amountPaid } while marking paid
    const [unread,  setUnread]  = React.useState(false);  // the job's invoices could not be read: never "No invoice … yet"
    // What the leave guard is told (state §0.445), by the Jobs view, whose one call it is: the invoice, whether a line or a
    // payment was typed over what its form opened with, and whether a save is out.
    const openedAt = useRef('');
    const form = draft || paying;
    const from = `inv:${invoice?.id || job.id}`, edited = !!form && JSON.stringify(form) !== openedAt.current;
    React.useEffect(() => { onWork([from, edited, busy]); }, [from, edited, busy]);   // eslint-disable-line react-hooks/exhaustive-deps
    // Gone — another job, another view — a save's answer is said on the banner, naming its invoice.
    const shownRef = useRef(true);
    React.useEffect(() => { shownRef.current = true; return () => { shownRef.current = false; onWork([null, false, false]); }; }, []);   // eslint-disable-line react-hooks/exhaustive-deps
    const say = (words) => (shownRef.current ? setErr(words) : onSaid({ text: `${invoice?.invoiceNumber || job.jobNumber || job.title}: ${words}`, jobId: job.id }));
    const createUnsure = useRef(false);   // a create whose answer proved nothing: the invoice may stand

    React.useEffect(() => {
        let cancelled = false;
        setInvoice(null); setHistory([]); setDraft(null); setPaying(null); setErr(''); setUnread(false);
        if (!job?.id) return;
        setLoading(true);
        (async () => {
            try {
                const res  = await dbFetch('/.netlify/functions/invoices?jobId=' + encodeURIComponent(job.id));
                // The ok check first, the house words (state §0.248, docs/design/refusal-sweep Part 11): a refusal in the
                // server's words; a landed answer that cannot be read is said — never taken as {} ("No invoice on this
                // job yet" over a read that failed); a lost connection blamed when the server answered, no more.
                if (!res.ok) { const why = await readRefusal(res); if (!cancelled) { setUnread(true); setErr(`Invoices did not load — ${why}`); } return; }
                const data = await res.json().catch(() => null);
                if (cancelled) return;
                if (!data || !Array.isArray(data.invoices)) { setUnread(true); setErr('Invoices did not load — Its answer could not be read. Reload to see it.'); return; }
                const list = data.invoices;
                setHistory(list);
                setInvoice(list.find(isLiveInvoice) || list[0] || null);
            } catch (e) {
                if (!cancelled) { setUnread(true); setErr(`Invoices did not load — ${failureWords(e)}`); }
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, [job?.id]);

    const adopt = (data) => {
        if (data.invoice) {
            createUnsure.current = false;
            setInvoice(data.invoice);
            setHistory(prev => [data.invoice, ...prev.filter(i => i.id !== data.invoice.id)]);
        }
        if (data.job && onJobMirror) onJobMirror(data.job);
    };
    // `done` names the write ('created', 'issued', …): "The invoice was not created — why" on a refusal or a failure, in
    // the house words (state §0.248, Part 11) — it said the bare status, the ref dropped, or blamed the connection when
    // the server answered. A landed write whose answer cannot be read is said, never adopted as {}; it answers true, so an
    // editor it closes on a landed write still closes.
    const write = async (url, options, done) => {
        setBusy(true); setErr('');
        const askedOrg = requestOrg(), creates = options.method === 'POST';
        try {
            const res  = await dbFetch(url, options);
            if (!res.ok) {
                const r = await writeRefusalOf(res);
                // A create answered that the job already holds a live invoice names it (invoices.mjs): that invoice is shown —
                // the one an earlier press made, or another member's (census-B finding (d); state §0.263). It was said as refused.
                if (options.method === 'POST' && res.status === 409 && r.body?.invoice && typeof r.body.invoice === 'object') { adopt({ invoice: r.body.invoice }); if (!shownRef.current) say(r.words); return r.body; }
                // Changed by another member meanwhile (state §0.439): the invoice as it stands is shown under the words, the form
                // over it closed — kept open, its next Save wrote the old copy over the change it had just been told of.
                if (r.body?.code === 'stale' && r.body.invoice) { adopt({ invoice: r.body.invoice }); setDraft(null); setPaying(null); }
                // Only the server's own refusal is "not" (state §0.263, the unknown-save rule); any other may have written it. After a
                // create that may have landed, a refusal is of this press alone (state §0.445).
                if (stillOrg(askedOrg)) onEnded(r.heard ? true : 'unknown', from);
                if (creates && !r.heard) createUnsure.current = true;
                say(!r.heard ? maybeSaid('The invoice', done, r.words) : creates && createUnsure.current
                    ? `The invoice was not created by this press — ${r.words} An earlier press may have created it: reload to see.` : `The invoice was not ${done} — ${r.words}`);
                return null;
            }
            const data = await res.json().catch(() => null);
            if (stillOrg(askedOrg)) onEnded('landed', from);
            // Marked unread (the review of §0.248): never "No invoice on this job yet" and its Create under "The invoice was
            // created — …"; every landed write's answer names its invoice (invoices.mjs), so one that names none is unread too.
            if (!data || typeof data !== 'object' || !data.invoice) { setUnread(true); say(`The invoice was ${done} — Its answer could not be read. Reload to see it.`); return true; }
            adopt(data);
            if (!shownRef.current) say(`The invoice was ${done}.`);
            return data;
        } catch (e) {
            if (stillOrg(askedOrg)) onEnded('unknown', from);
            if (creates) createUnsure.current = true;
            say(maybeSaid('The invoice', done, failureWords(e)));   // no answer: it may have been written (state §0.263)
            return null;
        } finally {
            setBusy(false);
        }
    };
    const post = (body) => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const put  = (body) => ({ method: 'PUT',  headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const url  = (id) => '/.netlify/functions/invoices' + (id ? '?id=' + encodeURIComponent(id) : '');

    const create = () => write(url(), post({ jobId: job.id, issueDate: invoiceToday() }), 'created');
    const issue  = () => write(url(invoice.id), put({ status: 'issued' }), 'issued');
    const voidIt = () => {
        const go = () => write(url(invoice.id), put({ status: 'void' }), 'voided');
        // Its button says Void (state §0.272): the confirm's default for a danger is "Delete", and a void keeps the invoice.
        if (showConfirm) showConfirm(`Void ${invoice.invoiceNumber}? It stays on record as void, and a new invoice can be raised for this job.`, go, true, { confirm: 'Void invoice' });
        else go();
    };
    const markPaid = async () => {
        const r = await write(url(invoice.id), put({ status: 'paid', paidAt: paying?.paidAt || invoiceToday(), amountPaid: paying?.amountPaid === '' ? undefined : paying?.amountPaid }), 'marked paid');
        if (r) setPaying(null);
    };
    // `dueEdited`: the due date was typed here, and stays whatever the terms become.
    const openForm = (set, v) => { openedAt.current = JSON.stringify(v); set(v); };
    const startEdit = () => openForm(setDraft, { dueEdited: false,
        lineItems: (invoice.lineItems || []).map(l => ({ ...l })),
        taxRate: invoice.taxRate ?? 0, issueDate: invoice.issueDate || '', dueDate: invoice.dueDate || '',
        paymentTerms: invoice.paymentTerms || '', customerPoNumber: invoice.customerPoNumber || '', notes: invoice.notes || '',
    });
    const saveDraft = async () => {
        const r = await write(url(invoice.id), put({
            lineItems: draft.lineItems, taxRate: draft.taxRate === '' ? 0 : draft.taxRate,
            issueDate: draft.issueDate || null, dueDate: draft.dueDate || null,
            paymentTerms: draft.paymentTerms, customerPoNumber: draft.customerPoNumber, notes: draft.notes,
        }), 'saved');
        if (r) setDraft(null);
    };
    // New terms, or a new issue date, move a due date the old ones gave (state §0.442) — worked out from the invoice as it was opened,
    // never the last keystroke: "Net 30" typed over to "Net 60" passes through "Net 6". One typed by hand stays.
    const setD = (k, v) => setDraft(d => {
        const next = { ...d, [k]: v, ...(k === 'dueDate' ? { dueEdited: true } : {}) };
        if ((k === 'paymentTerms' || k === 'issueDate') && !d.dueEdited) next.dueDate = dueDateFollowing(invoice, { issueDate: next.issueDate || null, paymentTerms: next.paymentTerms }) || '';
        return next;
    });

    const btn = (primary) => ({ padding: '6px 12px', background: primary ? T.ink : 'transparent', color: primary ? T.surface : T.inkMid,
        border: primary ? 'none' : `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, cursor: busy ? 'not-allowed' : 'pointer', fontFamily: T.sans, opacity: busy ? 0.6 : 1 });
    const dangerBtn = { ...btn(false), color: T.danger, borderColor: `${T.danger}66` };
    const earlier = history.filter(i => i.id !== invoice?.id);

    return (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, padding: 12, marginBottom: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, fontFamily: T.sans }}>Invoice</div>
                {invoice && <span style={{ fontSize: 12, color: T.ink, fontFamily: T.mono }}>{invoice.invoiceNumber}</span>}
                {invoice && <InvoiceStatusPill status={invoice.status}/>}
            </div>
            {loading && <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>Loading…</div>}
            {err && <div role="alert" style={{ fontSize: 12, color: T.danger, fontFamily: T.sans, marginBottom: 8 }}>{err}</div>}

            {!loading && !invoice && !unread && (
                <div>
                    <div style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, marginBottom: 8, lineHeight: 1.45 }}>
                        No invoice on this job yet. One is raised from the job's line items (a job made from a quote carries the quote's), as a draft you can edit before issuing.
                    </div>
                    <button onClick={create} disabled={busy} style={btn(true)}>{busy ? 'Creating…' : 'Create invoice'}</button>
                </div>
            )}

            {invoice && !draft && (
                <div>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 8, fontSize: 12, fontFamily: T.sans }}>
                        {[['Issued', invoice.issueDate || '—'], ['Due', invoice.dueDate || '—'], ['Terms', invoice.paymentTerms || '—'], ['PO', invoice.customerPoNumber || '—']].map(([k, v]) => (
                            <div key={k}><div style={{ fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5 }}>{k}</div><div style={{ color: T.ink }}>{v}</div></div>
                        ))}
                    </div>
                    {(invoice.lineItems || []).length === 0 ? (
                        <div style={{ fontSize: 12, color: T.inkMuted, fontStyle: 'italic', fontFamily: T.sans }}>No lines yet{isInvoiceEditable(invoice.status) ? ' — Edit to add them.' : '.'}</div>
                    ) : (
                        <div>
                            {(invoice.lineItems || []).map((l, i) => (
                                <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 80px 56px 90px 90px', gap: 6, padding: '4px 0', borderBottom: `1px solid ${T.border}`, fontSize: 12, fontFamily: T.sans, color: T.inkMid }}>
                                    <span style={{ color: T.ink }}>{l.description}{l.partNumber ? <span style={{ fontFamily: T.mono, fontSize: 10.5, color: T.inkMuted }}> · {l.partNumber}</span> : null}</span>
                                    <span>{labelise(l.itemType || 'part')}</span>
                                    <span style={{ textAlign: 'right' }}>{l.quantity}</span>
                                    <span style={{ textAlign: 'right' }}>{fmtMoney(l.unitPrice)}</span>
                                    <span style={{ textAlign: 'right', color: T.ink, fontWeight: 600 }}>{fmtMoney(l.totalPrice)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                    <InvoiceTotals lines={invoice.lineItems || []} taxRate={invoice.taxRate ?? 0} invoice={invoice}/>
                    {invoice.notes && <div style={{ marginTop: 6, fontSize: 12, color: T.inkMid, fontFamily: T.sans, whiteSpace: 'pre-wrap' }}>{invoice.notes}</div>}

                    <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap', alignItems: 'center' }}>
                        {invoice.status === 'draft' && <>
                            <button onClick={issue} disabled={busy} style={btn(true)}>Issue invoice</button>
                            <button onClick={startEdit} disabled={busy} style={btn(false)}>Edit</button>
                            <button onClick={voidIt} disabled={busy} style={dangerBtn}>Void</button>
                        </>}
                        {invoice.status === 'issued' && !paying && <>
                            <button onClick={() => openForm(setPaying, { paidAt: invoiceToday(), amountPaid: invoice.total ?? 0 })} disabled={busy} style={btn(true)}>Mark paid</button>
                            <button onClick={voidIt} disabled={busy} style={dangerBtn}>Void</button>
                        </>}
                        {invoice.status === 'issued' && paying && <>
                            <input type="date" value={paying.paidAt} disabled={busy} onChange={e => setPaying(p => ({ ...p, paidAt: e.target.value }))} style={{ ...invoiceInput, width: 150 }} aria-label="Paid on"/>
                            <input type="number" step="0.01" min="0" value={paying.amountPaid} disabled={busy} onChange={e => setPaying(p => ({ ...p, amountPaid: e.target.value }))} style={{ ...invoiceInput, width: 120 }} aria-label="Amount paid"/>
                            <button onClick={markPaid} disabled={busy} style={btn(true)}>{busy ? 'Saving…' : 'Confirm payment'}</button>
                            <button onClick={() => setPaying(null)} disabled={busy} style={btn(false)}>Cancel</button>
                        </>}
                        {invoice.status === 'paid' && <span style={{ fontSize: 12, color: T.ok, fontWeight: 600, fontFamily: T.sans }}>Paid {invoice.paidAt} · {fmtMoney(invoice.amountPaid ?? invoice.total)}</span>}
                        {invoice.status === 'void' && <>
                            <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>Voided.</span>
                            {/* Not under "The invoice was created — …" (§0.248, the review): a create landed unread raised one. */}
                            {!unread && <button onClick={create} disabled={busy} style={btn(true)}>Raise a new invoice</button>}
                        </>}
                    </div>
                </div>
            )}

            {invoice && draft && (
                <Held saving={busy}>
                    <InvoiceLineEditor lines={draft.lineItems} onChange={ls => setD('lineItems', ls)}/>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr 1fr', gap: 10, marginTop: 10 }}>
                        <CustFieldRow label="Tax rate %"><input type="number" step="0.01" min="0" max="100" value={draft.taxRate} onChange={e => setD('taxRate', e.target.value)} style={invoiceInput}/></CustFieldRow>
                        <CustFieldRow label="Issue date"><input type="date" value={draft.issueDate} onChange={e => setD('issueDate', e.target.value)} style={invoiceInput}/></CustFieldRow>
                        <CustFieldRow label="Due date"><input type="date" value={draft.dueDate} onChange={e => setD('dueDate', e.target.value)} style={invoiceInput}/></CustFieldRow>
                        <CustFieldRow label="Terms"><input maxLength={COLUMN_MAX['invoices.payment_terms']} value={draft.paymentTerms} onChange={e => setD('paymentTerms', e.target.value)} placeholder="Net 30" style={invoiceInput}/></CustFieldRow>
                    </div>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 10 }}>
                        <CustFieldRow label="Customer PO"><input value={draft.customerPoNumber} onChange={e => setD('customerPoNumber', e.target.value)} style={invoiceInput}/></CustFieldRow>
                        <CustFieldRow label="Notes"><input value={draft.notes} onChange={e => setD('notes', e.target.value)} placeholder="Printed on the invoice" style={invoiceInput}/></CustFieldRow>
                    </div>
                    <InvoiceTotals lines={cleanInvoiceLines(draft.lineItems)} taxRate={draft.taxRate}/>
                    <div style={{ display: 'flex', gap: 8, marginTop: 10 }}>
                        <button onClick={saveDraft} disabled={busy} style={btn(true)}>{busy ? 'Saving…' : 'Save invoice'}</button>
                        <button onClick={() => setDraft(null)} disabled={busy} style={btn(false)}>Cancel</button>
                    </div>
                </Held>
            )}

            {earlier.length > 0 && (
                <div style={{ marginTop: 10, fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                    Earlier on this job: {earlier.map(i => `${i.invoiceNumber} (${invoiceStatusLabel(i.status)})`).join(', ')}
                </div>
            )}
        </div>
    );
};

// ── Invoices view (state §0.149) ──────────────────────────────────────────────
// Every invoice in the org — owed first (soonest due on top), then drafts, paid,
// and void last and dimmed (sortInvoicesForList) — with what is outstanding and
// what was paid. Read-only here: the actions live on the job, so a row opens its job.
// One set of columns for the heading and the rows (state §0.442). On a narrow screen the customer's name was squeezed to nothing and
// the Status column ran off the card: the card scrolls now, and the name keeps 150 px, cut with an ellipsis.
const INVOICE_COLUMNS = '130px minmax(150px, 1fr) 130px 100px 100px 110px 90px';
const INVOICE_MIN_WIDTH = 882;   // those columns, their six gaps of 8 and the padding
const InvoicesView = ({ customers, jobsRaw, onOpenJob }) => {
    const [list,    setList]    = React.useState([]);
    const [loading, setLoading] = React.useState(true);
    const [err,     setErr]     = React.useState('');
    const [filter,  setFilter]  = React.useState('all');

    React.useEffect(() => {
        let cancelled = false;
        (async () => {
            try {
                const res  = await dbFetch('/.netlify/functions/invoices');
                // As the job's panel (state §0.248, Part 11): the ok check first, the house words; a landed answer that
                // cannot be read is said — never "No invoices yet" and $0.00 outstanding over a read that failed.
                if (!res.ok) { const why = await readRefusal(res); if (!cancelled) setErr(`Invoices did not load — ${why}`); return; }
                const data = await res.json().catch(() => null);
                if (cancelled) return;
                if (!data || !Array.isArray(data.invoices)) { setErr('Invoices did not load — Its answer could not be read. Reload to see it.'); return; }
                setList(data.invoices);
            } catch (e) {
                if (!cancelled) setErr(`Invoices did not load — ${failureWords(e)}`);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []);

    const customerName = (id) => (customers || []).find(c => c.id === id)?.name || '—';
    const jobNumber    = (id) => (jobsRaw || []).find(j => j.id === id)?.jobNumber || '—';
    const rows = sortInvoicesForList(list.filter(i => filter === 'all' || i.status === filter));
    const sum = (status) => list.filter(i => i.status === status).reduce((s, i) => s + (Number(i.total) || 0), 0);

    return (
        <div style={{ height: '100%', overflowY: 'auto', padding: '4px 0' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 14, marginBottom: 12, flexWrap: 'wrap' }}>
                <select value={filter} onChange={e => setFilter(e.target.value)} style={{ ...custInput, width: 'auto', padding: '6px 9px', fontSize: 12 }} aria-label="Invoice status">
                    <option value="all">All statuses</option>
                    {INVOICE_STATUSES.map(s => <option key={s} value={s}>{invoiceStatusLabel(s)}</option>)}
                </select>
                {!err && <span style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans }}>
                    <b style={{ color: T.ink }}>{fmtMoney(sum('issued'))}</b> outstanding · <b style={{ color: T.ink }}>{fmtMoney(sum('paid'))}</b> paid · {list.filter(i => i.status === 'draft').length} draft
                </span>}
            </div>
            {loading && <div style={{ fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans }}>Loading invoices…</div>}
            {err && <div role="alert" style={{ fontSize: 12.5, color: T.danger, fontFamily: T.sans }}>{err}</div>}
            {!loading && !err && rows.length === 0 && (
                <div style={{ padding: 16, fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans }}>
                    {list.length === 0 ? 'No invoices yet — raise one from a job under Jobs.' : 'No invoices match.'}
                </div>
            )}
            {rows.length > 0 && (
                <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r, overflowX: 'auto' }}>
                <div style={{ minWidth: INVOICE_MIN_WIDTH }}>
                    <div style={{ display: 'grid', gridTemplateColumns: INVOICE_COLUMNS, gap: 8, padding: '8px 12px', borderBottom: `1px solid ${T.border}`, fontSize: 10, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase', letterSpacing: 0.5, fontFamily: T.sans }}>
                        <span>Invoice</span><span>Customer</span><span>Job</span><span>Issued</span><span>Due</span><span style={{ textAlign: 'right' }}>Total</span><span>Status</span>
                    </div>
                    {rows.map(inv => (
                        <div key={inv.id} onClick={() => inv.jobId && onOpenJob(inv.jobId)} role="button" tabIndex={0}
                            onKeyDown={e => { if ((e.key === 'Enter' || e.key === ' ') && inv.jobId) { e.preventDefault(); onOpenJob(inv.jobId); } }}
                            style={{ display: 'grid', gridTemplateColumns: INVOICE_COLUMNS, gap: 8, padding: '9px 12px', borderBottom: `1px solid ${T.border}`, fontSize: 12.5, fontFamily: T.sans, color: T.inkMid, cursor: inv.jobId ? 'pointer' : 'default', alignItems: 'center', opacity: inv.status === 'void' ? 0.55 : 1 }}
                            onMouseEnter={e => { e.currentTarget.style.background = T.surface2; }}
                            onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
                            <span style={{ fontFamily: T.mono, color: T.ink }}>{inv.invoiceNumber}</span>
                            <span title={customerName(inv.customerId)} style={{ color: T.ink, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{customerName(inv.customerId)}</span>
                            <span style={{ fontFamily: T.mono }}>{jobNumber(inv.jobId)}</span>
                            <span>{inv.issueDate || '—'}</span>
                            <span>{inv.dueDate || '—'}</span>
                            <span style={{ textAlign: 'right', color: T.ink, fontWeight: 600 }}>{fmtMoney(inv.total)}</span>
                            <span><InvoiceStatusPill status={inv.status}/></span>
                        </div>
                    ))}
                </div>
                </div>
            )}
        </div>
    );
};

// The address a job has of its own, as stored: null for none — another customer's, left on a job since moved to this one, is not
// its own — and undefined for one the list lacks.
const placeOfJob = (job, locations) => {
    if (!job?.locationId) return null;
    const at = (locations || []).find(l => l.id === job.locationId);
    return at && at.customerId !== job.customerId ? null : at;
};
/**
 * What the Jobs editor's one Save sends (state §0.445): the job's fields the member changed and, where they changed it, the address
 * with the one it was seen at — or null when nothing was. `base` and `at` are the job and its address to change it from: as the
 * editor opened them (`opened`, `place`), or as stored now, when a press of this member's that proved nothing (`kept`) turned out
 * to have landed. What is theirs is then what they typed since that press, and any other field stays as it stands. `lost`: the
 * keys this editor's own Saves sent that no answer has settled — sent again, for one put back as it was may be stored otherwise.
 */
const editorBody = (base, at, { opened, place, draft, loc, kept = [], lost = [] }) => {
    const again = base === opened ? lost : [];
    // Its address too: of two lost presses the job can hold the second's fields by the first alone, the address between them taken off.
    const stands = b => !('fromAddress' in b) || (b.newLocation ? sameAddress(at, b.newLocation) : !at);
    const landed = base === opened ? null : kept.filter(b => stands(b) && (!Object.keys(sentOf(b)).length || jobHolds(base, sentOf(b)))).at(-1) || null;
    const mine = base === opened ? draft : rebaseDraft({ ...opened, ...sentOf(landed) }, draft, base);
    const body = jobChanges(editorFields(base, base.locationId), editorFields(mine, base.locationId), base.id, { seen: base, also: again });
    const was = landed && 'fromAddress' in landed ? landed.newLocation : place;
    if (!loc || at === undefined) return body;   // not read
    if (!again.includes('fromAddress') && (sameText(loc, was) || sameText(loc, at))) return body;   // as it was
    const typed = addressOf(loc);
    return { id: base.id, ...body, ...(ADDRESS.some(k => typed[k]) ? { newLocation: typed } : { locationId: null }), fromAddress: at ? addressOf(at) : null };
};

const JobsView = ({ jobsRaw, customers, locations, techs, skills, licenseLevels, categories, jobTypes, equipment = [], kept, onSaved, onSaid, openJobRequest, onOpened, leave = (go) => go(), showConfirm }) => {
    const [query,      setQuery]      = React.useState('');
    const [statusFilt, setStatusFilt] = React.useState('all');
    const [selectedId, setSelectedId] = React.useState(null);
    // A click-through from the queue or the board (state §0.111 — Jeff: "click
    // through to the job being listed"). Keyed on the request object, not the
    // id, so opening the same job twice works; the status filter widens so a
    // job the filter would hide is still shown.
    // Asked over what is typed here (state §0.445) — never for the job already open.
    const pick = (id, taken = () => {}) => {
        const go = () => { setSelectedId(id); taken(); };
        if (id === selectedId) taken(); else leave(go);
    };
    React.useEffect(() => {
        if (!openJobRequest?.id) return;
        onOpened();   // taken once, opened or refused: it was taken again each time this view was opened (state §0.445)
        pick(openJobRequest.id, () => { setStatusFilt('all'); openJobRequest.opened?.(); });
    }, [openJobRequest]);   // eslint-disable-line react-hooks/exhaustive-deps
    const [draft,      setDraft]      = React.useState(null);
    const [loc,        setLoc]        = React.useState(null);   // its own address, as typed: { address, city, state, zip } — null, it could not be read (Q20)
    const [saving,     setSaving]     = React.useState(null);   // the Save that is out, as pressed: { opened, place, draft, loc, lost }
    const [status,     setStatus]     = React.useState(null);

    const q = query.trim().toLowerCase();
    const list = (jobsRaw || [])
        .filter(j => statusFilt === 'all' || j.status === statusFilt)
        .filter(j => !q
            || (j.title || '').toLowerCase().includes(q)
            || (j.jobNumber || '').toLowerCase().includes(q))
        .slice()
        .sort((a, b) => (b.scheduledDate || '').localeCompare(a.scheduledDate || ''));

    // The filter's statuses: the ones set here, then any other a loaded job has.
    const statusChoices = [...new Set([...JOB_STATUSES, ...(jobsRaw || []).map(j => j.status).filter(Boolean)])];

    const selected = (jobsRaw || []).find(j => j.id === selectedId) || null;

    // The job as the editor opened it (state §0.286): a Save sends only what the draft changed from it, and a status move the
    // status it moved from. Taken again from each answer that holds the job — an invoice's mirror never resets it. `place`: its
    // address likewise. None once this view is gone: an answer then is said on the banner.
    const opened = useRef(null);
    const place = useRef(null);
    const lost = useRef([]);   // editorBody's
    React.useEffect(() => {
        lost.current = [];
        const at = placeOfJob(selected, locations);
        setDraft(selected ? { ...selected } : null);
        opened.current = selected ? { ...selected } : null;
        place.current = at;
        setLoc(selected && at !== undefined ? addressOf(at) : null);
        setStatus(null);
        return () => { opened.current = null; };
    }, [selectedId]);   // eslint-disable-line react-hooks/exhaustive-deps
    // The leave guard's one call here (guide §18b225), the invoice panel's work with it. Not held while its Save is out: what is
    // typed meanwhile is kept over the answer, and is no part of what is on its way — nor is another job's.
    const [invoiceWork, setInvoiceWork] = useState([null, false, false]);
    const edited = !!draft && opened.current?.id === draft.id
        && editorBody(opened.current, place.current, { opened: opened.current, place: place.current, draft, loc }) !== null;
    const out = !!saving && saving.opened === opened.current;   // this job's: put back as it was, the form still differs from what will land
    const ended = useRecordGuard([[draft?.id || null, edited || out, out && saving.draft === draft && saving.loc === loc], invoiceWork]);
    // The form as it stands when an answer lands: what was typed while the Save was out is judged and kept too.
    const form = useRef({});
    form.current = { draft, loc, locations };

    const set    = (k, v) => setDraft(d => ({ ...d, [k]: v }));
    const setLocF = (k, v) => setLoc(l => ({ ...(l || {}), [k]: v }));

    const customerName = (id) => (customers || []).find(c => c.id === id)?.name || '—';
    // The address as typed, whether any of it is, and whether it is another than the job's.
    const typedAt = addressOf(loc);
    const anyAt = ADDRESS.some(k => typedAt[k]);
    const movedAt = !!loc && !sameText(loc, place.current);

    // What a Save came to, under the form while it still shows that job; else on the banner, naming it.
    const say = (job, kind, msg) => {
        if (opened.current?.id === job.id) setStatus({ kind, msg });
        else onSaid({ text: `${job.jobNumber || job.title}: ${msg}`, jobId: job.id });
    };
    // The job as stored, and its address where the answer said it (undefined, it did not), into the lists and under what the
    // member typed — the form only while it still shows this job: the list stays live while a Save is out. Landed, what they typed
    // is what differs from the form as pressed; refused, or the job opened anew meanwhile, from the form as it was filled.
    const adopt = ({ job, location, body }, was, refused) => {
        onSaved(job, location);
        if (opened.current?.id !== job.id) return;
        const since = !refused && opened.current === was.opened ? was : { draft: opened.current, loc: place.current };
        // Its address landed in an answer that could not be read: the one sent, and sent again by the next Save, which writes nothing.
        const unread = location === undefined && 'fromAddress' in (body || {});
        const at = unread ? body.newLocation || null : location === null ? null : placeOfJob(job, location ? [location] : form.current.locations);
        const now = form.current.loc;
        setDraft(d => (d && d.id === job.id ? rebaseDraft(since.draft, d, job, { refused }) : d));
        if (!now || sameText(now, since.loc)) setLoc(at === undefined ? null : addressOf(at));
        opened.current = { ...job };
        place.current = at;
        lost.current = unread ? ['fromAddress'] : [];
    };

    const save = async () => {
        if (!draft) return;
        const refuse = (msg) => setStatus({ kind: 'err', msg });
        const was = { opened: opened.current, place: place.current, draft, loc, lost: lost.current };   // as pressed: another job can be opened while it is out
        if (!(draft.title || '').trim()) { refuse('Title is required.'); return; }
        if (movedAt && anyAt && !typedAt.address) { refuse('Street address is required when a city, state or ZIP is entered.'); return; }
        if (movedAt && anyAt && !typedAt.city) { refuse('City is required when an address is set.'); return; }
        // Blank is none of either, asked as typed: the body reads it as the default. One the job holds already is never asked.
        const off = jobNumbersRefused({
            ...('durationHrs' in draft ? { durationMinutes: Math.round((parseFloat(draft.durationHrs) || 0) * 60) } : {}),
            ...(draft.crewSize !== was.opened.crewSize ? { crewSize: Number(draft.crewSize) } : {}),
        }, was.opened);
        if (off) { refuse(off.error); return; }
        setSaving(was); setStatus(null);
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        try {
            // One request, the job and its address (state §0.445): it was two, and a job refused after its address was saved had
            // moved every other job there. Only what the member changed (state §0.286), with what it relied on (§0.289).
            const sent = await pressJob({ id: draft.id, base: was.opened, place: was.place, kept, put: putJob(draft.id), forbidden: 'Your role cannot edit jobs.', still: () => stillOrg(askedOrg),
                bodyOf: (base, at) => editorBody(base, at, { ...was, kept: kept.get(draft.id) }) });
            if (sent.kind === 'left') return;
            if (sent.kind === 'none') { say(draft, 'ok', 'No changes to save.'); return; }
            if (sent.kind === 'stale') {
                // The job moved since the editor opened it: the job as stored, with what the member typed over it kept on screen
                // — its next Save sends their changes from the job as it is.
                const dropped = opened.current?.id === draft.id && appointmentDropped(was.opened, form.current.draft, sent.job);
                adopt(sent, was, true);
                ended(true, draft.id);
                say(draft, 'err', sent.words + (dropped ? ' Its time is shown as it is now — choose yours again.' : ''));
                return;
            }
            // Landed: the draft rebased onto the job as stored too (the review of §0.286) — a field another member changed since
            // the editor opened, untouched here, takes the stored value. One whose answer cannot be read is kept as sent, in
            // both copies and the base — on the address its own refusal said the job has, where it went twice.
            adopt(sent.job ? sent : { ...sent, job: { ...(selected || was.opened), ...sentOf(sent.body), ...(sent.location === undefined ? {} : { locationId: sent.location?.id ?? null }) } }, was, false);
            ended('landed', draft.id);
            say(draft, 'ok', 'Saved');
        } catch (e) {
            if (unknownOf(e) && opened.current === was.opened) lost.current = Object.keys(editorBody(was.opened, was.place, was)).filter(k => k !== 'locationId');   // the earlier ones among them; its address is fromAddress
            ended(unknownOf(e) ? 'unknown' : true, draft.id);
            say(draft, 'err', thrownSaid(e, 'The job', 'saved'));   // maybe (state §0.263)
        } finally {
            setSaving(null);
        }
    };

    return (
        <div style={{ display: 'flex', height: '100%', overflow: 'hidden' }}>
            <div style={{ width: 320, borderRight: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', background: T.surface }}>
                <div style={{ padding: 12, borderBottom: `1px solid ${T.border}`, display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input value={query} onChange={e => setQuery(e.target.value)} placeholder="Search title or job number"
                        style={{ ...custInput, padding: '7px 9px', fontSize: 12.5 }}/>
                    <HeldSelect value={statusFilt} label={labelise(statusFilt)} held="no job has it now" onChange={e => setStatusFilt(e.target.value)}
                        style={{ ...custInput, padding: '6px 9px', fontSize: 12 }}>
                        <option value="all">All statuses</option>
                        {statusChoices.map(s2 => <option key={s2} value={s2}>{labelise(s2)}</option>)}
                    </HeldSelect>
                </div>
                <div style={{ flex: 1, overflowY: 'auto' }}>
                    {list.length === 0 && (
                        <div style={{ padding: 16, fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans }}>No jobs match.</div>
                    )}
                    {list.map(j => (
                        <div key={j.id} onClick={() => pick(j.id)}
                            style={{ padding: '10px 12px', borderBottom: `1px solid ${T.border}`, cursor: 'pointer',
                                borderLeft: `3px solid ${prioColor(j.priority)}`,
                                background: j.id === selectedId ? T.surface2 : 'transparent' }}>
                            <div style={{ fontSize: 13, fontWeight: j.id === selectedId ? 700 : 500, color: T.ink, fontFamily: T.sans }}>
                                {j.title}
                            </div>
                            <div style={{ fontSize: 10.5, color: T.inkMuted, fontFamily: T.sans, marginTop: 2 }}>
                                {customerName(j.customerId)} · {j.scheduledDate || 'unscheduled'}
                            </div>
                            <div style={{ marginTop: 3, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                                <span style={{ fontSize: 10, padding: '1px 6px', borderRadius: 8,
                                    background: `${prioColor(j.priority)}18`, color: prioColor(j.priority), fontWeight: 700 }}>
                                    {labelise(normalisePriority(j.priority))}
                                </span>
                                <span style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans }}>{labelise(j.status)}</span>
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: 20 }}>
                {!draft ? (
                    <div style={{ fontSize: 13, color: T.inkMuted, fontFamily: T.sans }}>{selectedId && !selected ? 'That job is no longer in Dispatch.' : 'Select a job to edit.'}</div>
                ) : (
                    <div style={{ maxWidth: 640 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10, marginBottom: 16 }}>
                            <span style={{ fontSize: 20, fontStyle: 'italic', fontWeight: 300, color: T.ink, fontFamily: T.serif }}>
                                {draft.title}
                            </span>
                            {draft.jobNumber && (
                                <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.mono }}>{draft.jobNumber}</span>
                            )}
                        </div>

                        <CustFieldRow label="Title *">
                            <input maxLength={COLUMN_MAX['dispatch_jobs.title']} value={draft.title || ''} onChange={e => set('title', e.target.value)} style={custInput}/>
                        </CustFieldRow>

                        <CustFieldRow label="Customer">
                            <div style={{ ...custInput, background: T.surface2, color: T.inkMid }}>
                                {customerName(draft.customerId)}
                            </div>
                            <div style={{ marginTop: 4, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                The customer cannot be changed after creation — create a new job instead.
                            </div>
                        </CustFieldRow>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="Job category">
                                <select value={draft.trade || ''}
                                    onChange={e => {
                                        const cid = e.target.value;
                                        // Clear a type that does not belong to the new category.
                                        const stillValid = typesForCategory(jobTypes, cid).some(t => t.id === draft.jobType);
                                        setDraft(d => ({ ...d, trade: cid, jobType: stillValid ? d.jobType : '' }));
                                    }}
                                    style={custInput}>
                                    <option value="">— None —</option>
                                    {/* One its lists lack is drawn as itself, disabled; an untouched Save keeps it (state §0.320, §0.410). */}
                                    {draft.trade && !(categories || []).some(c => c.id === draft.trade) && (
                                        <option value={draft.trade} disabled>{heldWords(heldEntry(draft.trade, 'A job category'), 'not in your job categories')}</option>
                                    )}
                                    {(categories || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                </select>
                            </CustFieldRow>
                            <CustFieldRow label="Job type">
                                <select value={draft.jobType || ''} onChange={e => set('jobType', e.target.value)} style={custInput}>
                                    <option value="">— None —</option>
                                    {draft.jobType && !typesForCategory(jobTypes, draft.trade).some(t => t.id === draft.jobType) && (
                                        <option value={draft.jobType} disabled>{heldJobTypeLabel(jobTypes, draft.jobType, draft.trade)}</option>
                                    )}
                                    {typesForCategory(jobTypes, draft.trade).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                                </select>
                                {(categories || []).length === 0 && (
                                    <div style={{ marginTop: 4, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                        Define these under Settings → Dispatch → Job categories &amp; types.
                                    </div>
                                )}
                            </CustFieldRow>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="Priority">
                                <HeldSelect value={normalisePriority(draft.priority)} label={labelise(normalisePriority(draft.priority))} held="not a job priority"
                                    onChange={e => set('priority', e.target.value)} style={custInput}>
                                    {JOB_PRIORITIES.map(pp => <option key={pp.value} value={pp.value}>{pp.label}</option>)}
                                </HeldSelect>
                            </CustFieldRow>
                            <CustFieldRow label="Status">
                                <HeldSelect value={draft.status || 'unscheduled'} label={labelise(draft.status)} held={heldStatusWords(draft.status)}
                                    onChange={e => set('status', e.target.value)} style={custInput}>
                                    {JOB_STATUSES.map(s2 => <option key={s2} value={s2}>{labelise(s2)}</option>)}
                                </HeldSelect>
                            </CustFieldRow>
                            <CustFieldRow label="Scheduled date">
                                <input type="date" value={draft.scheduledDate || ''} onChange={e => set('scheduledDate', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            {/* A preferred start makes the window exact and seeds the crew builder's
                                Start; the customer's confirmation reads it (§0.112). */}
                            <CustFieldRow label="Preferred start time">
                                <TimeDropdown value={draft.scheduledStart || ''} onChange={v => set('scheduledStart', v)} stepMinutes={30} ariaLabel="Preferred start time"/>
                            </CustFieldRow>
                            <CustFieldRow label="Time window">
                                {/* An exact time is its start's: with none it cannot be picked (state §0.445: it fell back to any time), and one stored
                                    so is drawn as it is. */}
                                <HeldSelect value={draft.scheduledStart ? 'exact' : (draft.timeSlot && (draft.timeSlot !== 'exact' || !selected?.scheduledStart) ? draft.timeSlot : 'anytime')} held="not a time window"
                                    disabled={!!draft.scheduledStart}
                                    onChange={e => set('timeSlot', e.target.value)} style={{ ...custInput, opacity: draft.scheduledStart ? 0.6 : 1 }}>
                                    {TIME_SLOTS.map(w => <option key={w.value} value={w.value} disabled={w.value === 'exact' && !draft.scheduledStart}>{w.label}</option>)}
                                </HeldSelect>
                            </CustFieldRow>
                        </div>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="Duration (hrs)">
                                <input type="number" step="0.5" min="0.5"
                                    value={draft.durationHrs ?? ((draft.durationMinutes || 120) / 60)}
                                    onChange={e => set('durationHrs', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="Crew size">
                                <input type="number" min="1" value={draft.crewSize ?? 1}
                                    onChange={e => set('crewSize', e.target.value)} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="Min license">
                                <select value={draft.minLicense || ''} onChange={e => set('minLicense', e.target.value)} style={custInput}>
                                    <option value="">— None —</option>
                                    {draft.minLicense && !(licenseLevels || []).includes(draft.minLicense) && (
                                        <option value={draft.minLicense} disabled>{draft.minLicense} (not in your licence list)</option>
                                    )}
                                    {(licenseLevels || []).map(l => <option key={l} value={l}>{l}</option>)}
                                </select>
                            </CustFieldRow>
                        </div>

                        <CustFieldRow label="Required skills">
                            {(skills || []).length === 0 ? (
                                <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                                    No skills defined yet — add them under Settings → Dispatch.
                                </div>
                            ) : (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                    {(skills || []).map(sk => {
                                        const on = (draft.needSkills || []).includes(sk.id);
                                        return (
                                            <span key={sk.id}
                                                onClick={() => set('needSkills', on
                                                    ? (draft.needSkills || []).filter(x => x !== sk.id)
                                                    : [...(draft.needSkills || []), sk.id])}
                                                style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                    border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : 'transparent',
                                                    color: on ? T.surface : T.inkMid, fontFamily: T.sans }}
                                                role="checkbox" aria-checked={!!on} title={on ? 'Required — click to remove' : 'Click to require'}>
                                                {on ? '✓ ' : '+ '}{sk.name}
                                            </span>
                                        );
                                    })}
                                </div>
                            )}
                            <HeldChips held={draft.needSkills} list={skills} noun="A skill" listName="skills" onRemove={x => set('needSkills', draft.needSkills.filter(y => y !== x))}/>
                        </CustFieldRow>

                        {/* Required equipment (§0.116). The requirement is a list of equipment
                            KINDS (dispatch_equipment.category values) in equipment_ids. This field
                            never existed in the editor, so a requirement the fleet no longer
                            matches — JOB-2026-0004's "eq_1786389760843", a unit id from the
                            August seed — blocked scheduling with no way to see or clear it. */}
                        <CustFieldRow label="Required equipment">
                            {(() => {
                                const req = Array.isArray(draft.equipmentIds) ? draft.equipmentIds : [];
                                const units = equipment || [];
                                // A requirement is a KIND — the Category on the fleet's units. Any
                                // stored entry that is not a kind (an old unit id, a renamed
                                // category) is shown and can be removed. The reservation made at
                                // scheduling is read-only here.
                                const kindList = [...new Set(units.map(u => (u.category || '').trim()).filter(Boolean))].sort();
                                const unknown = req.filter(r => !kindList.includes(r));
                                const reserved = Array.isArray(draft.assignedEquipmentIds) ? draft.assignedEquipmentIds : [];
                                const toggle = (v) => set('equipmentIds', req.includes(v) ? req.filter(x => x !== v) : [...req, v]);
                                return (
                                    <div>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5, alignItems: 'center' }}>
                                            {kindList.length === 0 && unknown.length === 0 && (
                                                <div style={{ fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                                                    No equipment in the fleet yet — add units under Vehicles &amp; equipment.
                                                </div>
                                            )}
                                            {kindList.map(kind => {
                                                const on = req.includes(kind);
                                                const all = units.filter(u => (u.category || '').trim() === kind);
                                                const inService = all.filter(u => { const st = u.status || 'available'; return st !== 'maintenance' && st !== 'out_of_service'; }).length;
                                                return (
                                                    <span key={kind} onClick={() => toggle(kind)}
                                                        title={`${inService} of ${all.length} in service: ${all.map(u => u.name).join(', ')}`}
                                                        style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                            border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : 'transparent',
                                                            color: on ? T.surface : T.inkMid, fontFamily: T.sans }}
                                                        role="checkbox" aria-checked={!!on}>
                                                        {on ? '✓ ' : '+ '}{kind}
                                                        <span style={{ marginLeft: 5, opacity: 0.65, fontFamily: T.mono }}>{inService}/{all.length}</span>
                                                    </span>
                                                );
                                            })}
                                            {unknown.map(r => (
                                                <span key={r} onClick={() => toggle(r)} role="button" aria-label={`Remove equipment requirement ${r}`}
                                                    title="No unit in Vehicles & equipment has this Category. The job cannot be scheduled while it is required — click to remove."
                                                    style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                        border: `1px solid ${T.warn}`, background: `${T.warn}14`, color: T.ink, fontFamily: T.sans }}>
                                                    ⚠ {r} — not a kind in Vehicles &amp; equipment · remove ×
                                                </span>
                                            ))}
                                        </div>
                                        <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 6, fontFamily: T.sans, lineHeight: 1.45 }}>
                                            <strong>Click a kind to require it; click again to drop it.</strong> A kind is the <strong>Category</strong> on each unit under Vehicles &amp; equipment — name it the way a
                                            technician asks for it (Pressure Tester, Recovery Machine), not by trade. Scheduling reserves one
                                            in-service unit of each kind that no overlapping job holds that day.
                                            {reserved.length > 0 && <> <strong>Reserved for this job:</strong> {reserved.map(id => unitLabel(id, units)).join(', ')}.</>}
                                        </div>
                                    </div>
                                );
                            })()}
                        </CustFieldRow>

                        <CustFieldRow label="Description">
                            <textarea value={draft.description || ''} onChange={e => set('description', e.target.value)} rows={3}
                                style={{ ...custInput, resize: 'vertical' }}/>
                        </CustFieldRow>

                        {/* The job's invoice (state §0.149). Its writes adopt the server's job
                            row through onSaved, so the mirrored value reaches the board. */}
                        {selected && <JobInvoicePanel key={selected.id} job={selected} showConfirm={showConfirm} onJobMirror={onSaved}
                            onSaid={onSaid} onWork={setInvoiceWork} onEnded={ended}/>}

                        {!loc ? (
                            <div role="alert" style={{ border: `1px solid ${T.border}`, borderRadius: T.r, padding: 12, marginBottom: 14,
                                fontSize: 12.5, color: T.danger, fontWeight: 600, fontFamily: T.sans }}>The address couldn’t be read. Reload to see it.</div>
                        ) : (
                            <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, padding: 12, marginBottom: 14 }}>
                                <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase',
                                    letterSpacing: 0.6, marginBottom: 8, fontFamily: T.sans }}>Service address</div>
                                <CustFieldRow label="Street">
                                    <input value={loc.address || ''} onChange={e => setLocF('address', e.target.value)} style={custInput}/>
                                </CustFieldRow>
                                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
                                    <CustFieldRow label="City *">
                                        <input maxLength={COLUMN_MAX['dispatch_service_locations.city']} value={loc.city || ''} onChange={e => setLocF('city', e.target.value)} style={custInput}/>
                                    </CustFieldRow>
                                    <CustFieldRow label="State">
                                        <input maxLength={COLUMN_MAX['dispatch_service_locations.state']} value={loc.state || ''} onChange={e => setLocF('state', e.target.value)} style={custInput}/>
                                    </CustFieldRow>
                                    <CustFieldRow label="Zip">
                                        <input value={loc.zip || ''} onChange={e => setLocF('zip', e.target.value)} style={custInput}/>
                                    </CustFieldRow>
                                </div>
                                {(movedAt || !anyAt) && (
                                    <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                        {anyAt ? 'Changes this job only.' : 'No address of its own — the visit goes to the customer’s service address.'}
                                    </div>
                                )}
                            </div>
                        )}

                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <button onClick={save} disabled={!!saving}
                                style={{ padding: '8px 18px', background: saving ? T.inkMuted : T.ink, color: T.surface,
                                    border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 600,
                                    cursor: saving ? 'default' : 'pointer', fontFamily: T.sans }}>
                                {saving ? 'Saving…' : 'Save changes'}
                            </button>
                            {status && (
                                <span style={{ fontSize: 12, fontWeight: 600, fontFamily: T.sans,
                                    color: status.kind === 'ok' ? T.ok : T.danger }}>{status.msg}</span>
                            )}
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
};

// ── Mass-schedule planner ─────────────────────────────────────────────────────
// Reuses scoreTech, so bulk assignment ranks candidates and detects blockers with
// exactly the same logic as the crew builder — no second implementation to drift.
//
// Nothing is written until the proposal is confirmed. A job whose every candidate
// carries a blocker is left alone and reported as unplaceable, rather than being
// assigned with a warning nobody reads.
// Mass-scheduling. Three things this used to ignore, all of which produced
// proposals that the single-job scheduler would have refused:
//
//   1. crewSize — one technician was assigned regardless, so a job needing three
//      was silently under-crewed. Partial crews are now SKIPPED with a reason
//      rather than proposed: a job that looks scheduled but is two techs short is
//      worse than one that is visibly still in the queue.
//   2. equipCategories — availability was never checked, so two jobs in the same
//      run could both claim the last pressure tester.
//   3. Placements made EARLIER IN THIS RUN were invisible to equipment checks.
//      Technician load already had a running `busy` ledger; equipment needed the
//      same, or the first two proposals would each look fine in isolation.
//
// `jobs` and `techs` are what may be placed — what the filters left. What is busy is read off every loaded job and
// technician, `allJobs` and `allTechs` (state §0.444: a job the filters hid was booked over).
const planWeek = ({ jobs, allJobs = jobs, techs, allTechs = techs, skills, blocks, blockTypes, licenses, vehicles = [], equipUnits = [], fromStr, toStr }) => {
    const proposals = [];
    const skipped   = [];

    // The jobs as this plan stands: every loaded one, each placed in this run at its planned crew and time — so a
    // technician's load, their week's hours and the equipment all count what was placed before.
    let now = allJobs;
    const busyOn = (techId, dateStr) => now
        .filter(j => !jobIsOver(j) && j.scheduledDate === dateStr && j.start != null && (j.assignedTechIds || []).includes(techId))
        .map(j => ({ start: j.start, end: j.start + (j.durationHrs || 2) }));

    const equipFree = (job, dateStr, startHr) => {
        if (!(job.equipCategories || []).length) return [];
        return equipmentConflicts(
            job,
            now,
            equipUnits,
            dateStr,
            { start: startHr, durationHrs: job.durationHrs || 2 });
    };

    // Every technician who could work this job on this day, each with the first
    // slot inside their own shift where they are free. Sorted best-first.
    const candidatesForDay = (job, dateStr, only = null) => {
        const dur = job.durationHrs || 2;
        return techs
            .filter(t => !only || only.has(t.id))   // a held crew: these people, exactly (§0.115)
            .map(t => ({ tech: t, ...scoreTech(t, job, now, skills, { blocks, blockTypes, licenses, vehicles, dateStr }) }))
            .filter(c => c.blockers.length === 0)
            .sort((a, b) => b.score - a.score)
            .map(c => {
                const shift = shiftForDate(c.tech, dateStr);
                if (!shift) return null;
                const shiftStart = hhToNum(shift.start);
                const shiftEnd   = hhToNum(shift.end);
                // Partial-day time off carves further holes out of the shift.
                const partials = blocksOnDate(blocks, c.tech.id, dateStr)
                    .filter(b => b.allDay === false && b.startTime && b.endTime)
                    .map(b => ({ start: hhToNum(b.startTime), end: hhToNum(b.endTime) }));

                const taken = busyOn(c.tech.id, dateStr);
                const slots = [];
                for (const h of DSP_HOURS) {
                    if (h < shiftStart || h + dur > shiftEnd) continue;
                    if (taken.some(b => h < b.end && (h + dur) > b.start)) continue;
                    if (partials.some(pb => h < pb.end && (h + dur) > pb.start)) continue;
                    slots.push(h);
                }
                return slots.length ? { ...c, slots } : null;
            })
            .filter(Boolean);
    };

    // A crew must work the SAME hour, so the slot is chosen first and the crew
    // assembled from whoever is free then — not the other way round, which would
    // pick the best techs and then find they never overlap.
    const crewForDay = (job, dateStr, need, only = null) => {
        const cands = candidatesForDay(job, dateStr, only);
        if (cands.length < need) return { crew: null, shortfall: cands.length };

        for (const h of DSP_HOURS) {
            const free = cands.filter(c => c.slots.includes(h));
            if (free.length < need) continue;
            const eq = equipFree(job, dateStr, h);
            if (eq.length) continue;                 // equipment busy at this hour
            return { crew: free.slice(0, need), startHr: h };
        }
        // Distinguish "not enough people" from "people, but never at the same time
        // or the kit was busy" — they need different fixes.
        return { crew: null, shortfall: cands.length, noCommonSlot: true };
    };

    // Unscheduled jobs only; urgent first so the best techs go to the worst jobs.
    const queue = jobs
        .filter(isUnscheduled)
        .slice()
        .sort((a, b) => (PRIORITY_RANK[normalisePriority(b.priority)] ?? 1) - (PRIORITY_RANK[normalisePriority(a.priority)] ?? 1));

    for (const job of queue) {
        const need = Math.max(1, parseInt(job.crewSize, 10) || 1);
        // A crew held in the builder ("Wait for group schedule", §0.115) is honoured:
        // only those people, and exactly them — the planner never swaps them out.
        // One of them this plan cannot place — gone, away, hidden by the filters — and the job is left, saying who
        // (state §0.444: it was planned without them, or as a job with no crew held).
        const heldIds = (job.assignedTechIds || []).filter(Boolean);
        const heldName = (id) => allTechs.find(t => t.id === id)?.name || 'a technician no longer in your list';
        const only = heldIds.length ? new Set(heldIds) : null;
        const want = only ? heldIds.length : need;
        const cannot = heldIds.map(id => {
            const t = allTechs.find(x => x.id === id);
            if (!t) return 'a held technician is no longer in your list';
            if (t.status === 'on_leave' || t.status === 'inactive') return `${t.name} is ${labelise(t.status).toLowerCase()}`;
            return techs.some(x => x.id === id) ? null : `${t.name} is hidden by the filter`;
        }).filter(Boolean);
        if (cannot.length) { skipped.push({ job, reason: `Held crew: ${cannot.join('; ')}` }); continue; }
        // A day of its own outside the days being planned is not this plan's.
        if (job.scheduledDate && (job.scheduledDate < fromStr || job.scheduledDate > toStr)) {
            skipped.push({ job, reason: `Dated ${job.scheduledDate} — outside these days` });
            continue;
        }

        // Respect an existing date; otherwise try each day in the window.
        const days = job.scheduledDate
            ? [job.scheduledDate]
            : (() => {
                const out = []; let d = fromYmd(fromStr);
                while (ymd(d) <= toStr) { out.push(ymd(d)); d = addDays(d, 1); }
                return out;
            })();

        let placed = null;
        let lastMiss = null;
        for (const dateStr of days) {
            const r = crewForDay(job, dateStr, want, only);
            if (r.crew) { placed = { dateStr, crew: r.crew, startHr: r.startHr }; break; }
            lastMiss = r;
        }

        if (!placed) {
            const anyCandidate = techs
                .map(t => ({ tech: t, ...scoreTech(t, job, now, skills, { blocks, blockTypes, licenses, vehicles, dateStr: job.scheduledDate }) }))
                .sort((a, b) => a.blockers.length - b.blockers.length)[0];

            let reason;
            if (only) {
                const away = heldIds.map(id => techs.find(t => t.id === id))
                    .filter(t => days.every(d => !shiftForDate(t, d) || blocksOnDate(blocks, t.id, d).some(b => b.allDay !== false)));
                reason = away.length ? `Held crew: ${away.map(t => t.name).join(', ')} off ${days.length === 1 ? 'that day' : 'every day in this window'}`
                    : `Held crew (${heldIds.map(heldName).join(', ')}) not free together in this window`;
            } else if (need > 1 && lastMiss && lastMiss.shortfall < need && !lastMiss.noCommonSlot) {
                reason = `Needs ${need} technicians; only ${lastMiss.shortfall} available`;
            } else if (need > 1 && lastMiss && lastMiss.noCommonSlot) {
                reason = `Needs ${need} technicians free at the same time — no common slot`;
            } else if (anyCandidate?.blockers?.length) {
                reason = anyCandidate.blockers[0];
            } else if ((job.equipCategories || []).length) {
                // Only claim equipment when technicians were genuinely available.
                reason = 'No slot where the required equipment is free';
            } else {
                reason = 'No technician free in this window';
            }
            skipped.push({ job, reason });
            continue;
        }

        // Its crew, hours and equipment are taken for every later job of this same run.
        const asPlanned = { ...job, assignedTechIds: placed.crew.map(c => c.tech.id), assignedEquipment: [],
            scheduledDate: placed.dateStr, start: placed.startHr, durationHrs: job.durationHrs || 2, status: 'scheduled' };
        now = [...now.filter(j => j.id !== job.id), asPlanned];

        proposals.push({
            job,
            tech: placed.crew[0].tech,                       // lead
            crew: placed.crew.map(c => c.tech),
            dateStr: placed.dateStr,
            startHr: placed.startHr,
            score: placed.crew[0].score,
        });
    }

    return { proposals, skipped };
};

const hhmm = (hr) => `${String(Math.floor(hr)).padStart(2, '0')}:${String(Math.round((hr % 1) * 60)).padStart(2, '0')}`;

const MassSchedulePanel = ({ plan, fromStr, toStr, saving, progress, onCancel, onConfirm }) => {
    // Escape closes it as Cancel does, never while the schedules go out (state §0.231).
    useLocalLayer(true, { onClose: onCancel, busy: saving });
    return (
    <div onClick={onCancel}
        style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.45)', zIndex: 99998,
            display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <div onClick={e => e.stopPropagation()}
            style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                width: 640, maxWidth: '94vw', maxHeight: '84vh', display: 'flex', flexDirection: 'column',
                boxShadow: '0 12px 40px rgba(0,0,0,0.22)' }}>
            <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.border}` }}>
                <div style={{ fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: T.sans }}>
                    Proposed schedule
                </div>
                <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans, marginTop: 3 }}>
                    {fromStr} to {toStr} · {plan.proposals.length} to assign
                    {plan.skipped.length > 0 && ` · ${plan.skipped.length} unplaceable`}
                </div>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', padding: '12px 20px' }}>
                {plan.proposals.length === 0 && plan.skipped.length === 0 && (
                    <div style={{ fontSize: 13, color: T.inkMuted, fontFamily: T.sans, padding: '10px 0' }}>
                        Nothing to schedule — every job in this window already has a crew.
                    </div>
                )}

                {plan.proposals.map(pr => (
                    <div key={pr.job.id} style={{ display: 'flex', alignItems: 'center', gap: 10,
                        padding: '8px 0', borderBottom: `1px solid ${T.border}` }}>
                        <span style={{ width: 3, alignSelf: 'stretch', background: prioColor(pr.job.priority), borderRadius: 2 }}/>
                        <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ fontSize: 13, fontWeight: 600, color: T.ink, fontFamily: T.sans,
                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {pr.job.title || pr.job.customer}
                            </div>
                            <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                {pr.dateStr} · {fmt12(pr.startHr)} · {pr.job.durationHrs || 2}h
                            </div>
                        </div>
                        <div style={{ fontSize: 12.5, color: T.ink, fontFamily: T.sans, whiteSpace: 'nowrap' }}>
                            {(pr.crew || [pr.tech]).length > 1
                                ? `${pr.tech.name} +${(pr.crew || []).length - 1}`
                                : pr.tech.name}
                        </div>
                        <span style={{ fontSize: 10.5, fontFamily: T.mono, color: T.inkMuted, width: 26, textAlign: 'right' }}>
                            {pr.score}
                        </span>
                    </div>
                ))}

                {plan.skipped.length > 0 && (
                    <div style={{ marginTop: 16 }}>
                        <div style={{ fontSize: 11, fontWeight: 700, color: T.warn, textTransform: 'uppercase',
                            letterSpacing: 0.6, marginBottom: 6, fontFamily: T.sans }}>
                            Cannot be placed — left unscheduled
                        </div>
                        {plan.skipped.map(sk => (
                            <div key={sk.job.id} style={{ padding: '6px 0', borderBottom: `1px solid ${T.border}` }}>
                                <div style={{ fontSize: 12.5, color: T.ink, fontFamily: T.sans }}>
                                    {sk.job.title || sk.job.customer}
                                </div>
                                <div style={{ fontSize: 11, color: T.warn, fontFamily: T.sans }}>{sk.reason}</div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            <div style={{ padding: '12px 20px', borderTop: `1px solid ${T.border}`,
                display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 10 }}>
                {/* the run's count, and the first refusal's words, stay once it ends (state §0.201) */}
                {(saving || progress.failed > 0) && (
                    <span style={{ fontSize: 12, color: saving ? T.inkMuted : T.danger, fontFamily: T.mono, marginRight: 'auto' }}>
                        {progress.done}/{progress.total} scheduled{progress.failed ? ` · ${progress.failed} failed${progress.error ? ` — ${progress.error}` : ''}` : ''}
                    </span>
                )}
                <button onClick={onCancel} disabled={saving}
                    style={{ padding: '7px 14px', background: 'transparent', color: T.inkMid,
                        border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                        cursor: saving ? 'default' : 'pointer', fontFamily: T.sans }}>
                    Cancel
                </button>
                <button onClick={onConfirm} disabled={saving || plan.proposals.length === 0}
                    style={{ padding: '7px 16px', background: (saving || plan.proposals.length === 0) ? T.borderStrong : T.ink,
                        color: '#fbf8f3', border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                        cursor: (saving || plan.proposals.length === 0) ? 'default' : 'pointer', fontFamily: T.sans }}>
                    {saving ? 'Scheduling…' : `Schedule ${plan.proposals.length} job${plan.proposals.length === 1 ? '' : 's'}`}
                </button>
            </div>
        </div>
    </div>
    );
};


// ── Availability model ────────────────────────────────────────────────────────
// Two independent layers:
//   1. workingHours (jsonb on dispatch_technicians) — the recurring weekly shift
//      pattern. A day that is missing or null means "not working".
//   2. dispatch_schedule_blocks — dated exceptions (PTO, sick, training…).
// Both were declared in the schema and never used. Nothing consumes them for
// scheduling yet; that lands with the scoreTech integration.

// Jobs this technician is already committed to during a proposed time-off range.
// An all-day block conflicts with everything that day; a partial block only with
// jobs whose hours actually overlap it. Only work not begun goes back to the
// queue (state §0.444: a completed job was offered, and refused one by one);
// `statuses` asks for the work in progress instead, which the dialog names.
const jobsDuringBlock = (jobs, blk, statuses = ['scheduled', 'unscheduled']) => (jobs || []).filter(j => {
    if (!statuses.includes(j.status || 'unscheduled')) return false;
    if (!(j.assignedTechIds || []).includes(blk.techId)) return false;
    if (!j.scheduledDate) return false;
    if (j.scheduledDate < blk.startDate || j.scheduledDate > blk.endDate) return false;
    if (blk.allDay !== false) return true;
    if (j.start == null || !blk.startTime || !blk.endTime) return true;
    const jStart = j.start, jEnd = j.start + (j.durationHrs || 2);
    return jStart < hhToNum(blk.endTime) && jEnd > hhToNum(blk.startTime);
});

const schNav = { padding: '4px 8px', background: 'transparent', border: `1px solid ${T.border}`,
    borderRadius: T.r, fontSize: 13, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans, lineHeight: 1 };

// The refused working hours' words: a sentence said in full, else "Not saved" for the server's own refusal alone (state §0.263).
const hoursSaid = (e) => (e?.said ? failureWords(e) : unknownOf(e) ? maybeSaid('The working hours', 'saved', failureWords(e), true) : `Not saved — ${failureWords(e)}`);
// A day in words, "4 Jan".
const dayMonth = (iso) => `${fromYmd(iso).getDate()} ${fromYmd(iso).toLocaleDateString('en-US', { month: 'short' })}`;

// Time off with no reason is not saved (state §0.321): Settings' own words — "technicians cannot be marked unavailable
// until you add at least one" — are kept by the dialog. With no types defined it sent 'pto', a type the org never had.
const timeOffTypeRefusal = (blockTypes) => ((blockTypes || []).length
    ? 'Pick a reason for this time off.'
    : 'No time-off types are defined — an Admin adds one in Settings → Dispatch → Time off & availability; until then no one can be marked unavailable.');

const SCHEDULE_OUT = 'Another time-off save is still in progress. Wait for it to finish, then save.';
// What an edit of a time off sends (techChanges.js), its days one value and its hours one; null when nothing changed.
const blockChanges = (body, stored, resend) => {
    const out = techChanges(body, stored, resend);
    for (const g of [['startDate', 'endDate'], ['allDay', 'startTime', 'endTime']]) if (g.some(k => k in out)) for (const k of g) out[k] = body[k] ?? null;
    return Object.keys(out).some(k => k !== 'id') ? out : null;
};

// `locked`: a save or a delete of this page is out, its jobs still going back to the queue (state §0.445). Every press then is told so
// by the sender, not sent; its button is dimmed.
const ScheduleView = ({ techsRaw, jobs, blocks, blockTypes, anchor, onPrev, onNext, onToday, onSaveBlock, onDeleteBlock, onSaveHours, onSaid = () => {}, showConfirm, locked = false }) => {
    const weekStart = startOfWeek(anchor);
    const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
    const todayStr = ymd(new Date());
    const RAIL_W = 200;

    const [editing, setEditing] = React.useState(null);   // { techId, dateStr } | block
    const [hoursFor, setHoursFor] = React.useState(null); // techId whose pattern is open
    const [busy, setBusy] = React.useState(false);
    const [err, setErr] = React.useState('');
    const [conflict, setConflict] = React.useState(null);   // { block, jobs, underWay }
    // Mark unavailable / Edit time off, and "Already scheduled" over it (state §0.231): one close each for Escape, the
    // backdrop and Cancel (Reject); the time off typed and not saved asks "Discard changes?"; nothing while a save is out.
    // What it is measured against: the block as it opened (set the render it opens). The conflict opens after the
    // dialog, so it is the top of their place and takes the first Escape.
    const editBaseRef = React.useRef(null);
    if (!editing) editBaseRef.current = null;
    else if (editBaseRef.current === null) editBaseRef.current = JSON.stringify(editing);
    const requestEditClose = useLocalLayer(!!editing, { onClose: () => setEditing(null), dirty: !!editing && JSON.stringify(editing) !== editBaseRef.current, busy });
    const requestConflictClose = useLocalLayer(!!conflict, { onClose: () => setConflict(null), busy });
    // The leave guard's one call here (guide §18b225): the time off, and the shift pattern as its dialog tells it.
    const [hoursWork, setHoursWork] = React.useState([false, false]);
    const ended = useRecordGuard([[editing ? `off:${editing.id}` : null, !!editing && JSON.stringify(editing) !== editBaseRef.current, busy],
        [hoursFor ? `hours:${hoursFor}` : null, ...hoursWork]]);
    // Gone — another view — an answer is said on the banner, naming whose it was.
    const shownRef = useRef(true);
    React.useEffect(() => { shownRef.current = true; return () => { shownRef.current = false; }; }, []);
    const nameOf = (techId) => { const t = (techsRaw || []).find(x => x.id === techId); return t ? `${t.firstName || ''} ${t.lastName || ''}`.trim() : 'A technician'; };
    const sayOf = (techId, what, words) => onSaid({ text: `${nameOf(techId)}’s ${what}: ${words}` });
    const saveHours = async (wh) => {
        const id = hoursFor;
        try {
            await onSaveHours(id, wh);
            ended('landed', `hours:${id}`);
            if (!shownRef.current) sayOf(id, 'shift pattern', 'Saved.');
            setHoursFor(null);
        } catch (e) {
            ended(unknownOf(e) ? 'unknown' : true, `hours:${id}`);
            if (shownRef.current) throw e;   // its dialog says it
            sayOf(id, 'shift pattern', hoursSaid(e));
        }
    };

    const typeOf = (id) => (blockTypes || []).find(t => t.id === id) || null;

    const blank = (techId, dateStr) => ({
        id: 'dblk_' + crypto.randomUUID(), techId,
        // The org's first type, else none — refused at Save in words (state §0.321): it sent 'pto' under "No types
        // defined", a type the org never had.
        blockType: (blockTypes || [])[0]?.id || '',
        startDate: dateStr, endDate: dateStr, allDay: true,
        startTime: '', endTime: '', title: '', notes: '', _isNew: true,
    });

    const submit = async () => {
        if (!editing) return;
        if (!editing.blockType) { setErr(timeOffTypeRefusal(blockTypes)); return; }
        if (editing.endDate < editing.startDate) { setErr('End date cannot be before the start date.'); return; }
        if (!editing.allDay && (!editing.startTime || !editing.endTime)) {
            setErr('A partial-day block needs both a start and an end time.'); return;
        }
        // Hours as the block holds them are never asked again, as the server's rule.
        const was = JSON.parse(editBaseRef.current);
        const asked = editing._isNew || was.allDay !== false || editing.startTime !== was.startTime || editing.endTime !== was.endTime;
        const backwards = editing.allDay === false && asked ? hoursRefusal(editing.startTime, editing.endTime) : null;
        if (backwards) { setErr(backwards); return; }
        // Warn before booking someone out over work they are already committed to.
        // Saving silently would leave jobs assigned to a technician who is away.
        const clashing = jobsDuringBlock(jobs, editing);
        const underWay = jobsDuringBlock(jobs, editing, ['en_route', 'on_site', 'paused']);   // named, never returned (state §0.444)
        // The last attempt's words go with it: the conflict step shares this line (state §0.246).
        if (clashing.length + underWay.length > 0) { setErr(''); setConflict({ block: editing, jobs: clashing, underWay }); return; }

        await send(editing, []);
    };

    // The one save of the dialog and of "Already scheduled" over it.
    const send = async (block, jobIds) => {
        setBusy(true); setErr('');
        try {
            const returned = await onSaveBlock(block, jobIds, () => shownRef.current);
            ended('landed', `off:${block.id}`);
            if (!shownRef.current) sayOf(block.techId, 'time off', `Saved.${returned ? ` ${returned} job${returned === 1 ? '' : 's'} went back to the queue.` : ''}`);
            setConflict(null); setEditing(null);
        } catch (e) {
            ended(e.editing ? 'landed' : unknownOf(e) ? 'unknown' : true, `off:${block.id}`);
            if (!shownRef.current) {
                sayOf(block.techId, 'time off', e.editing ? 'It was already created by an earlier press. What you changed since was not saved — open it to change it.' : thrownSaid(e, 'The time off', 'saved'));
                return;
            }
            if (e.editing) { setConflict(null); setEditing(e.editing); }   // one already made: an edit of it (§0.291)
            setErr(thrownSaid(e, 'The time off', 'saved'));   // maybe (state §0.263)
        } finally { setBusy(false); }
    };
    const confirmWithUnassign = () => send(conflict.block, conflict.jobs.map(j => j.id));

    const remove = async () => {
        const { id, techId } = editing;
        setBusy(true); setErr('');
        try {
            await onDeleteBlock(id);
            ended('deleted', `off:${id}`);
            if (!shownRef.current) sayOf(techId, 'time off', 'Deleted.');
            setEditing(null);
        } catch (e) {
            ended(unknownOf(e) ? 'delete-unknown' : 'delete-refused', `off:${id}`);
            const words = thrownSaid(e, 'The time off', 'deleted');
            if (shownRef.current) setErr(words); else sayOf(techId, 'time off', words);
        } finally { setBusy(false); }
    };
    // Asked first (state §0.445): it stood beside Cancel and deleted at a touch. What it names is the time off as stored.
    const askRemove = () => {
        setErr('');
        const { startDate, endDate } = (blocks || []).find(b => b.id === editing.id) || editing;
        const days = endDate && endDate !== startDate ? `${dayMonth(startDate)} to ${dayMonth(endDate)}` : dayMonth(startDate);
        if (showConfirm) showConfirm(`Delete ${nameOf(editing.techId)}’s time off, ${days}? This cannot be undone.`, remove); else remove();
    };

    return (
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
                borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                <button onClick={onPrev} style={schNav}>‹</button>
                <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans, minWidth: 150 }}>
                    {fromYmd(ymd(weekStart)).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} – {fromYmd(ymd(addDays(weekStart, 6))).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                </span>
                <button onClick={onNext} style={schNav}>›</button>
                {ymd(anchor) !== todayStr && (
                    <button onClick={onToday} style={{ ...schNav, width: 'auto', padding: '4px 10px' }}>This week</button>
                )}
                <span style={{ marginLeft: 'auto', fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                    Click a cell to mark someone out
                </span>
            </div>

            <div style={{ flex: 1, overflow: 'auto' }}>
                <div style={{ display: 'flex', position: 'sticky', top: 0, zIndex: 3,
                    background: T.surface, borderBottom: `1px solid ${T.border}` }}>
                    <div style={{ width: RAIL_W, flexShrink: 0, borderRight: `1px solid ${T.border}` }}/>
                    {days.map(d => {
                        const ds = ymd(d);
                        return (
                            <div key={ds} style={{ flex: 1, minWidth: 118, padding: '7px 0', textAlign: 'center',
                                borderRight: `1px solid ${T.border}`,
                                background: ds === todayStr ? `${T.gold}22` : 'transparent' }}>
                                <div style={{ fontSize: 10.5, fontWeight: 700, color: T.inkMuted, fontFamily: T.sans,
                                    textTransform: 'uppercase', letterSpacing: 0.5 }}>{DOW[d.getDay()]}</div>
                                <div style={{ fontSize: 13, fontWeight: ds === todayStr ? 700 : 500, color: T.ink, fontFamily: T.sans }}>
                                    {d.getDate()}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {(techsRaw || []).length === 0 && (
                    <div style={{ padding: 24, fontSize: 13, color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic' }}>
                        No technicians yet.
                    </div>
                )}

                {(techsRaw || []).map(tech => (
                    <div key={tech.id} style={{ display: 'flex', borderBottom: `1px solid ${T.border}`, minHeight: 62 }}>
                        <div style={{ width: RAIL_W, flexShrink: 0, borderRight: `1px solid ${T.border}`,
                            padding: '10px 12px', background: T.surface }}>
                            <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans }}>
                                {tech.firstName} {tech.lastName}
                            </div>
                            <span onClick={() => setHoursFor(hoursFor === tech.id ? null : tech.id)}
                                style={{ fontSize: 10.5, color: T.info, fontFamily: T.sans, cursor: 'pointer', fontWeight: 600 }}>
                                {Object.keys(tech.workingHours || {}).length ? 'Edit shift pattern' : 'Set shift pattern'}
                            </span>
                        </div>
                        {days.map(d => {
                            const ds = ymd(d);
                            const shift = shiftForDate(tech, ds);
                            const dayBlocks = blocksOnDate(blocks, tech.id, ds);
                            return (
                                <div key={ds} onClick={() => { setErr(''); setEditing(blank(tech.id, ds)); }}
                                    style={{ flex: 1, minWidth: 118, borderRight: `1px solid ${T.border}`,
                                        padding: 5, cursor: 'pointer',
                                        background: !shift ? `${T.border}55` : ds === todayStr ? `${T.gold}12` : 'transparent' }}>
                                    {!shift && dayBlocks.length === 0 && (
                                        <div style={{ fontSize: 10, color: T.inkMuted, fontFamily: T.sans }}>Off</div>
                                    )}
                                    {shift && dayBlocks.length === 0 && (
                                        <div style={{ fontSize: 10.5, color: T.inkMid, fontFamily: T.mono }}>
                                            {shift.start}–{shift.end}
                                        </div>
                                    )}
                                    {dayBlocks.map(b => {
                                        const bt = typeOf(b.blockType);
                                        const col = bt?.color || T.inkMuted;
                                        return (
                                            <div key={b.id}
                                                onClick={e => { e.stopPropagation(); setErr(''); setEditing({ ...b }); }}
                                                style={{ padding: '3px 6px', marginBottom: 3, borderRadius: T.r,
                                                    background: `${col}1e`, borderLeft: `3px solid ${col}` }}>
                                                <div style={{ fontSize: 10.5, fontWeight: 600, color: col, fontFamily: T.sans,
                                                    whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                                    {blockTypeLabel(blockTypes, b.blockType)}
                                                </div>
                                                {!b.allDay && b.startTime && (
                                                    <div style={{ fontSize: 9.5, color: T.inkMuted, fontFamily: T.mono }}>
                                                        {b.startTime}–{b.endTime}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            );
                        })}
                    </div>
                ))}
            </div>

            {hoursFor && (
                <ShiftPatternDialog
                    tech={(techsRaw || []).find(t => t.id === hoursFor)}
                    onCancel={() => setHoursFor(null)}
                    onSave={saveHours} onWork={setHoursWork} locked={locked}/>
            )}

            {conflict && (
                <div onClick={requestConflictClose}
                    style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.5)', zIndex: 99999,
                        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div onClick={e => e.stopPropagation()}
                        style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                            padding: 20, width: 480, maxWidth: '92vw', boxShadow: '0 12px 40px rgba(0,0,0,0.22)' }}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: T.danger, fontFamily: T.sans, marginBottom: 8 }}>
                            Already scheduled
                        </div>
                        {conflict.jobs.length > 0 && (
                        <div style={{ fontSize: 13, color: T.inkMid, fontFamily: T.sans, lineHeight: 1.55, marginBottom: 12 }}>
                            This technician is committed to {conflict.jobs.length} job{conflict.jobs.length === 1 ? '' : 's'} during
                            that time. Accepting the time off will unassign them and return the work to the queue to be re-crewed.
                        </div>
                        )}
                        <div style={{ maxHeight: 220, overflowY: 'auto', marginBottom: 14 }}>
                            {conflict.jobs.map(j => (
                                <div key={j.id} style={{ display: 'flex', gap: 8, alignItems: 'center',
                                    padding: '7px 0', borderBottom: `1px solid ${T.border}` }}>
                                    <span style={{ width: 3, alignSelf: 'stretch', background: prioColor(j.priority), borderRadius: 2 }}/>
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans,
                                            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            {j.title || j.customer}
                                        </div>
                                        <div style={{ fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                            {j.scheduledDate}{j.start != null ? ` · ${fmt12(Math.floor(j.start))}` : ''} · {j.durationHrs || 2}h
                                        </div>
                                    </div>
                                </div>
                            ))}
                        </div>
                        {(conflict.underWay || []).length > 0 && (
                            <div style={{ fontSize: 12.5, color: T.warn, fontFamily: T.sans, lineHeight: 1.5, marginBottom: 14 }}>
                                {conflict.underWay.map(j => j.title || j.customer || 'A job').join(', ')} — still in progress; not returned to the queue.
                            </div>
                        )}
                        {err && (
                            <div style={{ fontSize: 12, color: T.danger, fontWeight: 600, fontFamily: T.sans, marginBottom: 10 }}>{err}</div>
                        )}
                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                            <button onClick={requestConflictClose} disabled={busy}
                                style={{ padding: '7px 14px', background: 'transparent', color: T.inkMid,
                                    border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                                    cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                                Reject — keep the schedule
                            </button>
                            <button onClick={confirmWithUnassign} disabled={busy}
                                style={{ padding: '7px 16px', background: busy || locked ? T.borderStrong : T.danger, color: '#fbf8f3',
                                    border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                                    cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                                {busy ? 'Working…' : conflict.jobs.length ? 'Accept & re-crew' : 'Accept the time off'}
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {editing && (
                <div onClick={requestEditClose}
                    style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.45)', zIndex: 99998,
                        display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <div onClick={e => e.stopPropagation()}
                        style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                            padding: 20, width: 420, maxWidth: '92vw', boxShadow: '0 12px 40px rgba(0,0,0,0.22)' }}>
                        <Held saving={busy}>
                        <div style={{ fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: T.sans, marginBottom: 14 }}>
                            {editing._isNew ? 'Mark unavailable' : 'Edit time off'}
                        </div>

                        <CustFieldRow label="Reason">
                            <select value={editing.blockType}
                                onChange={e => setEditing(p => ({ ...p, blockType: e.target.value }))} style={custInput}>
                                {(blockTypes || []).length === 0 && <option value="">No types defined</option>}
                                {/* A type this time off holds that the org's list has since lost: drawn as itself, disabled
                                    (state §0.321, §0.320) — it showed the first type, and an untouched Save kept the old one. */}
                                {editing.blockType && !typeOf(editing.blockType) && (
                                    <option value={editing.blockType} disabled>{blockTypeLabel(blockTypes, editing.blockType)}</option>
                                )}
                                {/* None held while the org has types (a row stored with none): said, so the first type is a
                                    pick that changes the value, never a display of one it does not hold. */}
                                {!editing.blockType && (blockTypes || []).length > 0 && (
                                    <option value="" disabled>— Pick a reason —</option>
                                )}
                                {(blockTypes || []).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                            </select>
                        </CustFieldRow>

                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                            <CustFieldRow label="From">
                                <input type="date" value={editing.startDate}
                                    onChange={e => setEditing(p => ({ ...p, startDate: e.target.value }))} style={custInput}/>
                            </CustFieldRow>
                            <CustFieldRow label="To">
                                <input type="date" value={editing.endDate}
                                    onChange={e => setEditing(p => ({ ...p, endDate: e.target.value }))} style={custInput}/>
                            </CustFieldRow>
                        </div>

                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12,
                            fontSize: 13, color: T.ink, fontFamily: T.sans, cursor: 'pointer' }}>
                            <input type="checkbox" checked={editing.allDay !== false}
                                onChange={e => setEditing(p => ({ ...p, allDay: e.target.checked }))}/>
                            All day
                        </label>

                        {editing.allDay === false && (
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <CustFieldRow label="Start">
                                    <TimeDropdown value={editing.startTime || ''} onChange={v => setEditing(p => ({ ...p, startTime: v }))} stepMinutes={15} disabled={busy} ariaLabel="Start"/>
                                </CustFieldRow>
                                <CustFieldRow label="End">
                                    <TimeDropdown value={editing.endTime || ''} onChange={v => setEditing(p => ({ ...p, endTime: v }))} stepMinutes={15} disabled={busy} ariaLabel="End"/>
                                </CustFieldRow>
                            </div>
                        )}

                        <CustFieldRow label="Notes">
                            <textarea value={editing.notes || ''} rows={2}
                                onChange={e => setEditing(p => ({ ...p, notes: e.target.value }))}
                                style={{ ...custInput, resize: 'vertical' }}/>
                        </CustFieldRow>

                        {err && (
                            <div style={{ fontSize: 12, color: T.danger, fontWeight: 600, fontFamily: T.sans, marginBottom: 10 }}>{err}</div>
                        )}

                        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, alignItems: 'center' }}>
                            {!editing._isNew && (
                                <button onClick={askRemove} disabled={busy}
                                    style={{ marginRight: 'auto', padding: '7px 12px', background: 'transparent', color: T.danger, opacity: locked ? 0.6 : 1,
                                        border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                                        cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                                    Delete
                                </button>
                            )}
                            <button onClick={requestEditClose} disabled={busy}
                                style={{ padding: '7px 14px', background: 'transparent', color: T.inkMid,
                                    border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                                    cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                                Cancel
                            </button>
                            <button onClick={submit} disabled={busy}
                                style={{ padding: '7px 16px', background: busy || locked ? T.borderStrong : T.ink, color: '#fbf8f3',
                                    border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                                    cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                                {busy ? 'Saving…' : 'Save'}
                            </button>
                        </div>
                        </Held>
                    </div>
                </div>
            )}
        </div>
    );
};

// Recurring weekly pattern. Unchecked day = not working, which is what makes a
// grey "Off" cell on the schedule grid.
// A week's pattern by its days, in any key order (a day turned off and on again is the same week).
const weekKey = (o) => JSON.stringify(Object.keys(o || {}).sort().map(k => [k, o[k]?.start, o[k]?.end]));

const ShiftPatternDialog = ({ tech, onCancel, onSave, onWork, locked }) => {
    const [wh, setWh] = React.useState(() => ({ ...(tech?.workingHours || {}) }));
    const [busy, setBusy] = React.useState(false);
    // A refused save is said (state §0.231): a try with no catch left the dialog open and silent.
    const [err, setErr] = React.useState('');
    const [base] = React.useState(() => weekKey(tech?.workingHours));
    // One close for Escape, the backdrop and Cancel; a changed week asks "Discard changes?"; nothing mid-save.
    const requestClose = useLocalLayer(true, { onClose: onCancel, dirty: weekKey(wh) !== base, busy });
    // Told to the view, whose one call the leave guard's is (state §0.445).
    const edited = weekKey(wh) !== base;
    React.useEffect(() => { onWork([edited, busy]); }, [edited, busy]);   // eslint-disable-line react-hooks/exhaustive-deps
    const save = async () => {
        const off = weekRefusal(wh, tech?.workingHours);
        if (off) { setErr(off); return; }
        setBusy(true); setErr('');
        try { await onSave(wh); } catch (e) { setErr(hoursSaid(e)); } finally { setBusy(false); }
    };

    const toggle = (k) => setWh(p => {
        const next = { ...p };
        if (next[k]) delete next[k]; else next[k] = { ...DEFAULT_SHIFT };
        return next;
    });

    return (
        <div onClick={requestClose}
            style={{ position: 'fixed', inset: 0, background: 'rgba(28,25,23,0.45)', zIndex: 99998,
                display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <div onClick={e => e.stopPropagation()}
                style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r,
                    padding: 20, width: 420, maxWidth: '92vw', boxShadow: '0 12px 40px rgba(0,0,0,0.22)' }}>
                <Held saving={busy}>
                <div style={{ fontSize: 15, fontWeight: 700, color: T.ink, fontFamily: T.sans, marginBottom: 4 }}>
                    Shift pattern
                </div>
                <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans, marginBottom: 14 }}>
                    {tech?.firstName} {tech?.lastName} — repeats every week.
                </div>

                {DAY_KEYS.map((k, i) => {
                    const on = !!wh[k];
                    return (
                        <div key={k} style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '5px 0' }}>
                            <label style={{ display: 'flex', alignItems: 'center', gap: 7, width: 92, cursor: 'pointer',
                                fontSize: 12.5, color: T.ink, fontFamily: T.sans }}>
                                <input type="checkbox" checked={on} onChange={() => toggle(k)}/>
                                {DOW[i]}
                            </label>
                            {on ? (
                                <>
                                    <div style={{ width: 124 }}>
                                        <TimeDropdown value={wh[k].start || ''} onChange={v => setWh(p => ({ ...p, [k]: { ...p[k], start: v } }))}
                                            stepMinutes={15} clearable={false} disabled={busy} ariaLabel={`${DOW[i]} start`}/>
                                    </div>
                                    <span style={{ fontSize: 12, color: T.inkMuted }}>to</span>
                                    <div style={{ width: 124 }}>
                                        <TimeDropdown value={wh[k].end || ''} onChange={v => setWh(p => ({ ...p, [k]: { ...p[k], end: v } }))}
                                            stepMinutes={15} clearable={false} disabled={busy} ariaLabel={`${DOW[i]} end`}/>
                                    </div>
                                </>
                            ) : (
                                <span style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>Not working</span>
                            )}
                        </div>
                    );
                })}

                {err && (
                    <div role="alert" style={{ fontSize: 12, color: T.danger, fontWeight: 600, fontFamily: T.sans, marginTop: 12 }}>{err}</div>
                )}
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                    <button onClick={requestClose} disabled={busy}
                        style={{ padding: '7px 14px', background: 'transparent', color: T.inkMid,
                            border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                            cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                        Cancel
                    </button>
                    <button onClick={save} disabled={busy}
                        style={{ padding: '7px 16px', background: busy || locked ? T.borderStrong : T.ink, color: '#fbf8f3',
                            border: 'none', borderRadius: T.r, fontSize: 12.5, fontWeight: 600,
                            cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                        {busy ? 'Saving…' : 'Save pattern'}
                    </button>
                </div>
                </Held>
            </div>
        </div>
    );
};


// ── Technician field view ─────────────────────────────────────────────────────
// What a Technician sees instead of the dispatcher UI. Deliberately narrow: the
// server only permits status transitions plus techNotes / completionNotes /
// photosCount / customerSignature on their own jobs, so anything else here would
// render a control the API refuses.
//
// This is also the shape the mobile app should mirror — my jobs, my schedule.
const TECH_NEXT = {
    scheduled: [{ to: 'en_route',  label: 'Start travel' }],
    en_route:  [{ to: 'on_site',   label: 'Arrived on site' }],
    on_site:   [{ to: 'paused',    label: 'Pause' }, { to: 'completed', label: 'Complete job' }],
    paused:    [{ to: 'on_site',   label: 'Resume' }],
};

// The two notes of a card: the key it is typed under, the job's own, and what the server is told it was typed over.
const TECH_NOTES = [['notes', 'techNotes', 'fromTechNotes'], ['completion', 'completionNotes', 'fromCompletionNotes']];

// One note's box: what is typed, else the job's own. `typed.now`: what another member put there since, said under it.
const TechNoteBox = ({ label, stored, typed, onType, placeholder, gap }) => (
    <>
        <label style={{ display: 'block', fontSize: 10.5, fontWeight: 700, color: T.inkMid,
            textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 4, fontFamily: T.sans }}>
            {label}
        </label>
        <textarea value={typed ? typed.text : stored} onChange={e => onType(e.target.value)} rows={2} aria-label={label} placeholder={placeholder}
            style={{ ...custInput, resize: 'vertical', marginBottom: gap }}/>
        {typed && typed.now !== undefined && (
            <div style={{ fontSize: 12, color: T.inkMid, fontFamily: T.sans, whiteSpace: 'pre-wrap', marginBottom: gap }}>Now on the job: {typed.now || 'no notes'}</div>
        )}
    </>
);

// `card`: what TechnicianView keeps for this job — { open, err, said, notes?, completion? } — a note there only once typed.
const TechJobCard = ({ job, customerName, card, onCard, onUpdate, busy }) => {
    const nexts = TECH_NEXT[job.status] || [];
    const done = job.status === 'completed';

    const type = (key, text) => onCard(job, (c) => {
        const { [key]: was, ...rest } = c, stored = job[TECH_NOTES.find(([k]) => k === key)[1]] || '';
        // Typed over what the box held then (`from`), never what a refresh brought in since; put back as stored, it is not typed —
        // unless a press may have put another on the job (`maybe`: run).
        return { ...rest, said: '', ...(text === stored && !was?.maybe ? {} : { [key]: { from: stored, ...was, text } }) };
    });
    // A press sends a note only when typed, with what it was typed over (state §0.445): every Complete wrote both boxes as the card had
    // opened, over a co-technician's.
    const run = async (patch, withNotes) => {
        const sent = withNotes ? TECH_NOTES.filter(([k]) => card[k]) : [];
        const body = { ...patch };
        for (const [k, field, from] of sent) { body[field] = card[k].text; body[from] = card[k].from; }
        const askedOrg = requestOrg();
        // `maybe`: each text a press sent that no answer has settled, so the job may hold it.
        onCard(job, (c) => ({ ...c, err: '', said: '', ...Object.fromEntries(sent.map(([k]) => [k, { ...c[k], maybe: [...(c[k].maybe || []), c[k].text] }])) }));
        try {
            await onUpdate(job.id, body).catch((e) => {
                // Refused over a note the job holds from such a press, not from another member: typed over that one, and sent once more.
                const over = {};
                if (e.job && stillOrg(askedOrg)) for (const [k, field, from] of sent) {
                    const held = e.job[field] || '', { from: was, text, maybe = [] } = card[k];
                    if (held === was || held === text) continue;
                    if (!maybe.includes(held)) throw e;
                    over[from] = held;
                }
                if (!Object.keys(over).length) throw e;
                return onUpdate(job.id, { ...body, ...over });
            });
            if (stillOrg(askedOrg)) onCard(job, (c) => {
                const next = { ...c, said: sent.length ? 'Notes saved.' : '' };
                // Typed on while the press was out: kept, over what was sent.
                for (const [k] of sent) if (next[k]?.text === card[k].text) delete next[k]; else if (next[k]) next[k] = { text: next[k].text, from: card[k].text };
                return next;
            });
        } catch (e) {
            if (stillOrg(askedOrg)) onCard(job, (c) => {
                const next = { ...c, err: thrownSaid(e, 'The job', 'updated') };   // the house words (state §0.248, Part 11); no answer, maybe (§0.263)
                // Refused, this press put nothing on the job; an earlier one may have, unless the answer says how the job stands now. A
                // note it holds otherwise is then shown under the box, and is what a second press replaces.
                if (!unknownOf(e)) for (const [k, field] of TECH_NOTES) if (next[k]) {
                    const now = (e.job || job)[field] || '', maybe = e.job ? undefined : card[k]?.maybe;
                    next[k] = { ...next[k], maybe };
                    if (next[k].text === now && !maybe) delete next[k];
                    else if (e.job && next[k].from !== now) next[k] = { ...next[k], from: now, now };
                }
                return next;
            });
        }
    };

    const tone = done ? T.ok : job.status === 'cancelled' ? T.inkMuted : T.info;
    return (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: T.r, marginBottom: 10,
            background: T.surface, borderLeft: `4px solid ${prioColor(job.priority)}`, opacity: done ? 0.72 : 1 }}>
            <div onClick={() => onCard(job, (c) => ({ ...c, open: !c.open }))} style={{ padding: '12px 14px', cursor: 'pointer' }}>
                <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                    <span style={{ fontSize: 15, fontWeight: 600, color: T.ink, fontFamily: T.sans, flex: 1 }}>
                        {job.title}
                    </span>
                    <span style={{ fontSize: 10.5, fontWeight: 700, padding: '2px 7px', borderRadius: 999,
                        background: `${tone}1e`, color: tone }}>
                        {labelise(job.status)}
                    </span>
                </div>
                <div style={{ fontSize: 12.5, color: T.inkMid, fontFamily: T.sans, marginTop: 3 }}>
                    {customerName}
                </div>
                <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.mono, marginTop: 2 }}>
                    {job.scheduledDate}{job.scheduledStart ? ` \u00b7 ${job.scheduledStart}` : ''}
                    {job.durationMinutes ? ` \u00b7 ${Math.round(job.durationMinutes / 6) / 10}h` : ''}
                </div>
            </div>

            {card.open && (
                <div style={{ padding: '0 14px 14px' }}>
                    {job.description && (
                        <div style={{ fontSize: 12.5, color: T.inkMid, fontFamily: T.sans, marginBottom: 10, lineHeight: 1.5 }}>
                            {job.description}
                        </div>
                    )}

                    <TechNoteBox label="Notes from the field" stored={job.techNotes || ''} typed={card.notes} onType={v => type('notes', v)}
                        placeholder="What you found, what you did…" gap={8}/>

                    {/* Drawn while the job is on site or done — and while it holds typed words the job does not (the review): a
                        Complete refused keeps them on the card, never hidden. */}
                    {(job.status === 'on_site' || done || card.completion) && (
                        <TechNoteBox label="Completion notes" stored={job.completionNotes || ''} typed={card.completion} onType={v => type('completion', v)} gap={8}/>
                    )}
                    {/* Both notes, as typed: nothing typed, nothing to save. */}
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
                        <button onClick={() => run({}, true)} disabled={busy || !(card.notes || card.completion)}
                            style={{ padding: '6px 12px', background: 'transparent', color: T.inkMid,
                                border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600, opacity: busy || !(card.notes || card.completion) ? 0.5 : 1,
                                cursor: busy || !(card.notes || card.completion) ? 'default' : 'pointer', fontFamily: T.sans }}>
                            Save notes
                        </button>
                        {card.said && <span role="status" style={{ fontSize: 12, color: T.ok, fontWeight: 600, fontFamily: T.sans }}>{card.said}</span>}
                    </div>

                    {card.err && (
                        <div role="alert" style={{ fontSize: 12, color: T.danger, fontWeight: 600, fontFamily: T.sans, marginBottom: 8 }}>{card.err}</div>
                    )}

                    <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                        {nexts.map(n => (
                            <button key={n.to} disabled={busy}
                                onClick={() => run({ status: n.to }, n.to === 'completed')}
                                style={{ padding: '8px 16px',
                                    background: n.to === 'completed' ? T.ok : T.ink, color: '#fbf8f3',
                                    border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 600,
                                    cursor: busy ? 'default' : 'pointer', fontFamily: T.sans }}>
                                {busy ? 'Saving\u2026' : n.label}
                            </button>
                        ))}
                        {done && (
                            <span style={{ fontSize: 12, color: T.ok, fontWeight: 600, fontFamily: T.sans }}>
                                Completed — contact dispatch if this needs reopening.
                            </span>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
};

// One list of a technician's job cards (state §0.281, the review; OPEN_ITEMS §4.8, §0.278's found (c)): at module scope, as
// the house rule says — defined inside TechnicianView it was a new component on every render, so each press remounted
// every card: its open state, its typed notes and the words a refusal said were all lost.
const TechJobSection = ({ title, list, empty, custName, cards, onCard, onUpdate, busyIds }) => (
    <div style={{ marginBottom: 22 }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase',
            letterSpacing: 0.6, marginBottom: 8, fontFamily: T.sans }}>{title}</div>
        {list.length === 0
            ? <div style={{ fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans, fontStyle: 'italic' }}>{empty}</div>
            : list.map(j => (
                <TechJobCard key={j.id} job={j} customerName={custName(j.customerId)}
                    card={cards[j.id] || {}} onCard={onCard} onUpdate={onUpdate} busy={busyIds.includes(j.id)}/>
            ))}
    </div>
);

// When a finished visit ended, to order them; one from before its end was kept has none (state §0.439): its day.
const finishedAt = ({ actualEnd, scheduledDate: day }) => (actualEnd ? new Date(actualEnd).getTime() : day ? fromYmd(day).getTime() : 0);
const TIME_OFF_SHOWN = 3;

// `read`: when the lists were read, whether they are being read again, and why the last time failed (state §0.445).
const TechnicianView = ({ jobs, customers, blocks, blockTypes, myTech, onUpdate, busyIds = [], read = {}, onRefresh }) => {
    // What each card holds, by its job (state §0.445): it was the card's own, so a job a refusal moved to another section lost the
    // words and the notes typed on it.
    const [cards, setCards] = React.useState({});
    const onCard = (job, change) => setCards(prev => ({ ...prev, [job.id]: { ...change(prev[job.id] || {}), title: job.title } }));
    useTyped(Object.values(cards).some(c => c.notes || c.completion));
    const todayStr = ymd(new Date());
    const custName = (id) => (customers || []).find(c => c.id === id)?.name || 'Customer';

    const sorted = (jobs || []).slice().sort((a, b) =>
        (a.scheduledDate || '9999').localeCompare(b.scheduledDate || '9999')
        || String(a.scheduledStart || '').localeCompare(String(b.scheduledStart || '')));

    // A cancelled job is no work ahead and none overdue: today's alone, its pill saying so.
    const live     = sorted.filter(j => j.status !== 'completed' && j.status !== 'cancelled');
    const today    = sorted.filter(j => j.scheduledDate === todayStr && j.status !== 'completed');
    const upcoming = live.filter(j => (j.scheduledDate || '') > todayStr);
    const earlier  = live.filter(j => j.scheduledDate && j.scheduledDate < todayStr);
    const finished = sorted.filter(j => j.status === 'completed').sort((a, b) => finishedAt(b) - finishedAt(a)).slice(0, 5);
    // Drawn in no section — taken off them, back in the queue with no day, past the last five — with words or notes of theirs.
    const drawn = new Set([...earlier, ...today, ...upcoming, ...finished].map(j => j.id));
    const adrift = Object.entries(cards).filter(([id, c]) => !drawn.has(id) && (c.err || c.notes || c.completion));

    const myBlocksAll = (blocks || []).filter(b => b.endDate >= todayStr).sort((a, b) => a.startDate.localeCompare(b.startDate));
    const myBlocks = myBlocksAll.slice(0, TIME_OFF_SHOWN);

    return (
        <div style={{ flex: 1, overflowY: 'auto', padding: '4px 2px', maxWidth: 640 }}>
            {myTech && (
                <div style={{ marginBottom: 18, fontSize: 12.5, color: T.inkMid, fontFamily: T.sans }}>
                    {myTech.firstName} {myTech.lastName}
                    {myTech.licenseLevel ? ` \u00b7 ${myTech.licenseLevel}` : ''}
                </div>
            )}

            {onRefresh && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap', fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>
                    <span>Updated {new Date(read.at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</span>
                    <button onClick={onRefresh} disabled={!!read.reading || busyIds.length > 0}
                        style={{ padding: '6px 12px', background: 'transparent', color: T.inkMid, border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 12, fontWeight: 600,
                            opacity: read.reading || busyIds.length ? 0.5 : 1, cursor: read.reading || busyIds.length ? 'default' : 'pointer', fontFamily: T.sans }}>
                        {read.reading ? 'Refreshing…' : 'Refresh'}
                    </button>
                    {read.words && <span role="alert" style={{ color: T.danger, fontWeight: 600 }}>{read.words}</span>}
                </div>
            )}
            {adrift.map(([id, c]) => (
                <div key={id} role="alert" style={{ display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 14px', marginBottom: 14, background: T.surface2,
                    borderLeft: `3px solid ${T.danger}`, borderRadius: T.r, fontSize: 12.5, color: T.ink, fontFamily: T.sans }}>
                    <span style={{ flex: 1, minWidth: 0, whiteSpace: 'pre-wrap' }}>
                        {[`${c.title} is no longer on your list.`, c.err, [c.notes?.text, c.completion?.text].some(Boolean) && `Your notes: ${[c.notes?.text, c.completion?.text].filter(Boolean).join(' · ')}`].filter(Boolean).join(' ')}
                    </span>
                    <button onClick={() => setCards(({ [id]: _closed, ...rest }) => rest)}
                        style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer', fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                        Close
                    </button>
                </div>
            ))}

            {earlier.length > 0 && (
                <TechJobSection title="Overdue" list={earlier} empty="" custName={custName} cards={cards} onCard={onCard} onUpdate={onUpdate} busyIds={busyIds}/>
            )}
            <TechJobSection title="Today" list={today} empty="Nothing scheduled for today." custName={custName} cards={cards} onCard={onCard} onUpdate={onUpdate} busyIds={busyIds}/>
            <TechJobSection title="Coming up" list={upcoming} empty="Nothing scheduled yet." custName={custName} cards={cards} onCard={onCard} onUpdate={onUpdate} busyIds={busyIds}/>

            {myBlocks.length > 0 && (
                <div style={{ marginBottom: 22 }}>
                    <div style={{ fontSize: 11, fontWeight: 700, color: T.inkMuted, textTransform: 'uppercase',
                        letterSpacing: 0.6, marginBottom: 8, fontFamily: T.sans }}>Your time off</div>
                    {myBlocks.map(b => (
                        <div key={b.id} style={{ fontSize: 12.5, color: T.inkMid, fontFamily: T.sans, marginBottom: 4 }}>
                            {blockTypeLabel(blockTypes, b.blockType)} · {b.startDate}{b.endDate !== b.startDate ? ` \u2013 ${b.endDate}` : ''}
                        </div>
                    ))}
                    {myBlocksAll.length > TIME_OFF_SHOWN && (
                        <div style={{ fontSize: 12.5, color: T.inkMuted, fontFamily: T.sans }}>and {myBlocksAll.length - TIME_OFF_SHOWN} more</div>
                    )}
                </div>
            )}

            {finished.length > 0 && (
                <TechJobSection title="Recently completed" list={finished} empty="" custName={custName} cards={cards} onCard={onCard} onUpdate={onUpdate} busyIds={busyIds}/>
            )}
        </div>
    );
};

// ── MAIN DISPATCH TAB ─────────────────────────────────────────────────────────
// Each list's refusal in the server's words, with their ref (state §0.248, docs/design/refusal-sweep Part 11): "jobs: Forbidden …",
// else "jobs: The server returned 500." — it said the status alone. `failed`: [name, its Response].
const listsRefused = async (failed) => {
    const said = await Promise.all(failed.map(async ([n, r]) => `${n}: ${(await readRefusal(r)).replace(/[.\s]+$/, '')}`));
    return new Error(`${said.join('; ')}.`);
};
// A job as the board and the crew builder read it, from the job as the server holds it (state §0.286: one mapping — the
// load, and every job a write answers with, adopted into both copies by adoptJob; `_raw` the job as stored, what a
// sender diffs against).
const boardJobOf = (j, customers, locations) => {
    const cust = (customers || []).find(c => c.id === j.customerId);
    // Convert scheduledStart "HH:MM" to decimal hour for timeline. Only a
    // job that is actually scheduled has a placed start: an unscheduled
    // job's scheduledStart is its PREFERRED time (§0.112), and a crew
    // held on it (§0.115) must not read as booked at that hour.
    let startHr = null;
    if (j.scheduledStart && j.status !== 'unscheduled') {
        const [hh, mm] = j.scheduledStart.split(':').map(Number);
        startHr = hh + mm / 60;
    }
    return {
        id:             j.id,
        jobNumber:      j.jobNumber,
        opportunityId:  j.opportunityId,
        title:          j.title || '',   // what every card calls it (state §0.444)
        customer:       cust?.name || j.title,
        // Where the visit goes (state §0.445): its own address, else its customer's — it was where they are billed.
        address:        shownAddress((locations || []).find(l => l.id === j.locationId), cust),
        needSkills:     j.needSkills || [],
        crewSize:       j.crewSize || ([j.assignedTechId, ...(j.coTechIds || [])].filter(Boolean).length || 1),
        durationHrs:    j.durationMinutes ? j.durationMinutes / 60 : 2,
        priority:       normalisePriority(j.priority),
        window:         queueWindow(j),
        // equipment_ids stores required equipment CATEGORIES, not asset
        // ids. Asset-level checkout is tracked the other way round, on
        // dispatch_equipment.checkedOutJobId.
        equipCategories: j.equipmentIds || [],
        // …and the units reserved for it at scheduling (§0.116).
        assignedEquipment: Array.isArray(j.assignedEquipmentIds) ? j.assignedEquipmentIds : [],
        requiredVehicleType: j.requiredVehicleType || null,
        servicePlanId:  j.servicePlanId || null,
        planDueDate:    j.planDueDate   || null,
        // Customer-facing notifications (state §0.111): the status
        // link's token and the trail of what was sent, shown on the job.
        publicToken:    j.publicToken || null,
        customerNotifications: Array.isArray(j.customerNotifications) ? j.customerNotifications : [],
        value:          parseFloat(j.invoiceAmount || 0),
        // Was hardcoded 'Journeyman', discarding the stored requirement —
        // so every licence blocker compared against a constant.
        minLicense:     j.minLicense || null,
        // Comes from the customer record, not the current assignment.
        // Was `j.assignedTechId || null`, which made the crew-builder
        // preference rule circular: null on every unassigned job — the
        // only case the builder runs on — and on an assigned job it
        // handed the bonus to the tech who was already on it.
        preferredTechId: cust?.preferredTechId || null,
        assignedTechIds: [j.assignedTechId, ...(j.coTechIds || [])].filter(Boolean),
        start:          startHr,
        status:         j.status,
        trade:          j.trade,
        jobType:        j.jobType,
        scheduledDate:  j.scheduledDate,
        scheduledStart: j.scheduledStart || null,
        locationId:     j.locationId,
        customerId:     j.customerId,
        // raw DB fields preserved for saves
        _raw:           j,
    };
};

export default function DispatchTab() {
    const { settings, opportunities, accounts, addAudit, userRole, showConfirm, dispatchDeepJob, setDispatchDeepJob, settingsDirtyRef, settingsTypedRef } = useApp();

    // Reuses the app-wide confirm modal rather than introducing a second dialog
    // style. Falls through to the action if the modal is unavailable — a missing
    // confirm must not silently swallow the click.
    const confirmDiscard = useCallback((msg, action) => {
        // Its words (state §0.231): "Delete" read for "You have unsaved changes. Discard them?".
        if (showConfirm) showConfirm(msg, action, true, DISCARD_LABELS);
        else action();
    }, [showConfirm]);
    const isTech = userRole === 'Technician';

    // The page fills the viewport below the fixed header, measured on mount (the
    // ContactsTab pattern): height: 100% resolved to "auto" inside the app shell,
    // so the Queue grew to its longest column and its action bar fell below the
    // fold — Jeff never saw Schedule crew on a 40" monitor (§0.115).
    const pageRef = useRef(null);
    const [pageTop, setPageTop] = useState(null);
    useLayoutEffect(() => {
        // No dependency list on purpose: the first renders are the loading state,
        // which returns before the page div exists, so a mount-only effect never
        // measured anything and the height stayed "100%" (observed on dev).
        if (pageTop != null || !pageRef.current) return;
        // The app shell pads the page (8px on .app-container); without counting its
        // bottom padding the document still scrolled by that much (§0.117).
        const below = parseFloat(getComputedStyle(pageRef.current.parentElement).paddingBottom) || 0;
        setPageTop(Math.max(0, Math.round(pageRef.current.getBoundingClientRect().top + window.scrollY + below)));
    });

    // Sub-tab state persists to localStorage so navigating away and back restores
    // the last view, matching every other tab in the app (style guide §10).
    // Opened on a job (a quote card's Open job, state §0.441): its record, the member's own view kept as stored.
    const [view, setViewRaw] = useState(() => (dispatchDeepJob ? 'jobs' : localStorage.getItem('tab:dispatch:subView') || 'board'));
    const setView = (v) => { setViewRaw(v); localStorage.setItem('tab:dispatch:subView', v); };
    const viewNow = useRef(view);   // the view on screen when an answer lands
    viewNow.current = view;
    // The one way a press leaves a view, or its open record, that may hold typed work (state §0.445; guide §18b225): a sub-tab, a
    // link, a row of the Jobs list. A move the code makes itself is not asked. App's own guard asks on the way out of Dispatch.
    const leaveView = (go) => {
        if (!showConfirm || !leavesWork(settingsDirtyRef, settingsTypedRef)) { go(); return; }
        const saving = stillSending(settingsTypedRef);
        // That save may have ended by the time this is answered: refused, its form is asked about again, as unsaved.
        const onYes = saving ? () => (stillSending(settingsTypedRef) ? go() : leaveView(go)) : go;
        showConfirm(saving ? LEAVE_SAVING : stillUnproven(settingsTypedRef) ? LEAVE_UNKNOWN : UNSAVED_MSG, onYes, true,
            { confirm: saving ? 'Continue' : 'Discard and continue' });
    };
    const [selectedJobId, setSelectedJobId] = useState(null);
    // Open one job's record in the Jobs view, from the queue's cards or its header.
    const [openJobRequest, setOpenJobRequest] = useState(() => (dispatchDeepJob ? { id: dispatchDeepJob, at: Date.now() } : null));
    useEffect(() => { if (dispatchDeepJob) setDispatchDeepJob(null); }, []);   // taken once   // eslint-disable-line react-hooks/exhaustive-deps
    // Asked first: here from another view, by the Jobs view over its own open job. `opened`: once it is, never when refused.
    const openJobRecord = (id, opened) => {
        const go = () => { setOpenJobRequest({ id, opened, at: Date.now() }); setView('jobs'); };
        if (view === 'jobs') go(); else leaveView(go);
    };
    // The board's range is a preference (Jeff, 14 Sep: it reset to Today on every return) —
    // persisted like the sub-view, validated on read. The anchor date is NOT: a stored
    // week would strand a returning dispatcher on a stale week; the range re-anchors on today.
    const [boardRange,   setBoardRangeRaw] = useState(() => { const v = localStorage.getItem('tab:dispatch:boardRange'); return ['today', 'week', 'month'].includes(v) ? v : 'today'; });
    const setBoardRange = (r) => { setBoardRangeRaw(r); localStorage.setItem('tab:dispatch:boardRange', r); };
    const [boardAnchor,  setBoardAnchor]  = useState(() => new Date());

    // ── New Job form state ────────────────────────────────────────────────────
    const [showNewJobForm, setShowNewJobForm] = useState(false);
    const [newJobSaving,   setNewJobSaving]   = useState(false);
    const [newJobError,    setNewJobError]    = useState('');
    // customerId is the FK the server requires; `customer` is only the typed text.
    const EMPTY_JOB = { customer: '', customerId: '', accountId: '', title: '', trade: '', jobType: '', address: '', city: '', state: '', zip: '',
        // minLicense: none until a template or the dispatcher sets one (state §0.321; Jeff, 2 Dec: "None") — it was
        // 'Journeyman', sent while the select showed the org's first level where the org's list has no Journeyman.
        window: '', priority: 'normal', crewSize: 1, durationHrs: 2, minLicense: '',
        opportunityId: '', opportunityCopied: false, needSkills: [], equipCategories: [], requiredVehicleType: '',
        servicePlanId: '', planDueDate: '',
        // forDeal: the won deal whose own customer the form stands for, by its id (state §0.444; newJobBody.js standsForDeal).
        forDeal: '' };
    const [newJobForm, setNewJobForm] = useState(EMPTY_JOB);
    // The deal on the form's hold and its own customer, the server's (state §0.319, §0.444): { dealId, hold, deal, read, failed } —
    // hold the deal's customers when two stand for it (dispatch-jobs.mjs ?dealCustomers), else null; deal { customer, makes,
    // refusal }, null for one the member may not read; read false until it was, failed when its read failed. The field shows it;
    // Save's one request is answered by the same rule, on the deal's customers as they stand.
    const [dealHoldOf, setDealHoldOf] = useState(NO_DEAL_HOLD);
    const askDealHold = async (dealId) => {
        const r = await dbFetch(`/.netlify/functions/dispatch-jobs?dealCustomers=${encodeURIComponent(dealId)}`);
        if (!r.ok) throw new Error(await readRefusal(r));
        const said = await r.json();
        return { hold: said?.hold || null, deal: said?.deal || null };
    };
    // The won deal's own customer, as the server found it, in the form that stands for it: its name, and its service address where
    // none is typed. An untouched form stays untouched: what it is measured against takes them too.
    const showDealsOwn = (dealId, says) => {
        const name = says?.customer?.name || says?.makes;
        if (!name) return;
        const at = says.customer ? customers.find(c => c.id === says.customer.id) : null;
        setNewJobForm(f => {
            if (!standsForDeal(f) || f.forDeal !== dealId) return f;
            const next = withAddress({ ...f, customer: name }, serviceOf(at));
            if (JSON.stringify(f) === newJobBaseRef.current) newJobBaseRef.current = JSON.stringify(next);
            return next;
        });
    };
    useEffect(() => {
        if (!showNewJobForm) { setDealHoldOf(NO_DEAL_HOLD); return undefined; }   // closed: the next opening asks again
        const dealId = newJobForm.opportunityId;
        if (!dealId || (dealHoldOf.read && dealHoldOf.dealId === dealId)) return undefined;
        const askedOrg = requestOrg();
        let gone = false;
        askDealHold(dealId).then(
            (said) => { if (!gone && stillOrg(askedOrg)) { setDealHoldOf({ dealId, ...said, read: true, failed: false }); showDealsOwn(dealId, said.deal); } },
            () => { if (!gone && stillOrg(askedOrg)) setDealHoldOf({ ...NO_DEAL_HOLD, dealId, failed: true }); });   // said; Save asks again
        return () => { gone = true; };
    }, [showNewJobForm, newJobForm.opportunityId]);   // eslint-disable-line react-hooks/exhaustive-deps
    // { id, name, applied[], skipped[], equip, prevForm }. prevForm is the form
    // as it stood before the template was applied, so Undo — and switching to a
    // second template — restore rather than compound.
    const [appliedTemplate, setAppliedTemplate] = useState(null);

    // ── DB-backed state ───────────────────────────────────────────────────────
    const [jobs,       setJobs]       = useState([]);
    const [techsLoaded, setTechs]     = useState([]);
    const [vehicles,   setVehicles]   = useState([]);
    // Raw technician rows (userId, rates, notes) for the Technicians editor.
    const [techsRaw,   setTechsRaw]   = useState([]);
    // Each with the vehicle the pair's rule gives them (vehiclePair.js, state §0.446) — the editor's rows, and the board's.
    // One given in Settings alone left its technician blocked: "No vehicle assigned".
    const techsPaired = useMemo(() => techsRaw.map(t => ({ ...t, assignedVehicleId: vehicleIdOf(t, vehicles, techsRaw) })), [techsRaw, vehicles]);
    const techs = useMemo(() => techsLoaded.map(t => ({ ...t, vehicle: techsPaired.find(p => p.id === t.id)?.assignedVehicleId ?? null })), [techsLoaded, techsPaired]);
    const [jobsRaw,    setJobsRaw]    = useState([]);
    const [techBusyIds, setTechBusyIds] = useState([]);   // a technician's jobs with a press out: one's answer frees its own alone
    const [blocks,     setBlocks]     = useState([]);
    const [schedAnchor, setSchedAnchor] = useState(() => new Date());
    const [massPlan,   setMassPlan]   = useState(null);   // { proposals, skipped, fromStr, toStr }
    const [massSaving, setMassSaving] = useState(false);
    const [massProg,   setMassProg]   = useState({ done: 0, total: 0, failed: 0 });
    const [equipment,  setEquipment]  = useState([]);   // dispatch_equipment rows — one per physical unit
    const [servicePlans, setServicePlans] = useState([]);
    // Recorded exceptions to the plan grid — a skipped or deferred occurrence
    // (dispatch_plan_visits, state §0.110). Visits themselves stay computed.
    const [planVisits, setPlanVisits] = useState([]);
    const [visitActionError, setVisitActionError] = useState('');
    const [customers,  setCustomers]  = useState([]);
    // A job as the server answered with it (state §0.286): into both copies at once — the Jobs view's (jobsRaw) and the
    // board's (jobs, its `_raw` too, which each sender diffs against). Schedule now, Hold, Mass-schedule and the time-off
    // unassign set the board alone: a job scheduled and then opened in Jobs showed as it was loaded, and its Save wrote that
    // back. A job neither copy holds joins them, first (state §0.444: it was left out until a reload).
    // `at`: its own address where the answer said it, drawn with it — the `locations` here is the list from before it.
    const adoptJob = (row, at) => {
        if (!row?.id) return;
        adoptPlace(at);
        const drawn = boardJobOf(row, customers, at ? [at] : locations);
        setJobsRaw(prev => (prev.some(j => j.id === row.id) ? prev.map(j => (j.id === row.id ? row : j)) : [row, ...prev]));
        setJobs(prev => (prev.some(j => j.id === row.id) ? prev.map(j => (j.id === row.id ? { ...j, ...drawn } : j)) : [drawn, ...prev]));
    };
    // The jobs' own addresses, the org's (state §0.445). One as the server stores it now: into the list, and onto every job there.
    const [locations, setLocations] = useState([]);
    const adoptPlace = (at) => {
        if (!at?.id) return;
        setLocations(prev => [...prev.filter(l => l.id !== at.id), at]);
        setJobs(prev => prev.map(j => (j._raw?.locationId === at.id ? { ...j, address: boardJobOf(j._raw, customers, [at]).address } : j)));
    };
    // The office presses whose answers proved nothing, by job (jobSend.js): one for the whole tab, a press on one view seen by the next.
    const kept = useRef(new Map()).current;
    // A press that landed with an answer that cannot be read is kept as sent (state §0.263) — in both copies and the base
    // each sender diffs against, not the board row alone (§0.286, the review: the next press could send nothing and say done).
    const keepSent = (id, sent) => {
        if (!id || !sent) return;
        setJobsRaw(prev => prev.map(j => (j.id === id ? { ...j, ...sent } : j)));
        setJobs(prev => prev.map(j => (j.id === id ? { ...j, _raw: { ...(j._raw || {}), ...sent } } : j)));
    };
    const [loading,    setLoading]    = useState(true);
    const [loadError,  setLoadError]  = useState('');

    // ── Config from settings.extra (not record-level data) ───────────────────
    const skills    = settings?.dispatchSkills   || [];

    const crews     = settings?.dispatchCrews    || [];
    const licLevels = licenseLevelsOf(settings);
    // Requirement vocabulary, derived from the equipment table rather than stored
    // separately — a category exists exactly when a unit carries it.
    const equipCategories = useMemo(
        () => [...new Set(equipment.map(e => (e.category || '').trim()).filter(Boolean))].sort(),
        [equipment]);
    // Requirable vehicle classes are the ones actually in the fleet. Offering a
    // class nobody owns would only ever produce a job no technician can serve.
    const vehicleTypes = useMemo(
        () => [...new Set(vehicles.map(v => (v.type || '').trim().toLowerCase()).filter(Boolean))].sort(),
        [vehicles]);

    // Org-configured premises segments, plus any unlisted value still on a record.
    const propertyTypes = useMemo(() => propertyTypesFor(settings, customers), [settings, customers]);

    // Synthetic rows for won opportunities with no dispatch job yet. Recomputed
    // whenever templates, customers or jobs change, so creating the real job makes
    // the placeholder disappear on the same render.
    const bridgeJobs = useMemo(() => buildWonBridgeJobs({
        opportunities, jobs, customers, accounts,
        templates: settings?.dispatchJobTemplates || [],
    }), [opportunities, jobs, customers, accounts, settings]);

    // Real jobs plus placeholders. `jobs` stays the real-rows-only list so service
    // history, plan recurrence and anything that writes cannot see a synthetic id.
    const jobsWithBridge = useMemo(() => [...jobs, ...bridgeJobs], [jobs, bridgeJobs]);

    // ── Service plan recurrence ───────────────────────────────────────────────
    // MUST stay below the state and derived values it closes over. `visitQueue`
    // is a useMemo, so it evaluates during render: declared any earlier it reads
    // `servicePlans` / `customers` / `jobs` in their temporal dead zone. Vite's
    // dev bundle tolerates that; the minified production build throws
    // "Cannot access 'X' before initialization" and the whole tab fails to mount.
    // ISO date. Deliberately not the `todayStr` further down this component, which
    // is a human-readable label ("Mon, Aug 10") used in the board header — string
    // comparison against a plan due date needs YYYY-MM-DD.
    const todayYmd = useMemo(() => ymd(new Date()), []);

    // Recomputed from jobs, so completing a visit moves the queue on immediately
    // without anything having to be written back to the customer or the plan.
    const visitQueue = useMemo(
        () => buildVisitQueue(customers, servicePlans, jobs, todayYmd, planVisits),
        [customers, servicePlans, jobs, todayYmd, planVisits]);
    const visitsActionable = visitQueue.filter(r => r.state === 'overdue' || r.state === 'due').length;
    // Agreements inside their plan's renewal window, or past it (state §0.110).
    const renewalQueue = useMemo(
        () => buildRenewalQueue(customers, servicePlans, todayYmd),
        [customers, servicePlans, todayYmd]);
    // Every recorded exception, joined to its customer and plan, so a wrong skip
    // or deferral can be undone even when the queue no longer shows the visit.
    const exceptionVisits = useMemo(() => planVisits
        .map(v => ({ visit: v, customer: customers.find(c => c.id === v.customerId) || null, plan: servicePlans.find(p => p.id === v.planId) || null }))
        .sort((a, b) => (b.visit.createdAt || '').localeCompare(a.visit.createdAt || '')),
        [planVisits, customers, servicePlans]);

    // ── Skip / defer / undo / renew (state §0.110) ────────────────────────────
    // Each writes first and adopts the server's row — an optimistic update that
    // survived a refused write is how "it didn't save" reports start. A refusal
    // is shown above the queue, not logged.
    // The ok check first, the house words (state §0.248, docs/design/refusal-sweep Part 11): the server's words with
    // their ref, else "The server returned N." — it said "(HTTP N)", the ref dropped. A failure that never reached the
    // server is said too (failureWords; it was an unhandled rejection, nothing said) and answers false, so the skip or
    // defer editor stays open under the banner's words. A landed answer that cannot be read is said, never adopted.
    // One at a time (state §0.445): a second press sent the same visit twice. And said there, or on the banner once left.
    const dueOut = useRef(false);
    const [dueBusy, setDueBusy] = useState(false);
    const dueOnce = (run) => async (...args) => {
        if (dueOut.current) return false;
        dueOut.current = true; setDueBusy(true);
        try { return await run(...args); } finally { dueOut.current = false; setDueBusy(false); }
    };
    const sayVisit = (words, whose) => { if (viewNow.current === 'due') setVisitActionError(words); else sayAbove({ text: `${whose || 'Service due'}: ${words}` }); };
    // → true, recorded; false, refused; null, an answer that proves nothing.
    const recordVisit = async (row, action, { deferredTo, reason } = {}) => {
        setVisitActionError('');
        const askedOrg = requestOrg();   // an answer after an org switch says and writes nothing (state §0.175)
        try {
            const res = await dbFetch('/.netlify/functions/dispatch-plan-visits', {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ customerId: row.customer.id, planId: row.plan.id, dueDate: row.occurrence || row.due, action, deferredTo, reason }),
            });
            if (!res.ok) {
                const r = await writeRefusalOf(res);
                // Only the server's own refusal is "not" (state §0.263); a press again is safe (the server keeps one per occurrence).
                if (stillOrg(askedOrg)) sayVisit(r.heard ? `The visit was not ${action} — ${r.words}` : maybeSaid('The visit', action, r.words), row.customer.name);
                return r.heard ? false : null;
            }
            const data = await res.json().catch(() => null);
            if (!stillOrg(askedOrg)) return false;
            if (!data || !data.visit) {
                sayVisit(`The visit was ${action} — Its answer could not be read. Reload to see it.`, row.customer.name);
                return null;
            }
            setPlanVisits(prev => [
                ...prev.filter(v => !(v.customerId === data.visit.customerId && v.planId === data.visit.planId && v.dueDate === data.visit.dueDate)),
                data.visit,
            ]);
            return true;
        } catch (e) {
            if (stillOrg(askedOrg)) sayVisit(maybeSaid('The visit', action, failureWords(e)), row.customer.name);
            return null;
        }
    };
    const skipVisit  = (row, opts) => recordVisit(row, 'skipped', opts);
    const deferVisit = (row, opts) => recordVisit(row, 'deferred', opts);
    // Undo a deferral (from its queue row) or a skip (from the skipped list).
    const undoVisit = async (row, visit) => {
        const target = visit || planVisits.find(v => v.customerId === row.customer.id && v.planId === row.plan.id && v.dueDate === (row.occurrence || row.due));
        if (!target) return;
        setVisitActionError('');
        // The occurrence with it (state §0.271's review): an id gone with a decision made again since is refused, not done.
        const occurrence = `&customerId=${encodeURIComponent(target.customerId)}&planId=${encodeURIComponent(target.planId)}&dueDate=${encodeURIComponent(target.dueDate)}`;
        const r = await dbWrite(`/.netlify/functions/dispatch-plan-visits?id=${encodeURIComponent(target.id)}${occurrence}`, { method: 'DELETE' });
        // Undone already (state §0.271): an earlier press landed — done, the record taken off.
        if (!r.ok && !r.landed) { sayVisit(r.unknown ? maybeSaid('It', 'undone', r.error) : `Not undone — ${r.error}`, customers.find(c => c.id === target.customerId)?.name); return; }   // maybe (state §0.263)
        setPlanVisits(prev => prev.filter(v => v.id !== target.id));
    };
    // Twelve months from the CURRENT end date (an expired one renews from today),
    // through the customer PUT the edit form already uses.
    const renewAgreement = (row) => {
        const next = renewedExpiry(row.customer, todayYmd, 12);
        // As recordVisit (state §0.248, Part 11): the ok check first, the house words, a failure said — never silent.
        const go = dueOnce(async () => {
            setVisitActionError('');
            const askedOrg = requestOrg();
            try {
                const res = await dbFetch(`/.netlify/functions/dispatch-customers?id=${encodeURIComponent(row.customer.id)}`, {
                    method: 'PUT', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ agreementExpiry: next }),
                });
                if (!res.ok) {
                    const r = await writeRefusalOf(res);
                    if (stillOrg(askedOrg)) sayVisit(r.heard ? `The agreement was not renewed — ${r.words}` : maybeSaid('The agreement', 'renewed', r.words), row.customer.name);
                    return;
                }
                const data = await res.json().catch(() => null);
                if (!stillOrg(askedOrg)) return;
                if (!data || !data.customer) {
                    sayVisit('The agreement was renewed — Its answer could not be read. Reload to see it.', row.customer.name);
                    return;
                }
                setCustomers(prev => prev.map(c => c.id === data.customer.id ? data.customer : c));
            } catch (e) {
                if (stillOrg(askedOrg)) sayVisit(maybeSaid('The agreement', 'renewed', failureWords(e)), row.customer.name);
            }
        });
        if (showConfirm) showConfirm(`Renew the maintenance agreement for ${row.customer.name} through ${next}?`, go, false);
        else go();
    };

    // Opens New Job pre-filled for a plan occurrence. The visit is materialised
    // only here — planDueDate records WHICH occurrence it satisfies, which is what
    // stops a visit run three weeks late from looking like the next one.
    // Turn a Closed Won placeholder into a real job. The opportunity link is
    // carried through, so once saved the placeholder stops being generated —
    // buildWonBridgeJobs skips any opportunity already claimed by a job.
    const startBridgeJob = (row) => {
        let form = {
            ...EMPTY_JOB,
            // No customer of this screen's finding (state §0.444): the form stands for its deal, the server says whose it is
            // (showDealsOwn), and Save's request is answered by the same rule.
            customer:       row.customer || '',
            forDeal:        row.opportunityId,
            opportunityId:  row.opportunityId,
            opportunityCopied: true,   // the won deal's own, copied — not picked: left off if the server refuses it (state §0.199)
            title:          row.title || '',
        };
        let note = null;
        const tmpl = (settings?.dispatchJobTemplates || []).find(t => t.id === row.templateId);
        if (tmpl) {
            // The form as it stood before the template (state §0.214; OPEN_ITEMS §4.4): its Undo puts the template's
            // fields back to it — `prevForm: form` after `form = next` held the templated form, so Undo undid nothing.
            const before = form;
            const { next, applied, skipped } = applyJobTemplate(form, tmpl, { skills, licLevels, equipCategories, vehicleTypes });
            form = next;
            note = { id: tmpl.id, name: templateLabel(tmpl), applied, skipped,
                equip: (next.equipCategories || []).join(', '), prevForm: before };
        }
        setNewJobForm(form);
        setAppliedTemplate(note);
        setNewJobError(tmpl
            ? ''
            : 'No job template matched this opportunity, so crew, duration and licence are unset. Pick a template above or set them by hand.');
        setShowNewJobForm(true);
    };

    const startPlanVisit = (row) => {
        const cust = row.customer;
        const tmpl = (settings?.dispatchJobTemplates || []).find(t => t.id === row.plan.visitTemplateId);
        let form = withAddress({
            ...EMPTY_JOB,
            customer:      cust.name || '',
            customerId:    cust.id,
            accountId:     cust.accountId || '',
            title:         `${row.plan.name} visit`,
            servicePlanId: row.plan.id,
            // The grid date, not the deferred one: completing this job must retire
            // the occurrence it was created for (planVisits.js).
            planDueDate:   row.occurrence || row.due,
            window:        row.due,
        }, serviceOf(cust));   // where the visits go (state §0.444)
        let note = null;
        if (tmpl) {
            // The form as it stood before the template (state §0.214; OPEN_ITEMS §4.4): its Undo puts the template's
            // fields back to it — `prevForm: form` after `form = next` held the templated form, so Undo undid nothing.
            const before = form;
            const { next, applied, skipped } = applyJobTemplate(form, tmpl, { skills, licLevels, equipCategories, vehicleTypes });
            form = next;
            note = { id: tmpl.id, name: templateLabel(tmpl), applied, skipped,
                equip: (next.equipCategories || []).join(', '), prevForm: before };
        }
        setNewJobForm(form);
        setAppliedTemplate(note);
        setNewJobError(tmpl ? '' : `${row.plan.visitTemplateId ? "This plan's visit template is not in your job templates" : 'This plan has no visit template'}, so crew, duration and skills are unset.`);
        setShowNewJobForm(true);
    };

    // ── Filter state ──────────────────────────────────────────────────────────
    const [filterSkill,   setFilterSkill]   = useState(null);
    const [filterVehicle, setFilterVehicle] = useState(null);
    const [filterLicense, setFilterLicense] = useState(null);
    const [filterTeam,    setFilterTeam]    = useState(null);
    const [openFilter,    setOpenFilter]    = useState(null);
    const [filterAt,      setFilterAt]      = useState(null);   // the chip it hangs from

    const openFilterMenu = useCallback((e, key) => {
        e.stopPropagation();
        setFilterAt(e.currentTarget);
        setOpenFilter(open => (open === key ? null : key));
    }, []);

    const closeFilter = useCallback(() => setOpenFilter(null), []);

    // ── Load all dispatch data from DB on mount ───────────────────────────────
    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            setLoadError('');
            try {
                // Wait for Clerk JWT to be available before hitting DB
                await waitForToken();

                const [techsRes, vehiclesRes, equipRes, custsRes, jobsRes, blocksRes, plansRes, visitsRes, locsRes] = await Promise.all([
                    dbFetch('/.netlify/functions/dispatch-technicians'),
                    isTech ? null : dbFetch('/.netlify/functions/dispatch-vehicles'),   // a technician's page draws four lists (state §0.445): the rest are not asked for
                    isTech ? null : dbFetch('/.netlify/functions/dispatch-equipment'),
                    dbFetch('/.netlify/functions/dispatch-customers'),
                    dbFetch('/.netlify/functions/dispatch-jobs'),
                    dbFetch('/.netlify/functions/dispatch-schedule-blocks'),
                    isTech ? null : dbFetch('/.netlify/functions/dispatch-service-plans'),
                    isTech ? null : dbFetch('/.netlify/functions/dispatch-plan-visits'),
                    isTech ? null : dbFetch('/.netlify/functions/dispatch-customers?resource=locations'),
                ]);

                if (cancelled) return;

                // Surface non-2xx responses. Previously every response was parsed
                // blindly, so a 500 or 403 produced `{error}` with no `.customers`
                // key, fell through `|| []`, and rendered as "no customers yet" —
                // an endpoint failure was indistinguishable from an empty table.
                const failed = [
                    ['technicians', techsRes], ['vehicles', vehiclesRes], ['equipment', equipRes],
                    ['customers', custsRes],   ['jobs', jobsRes], ['schedule', blocksRes],
                    ['service plans', plansRes], ['plan visits', visitsRes], ['addresses', locsRes],
                ].filter(([, r]) => r && !r.ok);
                if (failed.length) throw await listsRefused(failed);

                const [techsData, vehiclesData, equipData, custsData, jobsData, blocksData, plansData, visitsData, locsData] = await Promise.all([
                    techsRes.json(),
                    vehiclesRes ? vehiclesRes.json() : {},
                    equipRes ? equipRes.json() : {},
                    custsRes.json(),
                    jobsRes.json(),
                    blocksRes.json(),
                    plansRes ? plansRes.json() : {},
                    visitsRes ? visitsRes.json() : {},
                    locsRes ? locsRes.json() : {},
                ]);

                // Normalise technicians — map DB fields to what BoardView/CrewBuilder expect
                const dbTechs = (techsData.technicians || []).map(normaliseTech);
                const dbJobs = (jobsData.jobs || []);

                // Normalise jobs — map DB shape to what BoardView/CrewBuilder expect (boardJobOf, state §0.286: the
                // one mapping, which a job the server answers with is put through too — adoptJob)
                const normJobs = dbJobs.map(j => boardJobOf(j, custsData.customers || [], locsData.locations || []));

                // Closed Won opportunities are surfaced as synthetic rows, but that
                // derivation lives in a useMemo below — it reads job templates and
                // customers, and this effect has [] deps, so anything resolved here
                // would be frozen against whatever settings held at mount.

                setTechs(dbTechs);
                setTechsRaw(techsData.technicians || []);
                setVehicles(vehiclesData.vehicles  || []);
                setEquipment(equipData.equipment   || []);
                setServicePlans(plansData.plans    || []);
                setPlanVisits(visitsData.visits    || []);
                setCustomers(custsData.customers   || []);
                setLocations(locsData.locations    || []);
                setJobs(normJobs);
                setJobsRaw(dbJobs);
                setBlocks(blocksData.blocks || []);
                setMine({ at: Date.now() });
            } catch (err) {
                // In plain words (failureWords): the lists' refusals above pass through; a page that was no JSON says
                // "Its answer could not be read." — it drew "Unexpected token '<'" as the whole tab; offline, "The
                // server could not be reached." Nothing to show without the lists, so the words stand in the tab's place.
                if (!cancelled) setLoadError(`Dispatch data failed to load — ${failureWords(err)} Reload the page to try again.`);
                console.error('DispatchTab load error:', err);
            } finally {
                if (!cancelled) setLoading(false);
            }
        })();
        return () => { cancelled = true; };
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // ── The technician's lists, read again (state §0.445) ─────────────────────
    // By Refresh, and when the page is shown a minute or more after its last read: it was read once, and a phone keeps a page open
    // all day. Set only when all four answered; dropped when a press went out meanwhile, whose answer is the newer. A failure keeps
    // the lists. `mine`: { at — when they were read, reading, words }.
    const [mine, setMine] = useState({ at: 0 });
    const presses = useRef(0);   // this technician's, counted as they go out
    const reading = useRef(false);
    const refreshMine = async () => {
        if (reading.current || techBusyIds.length) return;
        const askedOrg = requestOrg(), before = presses.current;
        reading.current = true;
        setMine(m => ({ ...m, reading: true, words: '' }));
        const done = (over) => { if (stillOrg(askedOrg)) setMine(m => ({ ...m, reading: false, ...over })); };
        try {
            const [tRes, cRes, jRes, bRes] = await Promise.all(['technicians', 'customers', 'jobs', 'schedule-blocks'].map(p => dbFetch(`/.netlify/functions/dispatch-${p}`)));
            const failed = [['technicians', tRes], ['customers', cRes], ['jobs', jRes], ['schedule', bRes]].filter(([, r]) => !r.ok);
            if (failed.length) throw await listsRefused(failed);
            const [ts, cs, js, bs] = await Promise.all([tRes.json(), cRes.json(), jRes.json(), bRes.json()]);
            if (!stillOrg(askedOrg)) return;
            if (presses.current !== before) { done(); return; }
            setTechsRaw(ts.technicians || []);
            setCustomers(cs.customers || []);
            setJobsRaw(js.jobs || []);
            setBlocks(bs.blocks || []);
            done({ at: Date.now() });
        } catch (e) {
            done({ words: `Not refreshed — ${failureWords(e)}` });
        } finally {
            reading.current = false;
        }
    };
    const refreshIfOld = useRef(null);
    refreshIfOld.current = () => { if (isTech && mine.at && document.visibilityState === 'visible' && Date.now() - mine.at >= 60 * 1000) refreshMine(); };
    useEffect(() => {
        const shown = () => refreshIfOld.current();
        document.addEventListener('visibilitychange', shown);
        return () => document.removeEventListener('visibilitychange', shown);
    }, []);

    // ── Save new job ──────────────────────────────────────────────────────────
    // One request (state §0.444): the job, with the customer and the address it makes, stored whole or not at all — it was three,
    // and a job refused after the first two left a customer and an address no job uses. The body is newJobBody.js's.
    // New Job does not close while its Save runs (state §0.214): the Save goes on, and its answer would land in
    // whichever New Job was opened next.
    const closeNewJob = () => { if (!newJobSaving) setShowNewJobForm(false); };
    // One close for Escape, the backdrop, × and Cancel (state §0.231): a job typed or changed since it opened asks
    // "Discard changes?"; nothing while its Save runs. What it is measured against: the form as it opened — a won deal's,
    // a plan's visit or a blank one — set the render it opens.
    const newJobBaseRef = useRef(null);
    // The form's job keeps one id from its first press, whatever is corrected in between (the unknown-save rule; state §0.263,
    // §0.444): it was keyed by what each press sent, and a title corrected after a lost answer made a second job. Given up once the
    // job landed, and on the server's own refusal when no earlier press of it may have landed. `maybeSent`: each press whose
    // answer proved nothing, { id, body } — a form closed over one and filled in again just so sends the same job, not a second.
    const newJobId = useRef('');
    const maybeSent = useRef([]);
    // A create answered with a record an earlier press made that stands otherwise now, and what a save came to once its view or its
    // record is no longer on screen (state §0.445): "<record>: <words>", above every view, each until its own Close — a second
    // under the first, never over it.
    const [saidAbove, setSaidAbove] = useState([]);   // [{ text, jobId? }]
    const sayAbove = (said) => setSaidAbove(prev => [...prev, said]);
    const closeSaid = (said) => setSaidAbove(prev => prev.filter(s => s !== said));
    if (!showNewJobForm) { newJobBaseRef.current = null; newJobId.current = ''; }
    else if (newJobBaseRef.current === null) newJobBaseRef.current = JSON.stringify(newJobForm);
    const requestCloseNewJob = useLocalLayer(showNewJobForm, { onClose: closeNewJob, dirty: showNewJobForm && JSON.stringify(newJobForm) !== newJobBaseRef.current, busy: newJobSaving });
    const handleSaveNewJob = async () => {
        const built = newJobBody(newJobForm, { customers, accounts, jobId: '' });
        if (built.error) {
            // A typed name's refusal on a deal two customers stand for: the deal's words come first — the field's list holds its
            // customers, not the accounts the name's would point to.
            const held = dealHoldOf.read && dealHoldOf.dealId === newJobForm.opportunityId ? dealHoldOf.hold : null;
            const overName = held && built.error === typedCustomerRefusal(customerForText(newJobForm.customer, customers, accounts));
            setNewJobError(overName ? held.error : built.error);
            return;
        }
        const asked = JSON.stringify(built.body);
        const id = newJobId.current || (newJobId.current = maybeSent.current.find(p => p.body === asked)?.id || 'djob_' + crypto.randomUUID());
        setNewJobSaving(true);
        setNewJobError('');
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        // An answer that proved nothing leaves this press one that may have landed; one that landed ends the id.
        const maybe = () => { maybeSent.current.push({ id, body: asked }); };
        const landed = () => { maybeSent.current = maybeSent.current.filter(p => p.id !== id); newJobId.current = ''; };
        try {
            // The CRM account a job copies from its customer, and the deal a won deal's card copies, are left off when the server says
            // they name no live record — deleted since (state §0.199) — and the job is saved without them. A deal the
            // dispatcher picked is theirs: its refusal, like anything else refused, is said under the form.
            // The ok check first (state §0.248): a refusal's words and link from its body.
            let data = null, why = '', heard = false, held = null;
            const { answer, sent } = await saveDroppingRefused(async (body) => {
                if (!stillOrg(askedOrg)) return undefined;
                const r = await dbFetch('/.netlify/functions/dispatch-jobs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
                if (!r.ok) {
                    const refused = await r.json().catch(() => null);
                    held = heldCreate(r.status, refused, 'job', body.id);   // an earlier press made it
                    if (held) { data = refused; return { ok: true, status: r.status }; }
                    // The deal two customers stand for (state §0.319): its answer is the hold the field shows, one of them to pick.
                    if (r.status === 409 && refused?.code === 'dealCustomers' && Array.isArray(refused.customers)) setDealHoldOf({ dealId: body.opportunityId || '', hold: refused,
                        deal: { customer: null, makes: null, refusal: { error: refused.error, customers: refused.customers } }, read: true, failed: false });
                    why = refusalWords(r, refused); heard = heardRefusal(r.status, refused);
                    return { ok: false, status: r.status, field: refused?.field };
                }
                data = await r.json().catch(() => null);
                return { ok: true, status: r.status };
            }, { ...built.body, id }, newJobForm.opportunityCopied ? ['accountId', 'opportunityId'] : ['accountId']);
            if (!stillOrg(askedOrg)) return;
            if (!answer.ok) {
                if (!heard) maybe();
                else if (!maybeSent.current.some(p => p.id === id)) newJobId.current = '';
                setNewJobError(heard ? why : maybeSaid('The job', 'created', why));
                return;
            }
            const earlier = maybeSent.current.filter(p => p.id === id).map(p => JSON.parse(p.body));
            landed();
            // As the server stored it, on the board and in Jobs, its customer in the list — nothing built from the form. A landed
            // answer that could not be read is the job as sent, under its id.
            const made = data?.customer || null;
            if (made) setCustomers(prev => (prev.some(c => c.id === made.id) ? prev.map(c => (c.id === made.id ? made : c)) : [...prev, made]));
            const { newCustomer, newLocation, ...asSent } = sent;
            const stored = held || (data?.job?.id ? data.job : asSent);
            const at = data?.location || null;
            adoptPlace(at);
            const row = boardJobOf(stored, made ? [made] : customers, at ? [at] : locations);
            const shown = stored !== asSent ? row : { ...row, ...(newCustomer ? { customer: newCustomer.name } : {}),
                ...(newLocation ? { address: [newLocation.address, newLocation.city].filter(Boolean).join(', ') } : {}) };
            setJobs(prev => [shown, ...prev.filter(j => j.id !== shown.id)]);
            setJobsRaw(prev => [stored, ...prev.filter(j => j.id !== stored.id)]);
            if (held) {
                // The job an earlier press made, as it stands (state §0.290): another member may have scheduled it since. What this press
                // sent that it does not hold is named, its record a press away — never moved to (the view behind New Job may
                // hold unsaved work).
                const words = notSavedWords(sent, held, data.customer, data.location, earlier);
                if (words) sayAbove({ text: words, jobId: held.id });
            }
            if (stored.status === 'unscheduled') setSelectedJobId(stored.id);
            setNewJobForm(EMPTY_JOB);
            setAppliedTemplate(null);
            setShowNewJobForm(false);
        } catch (err) {
            // No answer: it may have been made (state §0.263).
            if (stillOrg(askedOrg)) { maybe(); setNewJobError(thrownSaid(err, 'The job', 'created')); }
        } finally {
            setNewJobSaving(false);
        }
    };
    const filteredTechs = useMemo(() => {
        let t = techs;
        if (filterSkill)   t = t.filter(tech => (tech.dispatchSkills || []).includes(filterSkill));
        if (filterVehicle) t = t.filter(tech => tech.vehicle === filterVehicle);
        if (filterLicense) t = t.filter(tech => tech.license === filterLicense);
        if (filterTeam) {
            const crew = crews.find(c => c.id === filterTeam);
            if (crew) t = t.filter(tech => (crew.members || []).includes(tech.id || tech.name));
        }
        return t;
    }, [techs, filterSkill, filterVehicle, filterLicense, filterTeam, crews]);

    // The filters in force, in words, and their Clear: the queue holds what they left, and their bar is on the board alone.
    const filterWords = [filterSkill && (skills.find(s => s.id === filterSkill)?.name || 'Skill'),
        filterVehicle && (vehicles.find(v => v.id === filterVehicle)?.name || 'Vehicle'),
        filterLicense, filterTeam && (crews.find(c => c.id === filterTeam)?.name || 'Team')].filter(Boolean).join(' · ');
    const noRows = techs.length && filterWords ? `No technician matches the filter: ${filterWords}.` : 'No technicians yet.';
    const clearFilters = () => { setFilterSkill(null); setFilterVehicle(null); setFilterLicense(null); setFilterTeam(null); };

    const filteredJobs = useMemo(() => {
        if (!filterSkill && !filterVehicle && !filterLicense && !filterTeam) return jobsWithBridge;
        return jobsWithBridge.filter(j => {
            if (filterSkill && !(j.needSkills || []).includes(filterSkill)) return false;
            return true;
        });
    }, [jobsWithBridge, filterSkill, filterVehicle, filterLicense, filterTeam]);

    const todayStr = new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

    const navBtn = { padding: '4px 8px', background: 'transparent', border: `1px solid ${T.border}`,
        borderRadius: T.r, fontSize: 13, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans, lineHeight: 1 };

    // Range window. The board previously showed every job with a start time
    // regardless of date, so "Today" was a label rather than a filter.
    const [rangeFrom, rangeTo] = useMemo(() => {
        if (boardRange === 'today') { const d = ymd(boardAnchor); return [d, d]; }
        if (boardRange === 'week')  { const s0 = startOfWeek(boardAnchor); return [ymd(s0), ymd(addDays(s0, 6))]; }
        const s0 = startOfMonth(boardAnchor);
        return [ymd(s0), ymd(new Date(boardAnchor.getFullYear(), boardAnchor.getMonth() + 1, 0))];
    }, [boardRange, boardAnchor]);

    const rangeJobs = useMemo(() => jobsInRange(filteredJobs, rangeFrom, rangeTo), [filteredJobs, rangeFrom, rangeTo]);

    // The day board also needs the unassigned tray, which stays unfiltered by
    // design — an unscheduled job has no date to filter on. One pass, so a job
    // that is both is listed once (state §0.444: it counted twice).
    const boardJobs = useMemo(() => {
        const inRange = new Set(rangeJobs);
        return filteredJobs.filter(j => inRange.has(j) || isUnscheduled(j));
    }, [rangeJobs, filteredJobs]);

    const boardRangeLabel = useMemo(() => {
        const opts = { month: 'short', day: 'numeric' };
        if (boardRange === 'today') return boardAnchor.toLocaleDateString('en-US', { weekday: 'short', ...opts });
        if (boardRange === 'week')  return `${fromYmd(rangeFrom).toLocaleDateString('en-US', opts)} – ${fromYmd(rangeTo).toLocaleDateString('en-US', opts)}`;
        return boardAnchor.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    }, [boardRange, boardAnchor, rangeFrom, rangeTo]);
    const urgentUnassigned = jobs.filter(j => URGENT_PRIORITIES.includes(j.priority) && isUnscheduled(j)).length;
    // Who can be given work: one on leave or inactive is not available (state §0.444).
    const techsAvailable = techs.filter(t => t.status !== 'on_leave' && t.status !== 'inactive').length;

    // Build a proposal for the coming week. Nothing is written here.
    const openMassSchedule = () => {
        const start = addDays(new Date(), 1);
        const fromStr = ymd(start);
        const toStr   = ymd(addDays(start, 6));
        const { proposals, skipped } = planWeek({
            // Placeholders are excluded: planWeek would propose a slot for a job
            // that does not exist, and every write would 404.
            jobs: filteredJobs.filter(j => !j.isBridge), techs: filteredTechs, allJobs: jobs, allTechs: techs, skills, vehicles,
            equipUnits: equipment,
            blocks, blockTypes: settings?.dispatchBlockTypes || [], licenses: licLevels,
            fromStr, toStr,
        });
        setMassProg({ done: 0, total: proposals.length, failed: 0, error: '' });
        setMassPlan({ proposals, skipped, fromStr, toStr });
    };

    // Commit the approved proposal, one PUT per job so a single failure does not
    // abandon the rest. Failures are counted and the panel stays open.
    const confirmMassSchedule = async () => {
        if (!massPlan) return;
        setMassSaving(true);
        setMassProg({ done: 0, total: massPlan.proposals.length, failed: 0, error: '' });   // a second press counts afresh (state §0.201)
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        let done = 0, failed = 0;
        let firstError = '';   // the server's words for the first job refused (state §0.201) — it said 'HTTP 404'
        const applied = [];
        // The jobs as the server answered with them, and those that moved since the plan was made (state §0.286).
        const adopted = [], moved = [];
        const asSent = new Map();   // landed, its answer unreadable: kept as sent (state §0.286)
        // The jobs as this pass leaves them (state §0.445): one placed stands at its new time with its units, free again on another day.
        let now = jobs;
        for (const pr of massPlan.proposals) {
            if (!stillOrg(askedOrg)) return;   // the next PUT would carry the new org's token
            const dur = pr.job.durationHrs || 2;
            const units = pickEquipmentFor(pr.job.equipCategories, equipment, overlappingRivals(pr.job, now, pr.dateStr, { start: pr.startHr, durationHrs: dur }));
            pr.assignedEquipment = units.picked;
            try {
                if (units.short.length) throw refusalError(`Not scheduled — no ${units.short.join(' or ')} is free then.`, true);
                // Only what the plan changes from the job it was made on, the status it moves from named (state §0.286, §0.289).
                // The whole crew is persisted, not just the lead (it once sent `coTechIds: []`).
                const sent = await pressJob({ id: pr.job.id, base: pr.job._raw, kept, put: putJob(pr.job.id), still: () => stillOrg(askedOrg),
                    bodyOf: (base) => jobChanges(base, scheduleFields({ leadId: pr.tech.id, coIds: (pr.crew || []).slice(1).map(t => t.id),
                        date: pr.dateStr, start: hhmm(pr.startHr), end: hhmm(pr.startHr + dur), units: pr.assignedEquipment }), pr.job.id, { checkStatus: true }) });
                if (sent.kind === 'left') return;
                if (sent.job) adopted.push(sent); else if (sent.body) asSent.set(pr.job.id, sentOf(sent.body));
                const stands = sent.job ? boardJobOf(sent.job, customers, locations) : { start: pr.startHr, status: 'scheduled', scheduledDate: pr.dateStr, assignedEquipment: pr.assignedEquipment };
                now = now.map(j => (j.id === pr.job.id ? { ...j, ...stands } : j));
                // The job moved since the plan read it: the job as stored, and it leaves the panel — sent again it would only
                // be refused again; a new Mass-schedule plans it afresh.
                if (sent.kind === 'stale') { moved.push(pr); throw refusalError(sent.words, true); }
                applied.push(pr);
                done += 1;
            } catch (e) {
                failed += 1;
                // the job as the panel names it — its title, or its customer's (state §0.201: it read 'A job'); a failure
                // in plain words (failureWords) — never "Failed to fetch"
                // One whose answer proved nothing may have been scheduled (state §0.263): said so; a press again re-sends its PUT.
                if (!firstError) firstError = `${pr.job.title || pr.job.customer || 'A job'}: ${thrownSaid(e, 'It', 'scheduled')}`;
            }
            setMassProg({ done, total: massPlan.proposals.length, failed, error: firstError });
        }
        if (!stillOrg(askedOrg)) return;   // no audit row filed in the new org

        // The jobs as the server answered with them, into both copies (state §0.286); one whose answer could not be read, as sent.
        adopted.forEach(({ job, location }) => adoptJob(job, location));
        asSent.forEach((sent, id) => keepSent(id, sent));
        setJobs(prev => prev.map(j => {
            if (adopted.some(a => a.job.id === j.id)) return j;
            const pr = applied.find(a => a.job.id === j.id);
            // Whole crew, not just the lead — otherwise the board shows a
            // one-tech job until the next reload contradicts it.
            return pr ? { ...j, assignedTechIds: (pr.crew || [pr.tech]).map(t => t.id), start: pr.startHr,
                status: 'scheduled', scheduledDate: pr.dateStr, window: hhmm(pr.startHr),
                assignedEquipment: pr.assignedEquipment || [] } : j;
        }));

        if (addAudit && applied.length) {
            addAudit('dispatch.schedule.bulk', 'dispatch_job', 'bulk',
                `${applied.length} jobs`,
                `Mass-scheduled ${applied.length} job${applied.length === 1 ? '' : 's'} ` +
                `${massPlan.fromStr}–${massPlan.toStr}` +
                (failed ? ` — ${failed} failed` : '') +
                (massPlan.skipped.length ? ` — ${massPlan.skipped.length} unplaceable` : ''));
        }

        setMassSaving(false);
        if (!failed) setMassPlan(null);
        // What landed leaves the panel: a second press sends only the jobs still to schedule (state §0.201) — and a job that
        // moved since the plan was made leaves it too (state §0.286).
        else setMassPlan(p => p && { ...p, proposals: p.proposals.filter(pr => !applied.includes(pr) && !moved.includes(pr)) });
    };

    // Availability writes. Schedule blocks are dated exceptions; the weekly
    // pattern lives on the technician row itself.
    // unassignJobIds: work the technician can no longer do. Saved first so the
    // block is recorded even if a later unassign fails, then each job is returned
    // to the queue and the dispatcher is taken there to re-crew it.
    // A job not returned is said on the banner across the top of Dispatch (state §0.246, Q12), kept until its Close and
    // cleared when the next save with jobs to return begins; the save still answers normally — a throw would keep the
    // dialog open, and a second press re-saves the block and re-sends every unassign. The block's own refusal throws,
    // in the server's words (a 403 the role's sentence, Q13), the ok check before the body.
    const [unassignError, setUnassignError] = useState('');
    // A new block's bodies whose answer proved nothing, by its id (state §0.291): any may be the one stored.
    const unprovenBlocks = useRef({});
    const keptBlock = useRef(null);   // the block whose jobs the banner says were not returned: its next landed save or delete clears it
    // An edit's fields whose answer proved nothing, by the block's id: the next edit sends each again (as a technician's, §0.325).
    const unsureBlocks = useRef({});
    // One save of this page at a time, its last job's return to the queue answered (state §0.445): two time offs at once each
    // returned jobs from a board the other had moved. The ref decides; the state draws it.
    const scheduleOut = useRef(false);
    const [scheduleLocked, setScheduleLocked] = useState(false);
    const oneSchedule = (run) => async (...args) => {
        if (scheduleOut.current) throw Object.assign(saidError(SCHEDULE_OUT), { unknown: false });   // nothing sent
        scheduleOut.current = true; setScheduleLocked(true);
        try { return await run(...args); } finally { scheduleOut.current = false; setScheduleLocked(false); }
    };
    // `here`: whether the page that pressed is still on screen. → how many jobs went back to the queue.
    const saveBlock = async (blk, unassignJobIds = [], here = () => true) => {
        const askedOrg = requestOrg();   // cut by an org switch, it stops (state §0.175)
        const isNew = !!blk._isNew;
        // An all-day block has no hours (the dialog keeps those typed before "All day" was ticked again): sent as it is stored.
        const whole = { ...blk, ...(blk.allDay !== false ? { allDay: true, startTime: null, endTime: null } : {}) }; delete whole._isNew;
        // An edit sends what it changed (state §0.445), its days together and its hours together; a create, all of it.
        const body = isNew ? whole : blockChanges(whole, blocks.find(b => b.id === blk.id), unsureBlocks.current[blk.id]);
        const keepBody = () => {
            if (isNew) (unprovenBlocks.current[blk.id] = unprovenBlocks.current[blk.id] || []).push(body);
            else unsureBlocks.current[blk.id] = Object.keys(body);
        };
        if (unassignJobIds.length) { setUnassignError(''); keptBlock.current = null; }
        let res = null;
        if (body) try {
            res = await dbFetch('/.netlify/functions/dispatch-schedule-blocks'
                + (isNew ? '' : '?id=' + encodeURIComponent(blk.id)), {
                method: isNew ? 'POST' : 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body),
            });
        } catch (e) { keepBody(); throw e; }
        let held = null;
        if (res && !res.ok) {
            const refused = await writeRefusalOf(res, 'Your role cannot change availability.');
            if (!stillOrg(askedOrg)) return;
            held = isNew ? heldCreate(res.status, refused.body, 'block', blk.id) : null;
            if (!held) { if (!refused.heard) keepBody(); throw refusalError(refused.words, refused.heard); }
        }
        const data = held ? { block: held } : res ? await res.json().catch(() => null) : { block: blocks.find(b => b.id === blk.id) };
        if (held) {
            // An earlier press of this create landed (state §0.291): the time off as stored. What this member changed since is an
            // edit to save — the dialog's, no job returned yet; otherwise it stands, and the jobs returned are those inside it.
            const bodies = unprovenBlocks.current[blk.id] || [];
            const shown = overStored(body, held, bodies);
            delete unprovenBlocks.current[blk.id];
            if (shown.mine.length) {
                setBlocks(prev => [...prev.filter(b => b.id !== held.id), held]);
                // Kept above every view: the dialog's words go with it, and these jobs are still the technician's.
                if (unassignJobIds.length) { keptBlock.current = blk.id; setUnassignError(`The time off was already created by an earlier press. ${unassignJobIds.length === 1 ? 'The job during it was' : `The ${unassignJobIds.length} jobs during it were`} not returned to the queue.`); }
                throw Object.assign(saidError(keptSaid('The time off')), { editing: shown.draft });
            }
            if (shown.differs) {
                sayAbove({ text: alreadySaid('The time off', 'created') });
                const inside = new Set(jobsDuringBlock(jobs, held).map(j => j.id));
                unassignJobIds = unassignJobIds.filter(id => inside.has(id));
            }
        }
        const saved = data && data.block;
        if (saved) delete unsureBlocks.current[blk.id];
        if (keptBlock.current === blk.id) { keptBlock.current = null; setUnassignError(''); }
        // Landed (a 2xx) with an answer that cannot be read: with jobs to return they still go back to the queue, the
        // banner saying the time off shows after a refresh (any job left is added after it) — a throw here sent no
        // unassign and named no job (review, 11 Nov); with none to return the dialog says it.
        const unread = "The time off was saved, but its answer couldn't be read. Refresh to see it.";
        if (!saved) keepBody();   // landed: the next press is answered with it
        if (!saved && !unassignJobIds.length) throw saidError(unread);
        if (!saved) { if (stillOrg(askedOrg)) setUnassignError(unread); }
        else setBlocks(prev => {
            const i = prev.findIndex(b => b.id === saved.id);
            if (i === -1) return [...prev, saved];
            const next = [...prev]; next[i] = saved; return next;
        });

        if (!unassignJobIds.length) return 0;

        const freed = [], notFreed = [], maybeFreed = [], noLonger = [];
        const adopted = [];   // the jobs as the server answered with them (state §0.286)
        const asSent = new Map();   // landed, its answer unreadable: kept as sent
        for (const jobId of unassignJobIds) {
            if (!stillOrg(askedOrg)) return;   // the next PUT would carry the new org's token
            // Only what the time off changes from the job as the board holds it, the status it moves from named (state
            // §0.286) — its units released by name. A job already back in the queue with no crew needs no write.
            try {
                const sent = await pressJob({ id: jobId, base: (jobs.find(j => j.id === jobId) || {})._raw, kept, put: putJob(jobId), still: () => stillOrg(askedOrg),
                    bodyOf: (base) => jobChanges(base, unassignFields(), jobId, { checkStatus: true }) });
                if (sent.kind === 'left') return;
                if (sent.job) adopted.push(sent); else if (sent.body) asSent.set(jobId, sentOf(sent.body));
                if (sent.kind !== 'stale') { freed.push(jobId); continue; }
                // The job moved since the board read it: the job as stored, and said by name, never returned unseen. No longer
                // this technician's (another member gave it another crew, or took it off): nothing to return.
                if ([sent.job.assignedTechId, ...listOf(sent.job.coTechIds)].includes(blk.techId)) notFreed.push({ id: jobId, words: sent.words.replace(/ Nothing was saved\.$/, '') });   // the time off was saved
                else noLonger.push(jobId);
            } catch (e) { (unknownOf(e) ? maybeFreed : notFreed).push({ id: jobId, words: failureWords(e) }); }
        }

        if (!stillOrg(askedOrg)) return;   // and no audit row filed in the new org
        adopted.forEach(({ job, location }) => adoptJob(job, location));
        asSent.forEach((sent, id) => keepSent(id, sent));
        setJobs(prev => prev.map(j => freed.includes(j.id) && !adopted.some(a => a.job.id === j.id)
            ? { ...j, assignedTechIds: [], start: null, status: 'unscheduled', window: 'TBD', assignedEquipment: [] }
            : j));

        const techName = (techsRaw.find(t => t.id === blk.techId) || {});
        if (addAudit) {
            addAudit('dispatch.timeoff.unassign', 'dispatch_technician', blk.techId,
                `${techName.firstName || ''} ${techName.lastName || ''}`.trim() || blk.techId,
                `Time off ${(held || blk).startDate}–${(held || blk).endDate} — ${freed.length} job(s) returned to the queue` +
                (noLonger.length ? ` — ${noLonger.length} no longer theirs` : '') +
                (freed.length + noLonger.length !== unassignJobIds.length ? ` — ${unassignJobIds.length - freed.length - noLonger.length} failed` : ''));
        }

        // Each job still on the technician, by name and why — never only the audit row's count (state §0.246, Q12).
        // Added after any words another save said while this one was out (the dialog left and opened again), never over them.
        const techLabel = `${techName.firstName || ''} ${techName.lastName || ''}`.trim();
        const notFreedSaid = notFreed.length ? notFreedWords(notFreed, jobsWithBridge, techLabel, unassignJobIds.length) : '';
        if (notFreed.length) setUnassignError(prev => (prev ? `${prev} ${notFreedSaid}` : notFreedSaid));
        // One whose answer proved nothing may have been returned (state §0.263): said so, never "not returned".
        const maybeFreedSaid = maybeFreed.length ? maybeFreedWords(maybeFreed, jobsWithBridge) : '';
        if (maybeFreed.length) setUnassignError(prev => (prev ? `${prev} ${maybeFreedSaid}` : maybeFreedSaid));

        // Drop the dispatcher into the queue so the freed work is in front of them — only from where they pressed (state §0.445).
        if (freed.length && here()) { setSelectedJobId(freed[0]); setView('queue'); }
        return freed.length;
    };

    const deleteBlock = async (id) => {
        const res = await dbFetch('/.netlify/functions/dispatch-schedule-blocks?id=' + encodeURIComponent(id), { method: 'DELETE' });
        if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
        setBlocks(prev => prev.filter(b => b.id !== id));
        if (keptBlock.current === id) { keptBlock.current = null; setUnassignError(''); }
    };

    // A technician as the server answered a save of them (state §0.446) — the form's, or the shift pattern's — into both copies.
    // One that says which vehicle they have, by the save or by a row that names another than it did here (moved elsewhere): their
    // row alone says it from then on, and no loaded vehicle names them. A save that did not touch it, and a row that reads as it
    // did, moved none: one the vehicle's side alone names stands. Answers the vehicle they have, for the form.
    const adoptTech = (saved, sentVehicle) => {
        const was = techsRaw.find(t => t.id === saved.id);
        const moved = sentVehicle || (was?.assignedVehicleId || null) !== (saved.assignedVehicleId || null);
        const left = (list) => (!moved ? list : settledPairs(list, techsRaw).map(v => (v.assignedTechId === saved.id ? { ...v, assignedTechId: null } : v)));
        setVehicles(left);
        setTechsRaw(prev => {
            const i = prev.findIndex(t => t.id === saved.id);
            if (i === -1) return [...prev, saved];
            const next = [...prev]; next[i] = saved; return next;
        });
        setTechs(prev => {
            const norm = normaliseTech(saved);
            const i = prev.findIndex(t => t.id === saved.id);
            if (i === -1) return [...prev, norm];
            const next = [...prev]; next[i] = { ...prev[i], ...norm }; return next;
        });
        return vehicleIdOf(saved, left(vehicles), techsRaw);
    };

    const saveWorkingHours = async (techId, workingHours) => {
        const res = await dbFetch('/.netlify/functions/dispatch-technicians?id=' + encodeURIComponent(techId), {
            method: 'PUT', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: techId, workingHours }),
        });
        // The ok check first, the house words (state §0.248, Part 11) — the shift pattern says them under its Save.
        if (!res.ok) { const r = await writeRefusalOf(res); throw refusalError(r.words, r.heard); }
        const data = await res.json().catch(() => null);
        if (!data?.technician) throw saidError('The hours were saved, but the answer couldn’t be read. Refresh to see them.');
        adoptTech(data.technician, false);   // the board's copy too (state §0.444)
    };

    // Field update. The server enforces the whitelist; this only sends fields it
    // accepts, so a rejection here means a genuine mismatch worth surfacing.
    const updateMyJob = async (jobId, patch) => {
        presses.current += 1;
        setTechBusyIds(prev => [...prev, jobId]);
        try {
            const res = await dbFetch('/.netlify/functions/dispatch-jobs?id=' + encodeURIComponent(jobId), {
                method: 'PUT', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ id: jobId, ...patch }),
            });
            // The ok check first, the house words (state §0.248, Part 11) — the job card says them. A press beaten by one in
            // flight that made the same change (state §0.278, code 'already'): done, the job as stored, nothing said.
            if (!res.ok) {
                const r = await writeRefusalOf(res);
                if (landedBefore(res.status, r.body)) { if (r.body.job) setJobsRaw(prev => prev.map(j => j.id === jobId ? r.body.job : j)); return; }
                // The job moved since the card read it (state §0.281, code 'stale'): the job as stored takes the card's place —
                // its buttons what the job now offers — and the words are said.
                if (res.status === 409 && r.body?.code === 'stale' && r.body.job?.id === jobId) setJobsRaw(prev => prev.map(j => j.id === jobId ? r.body.job : j));
                throw Object.assign(refusalError(r.words, r.heard), { job: r.body?.code === 'stale' && r.body.job?.id === jobId ? r.body.job : null });   // the card's notes read it
            }
            const data = await res.json().catch(() => ({}));   // landed: an answer that cannot be read keeps the job as sent
            const { fromTechNotes: _notes, fromCompletionNotes: _completion, ...sent } = patch;
            setJobsRaw(prev => prev.map(j => j.id === jobId ? data.job || { ...j, ...sent } : j));
        } finally {
            setTechBusyIds(prev => prev.filter(id => id !== jobId));
        }
    };

    // A job still to schedule opens the crew builder; a scheduled one opens its
    // record in Jobs (Jeff, 11 Sep: "when a person clicks on a scheduled job in
    // the job board it either opens a rail with the job for editing or it opens
    // in the job tab under dispatch") — it never joins the queue's list.
    const handleJobClick = (job) => {
        if (!isUnscheduled(job)) { openJobRecord(job.id); return; }
        leaveView(() => { setSelectedJobId(job.id); setView('queue'); });
    };

    // ── Drag-to-reschedule on the week board (state §0.134) ──────────────────
    // A drop is a write path: planWeekDrop runs the crew builder's gates
    // (rostered, not out, inside the shift, no clash) over the board's own
    // reads, the equipment gate (§0.116) runs here for a new day, and a
    // technician the builder would only assign with an override is confirmed
    // the same way. The PUT is partial — only what changed, never status — and
    // the row on screen adopts the server's answer; the refusal or the result
    // shows in the strip above the grid.
    const [weekMove, setWeekMove] = useState({ busy: false, error: '', notice: '' });
    const weekMoveTimer = useRef(null);
    useEffect(() => () => clearTimeout(weekMoveTimer.current), []);
    const handleWeekMove = async ({ job, fromTechId, toTechId, toDate, keepCrew }) => {
        if (weekMove.busy) return;
        const blockTypes = settings?.dispatchBlockTypes || [];
        const lookup = (techId) => {
            const tech = techs.find(t => t.id === techId);
            if (!tech) return null;
            return {
                tech,
                shift:     shiftForDate(tech, toDate),
                dayBlocks: blocksOnDate(blocks, techId, toDate),
                rivals:    jobs.filter(j => j.id !== job.id && (j.assignedTechIds || []).includes(techId) && j.scheduledDate === toDate && j.start != null),
            };
        };
        const plan = planWeekDrop({ job, fromTechId, toTechId, toDate, keepCrew, lookup, blockTypes });
        if (!plan.ok) { if (!plan.noop) setWeekMove({ busy: false, error: plan.reason, notice: '' }); return; }

        // A new day competes for equipment with that day's jobs. The gate the
        // builder runs at scheduling, then the reserved units re-picked for the
        // new day so a unit is never held by two jobs at once. A job giving up its crew gives up its units with it (state §0.444).
        let payload = plan.payload;
        let reserved = null;
        if (!plan.unassign && plan.dateChanged && (job.equipCategories || []).length) {
            const probe = { start: job.start, durationHrs: job.durationHrs };
            const conf = equipmentConflicts(job, jobs, equipment, toDate, probe);
            if (conf.length) {
                setWeekMove({ busy: false, error: `Equipment unavailable on ${toDate} — ${conf.map(describeConflict).join('; ')}.`, notice: '' });
                return;
            }
            if ((job.assignedEquipment || []).length) {
                reserved = pickEquipmentFor(job.equipCategories, equipment, overlappingRivals(job, jobs, toDate, probe)).picked;
                payload = { ...payload, assignedEquipmentIds: reserved };
            }
        }
        // Where the board saw the job (state §0.289): the day, time and crew the plan was checked against, and its status —
        // a job moved since is refused, never moved from a board behind it. A row with no copy of the job names nothing.
        // A status the app does not know (stored before §0.286) is not named: the drag never moves it.
        const at = job._raw?.status || 'unscheduled';
        if (seenOf(job._raw).fromCrew) payload = { ...payload, ...(KNOWN_STATUSES.includes(at) ? { fromStatus: at } : {}), ...seenOf(job._raw) };

        if (plan.unassign) {
            // On "Needs a crew" (state §0.444): the crew comes off as a Release takes it, on the day it was dropped on.
            payload = jobChanges(job._raw, { ...heldCrewFields([]), ...(plan.dateChanged ? { scheduledDate: toDate } : {}) }, job.id, { checkStatus: true });
            if (!payload) { adoptJob(job._raw); return; }   // off already, as this screen holds it
        }

        const toTech   = plan.crewChanged ? techs.find(t => t.id === toTechId) : null;
        const fromTech = techs.find(t => t.id === fromTechId) || null;
        const name     = job.title || job.customer;
        const where    = `${toDate}${toTech ? ` · ${toTech.name}` : ''}`;
        const offCrew  = plan.unassign ? job.assignedTechIds.map(id => techs.find(t => t.id === id)?.name || 'A technician not in your list').join(', ') : '';
        // The blockers the crew builder shows an Override for. The hard gates
        // above already covered rostering, time off and the clash.
        const soft = toTech
            ? scoreTech(toTech, job, jobs, skills, { blocks, blockTypes, licenses: licLevels, vehicles, dateStr: toDate }).blockers
                .filter(b => !/^(Not rostered|Off ·|Double-booked)/.test(b))
            : [];

        // The row moved as sent, or as the server stored it (`saved`): by a landed move, and by one whose answer proves
        // nothing (state §0.263, the unknown-save rule — Jeff's Q2: the change kept as sent, said as maybe).
        // A move that landed with an answer that cannot be read, or whose answer proves nothing, moves the row as sent
        // (state §0.263); one the server answered is adopted whole (adoptJob, state §0.286).
        const moveRow = () => setJobs(prev => prev.map(j => j.id === job.id
            ? { ...j, scheduledDate: toDate, assignedTechIds: plan.crew, assignedEquipment: reserved ?? j.assignedEquipment,
                ...(plan.unassign ? { start: null, status: 'unscheduled', window: 'TBD', assignedEquipment: [] } : {}) }
            : j));
        const commit = async (overridden) => {
            setWeekMove({ busy: true, error: '', notice: '' });
            const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
            try {
                const res = await dbFetch('/.netlify/functions/dispatch-jobs?id=' + encodeURIComponent(job.id), {
                    method: 'PUT', headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload),
                });
                // The ok check first, the house words; a 403 the role's sentence (state §0.248, Q13) — it said "HTTP N".
                let data = {}, already = false;
                if (!res.ok) {
                    const r = await writeRefusalOf(res, 'Your role cannot reschedule jobs.');
                    if (!stillOrg(askedOrg)) return;
                    const answer = jobAnswerOf(res.status, r.body, job.id);
                    if (answer === 'already') { data = r.body; already = true; }   // there as dropped, an earlier drop's or another member's: no audit row of this one
                    else {
                        if (answer === 'stale') adoptJob(r.body.job, r.body.location);   // the job as stored, the words said
                        throw refusalError(answer === 'stale' ? `${name}: ${r.words}` : r.words, r.heard);
                    }
                } else {
                    data = await res.json().catch(() => ({}));   // landed: an answer that cannot be read moves the row as sent
                }
                if (!stillOrg(askedOrg)) return;
                const saved = data.job || null;
                // The job as the server answered with it, into both copies (state §0.286: its `_raw` too, which the next
                // sender diffs against); one whose answer could not be read, moved as sent.
                if (saved) adoptJob(saved, data.location); else { moveRow(); keepSent(job.id, sentOf(payload)); }
                if (addAudit && !already && plan.unassign) {
                    addAudit('dispatch.crew.release', 'dispatch_job', job.id, name,
                        `Crew taken off on the week board: ${offCrew}${plan.dateChanged ? ` — moved from ${job.scheduledDate} to ${toDate}` : ''}`);
                } else if (addAudit && !already) {
                    addAudit(overridden.length ? 'dispatch.reschedule.override' : 'dispatch.reschedule', 'dispatch_job', job.id, name,
                        `Moved from ${job.scheduledDate}${fromTech ? ` · ${fromTech.name}` : ''} to ${where}`
                        + (reserved ? ` — reserved: ${reserved.map(id => unitLabel(id, equipment)).join(', ') || 'none'}` : '')
                        + (overridden.length ? ` — OVERRIDE: ${overridden.join(' | ')}` : ''));
                }
                setWeekMove({ busy: false, error: '', notice: (plan.unassign ? `${name} needs a crew — ${offCrew} taken off${plan.dateChanged ? `, moved to ${toDate}` : ''}.` : `Moved ${name} to ${where}.`)
                    + (reserved ? ` Reserved: ${reserved.map(id => unitLabel(id, equipment)).join(', ') || 'none'}.` : '') });
                clearTimeout(weekMoveTimer.current);
                weekMoveTimer.current = setTimeout(() => setWeekMove(st => ({ ...st, notice: '' })), 8000);
            } catch (e) {
                if (!stillOrg(askedOrg)) return;   // a failure after an org switch says nothing (state §0.175)
                if (unknownOf(e)) { moveRow(); keepSent(job.id, { ...sentOf(payload), _maybe: true }); setWeekMove({ busy: false, error: maybeSaid(name, 'moved', failureWords(e)), notice: '' }); return; }
                setWeekMove({ busy: false, error: failureWords(e), notice: '' });   // plain words (state §0.248)
            }
        };

        if (plan.unassign) {
            const when = job.start != null && job.status !== 'unscheduled' ? ` It is no longer booked for ${fromYmd(job.scheduledDate).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })} at ${to12h(job._raw?.scheduledStart) || fmt12(job.start)}; that start stays as its preferred time.` : '';
            showConfirm(`Take the crew off ${name}? ${offCrew} will no longer be on it, and it goes back to the queue${plan.dateChanged ? `, dated ${toDate}` : ''}.${when}`, () => commit([]), true, { confirm: 'Take the crew off' });
            return;
        }
        if (soft.length && showConfirm) {
            showConfirm(`${toTech.name} does not meet this job's requirements: ${soft.join('; ')}. Move it anyway?`, () => commit(soft), false);
            return;
        }
        await commit([]);
    };

    if (loading) {
        return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: T.inkMuted, fontFamily: T.sans }}>Loading dispatch…</div>;
    }

    if (loadError) {
        return <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%', color: T.danger, fontFamily: T.sans, fontSize: 13 }}>{loadError}</div>;
    }

    // Technicians bypass the dispatcher chrome entirely. The server already
    // scopes /dispatch-jobs to their own assignments and /dispatch-technicians to
    // their own record, so jobsRaw and techsRaw here are already just theirs.
    if (isTech) {
        return (
            <div className="tab-page" style={{ background: T.bg, minHeight: '100%' }}>
                <div style={{ padding: '0 0 14px' }}>
                    <div style={{ fontSize: 28, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 5 }}>
                        Dispatch
                    </div>
                    <div style={{ fontSize: 12, color: T.inkMuted, fontFamily: T.sans }}>
                        <span style={{ fontWeight: 600, color: T.ink }}>My jobs</span>
                    </div>
                </div>
                <TechnicianView
                    jobs={jobsRaw}
                    customers={customers}
                    blocks={blocks}
                    blockTypes={settings?.dispatchBlockTypes || []}
                    myTech={techsRaw[0] || null}
                    onUpdate={updateMyJob}
                    busyIds={techBusyIds}
                    read={mine} onRefresh={refreshMine}/>
            </div>
        );
    }

    return (
        <div ref={pageRef} className="tab-page" style={{ fontFamily: T.sans, display: 'flex', flexDirection: 'column',
            height: pageTop != null ? `calc(100vh - ${pageTop}px)` : '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
            {/* Page header */}
            {/* The same title block every tab uses (Jeff, 14 Sep): the tab's name in the
                serif, the view's own label folded into the caption line below it. */}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between',
                padding: '0 0 14px', flexShrink: 0 }}>
                <div>
                    <div style={{ fontSize: 28, fontFamily: T.serif, fontStyle: 'italic', fontWeight: 300, letterSpacing: -0.8, color: T.ink, lineHeight: 1, marginBottom: 5 }}>
                        Dispatch
                    </div>
                    <div style={{ fontSize: 12, color: T.inkMuted, display: 'flex', gap: 10, alignItems: 'center' }}>
                        <span>
                            <span style={{ fontWeight: 600, color: T.ink }}>
                                {view === 'board' ? boardRangeLabel : view === 'queue' ? 'Jobs to schedule' : view === 'invoices' ? 'Invoices' : view === 'techs' ? `${techsRaw.length} technician${techsRaw.length === 1 ? '' : 's'}` : `${customers.length} dispatch customer${customers.length === 1 ? '' : 's'}`}
                            </span>
                            <span style={{ margin: '0 7px', color: T.border }}>·</span>
                            {techsAvailable} tech{techsAvailable === 1 ? '' : 's'} available · {jobs.length} jobs
                        </span>
                        {urgentUnassigned > 0 && <>
                            <span style={{ color: T.inkMuted }}>•</span>
                            <span style={{ color: T.warn, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 4 }}>
                                <span style={{ width: 7, height: 7, borderRadius: '50%', background: T.warn, display: 'inline-block' }}/>
                                {urgentUnassigned} urgent unassigned
                            </span>
                        </>}
                    </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <button onClick={openMassSchedule}
                        style={{ padding: '6px 14px', background: T.surface, border: `1px solid ${T.borderStrong}`,
                            borderRadius: T.r, fontSize: 12.5, fontWeight: 500, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                        Mass-schedule next week
                    </button>
                    <button onClick={() => { setNewJobForm(EMPTY_JOB); setAppliedTemplate(null); setNewJobError(''); setShowNewJobForm(true); }} style={{ padding: '6px 14px', background: T.ink, color: '#fbf8f3', border: 'none',
                        borderRadius: T.r, fontSize: 12.5, fontWeight: 600, cursor: 'pointer', fontFamily: T.sans }}>
                        + New job
                    </button>
                </div>
            </div>

            {massPlan && (
                <MassSchedulePanel plan={massPlan} fromStr={massPlan.fromStr} toStr={massPlan.toStr}
                    saving={massSaving} progress={massProg}
                    onCancel={() => { if (!massSaving) setMassPlan(null); }}
                    onConfirm={confirmMassSchedule}/>
            )}

            {/* Sub-tabs — same underline treatment as Quotes, Reports and Sales Manager */}
            <div style={{ display: 'flex', alignItems: 'center', borderBottom: `1px solid ${T.border}`, marginBottom: 12, flexShrink: 0 }}>
                {[
                    { id: 'board',     label: 'Job Board' },
                    { id: 'queue',     label: 'Queue' },
                    { id: 'jobs',      label: 'Jobs' },
                    { id: 'invoices',  label: 'Invoices' },
                    { id: 'due',       label: 'Service Due', count: visitsActionable },
                    { id: 'customers', label: 'Customers' },
                    { id: 'techs',     label: 'Technicians' },
                    { id: 'schedule',  label: 'Work Schedules' },
                ].map(v => {
                    const active = view === v.id;
                    return (
                        <button key={v.id} onClick={() => { if (!active) leaveView(() => setView(v.id)); }}
                            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '8px 16px',
                                border: 'none', borderBottom: active ? `2px solid ${T.ink}` : '2px solid transparent',
                                background: 'transparent', color: active ? T.ink : T.inkMuted,
                                fontSize: 12, fontWeight: active ? 600 : 400, cursor: 'pointer', fontFamily: T.sans,
                                transition: 'color 120ms, border-color 120ms', whiteSpace: 'nowrap', marginBottom: -1 }}
                            onMouseEnter={e => { if (!active) e.currentTarget.style.color = T.inkMid; }}
                            onMouseLeave={e => { if (!active) e.currentTarget.style.color = T.inkMuted; }}>
                            {v.label}
                            {v.count > 0 && (
                                <span style={{ fontSize: 10, fontWeight: 700, padding: '1px 6px', borderRadius: 999,
                                    background: T.danger, color: T.surface, fontFamily: T.mono }}>{v.count}</span>
                            )}
                        </button>
                    );
                })}
            </div>

            {/* Filter bar (board only) */}
            {view === 'board' && (() => {
                const filterPillStyle = (active) => ({
                    padding: '4px 10px', background: active ? T.ink : T.surface,
                    border: `1px solid ${active ? T.ink : T.borderStrong}`, borderRadius: 12,
                    display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer',
                    fontSize: 12, color: active ? '#fbf8f3' : T.inkMid, fontFamily: T.sans,
                    transition: 'all 100ms',
                });

                const filters = [
                    {
                        key: 'skills', active: filterSkill,
                        label: filterSkill ? (skills.find(s => s.id === filterSkill)?.name || 'Skill') : 'All skills',
                        items: [{ id: null, name: 'All skills' }, ...skills],
                        onSelect: (id) => { setFilterSkill(id); closeFilter(); },
                    },
                    {
                        key: 'vehicles', active: filterVehicle,
                        label: filterVehicle ? (vehicles.find(v => v.id === filterVehicle)?.name || 'Vehicle') : 'All vehicles',
                        items: [{ id: null, name: 'All vehicles' }, ...vehicles.map(v => ({ id: v.id, name: v.name }))],
                        onSelect: (id) => { setFilterVehicle(id); closeFilter(); },
                    },
                    {
                        key: 'licenses', active: filterLicense,
                        label: filterLicense || 'All licenses',
                        items: [{ id: null, name: 'All licenses' }, ...licLevels.map(l => ({ id: l, name: l }))],
                        onSelect: (id) => { setFilterLicense(id); closeFilter(); },
                    },
                    {
                        key: 'teams', active: filterTeam,
                        label: filterTeam ? (crews.find(c => c.id === filterTeam)?.name || 'Team') : 'All teams',
                        items: [{ id: null, name: 'All teams' }, ...crews],
                        onSelect: (id) => { setFilterTeam(id); closeFilter(); },
                    },
                ];


                return (
                    <div style={{ padding: '8px 20px', background: T.surface, borderBottom: `1px solid ${T.border}`,
                        display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        {filters.map(f => (
                            <span key={f.key} onClick={e => openFilterMenu(e, f.key)}
                                style={filterPillStyle(!!f.active)}>
                                {f.label}
                                <span style={{ fontSize: 9 }}>▾</span>
                            </span>
                        ))}
                        {filterWords && (
                            <button onClick={clearFilters}
                                style={{ padding: '3px 9px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: 12, fontSize: 11.5, color: T.inkMuted, cursor: 'pointer', fontFamily: T.sans }}>
                                Clear
                            </button>
                        )}
                        <span style={{ flex: 1 }}/>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11.5, color: T.inkMid }}>
                            {[['Emergency', T.danger], ['High', T.warn], ['Normal', T.inkMid], ['Low', T.inkMuted]].map(([l, c]) => (
                                <span key={l} style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                                    <span style={{ width: 10, height: 10, background: c, borderRadius: 2 }}/>
                                    {l}
                                </span>
                            ))}
                        </div>

                        {openFilter && (() => {
                            const f = filters.find(fi => fi.key === openFilter);
                            if (!f) return null;
                            return (
                                <AnchoredMenu anchor={filterAt} onClose={closeFilter} maxHeight={240} style={{ minWidth:160 }}>
                                        {f.items.map((item, i) => {
                                            const isActive = f.active === item.id;
                                            return (
                                                <button key={item.id ?? 'all'} onClick={() => f.onSelect(item.id)}
                                                    style={{ display:'flex', alignItems:'center', gap:8, width:'100%', padding:'9px 14px',
                                                        background: isActive ? `${T.goldInk}12` : 'none', border:'none',
                                                        borderTop: i>0 ? `1px solid ${T.border}` : 'none',
                                                        textAlign:'left', fontSize:13, cursor:'pointer', fontFamily:T.sans,
                                                        color: item.id === null ? T.inkMuted : T.ink, fontStyle: item.id === null ? 'italic' : 'normal' }}
                                                    onMouseEnter={e=>e.currentTarget.style.background=T.surface2}
                                                    onMouseLeave={e=>e.currentTarget.style.background=isActive?`${T.goldInk}12`:'none'}>
                                                    {item.color && <span style={{ width:10, height:10, borderRadius:2, background:item.color, flexShrink:0 }}/>}
                                                    {item.name}
                                                    {isActive && <span style={{ marginLeft:'auto', color:T.goldInk, fontSize:14 }}>✓</span>}
                                                </button>
                                            );
                                        })}
                                </AnchoredMenu>
                            );
                        })()}
                    </div>
                );
            })()}

            {/* Time off saved with jobs still on the technician (state §0.246, Q12): above every view, each job by name and
                why, kept until its Close — never on a timer; the next save with jobs to return clears it. */}
            {unassignError && (
                <div role="alert" style={{ flexShrink: 0, display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 14px',
                    marginBottom: 12, background: 'rgba(156,58,46,0.08)', borderLeft: `3px solid ${T.danger}`, borderRadius: T.r,
                    fontSize: 12.5, color: T.danger, fontWeight: 600, fontFamily: T.sans }}>
                    <span style={{ flex: 1, minWidth: 0 }}>✕ {unassignError}</span>
                    <button onClick={() => setUnassignError('')}
                        style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer',
                            fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                        Close
                    </button>
                </div>
            )}

            {/* What an earlier press made (state §0.290), and what a save came to after its view was left (§0.445): each until its Close. */}
            {saidAbove.map((said, i) => (
                <div key={i} role="status" style={{ flexShrink: 0, display: 'flex', alignItems: 'flex-start', gap: 12, padding: '10px 14px',
                    marginBottom: 12, background: T.surface2, borderLeft: `3px solid ${T.goldInk}`, borderRadius: T.r,
                    fontSize: 12.5, color: T.ink, fontWeight: 600, fontFamily: T.sans }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{said.text}</span>
                    {said.jobId && (
                        <button onClick={() => openJobRecord(said.jobId, () => closeSaid(said))}
                            style={{ fontSize: 11, color: T.info, background: 'none', border: 'none', cursor: 'pointer',
                                fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                            Open job
                        </button>
                    )}
                    <button onClick={() => closeSaid(said)}
                        style={{ fontSize: 11, color: T.inkMid, background: 'none', border: 'none', cursor: 'pointer',
                            fontWeight: 600, fontFamily: T.sans, padding: 0 }}>
                        Close
                    </button>
                </div>
            ))}

            {/* Main content */}
            <div style={{ flex: 1, overflow: 'hidden' }}>
                {view === 'board' ? (
                    <div style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '8px 12px',
                            borderBottom: `1px solid ${T.border}`, flexShrink: 0 }}>
                            <div style={{ display: 'flex', border: `1px solid ${T.border}`, borderRadius: T.r, overflow: 'hidden' }}>
                                {[['today', 'Today'], ['week', 'This week'], ['month', 'This month']].map(([r, label], i) => (
                                    <button key={r} onClick={() => { setBoardRange(r); setBoardAnchor(new Date()); }}
                                        style={{ padding: '5px 12px', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                                            fontFamily: T.sans, border: 'none',
                                            borderLeft: i ? `1px solid ${T.border}` : 'none',
                                            background: boardRange === r ? T.ink : 'transparent',
                                            color: boardRange === r ? T.surface : T.inkMid }}>
                                        {label}
                                    </button>
                                ))}
                            </div>
                            <button onClick={() => setBoardAnchor(a => addDays(a, boardRange === 'today' ? -1 : boardRange === 'week' ? -7 : -30))}
                                style={navBtn}>‹</button>
                            <span style={{ fontSize: 12.5, fontWeight: 600, color: T.ink, fontFamily: T.sans, minWidth: 170 }}>
                                {boardRangeLabel}
                            </span>
                            <button onClick={() => setBoardAnchor(a => addDays(a, boardRange === 'today' ? 1 : boardRange === 'week' ? 7 : 30))}
                                style={navBtn}>›</button>
                            {ymd(boardAnchor) !== ymd(new Date()) && (
                                <button onClick={() => setBoardAnchor(new Date())} style={{ ...navBtn, width: 'auto', padding: '4px 10px' }}>
                                    Today
                                </button>
                            )}
                            <span style={{ marginLeft: 'auto', fontSize: 11.5, color: T.inkMuted, fontFamily: T.sans }}>
                                {rangeJobs.length} scheduled in view
                            </span>
                        </div>
                        {boardRange === 'today' ? (
                            <BoardView jobs={boardJobs} allJobs={jobs} techs={filteredTechs} noRows={noRows} skills={skills}
                                blocks={blocks} blockTypes={settings?.dispatchBlockTypes || []}
                                dateStr={ymd(boardAnchor)} onJobClick={handleJobClick}/>
                        ) : boardRange === 'week' ? (
                            <WeekBoardView jobs={rangeJobs} allJobs={jobs} techs={filteredTechs} noRows={noRows} skills={skills}
                                blocks={blocks} blockTypes={settings?.dispatchBlockTypes || []}
                                anchor={boardAnchor} onJobClick={handleJobClick}
                                onMove={handleWeekMove} moveState={weekMove}
                                onDismiss={() => setWeekMove({ busy: false, error: '', notice: '' })}/>
                        ) : (
                            <MonthBoardView jobs={rangeJobs} techs={filteredTechs}
                                anchor={boardAnchor} onJobClick={handleJobClick}
                                onPickDay={ds => { setBoardAnchor(fromYmd(ds)); setBoardRange('today'); }}/>
                        )}
                    </div>
                ) : view === 'jobs' ? (
                    <JobsView jobsRaw={jobsRaw} customers={customers} locations={locations} techs={techs} skills={skills} equipment={equipment}
                        openJobRequest={openJobRequest} showConfirm={showConfirm}
                        onOpened={() => setOpenJobRequest(null)} leave={leaveView} kept={kept} onSaid={sayAbove}
                        licenseLevels={licLevels}
                        categories={settings?.dispatchTrades || []}
                        jobTypes={settings?.dispatchJobTypes || []}
                        // Both copies from the job as saved (state §0.286), its title with it; the invoice mirror
                        // (§0.149) rides the same answer.
                        onSaved={adoptJob}/>
                ) : view === 'invoices' ? (
                    <InvoicesView customers={customers} jobsRaw={jobsRaw} onOpenJob={openJobRecord}/>
                ) : view === 'schedule' ? (
                    <ScheduleView techsRaw={techsRaw} jobs={jobsWithBridge} blocks={blocks}
                        blockTypes={settings?.dispatchBlockTypes || []}
                        anchor={schedAnchor}
                        onPrev={() => setSchedAnchor(a => addDays(a, -7))}
                        onNext={() => setSchedAnchor(a => addDays(a, 7))}
                        onToday={() => setSchedAnchor(new Date())}
                        onSaveBlock={oneSchedule(saveBlock)} onDeleteBlock={oneSchedule(deleteBlock)}
                        onSaveHours={oneSchedule(saveWorkingHours)} locked={scheduleLocked}
                        onSaid={sayAbove} showConfirm={showConfirm}/>
                ) : view === 'techs' ? (
                    <TechniciansView techsRaw={techsPaired} users={settings?.users || []}
                        vehicles={vehicles} skills={skills} certs={settings?.dispatchCerts || []} licenseLevels={licLevels}
                        confirmDiscard={confirmDiscard}
                        onSaid={text => sayAbove({ text })}
                        onSaved={adoptTech}/>
                ) : view === 'due' ? (
                    <ServiceDueView rows={visitQueue} renewals={renewalQueue} exceptions={exceptionVisits} today={todayYmd}
                        onStart={startPlanVisit}
                        onSkip={dueOnce(skipVisit)} onDefer={dueOnce(deferVisit)} onUndo={dueOnce(undoVisit)} onRenew={renewAgreement} busy={dueBusy}
                        actionError={visitActionError} onCloseActionError={() => setVisitActionError('')}
                        onOpenJob={openJobRecord}
                        onOpenCustomer={() => leaveView(() => setView('customers'))}/>
                ) : view === 'customers' ? (
                    <CustomersView customers={customers} accounts={accounts} techs={techs} jobs={jobs} plans={servicePlans} planVisits={planVisits} propertyTypes={propertyTypes} confirmDiscard={confirmDiscard}
                        onSaid={text => sayAbove({ text })}
                        onSaved={saved => {
                            setCustomers(prev => {
                                const i = prev.findIndex(c => c.id === saved.id);
                                if (i === -1) return [...prev, saved];
                                const next = [...prev]; next[i] = saved; return next;
                            });
                            // The jobs drawn from that customer: their name, address and preferred technician (state §0.444).
                            setJobs(prev => prev.map(j => (j._raw && j.customerId === saved.id ? { ...j, ...boardJobOf(j._raw, [saved], locations) } : j)));
                        }}
                        onGoToDue={() => leaveView(() => setView('due'))}
                        onScheduleJob={cust => {
                            // Same prefill path as a plan visit, minus the plan link:
                            // the customer is fixed, everything else is the dispatcher's.
                            setNewJobForm(withAddress({ ...EMPTY_JOB,
                                customer:   cust.name || '',
                                customerId: cust.id,
                                accountId:  cust.accountId || '' }, serviceOf(cust)));
                            setAppliedTemplate(null);
                            setNewJobError('');
                            setShowNewJobForm(true);
                        }}/>
                ) : (
                    <CrewBuilderView jobs={filteredJobs} allJobs={jobs} techs={filteredTechs} allTechs={techs} filterWords={filterWords} onClearFilters={clearFilters} skills={skills} equipUnits={equipment} vehicles={vehicles}
                        blocks={blocks} blockTypes={settings?.dispatchBlockTypes || []} licenses={licLevels}
                        onCreateBridgeJob={startBridgeJob}
                        selectedJobId={selectedJobId}
                        onSelectJob={setSelectedJobId}
                        onOpenJob={openJobRecord}
                        onBack={() => leaveView(() => setView('board'))}
                        onAdopt={adoptJob} kept={kept}
                        onHeld={({ jobId, jobName, techIds, crewNames, serverJob, location, sent }) => {
                            // Crew on the job, no time: the week board shows it on their row as
                            // TBD; the queue and the day board's rail still list it (§0.115). The job as the server
                            // answered with it, into both copies (state §0.286); one whose answer could not be read, as sent.
                            if (serverJob) adoptJob(serverJob, location);
                            else keepSent(jobId, sent);
                            if (!serverJob) setJobs(prev => prev.map(j => j.id === jobId ? { ...j, assignedTechIds: techIds, start: null, status: 'unscheduled', window: 'TBD', assignedEquipment: [] } : j));
                            if (addAudit) {
                                addAudit(techIds.length ? 'dispatch.crew.hold' : 'dispatch.crew.release', 'dispatch_job', jobId, jobName,
                                    techIds.length ? `Crew held for group schedule: ${crewNames.join(', ')}` : 'Held crew released');
                            }
                        }}
                        onScheduled={({ jobId, jobName, techIds, crewNames, startHr, startTime, startDate, overridden, serverJob, location, sent, assignedEquipment = [] }) => {
                            // The job as the server answered with it, into both copies (state §0.286); one whose answer
                            // could not be read, as sent.
                            if (serverJob) adoptJob(serverJob, location);
                            else keepSent(jobId, sent);
                            if (!serverJob) setJobs(prev => prev.map(j => j.id === jobId
                                ? { ...j, assignedTechIds: techIds, start: startHr, status: 'scheduled',
                                    window: startTime, scheduledDate: startDate,
                                    assignedEquipment }
                                : j));
                            // The customer notification the server decided and recorded (§0.111) arrives with its job, adopted above.
                            if (addAudit) {
                                addAudit(
                                    overridden.length ? 'dispatch.schedule.override' : 'dispatch.schedule',
                                    'dispatch_job',
                                    jobId,
                                    jobName,
                                    `Crew: ${crewNames.join(', ')} on ${startDate} at ${startTime}` +
                                    (overridden.length ? ` — OVERRIDE: ${overridden.join(' | ')}` : '')
                                );
                            }
                            setSelectedJobId(null);
                        }}/>
                )}
            </div>

            {/* Empty state */}
            {techs.length === 0 && (
                <div style={{ position: 'absolute', bottom: 20, left: '50%', transform: 'translateX(-50%)',
                    background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r+2,
                    padding: '12px 20px', fontSize: 13, color: T.inkMid, fontFamily: T.sans,
                    boxShadow: '0 4px 16px rgba(42,38,34,0.1)', textAlign: 'center', zIndex: 10 }}>
                    No techs configured. Go to <strong>Settings → People & Teams → Crew</strong> to assign dispatch profiles.
                </div>
            )}

            {/* ── New Job modal ──────────────────────────────────────────────── */}
            {showNewJobForm && (
                <>
                    <div onClick={requestCloseNewJob}
                        style={{ position: 'fixed', inset: 0, background: 'rgba(42,38,34,0.45)', zIndex: 1000 }} />
                    <div style={{ position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
                        zIndex: 1001, background: T.surface, border: `1px solid ${T.border}`, borderRadius: T.r + 2,
                        boxShadow: '0 8px 40px rgba(42,38,34,0.22)', width: 480, maxWidth: '92vw', fontFamily: T.sans }}>
                        {/* Header */}
                        <div style={{ padding: '16px 20px', borderBottom: `1px solid ${T.border}`, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <div style={{ fontSize: 15, fontWeight: 700, color: T.ink }}>New Job</div>
                            <button onClick={requestCloseNewJob}
                                style={{ background: 'none', border: 'none', fontSize: 18, color: T.inkMuted, cursor: 'pointer', lineHeight: 1, padding: 0 }}>×</button>
                        </div>
                        {/* Body */}
                        <div style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
                            {/* Start from template */}
                            {(settings?.dispatchJobTemplates || []).length > 0 && (
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Start from template</label>
                                    <select value={appliedTemplate ? appliedTemplate.id : ''}
                                        onChange={e => {
                                            const list = settings?.dispatchJobTemplates || [];
                                            // Switching templates re-applies from the pre-template
                                            // form, never from the already-templated one.
                                            const base = appliedTemplate ? withoutTemplate(appliedTemplate.prevForm, newJobForm) : newJobForm;
                                            const t = list.find(x => x.id === e.target.value);
                                            if (!t) { setNewJobForm(base); setAppliedTemplate(null); return; }
                                            const { next, applied, skipped } = applyJobTemplate(base, t, { skills, licLevels, equipCategories, vehicleTypes });
                                            setNewJobForm(next);
                                            setAppliedTemplate({ id: t.id, name: templateLabel(t), applied, skipped, equip: (next.equipCategories || []).join(', '), prevForm: base });
                                        }}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        <option value="">— None —</option>
                                        {(settings?.dispatchJobTemplates || []).map(t => (
                                            <option key={t.id} value={t.id}>{templateLabel(t)}</option>
                                        ))}
                                    </select>
                                    {appliedTemplate && (
                                        <div style={{ marginTop: 6, padding: '7px 10px', borderRadius: T.r,
                                            background: T.surface2, borderLeft: `3px solid ${T.goldInk}`,
                                            fontSize: 11.5, lineHeight: 1.5, color: T.inkMid }}>
                                            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                                                <span style={{ flex: 1 }}>
                                                    Applied <strong style={{ color: T.ink }}>{appliedTemplate.name}</strong>
                                                    {appliedTemplate.applied.length > 0 && ` — ${appliedTemplate.applied.join(', ')}`}
                                                </span>
                                                <span onClick={() => { setNewJobForm(f => withoutTemplate(appliedTemplate.prevForm, f)); setAppliedTemplate(null); }}
                                                    style={{ color: T.info, fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>Undo</span>
                                            </div>
                                            {appliedTemplate.equip && (
                                                <div style={{ marginTop: 3, color: T.inkMid }}>
                                                    Bring: {appliedTemplate.equip}
                                                </div>
                                            )}
                                            {appliedTemplate.skipped.map((s, i) => (
                                                <div key={i} style={{ marginTop: 3, color: T.warn }}>Not applied — {s}</div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            )}
                            {/* Customer */}
                            <div>
                                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Customer *</label>
                                <CustomerTypeahead
                                    customers={customers}
                                    accounts={accounts}
                                    query={newJobForm.customer}
                                    selectedId={newJobForm.customerId}
                                    selectedAccountId={newJobForm.accountId}
                                    dealSays={standsForDeal(newJobForm) && dealHoldOf.read && dealHoldOf.dealId === newJobForm.opportunityId ? dealHoldOf.deal : null}
                                    dealHold={dealHoldOf.read && dealHoldOf.dealId === newJobForm.opportunityId ? dealHoldOf.hold : null}
                                    holdNotRead={!newJobForm.opportunityId || (dealHoldOf.read && dealHoldOf.dealId === newJobForm.opportunityId) ? ''
                                        : dealHoldOf.failed && dealHoldOf.dealId === newJobForm.opportunityId ? DEAL_HOLD_FAILED : DEAL_HOLD_READING}
                                    onQueryChange={v => setNewJobForm(f => ({ ...f, customer: v, customerId: '', accountId: '', forDeal: '' }))}
                                    onPick={c => setNewJobForm(f => ({ ...f, customer: c.name, customerId: c.id, accountId: c.accountId || '', forDeal: '' }))}
                                    // Its address goes in where the form holds none, so typing is never clobbered.
                                    onPickAccount={a => setNewJobForm(f => withAddress({ ...f, customer: a.name, customerId: '', accountId: a.id, forDeal: '' }, addressOf(a)))}
                                    onCreateIntent={() => setNewJobForm(f => ({ ...f, customerId: '', accountId: '', forDeal: '' }))} />
                            </div>
                            {/* Title */}
                            <div>
                                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Job Title *</label>
                                <input maxLength={COLUMN_MAX['dispatch_jobs.title']} value={newJobForm.title}
                                    onChange={e => setNewJobForm(f => ({ ...f, title: e.target.value }))}
                                    placeholder="e.g. Rooftop unit not cooling"
                                    style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' }} />
                            </div>
                            {/* Job category + type */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Job Category</label>
                                    <select value={newJobForm.trade}
                                        onChange={e => {
                                            const cid = e.target.value;
                                            const stillValid = typesForCategory(settings?.dispatchJobTypes, cid).some(t => t.id === newJobForm.jobType);
                                            setNewJobForm(f => ({ ...f, trade: cid, jobType: stillValid ? f.jobType : '' }));
                                        }}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        <option value="">— None —</option>
                                        {(settings?.dispatchTrades || []).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Job Type</label>
                                    <select value={newJobForm.jobType}
                                        onChange={e => setNewJobForm(f => ({ ...f, jobType: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        <option value="">— None —</option>
                                        {typesForCategory(settings?.dispatchJobTypes, newJobForm.trade).map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
                                    </select>
                                </div>
                            </div>
                            {/* Address */}
                            <div>
                                <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Job Address</label>
                                <input value={newJobForm.address}
                                    onChange={e => setNewJobForm(f => ({ ...f, address: e.target.value }))}
                                    placeholder="Street address"
                                    style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' }} />
                            </div>
                            {/* City / State / Zip — city is required by dispatch_service_locations. Shown while any of the four holds text (state §0.445). */}
                            {ADDRESS.some(k => newJobForm[k].trim()) && (
                                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: 12 }}>
                                    {[['city', 'City *', 'Houston', COLUMN_MAX['dispatch_service_locations.city']], ['state', 'State', 'TX', COLUMN_MAX['dispatch_service_locations.state']], ['zip', 'Zip', '77006']].map(([k, lbl, ph, most]) => (
                                        <div key={k}>
                                            <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>{lbl}</label>
                                            <input maxLength={most} value={newJobForm[k]}
                                                onChange={e => setNewJobForm(f => ({ ...f, [k]: e.target.value }))}
                                                placeholder={ph}
                                                style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' }} />
                                        </div>
                                    ))}
                                </div>
                            )}
                            {/* Row: Priority + Duration */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Priority</label>
                                    <select value={newJobForm.priority}
                                        onChange={e => setNewJobForm(f => ({ ...f, priority: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        {JOB_PRIORITIES.map(p => <option key={p.value} value={p.value}>{p.label}</option>)}
                                    </select>
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Duration (hrs)</label>
                                    <input type="number" min="0.5" max="24" step="0.5"
                                        value={newJobForm.durationHrs}
                                        onChange={e => setNewJobForm(f => ({ ...f, durationHrs: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' }} />
                                </div>
                            </div>
                            {/* Row: Crew size + Scheduled date */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Crew Size</label>
                                    <input type="number" min="1" max="10"
                                        value={newJobForm.crewSize}
                                        onChange={e => setNewJobForm(f => ({ ...f, crewSize: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' }} />
                                </div>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Scheduled Date</label>
                                    <input type="date"
                                        value={newJobForm.window}
                                        onChange={e => setNewJobForm(f => ({ ...f, window: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, boxSizing: 'border-box', outline: 'none' }} />
                                </div>
                            </div>
                            {/* Min licence + required skills — now persisted on the job */}
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Min License</label>
                                    <select value={newJobForm.minLicense || ''}
                                        onChange={e => setNewJobForm(f => ({ ...f, minLicense: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        {/* None is a value to pick, as the job editor's (state §0.321); a level the form holds that the
                                            org's list has since lost is drawn as itself, disabled (§0.320). */}
                                        <option value="">— None —</option>
                                        {newJobForm.minLicense && !licLevels.includes(newJobForm.minLicense) && (
                                            <option value={newJobForm.minLicense} disabled>{newJobForm.minLicense} (not in your licence list)</option>
                                        )}
                                        {licLevels.map(l => <option key={l} value={l}>{l}</option>)}
                                    </select>
                                </div>
                                {skills.length > 0 && (
                                    <div>
                                        <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Required Skills</label>
                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                            {skills.map(s => {
                                                const on = (newJobForm.needSkills || []).includes(s.id);
                                                return (
                                                    <span key={s.id}
                                                        onClick={() => setNewJobForm(f => ({ ...f,
                                                            needSkills: on ? f.needSkills.filter(x => x !== s.id) : [...(f.needSkills || []), s.id] }))}
                                                        style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                            border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : 'transparent',
                                                            color: on ? T.surface : T.inkMid, fontFamily: T.sans }}
                                                        role="checkbox" aria-checked={!!on} title={on ? 'Required — click to remove' : 'Click to require'}>
                                                        {on ? '✓ ' : '+ '}{s.name}
                                                    </span>
                                                );
                                            })}
                                        </div>
                                    </div>
                                )}
                            </div>
                            {/* Required vehicle class */}
                            {vehicleTypes.length > 0 && (
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Required Vehicle</label>
                                    <select value={newJobForm.requiredVehicleType || ''}
                                        onChange={e => setNewJobForm(f => ({ ...f, requiredVehicleType: e.target.value }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        <option value="">— Any vehicle —</option>
                                        {vehicleTypes.map(vt => {
                                            const n = vehicles.filter(v => (v.type || '').toLowerCase() === vt).length;
                                            return <option key={vt} value={vt}>{labelise(vt)} ({n} in fleet)</option>;
                                        })}
                                    </select>
                                    <div style={{ marginTop: 4, fontSize: 11, color: T.inkMuted, fontFamily: T.sans }}>
                                        Only technicians assigned a vehicle of this class can be crewed onto the job.
                                    </div>
                                </div>
                            )}
                            {/* Required equipment */}
                            {equipCategories.length > 0 && (
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Required Equipment</label>
                                    {/* KINDS — the Category on the fleet's units (§0.116). Scheduling
                                        reserves one in-service unit of each kind for the job. */}
                                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                                        {equipCategories.map(kind => {
                                            const on    = (newJobForm.equipCategories || []).includes(kind);
                                            const units = equipment.filter(e => (e.category || '').trim() === kind);
                                            const inService = units.filter(u => { const st = u.status || 'available'; return st !== 'maintenance' && st !== 'out_of_service'; }).length;
                                            return (
                                                <span key={kind}
                                                    onClick={() => setNewJobForm(f => ({ ...f,
                                                        equipCategories: on ? (f.equipCategories || []).filter(x => x !== kind) : [...(f.equipCategories || []), kind] }))}
                                                    title={`${inService} of ${units.length} in service: ${units.map(u => u.name).join(', ')}`}
                                                    style={{ padding: '4px 9px', fontSize: 11.5, fontWeight: 600, cursor: 'pointer', borderRadius: 999,
                                                        border: `1px solid ${on ? T.ink : T.border}`, background: on ? T.ink : 'transparent',
                                                        color: on ? T.surface : T.inkMid, fontFamily: T.sans }}
                                                    role="checkbox" aria-checked={!!on}>
                                                    {on ? '✓ ' : '+ '}{kind}
                                                    <span style={{ marginLeft: 5, opacity: 0.65, fontFamily: T.mono }}>{inService}/{units.length}</span>
                                                </span>
                                            );
                                        })}
                                    </div>
                                    <div style={{ fontSize: 11, color: T.inkMuted, marginTop: 5, fontFamily: T.sans }}>
                                        Click a kind to require it; click again to drop it. In service over total. Scheduling reserves one unit of each kind for the job.
                                    </div>
                                </div>
                            )}
                            {/* Opportunity link (optional) */}
                            {(opportunities || []).filter(o => o.stage === 'Closed Won').length > 0 && (
                                <div>
                                    <label style={{ display: 'block', fontSize: 11, fontWeight: 700, color: T.inkMid, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: 5 }}>Linked Opportunity (optional)</label>
                                    <select value={newJobForm.opportunityId}
                                        onChange={e => setNewJobForm(f => ({ ...f, opportunityId: e.target.value, opportunityCopied: false, forDeal: '' }))}
                                        style={{ width: '100%', padding: '8px 10px', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, color: T.ink, fontFamily: T.sans, background: T.bg, outline: 'none' }}>
                                        <option value="">— None —</option>
                                        {(opportunities || []).filter(o => o.stage === 'Closed Won').map(o => (
                                            <option key={o.id} value={o.id}>{o.opportunityName || o.account}</option>
                                        ))}
                                    </select>
                                </div>
                            )}
                            {/* Error */}
                            {newJobError && (
                                <div style={{ fontSize: 12, color: T.danger, fontWeight: 500 }}>{newJobError}</div>
                            )}
                        </div>
                        {/* Footer */}
                        <div style={{ padding: '14px 20px', borderTop: `1px solid ${T.border}`, display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                            <button onClick={requestCloseNewJob}
                                style={{ padding: '7px 16px', background: 'transparent', border: `1px solid ${T.border}`, borderRadius: T.r, fontSize: 13, fontWeight: 500, color: T.inkMid, cursor: 'pointer', fontFamily: T.sans }}>
                                Cancel
                            </button>
                            <button onClick={handleSaveNewJob} disabled={newJobSaving}
                                style={{ padding: '7px 18px', background: newJobSaving ? T.inkMuted : T.ink, border: 'none', borderRadius: T.r, fontSize: 13, fontWeight: 600, color: T.surface, cursor: newJobSaving ? 'not-allowed' : 'pointer', fontFamily: T.sans }}>
                                {newJobSaving ? 'Saving…' : 'Create Job'}
                            </button>
                        </div>
                    </div>
                </>
            )}
        </div>
    );
}
