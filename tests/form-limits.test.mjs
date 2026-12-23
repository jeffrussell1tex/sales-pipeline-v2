// tests/form-limits.test.mjs — a typed field stops at its column's length (state §0.420, guide §18b234; the batch plan's step 71).
// THE GUARD: every text box of the forms listed whose value is a column with a length carries that very column's maxLength — a
// name, a title, a city — but a code, a number, an address or a link, which carries none: a browser cuts a paste at maxLength and
// says nothing, and a cut SIC code, phone or link is a wrong one. Those the server refuses in words (tests/create-inputs.test.mjs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parse } from '@babel/parser';

const ROOT = new URL('../', import.meta.url);
const read = (rel) => readFileSync(new URL(rel, ROOT), 'utf8').replace(/\r\n/g, '\n');
const SCHEMA = read('db/schema.ts');
// A table's columns with a length: key → its name in the database.
const columnsOf = (table) => {
    const at = SCHEMA.indexOf(`pgTable('${table}'`);
    assert.ok(at > 0, table);
    const next = SCHEMA.indexOf('pgTable(', at + 8);
    return new Map([...SCHEMA.slice(at, next < 0 ? undefined : next).matchAll(/([A-Za-z0-9_]+)\s*:\s*varchar\(\s*'([A-Za-z0-9_]+)'/g)].map((m) => [m[1], m[2]]));
};
// Each form: its file, its component, what holds its values, the table they go to, and the fields that must be among those found.
const FORMS = [
    ['src/components/rails/AccountRail.jsx', 'AccountRail', 'formData', 'accounts', ['name', 'phone', 'website', 'address2', 'city', 'state', 'zip', 'country', 'annualRevenue', 'foundedYear', 'linkedInUrl', 'sicCode', 'naicsCode']],
    ['src/components/rails/ContactRail.jsx', 'ContactRail', 'formData', 'contacts', ['firstName', 'middleName', 'lastName', 'suffix', 'nickName', 'title', 'department', 'workLocation', 'email', 'personalEmail', 'phone', 'mobile', 'address2', 'city', 'state', 'zip', 'country', 'assistantName']],
    ['src/components/rails/TaskRail.jsx', 'TaskRail', 'formData', 'tasks', ['title']],
    ['src/components/modals/OpportunityModal.jsx', 'OpportunityModal', 'formData', 'opportunities', ['opportunityName']],
    ['src/components/modals/LeadModal.jsx', 'LeadModal', 'form', 'leads', ['firstName', 'lastName', 'company', 'email', 'phone', 'title']],
    ['src/Tabs/QuotesTab.jsx', 'CatalogTab', 'form', 'products', ['name']],
    ['src/Tabs/DispatchTab.jsx', 'CustomerEditForm', 'draft', 'dispatch_customers', ['name']],
    ['src/Tabs/DispatchTab.jsx', 'TechniciansView', 'draft', 'dispatch_technicians', ['firstName', 'lastName', 'email', 'phone', 'homeZip']],
    ['src/Tabs/DispatchTab.jsx', 'JobInvoicePanel', 'draft', 'invoices', ['paymentTerms', 'customerPoNumber']],
    ['src/Tabs/DispatchTab.jsx', 'JobsView', 'draft', 'dispatch_jobs', ['title']],
    ['src/Tabs/DispatchTab.jsx', 'JobsView', 'loc', 'dispatch_service_locations', ['city', 'state', 'zip']],
    ['src/Tabs/DispatchTab.jsx', 'DispatchTab', 'newJobForm', 'dispatch_jobs', ['title']],
    ['src/Tabs/settings/dispatch/DispatchServicePlansDetail.jsx', 'PlanForm', 'draft', 'dispatch_service_plans', ['name']],
    ['src/Tabs/settings/dispatch/DispatchVehiclesDetail.jsx', 'VehicleForm', 'draft', 'dispatch_vehicles', ['name', 'licensePlate', 'make', 'model']],
    ['src/Tabs/settings/dispatch/DispatchVehiclesDetail.jsx', 'EquipmentForm', 'draft', 'dispatch_equipment', ['name', 'category', 'serialNumber', 'assetTag']],
];
const NOT_TYPED = new Set(['number', 'date', 'time', 'checkbox', 'radio', 'file', 'range', 'color']);
// Never cut: by the column's name.
const CODE = /phone|mobile|email|website|url|zip|_code$|founded|revenue|plate|serial|asset_tag|po_number/;
const PICKERS = new Set(['select', 'option', 'HeldSelect', 'OwnerSelect', 'SourceChipSelect', 'TimeDropdown']);

const SKIP = new Set(['loc', 'start', 'end', 'extra', 'leadingComments', 'trailingComments', 'innerComments']);
const parsed = new Map();
const astOf = (file) => { if (!parsed.has(file)) { const src = read(file); parsed.set(file, { src, ast: parse(src, { sourceType: 'module', plugins: ['jsx'] }) }); } return parsed.get(file); };
// Every element of a component with a value and an onChange: { tag, value, type, max } as written.
const boxesOf = (file, component) => {
    const { src, ast } = astOf(file), out = [];
    const go = (n, name) => {
        if (!n || typeof n !== 'object') return;
        if (Array.isArray(n)) { n.forEach((k) => go(k, name)); return; }
        let at = name;
        if (n.type === 'VariableDeclarator' && /^[A-Z]/.test(n.id.name || '') && n.init) at = n.id.name;
        if (n.type === 'FunctionDeclaration' && /^[A-Z]/.test(n.id?.name || '')) at = n.id.name;
        if (n.type === 'JSXOpeningElement' && at === component) {
            const a = Object.fromEntries(n.attributes.filter((x) => x.type === 'JSXAttribute').map((x) => [x.name.name, x.value]));
            const text = (v) => (v ? src.slice(v.start, v.end).replace(/^\{|\}$/g, '').trim() : null);
            if ((a.value || a.defaultValue) && a.onChange) out.push({ tag: n.name.name, value: text(a.value || a.defaultValue), type: a.type?.value ?? null, max: text(a.maxLength) });
        }
        for (const k of Object.keys(n)) if (!SKIP.has(k)) go(n[k], at);
    };
    go(ast.program, null);
    return out;
};

test('FL1 — THE GUARD: every text box of a record\'s form bound to a column with a length stops at that very column\'s length', () => {
    for (const [file, component, holder, table, must] of FORMS) {
        const columns = columnsOf(table), found = [];
        for (const box of boxesOf(file, component)) {
            const m = new RegExp(`^${holder}[.]([A-Za-z0-9_]+)( [|?][|?] '')?$`).exec(box.value);
            if (!m || !columns.has(m[1]) || NOT_TYPED.has(box.type) || PICKERS.has(box.tag)) continue;
            found.push(m[1]);
            const column = columns.get(m[1]);
            if (CODE.test(column)) assert.equal(box.max, null, `REGRESSION: a pasted ${m[1]} is cut without a word, and saved wrong`);
            else assert.equal(box.max, `COLUMN_MAX['${table}.${column}']`, `REGRESSION: ${component}'s ${m[1]} takes more than its column holds`);
        }
        assert.deepEqual(must.filter((k) => !found.includes(k)), [], `${component}: its typed fields read`);
    }
});

test('FL2 — the fields drawn from a list carry each its own column\'s length, and the boxes take it', () => {
    const s = read('src/Tabs/DispatchTab.jsx');
    for (const [key, column] of [['contactName', 'dispatch_customers.contact_name'], ['contactPhone', 'dispatch_customers.contact_phone'], ['contactEmail', 'dispatch_customers.contact_email'],
        ['serviceCity', 'dispatch_customers.service_city'], ['serviceState', 'dispatch_customers.service_state'], ['serviceZip', 'dispatch_customers.service_zip'],
        ['city', 'dispatch_service_locations.city'], ['state', 'dispatch_service_locations.state'], ['zip', 'dispatch_service_locations.zip']]) {
        if (CODE.test(column)) assert.match(s, new RegExp(`\\['${key}', '[^']+'(?:, '[^']+')?\\]`), key);
        else assert.match(s, new RegExp(`\\['${key}', [^\\]]*COLUMN_MAX\\['${column.replace('.', '[.]')}'\\]\\]`), key);
    }
    const drawn = ['CustomerEditForm', 'DispatchTab'].flatMap((c) => boxesOf('src/Tabs/DispatchTab.jsx', c)).filter((b) => /^(draft|newJobForm)\[k\]/.test(b.value));
    assert.deepEqual(drawn.map((b) => b.max), ['most', 'most', 'most']);
});

test('FL3 — the names typed outside a record\'s form, and each shared text box hands its limit on', () => {
    for (const [file, component, value, column] of [
        ['src/components/modals/OpportunityModal.jsx', 'OpportunityModal', 'siteSearch', 'opportunities.site'],
        ['src/Tabs/ReportsTab.jsx', 'SavedReportsTab', 'builderName', 'saved_reports.name'],
        ['src/components/documents/DocumentUploadRail.jsx', 'DocumentUploadRail', 'name', 'documents.name'],
        ['src/Tabs/settings/audit/AuditDetail.jsx', 'AddDestinationModal', 'dest', 'audit_stream_destinations.name'],
        ['src/Tabs/settings/data/ExportDetail.jsx', 'NewExportModal', "existing?.name || ''", 'export_schedules.name'],
        ['src/Tabs/settings/data/ExportDetail.jsx', 'NewDsrModal', 'subject', 'dsr_queue.subject'],
        ['src/Tabs/settings/integrations/ApiKeysDetail.jsx', 'NewApiKeyModal', 'name', 'api_keys.name'],
        ['src/Tabs/settings/integrations/AutomationsDetail.jsx', 'AutomationModal', 'name', 'automations.name'],
        ['src/Tabs/settings/integrations/WebhooksDetail.jsx', 'EndpointFields', 'name', 'webhook_subscriptions.name'],
    ]) assert.deepEqual(boxesOf(file, component).filter((b) => b.value === value).map((b) => b.max), [`COLUMN_MAX['${column}']`], `${component}: ${value}`);
    for (const [file, component] of [['src/components/rails/AccountRail.jsx', 'TextInput'], ['src/components/rails/ContactRail.jsx', 'TextInput'], ['src/components/rails/TaskRail.jsx', 'TextInput'], ['src/components/modals/LeadModal.jsx', 'AlmInput']]) {
        assert.deepEqual(boxesOf(file, component).map((b) => b.max), ['maxLength'], `${file}: ${component}`);
    }
});
