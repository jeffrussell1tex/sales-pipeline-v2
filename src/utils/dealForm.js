// dealForm.js — what an edit in the deal window sends (state §0.372; guide §18b186; Jeff, Q9: "Send only what changed").
// Pure. The server lays a save over the deal as stored, so a field left out keeps what is stored there.
//
// Until §0.372 the window left out its links, its dates and its stage when untouched, and sent every other field from the
// copy it opened on: next steps written by one member while another had the deal open were put back by the other's save.

// Judged by the window itself — pressed or picked (a press back to the first still goes), or in pairs — never here.
const THE_WINDOWS = ['account', 'accountId', 'site', 'contacts', 'contactIds', 'forecastedCloseDate', 'closeQuarter', 'pipelineId', 'stage', 'probability', 'forecastCategory', 'ownerId', 'salesRep'];
// Worked out by the save after the window (useOpportunities.js), or the server's: never named as left out here, or a close
// pressed in the window would lose its own date.
const THE_SAVES = ['id', 'stageHistory', 'closeDateHistory', 'comments', 'createdDate', 'stageChangedDate', 'closeDateMovedOn', 'wonDate', 'lostDate'];
const NOT_HERE = new Set([...THE_WINDOWS, ...THE_SAVES]);

// A money box holds text once typed in: 100 and "100" are one value, and an empty box is the 0 a save sends.
const MONEY = new Set(['arr', 'implementationCost']);
const read = (key, v) => (MONEY.has(key) ? String(parseFloat(v) || 0) : v && typeof v === 'object' ? JSON.stringify(v) : String(v ?? ''));

// The form's fields that hold what they opened with — what the save leaves out.
export const untouchedFields = (opened, form) => Object.keys(form || {}).filter((k) => !NOT_HERE.has(k) && read(k, form[k]) === read(k, opened?.[k]));
