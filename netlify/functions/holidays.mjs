import { verifyAuth } from './auth.mjs';
import { toLocalDay } from '../../src/utils/dateLocal.js';
import { faultOf } from './_faults.mjs';

// An entry of the service's answer this app can show (state §0.409): a public holiday with a name and a real day.
const isHoliday = (h) => !!h && Array.isArray(h.types) && h.types.includes('Public')
    && typeof h.name === 'string' && h.name.trim() !== '' && typeof h.date === 'string' && toLocalDay(h.date) === h.date;

const MONTHS_SHORT = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];

export const handler = async (event) => {
    const headers = {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    };

    if (event.httpMethod === 'OPTIONS') {
        return { statusCode: 204, headers, body: '' };
    }

    if (event.httpMethod !== 'GET') {
        return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
    }

    // verifyAuth returns { error, status } on failure or { orgId, userId } on success
    const auth = await verifyAuth(event);
    if (auth.error) {
        return { statusCode: auth.status || 401, headers, body: JSON.stringify({ error: auth.error }) };
    }

    const year = parseInt(event.queryStringParameters?.year) || new Date().getFullYear();
    if (year < 2000 || year > 2100) {
        return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid year' }) };
    }

    let apiRes;
    try {
        apiRes = await fetch(`https://date.nager.at/api/v3/PublicHolidays/${year}/US`, { signal: AbortSignal.timeout(8000) });   // one that never answers is the 502 below (state §0.409)
    } catch (fetchErr) {
        console.error('holidays.mjs fetch error:', faultOf(fetchErr));
        return { statusCode: 502, headers, body: JSON.stringify({ error: 'Failed to reach holiday API' }) };
    }

    if (!apiRes.ok) {
        return { statusCode: 502, headers, body: JSON.stringify({ error: `Holiday API returned ${apiRes.status}` }) };
    }

    let raw;
    try {
        raw = await apiRes.json();
    } catch (parseErr) {
        return { statusCode: 502, headers, body: JSON.stringify({ error: 'Invalid response from holiday API' }) };
    }

    if (!Array.isArray(raw)) return { statusCode: 502, headers, body: JSON.stringify({ error: 'Invalid response from holiday API' }) };

    const holidays = raw
        .filter(isHoliday)
        .map(h => {
            const d   = new Date(h.date + 'T12:00:00');
            const mon = MONTHS_SHORT[d.getMonth()];
            const day = d.getDate();
            return { date: `${mon} ${day}`, name: h.name, source: 'US · Federal', type: 'observed' };
        })
        .sort((a, b) => new Date(`${a.date} ${year}`) - new Date(`${b.date} ${year}`));

    // None is refused (state §0.409): a Sync would put it in place of the holidays the calendar holds.
    if (!holidays.length) return { statusCode: 502, headers, body: JSON.stringify({ error: `The holiday service returned no public holidays for ${year}.` }) };

    return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ holidays, year }),
    };
};
