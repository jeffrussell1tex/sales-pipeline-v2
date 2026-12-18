// The words an owner who is no member of this org is refused in (the deal import, state §0.216, Q11: "Importer, by id";
// the contact import, state §0.217). The import's "importer, by id" rule itself — importerAsks / importerDecides, run by
// _lib.mjs importerOwners — is gone since §0.369: every row of the four bulk POST imports is decided by the single saves'
// rule (src/utils/ownerDecide.js, importBlankOf), which says these words.

export const OWNER_NOT_MEMBER = 'That owner is not a member of your organization.';
