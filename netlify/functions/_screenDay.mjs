// _screenDay.mjs — the day a request is on (state §0.425; guide §18b239): the calendar day of the screen that sent it.
//
// The server's clock is UTC's, so from the early evening on in the Americas "today" there was already tomorrow: a deal made
// at 7 pm in Chicago was created the next day, an invoice issued the next day, a quote's number and its PDF dated by it. Every
// request a screen sends now carries its own day (dbFetch, src/utils/storage.js), and a day the server stamps or prints for
// that request is that one. Held to within a day of the server's own, as a stage move's day is (moveDayOf, _stage.mjs):
// nothing is dated further off by a clock set wrong. A request that carries none — no screen of ours — is on UTC's day.
import { dayInZone, SCREEN_DAY_HEADER } from '../../src/utils/dateLocal.js';
import { moveDayOf } from './_stage.mjs';

const NAME = SCREEN_DAY_HEADER.toLowerCase();

/** yyyy-mm-dd: the day of the screen this request came from. */
export const requestDay = (event, now = new Date()) =>
    moveDayOf(Object.entries(event?.headers || {}).find(([k]) => k.toLowerCase() === NAME)?.[1], dayInZone(now));

/** The year a record number made by this request carries. */
export const requestYear = (event, now) => requestDay(event, now).slice(0, 4);
