// _licenseRename.mjs — what a licence level's rename carries with it (state §0.324; guide §18b156).
//
// A technician (license_level), a job (min_license) and a job template (settings.extra.dispatchJobTemplates[].minLicense)
// each hold a level by NAME. A settings save that renames one (src/utils/licenseRank.js licenseRenames) runs these in its
// own batch, after the list: every level at once, so two that exchange names never meet; this org's rows alone; and only
// while the list as stored is the one THIS save wrote — its own dispatchLicenses token — so a save refused in its write
// renames nothing. A job done or called off is renamed too: the same level, its new name. Nothing else of a row moves
// (no updatedAt — the office's job save sends only what it changed; a technician's form opened before and saved after
// sends its whole draft, the old name with it, and the technician PUT asks no level: OPEN_ITEMS, Left by §0.324 (a)). The
// templates are a key of the row this save did not send (one that names them is refused): their token is minted anew, so a
// Job templates panel opened before is refused once and reads the latest (the house rule for a key the server derives,
// state §0.224).
import { db } from '../../db/index.js';
import { dispatchTechnicians, dispatchJobs, settings } from '../../db/schema.js';
import { and, eq, sql } from 'drizzle-orm';

// A jsonb value as a list — none where it is not one. Its entries in order: e, at n.
const listOf = (v) => sql`(case when jsonb_typeof(${v}) = 'array' then ${v} else '[]'::jsonb end)`;
const entries = (list) => sql`generate_series(0, jsonb_array_length(${list}) - 1) as g(n), lateral (select ${list} -> g.n as e) as t`;

// renames: [{ from, to }]; rev: the token the save minted for the list; templatesRev: a new token for the templates.
// → the three statements, each answering its rows' ids: the technicians, the jobs, the settings row (its templates).
export function licenseRenameStatements({ orgId, renames, rev, templatesRev }) {
    const map = sql`${JSON.stringify(Object.fromEntries(renames.map((r) => [r.from, r.to])))}::jsonb`;
    const ours = sql`${settings.extra}->'revs'->>'dispatchLicenses' = ${rev}::text`;
    const written = sql`exists (select 1 from ${settings} where ${settings.orgId} = ${orgId} and ${ours})`;
    const templates = listOf(sql`${settings.extra}->'dispatchJobTemplates'`);
    const carried = sql`(jsonb_typeof(e) = 'object' and jsonb_typeof(e->'minLicense') = 'string' and jsonb_exists(${map}, e->>'minLicense'))`;
    return [
        db.update(dispatchTechnicians).set({ licenseLevel: sql`${map}->>(${dispatchTechnicians.licenseLevel})` })
            .where(and(eq(dispatchTechnicians.orgId, orgId), written, sql`jsonb_exists(${map}, ${dispatchTechnicians.licenseLevel})`))
            .returning({ id: dispatchTechnicians.id }),
        db.update(dispatchJobs).set({ minLicense: sql`${map}->>(${dispatchJobs.minLicense})` })
            .where(and(eq(dispatchJobs.orgId, orgId), written, sql`jsonb_exists(${map}, ${dispatchJobs.minLicense})`))
            .returning({ id: dispatchJobs.id }),
        db.update(settings).set({ extra: sql`jsonb_set(jsonb_set(${settings.extra}, '{dispatchJobTemplates}',
                (select jsonb_agg(case when ${carried} then jsonb_set(e, '{minLicense}', to_jsonb(${map}->>(e->>'minLicense'))) else e end order by g.n) from ${entries(templates)})),
                '{revs,dispatchJobTemplates}', to_jsonb(${templatesRev}::text))` })
            .where(and(eq(settings.orgId, orgId), ours, sql`exists (select 1 from jsonb_array_elements(${templates}) as t(e) where ${carried})`))
            .returning({ id: settings.id }),
    ];
}
