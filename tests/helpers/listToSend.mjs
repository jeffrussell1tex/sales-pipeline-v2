// tests/helpers/listToSend.mjs — saveSettings.js's listToSend as written, over a test's own takeLatestSettings (state §0.408),
// for the tests that run a handler cut out of its screen.
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../../src/Tabs/settings/shared/saveSettings.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const at = src.indexOf('async function listToSend(');
if (at < 0) throw new Error('listToSend is not in saveSettings.js');
const text = src.slice(at, src.indexOf('\n}\n', at) + 2);
export const listToSendOver = (takeLatestSettings) => new Function('takeLatestSettings', `return (${text});`)(takeLatestSettings);
