// tests/day-hours.test.mjs — hours whose end is after their start (state §0.445; src/utils/dayHours.js): a time off and a
// shift pattern, one rule for the screens and the server.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hoursRefusal, weekRefusal } from '../src/utils/dayHours.js';

const WORDS = 'The end time must be after the start time.';

test('an end at or before its start is refused; one of them alone, or neither, is not', () => {
    for (const [a, b] of [['14:00', '09:00'], ['09:00', '09:00'], ['09:30', '09:15'], ['14:00', '00:00'], ['10:00', '9:30']]) assert.equal(hoursRefusal(a, b), WORDS, `${a}-${b}`);
    for (const [a, b] of [['09:00', '14:00'], ['09:00', '09:15'], ['9:30', '10:00'], ['', '09:00'], ['14:00', ''], [null, undefined], ['14:00', null]]) assert.equal(hoursRefusal(a, b), null, `${a}-${b}`);
});

const day = (start, end) => ({ start, end });

test('a week names its wrong day; a day off says nothing', () => {
    assert.equal(weekRefusal({ mon: day('08:00', '17:00'), tue: null }, {}), null);
    assert.equal(weekRefusal({ mon: day('17:00', '08:00') }, {}), 'Monday: the end time must be after the start time.');
    assert.equal(weekRefusal({ sat: day('08:00', '') }, {}), 'Saturday needs a start and an end.');
    assert.equal(weekRefusal({ wed: day(undefined, '17:00') }, null), 'Wednesday needs a start and an end.');
    assert.equal(weekRefusal({ fri: {}, tue: day('9:00', '08:00') }, null), 'Tuesday: the end time must be after the start time.', 'the first of the week');
    for (const none of [null, undefined, {}, '']) assert.equal(weekRefusal(none, none), null);
});

test('a day as stored is never asked again, held as a value or as JSON text; a day changed beside it is', () => {
    const stored = { mon: day('17:00', '08:00'), tue: day('08:00', '17:00') };
    for (const held of [stored, JSON.stringify(stored)]) {
        assert.equal(weekRefusal({ ...stored, wed: day('08:00', '12:00') }, held), null, 'REGRESSION: a held day kept another from being saved');
        assert.equal(weekRefusal({ ...stored, tue: day('18:00', '17:00') }, held), 'Tuesday: the end time must be after the start time.');
        assert.equal(weekRefusal({ mon: day('17:00', '07:00') }, held), 'Monday: the end time must be after the start time.', 'a wrong day changed to another wrong one');
        assert.equal(weekRefusal({ tue: stored.tue }, held), null, 'Monday turned off');
    }
    assert.equal(weekRefusal(JSON.stringify({ mon: day('17:00', '08:00') }), 'not JSON'), 'Monday: the end time must be after the start time.');
});
