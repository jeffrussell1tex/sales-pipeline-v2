// importCheck.js — a bulk import's dry run, asked before its first write (state §0.366, §0.369; PLAN step 31; Jeff,
// 17 Dec, Q2 "Check whole file"; 18 Dec, "Refuse whole file").
//
// `?check=true` on a bulk POST or PUT runs the branch's every refusal, in its own place and order, and stops before its
// first write — the deals and leads imports. `?check=owners` on the contacts and accounts bulk POSTs runs only the owner
// decision, which comes first there, and stops: the rows of those imports name records an earlier part makes (a contact's
// new company, an account's parent in the file), which do not exist yet when the whole file is checked. The accounts one
// answers the rows whose name an account has too (state §0.447): `taken`, each left out of the import, the rest sent. Pure:
// the endpoints read the query; the words and the answer are one copy.

export const CHECK_LIST_WORDS = 'A check takes a list of rows.';
// The contacts and accounts imports check their owners alone (the review of §0.369): a whole-file check asked of them is
// refused in words, never taken as a write.
export const CHECK_OWNERS_WORDS = 'These rows are checked with ?check=owners — nothing was written.';

// The check a request asks: 'true', 'owners', or null (none — a write).
export const checkOf = (event) => {
    const c = event?.queryStringParameters?.check;
    return c === 'true' || c === 'owners' ? c : null;
};

// A check that found nothing to refuse the file for: how many rows it asked, nothing written.
export const checkPassedOf = (rows, headers, more = {}) => ({ statusCode: 200, headers, body: JSON.stringify({ checked: rows.length, ...more }) });

// A whole-file check (`?check=true`) asked of an endpoint that checks its owners alone: a 400, nothing written.
export const checkOwnersOnlyOf = (headers) => ({ statusCode: 400, headers, body: JSON.stringify({ error: CHECK_OWNERS_WORDS, field: 'check' }) });

// A check on a body that is no list.
export const checkNotListOf = (headers) => ({ statusCode: 400, headers, body: JSON.stringify({ error: CHECK_LIST_WORDS }) });
