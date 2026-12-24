// src/utils/pageVersion.js — which version of the screens a page is (state §0.450, guide §18b263; Jeff, 15 Dec, Q104 A).
// Raised BY HAND, by one, in the batch that makes a save an older page still sends unsafe: taken, and stored wrong or in part.
// Never for looks, words, or what the server refuses or still understands. public/page-version.json holds the same number.
//   1  §0.450  the first
export const PAGE_VERSION = 1;
export const PAGE_VERSION_HEADER = 'X-Page-Version';
export const OLD_PAGE = 412;   // no other refusal's: dbFetch knows it by the status alone
export const OLD_PAGE_WORDS = 'A new version of the app is out, and this page can no longer save. Reload the page to go on.';

const NAME = PAGE_VERSION_HEADER.toLowerCase();
/** What verifyAuth answers a write from a page of another version; null for a read, this version, or a request naming none. */
export function oldPageRefusal(event) {
    if (['GET', 'HEAD', 'OPTIONS'].includes(event?.httpMethod)) return null;
    const sent = Object.entries(event?.headers || {}).find(([k]) => k.toLowerCase() === NAME)?.[1];
    return !sent || sent === String(PAGE_VERSION) ? null : { error: OLD_PAGE_WORDS, status: OLD_PAGE };
}
/** Whether page-version.json, as answered, names another version. Anything unreadable does not. */
export const isOtherVersion = (answer) => Number.isInteger(answer?.version) && answer.version !== PAGE_VERSION;
