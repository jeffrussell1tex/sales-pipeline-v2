// tests/quote-prices.test.mjs — THE GUARD for a quote line's price (state §0.441, guide §18b254; Jeff, Q87 A): the price book's,
// a lower one a discount the approval tiers read; one the stored lines hold never asked again; a product once on a quote; and no
// money the job it becomes could not hold. The rules RUN (src/utils/quotePrices.js); the server run on them: quote-server.test.mjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bookPriced, linePriceRefusal, pricedLines, productsAsked, repeatedProductRefusal, lineMoneyRefusal, unpricedRefusal, movesForward, LINE_MONEY_MAX } from '../src/utils/quotePrices.js';
import { pricedQuantity, quoteTotals, sameShape } from '../src/utils/quoteTotals.js';
import { QUOTE_STATUSES, quoteTransitionRefusal } from '../src/utils/quoteRules.js';
import { quoteLineToJobItem, jobItemToTheCent } from '../src/utils/invoices.js';

const PLATFORM = { id: 'p1', name: 'Platform', listPrice: '100.00', unit: 'month', productType: 'recurring', customPrice: false };
const SETUP = { id: 'p2', name: 'Setup', listPrice: '250.00', unit: null, productType: null, customPrice: false };
const HOURS = { id: 'p3', name: 'Hours', listPrice: '90', unit: 'hour', productType: 'one_time' };
const CUSTOM = { id: 'p4', name: 'Rental', listPrice: '500.00', unit: 'flat', productType: 'one-time', customPrice: true };
const BLANK = { id: 'p5', name: 'Survey', listPrice: '0.00', unit: 'flat', productType: 'one-time', customPrice: false };
const BOOK = [PLATFORM, SETUP, HOURS, CUSTOM, BLANK];
const line = (over = {}) => ({ id: 'l1', productId: 'p1', productName: 'Platform', quantity: 1, listPrice: 100, unit: 'month', productType: 'recurring', discountPct: 0, ...over });
const ask = (li, held = [], book = BOOK) => linePriceRefusal([].concat(li), book, held);
const LOW = 'Line 1: "Platform" is $100.00 a month in the price book now. For a lower price, use the discount.';

test('PRICE: a line named anew is at the price book\'s price, unit and type — lower or higher refused, naming the line and the price', () => {
    assert.equal(ask(line()), null);
    assert.equal(ask(line({ listPrice: '100.00' })), null, 'as text, as the database answers it');
    assert.equal(ask(line({ productType: 'recurring', discountPct: 40, quantity: 7 })), null, 'its discount and quantity are the rep\'s');
    for (const over of [{ listPrice: 50 }, { listPrice: 100.01 }, { listPrice: null }, { listPrice: '' }, { listPrice: 'free' }, { listPrice: [100] }, { listPrice: true }, { listPrice: '0x64' }, { listPrice: -100 }]) assert.equal(ask(line(over)), LOW, `REGRESSION: a price of the rep's own taken — ${JSON.stringify(over)}`);
    assert.equal(ask(line({ unit: 'year' })), LOW, 'REGRESSION: a monthly price sold as a yearly one');
    assert.equal(ask(line({ productType: 'one-time' })), LOW, 'REGRESSION: a recurring price sold as a one-time one');
    assert.equal(ask([line(), line({ id: 'l2', productId: 'p3', listPrice: 9, unit: 'hour', productType: 'one-time' })]), 'Line 2: "Hours" is $90.00 an hour in the price book now. For a lower price, use the discount.');
    assert.equal(ask(line({ productId: 'p3', listPrice: 90, unit: 'hour', productType: 'one-time' })), null, 'one_time and one-time are one type');
    assert.equal(ask(line({ productId: 'p2', listPrice: 250, unit: '', productType: '' })), null, 'a product with no unit or type: none on its line');
    assert.equal(ask(line({ productId: 'p2', listPrice: 25, unit: 'flat', productType: null })), 'Line 1: "Setup" is $250.00 in the price book now. For a lower price, use the discount.', 'a flat price is said alone');
});

test('PRICE: a Custom / Variable Price product, and one the book gives no price, are the rep\'s to price — by the product, never by a flag on the line', () => {
    assert.deepEqual(BOOK.map(bookPriced), [true, true, true, false, false]);
    assert.equal(bookPriced(null), false);
    for (const p of ['p4', 'p5']) {
        for (const listPrice of [1, 320, '320.50', 0, null, '']) assert.equal(ask(line({ productId: p, listPrice })), null, `${p} ${listPrice}`);
        for (const listPrice of ['cheap', [5], {}, true]) assert.equal(ask(line({ productId: p, listPrice })), 'Line 1: the price must be a number.', `${p} ${JSON.stringify(listPrice)}`);
    }
    assert.equal(ask(line({ listPrice: 50, customPrice: true })), LOW, 'REGRESSION: a line that says it is custom priced sets its own price');
});

test('PRICE: a line with no product is refused, unless held; a product not among those read is left to the link check', () => {
    assert.equal(ask(line({ productId: null })), 'Line 1: pick a product from the price book.');
    assert.equal(ask({ name: 'Work', listPrice: 5 }), 'Line 1: pick a product from the price book.');
    assert.equal(ask({ name: 'Work', listPrice: 5 }, [{ name: 'Work', listPrice: '5.00' }]), null, 'a line stored before products were asked');
    assert.equal(ask(line({ productId: 'gone', listPrice: 1 })), null);
    for (const lines of [null, undefined, '', [], 'x']) assert.equal(linePriceRefusal(lines, BOOK), null);
});

test('HELD: a line the stored quote holds — product, unit, type and price — stands at any price, with a new quantity or discount; never on another product, unit or type', () => {
    const held = [line({ listPrice: '50.00' })];
    assert.equal(ask(line({ listPrice: 50, quantity: 9, discountPct: 15 }), held), null, 'REGRESSION: an old quote refused over a price it holds');
    assert.equal(ask(line({ listPrice: 49 }), held), LOW, 'a lower one still');
    assert.equal(ask(line({ listPrice: 50, unit: 'year' }), held), LOW);
    assert.equal(ask(line({ listPrice: 50, productType: 'one-time' }), held), LOW);
    assert.equal(ask(line({ productId: 'p2', listPrice: 50, unit: 'month', productType: 'recurring' }), held), 'Line 1: "Setup" is $250.00 in the price book now. For a lower price, use the discount.', 'REGRESSION: one product\'s held price lent to another');
    assert.equal(ask(line({ listPrice: [50] }), [line({ listPrice: [50] })]), null, 'one stored in a shape no write takes now');
    assert.equal(ask(line({ listPrice: [40] }), [line({ listPrice: [50] })]), LOW);
});

test('ASKED: only the products of lines not held are read from the book, each once', () => {
    assert.deepEqual(productsAsked([line(), line({ productId: 'p3' }), line({ productId: 'p3' }), line({ productId: null })], [line()]), ['p3']);
    assert.deepEqual(productsAsked([line()], [line({ listPrice: '100.00', quantity: 4 })]), []);
    assert.deepEqual(productsAsked(null), []);
});

test('PRICED: the lines as the editor sends them — one named anew at the book\'s price, unit and type; a held, a custom and an unknown one as they stand', () => {
    const typed = line({ listPrice: 40, unit: 'year', discountPct: 5, name: 'Mine' });
    const custom = line({ productId: 'p4', listPrice: 7 }), gone = line({ productId: 'gone', listPrice: 3 });
    const out = pricedLines([typed, custom, gone, null], BOOK);
    assert.deepEqual(out, [{ ...typed, listPrice: 100, unit: 'month', productType: 'recurring' }, custom, gone, null]);
    assert.equal(linePriceRefusal(out.slice(0, 3), BOOK), null, 'REGRESSION: what the editor sends, the server refuses');
    assert.deepEqual(pricedLines([line({ productId: 'p3', listPrice: 1 })], BOOK)[0].productType, 'one-time');
    const same = [line(), custom];
    assert.equal(pricedLines(same, BOOK), same, 'nothing to change: the very list');
    const held = [line({ listPrice: 40 })];
    assert.equal(pricedLines(held, BOOK, [line({ listPrice: '40.00' })]), held, 'REGRESSION: a held price rewritten to the book\'s');
});

test('PRICED: a blank a line holds is priced from the book once the product has one; a held price, and a custom product\'s blank, stand (state §0.442)', () => {
    const blank = [line({ listPrice: null })], rental = [line({ productId: 'p4', listPrice: '' })];
    assert.equal(pricedLines(blank, BOOK, blank)[0].listPrice, 100, 'REGRESSION: a quote that could never be sent, its product priced since');
    assert.equal(pricedLines(rental, BOOK, rental), rental);
});

test('NO PRICE: a quote with no products, or a line with no price yet, may not go out — the first such line named; a typed 0 is a price', () => {
    assert.deepEqual([[], null, undefined, 'x'].map(unpricedRefusal), Array(4).fill('This quote has no products yet — add one before it goes out.'));
    for (const listPrice of [null, undefined, '', '  ', 'soon']) assert.equal(unpricedRefusal([line(), line({ productName: 'Rental', listPrice })]), 'Line 2: "Rental" has no price yet — enter one before the quote goes out.', String(listPrice));
    assert.equal(unpricedRefusal([line({ productName: '', name: '', listPrice: null }), line({ listPrice: null })]), 'Line 1: this product has no price yet — enter one before the quote goes out.');
    for (const listPrice of [0, '0', '0.00', 5, -5]) assert.equal(unpricedRefusal([line({ listPrice })]), null, String(listPrice));
});

test('NO PRICE: the moves that ask it — on to approval, to the customer, and a yes no send came before; never back, out, or the same', () => {
    // Of the moves the rules allow (quoteTransitionRefusal).
    const asks = (from) => QUOTE_STATUSES.filter((to) => to !== from && !quoteTransitionRefusal({ from, to, role: 'Admin' }) && movesForward(from, to));
    assert.deepEqual([null, 'Draft', 'Pending Approval', 'Approved', 'Sent to Customer', 'Negotiating', 'Accepted'].map(asks), [
        ['Pending Approval', 'Sent to Customer'], ['Pending Approval', 'Sent to Customer'], ['Approved'], ['Sent to Customer', 'Accepted'], [], [], []]);
    assert.equal(movesForward('Sent to Customer', 'Sent to Customer'), false, 'a resend');
});

test('REPEATED: a product is on one line of a quote, unless one stored list holds it on as many — each version a list of its own', () => {
    const two = [line(), line({ id: 'l2' })];
    assert.equal(repeatedProductRefusal(two), 'Line 2: "Platform" is on this quote already — change that line instead.');
    assert.equal(repeatedProductRefusal([line(), line({ id: 'l2', productName: '' })]), 'Line 2: this product is on this quote already — change that line instead.');
    assert.equal(repeatedProductRefusal([line(), line({ productId: 'p2' })]), null);
    assert.equal(repeatedProductRefusal([line({ productId: null }), line({ productId: null })]), null, 'no product: another rule\'s');
    assert.equal(repeatedProductRefusal(two, [two]), null, 'an old quote holding two saves with two');
    assert.equal(repeatedProductRefusal([...two, line({ id: 'l3' })], [two]), 'Line 3: "Platform" is on this quote already — change that line instead.');
    assert.notEqual(repeatedProductRefusal(two, [[line()], [line()]]), null, 'REGRESSION: v1 and v2 with one line each let v3 hold two');
    assert.equal(repeatedProductRefusal(null), null);
});

test('MONEY: a line whose price or total the job\'s columns cannot hold is refused at the quote; the bound itself stands; a held line stands', async () => {
    // tests/quote-server.test.mjs holds LINE_MONEY_MAX to the columns themselves.
    const big = (over) => ({ lineItems: [line(over)] });
    assert.equal(LINE_MONEY_MAX, 99999999.99);
    assert.deepEqual(lineMoneyRefusal(big({ quantity: 200000, listPrice: 1000 })), { words: 'Line 1: its total can be at most $99,999,999.99.', field: 'lineItems' });
    assert.deepEqual(lineMoneyRefusal(big({ listPrice: 100000000 })), { words: 'Line 1: its price can be at most $99,999,999.99.', field: 'lineItems' });
    assert.equal(lineMoneyRefusal(big({ listPrice: 99999999.99 })), null, 'the bound');
    assert.equal(lineMoneyRefusal(big({ listPrice: 100000000, discountPct: 50 })), null, 'what the job holds is the price after its discount');
    assert.deepEqual(lineMoneyRefusal(big({ listPrice: -100000000 })), { words: 'Line 1: its price can be no less than -$99,999,999.99.', field: 'lineItems' });
    const old = big({ quantity: 200000, listPrice: '1000.00' });
    assert.equal(lineMoneyRefusal(big({ quantity: 200000, listPrice: 1000 }), [old]), null, 'held');
    assert.notEqual(lineMoneyRefusal(big({ quantity: 200001, listPrice: 1000 }), [old]), null, 'a new quantity is a new total');
    assert.equal(lineMoneyRefusal({}), null);
});

test('MONEY: a deal discount that takes more than a job\'s discount line can hold is refused, naming itself; held only where that quote was past it', () => {
    const three = { lineItems: ['a', 'b', 'c'].map((id) => line({ id, listPrice: 90000000 })) };
    const over = { ...three, dealDiscount: 50 };
    const said = { words: 'The deal discount can take at most $99,999,999.99 off.', field: 'dealDiscount' };
    assert.deepEqual(lineMoneyRefusal(over), said);
    assert.equal(lineMoneyRefusal({ ...three, dealDiscount: 30 }), null);
    assert.equal(lineMoneyRefusal(over, [{ ...over, dealDiscount: '50.00' }]), null, 'the stored quote as it stands');
    assert.deepEqual(lineMoneyRefusal(over, [{ lineItems: [line()], dealDiscount: '50.00' }]), said, 'REGRESSION: a held 50% of a small quote let the same 50% of a large one through');
});

test('QUANTITY: the quote and its job price one quantity — 0.1 + 0.2 is 0.3 in both; one stored past two places becomes one line at the total accepted', () => {
    assert.equal(pricedQuantity(0.1 + 0.2), 0.3);
    assert.equal(pricedQuantity(1.005), 1.005, 'a stored third place is priced as it stands');
    for (const quantity of [0.1 + 0.2, 1.005, 7, '2.50', 0, null]) {
        const li = line({ quantity, listPrice: 1000 }), quoted = quoteTotals({ lineItems: [li] }).lines[0], item = quoteLineToJobItem(li, 0);
        assert.equal(Number(item.quantity), quoted.pricedQty, String(quantity));
        assert.equal(Number(item.totalPrice), quoted.lineTotal, `REGRESSION: the job's line is not the total the customer accepted (${quantity})`);
    }
    const item = quoteLineToJobItem(line({ quantity: 1.005, listPrice: 1000 }), 0), fixed = jobItemToTheCent(item);
    assert.deepEqual([fixed.quantity, fixed.unitPrice, fixed.totalPrice], ['1', '1005.00', '1005.00'], 'REGRESSION: 1.01 x $1,000 on a job accepted at $1,005');
    assert.match(fixed.description, / \(1\.005 x \$1,000\.00\)$/);
    assert.ok(jobItemToTheCent({ ...item, description: 'x'.repeat(600) }).description.length <= 500);
    const plain = quoteLineToJobItem(line({ quantity: 2.5 }), 0);
    assert.equal(jobItemToTheCent(plain), plain, 'two places or fewer: as it stands');
});

test('SHAPE: two values are one shape only as two equal lists or objects', () => {
    assert.equal(sameShape([50], [50]), true);
    for (const [a, b] of [[[50], 50], [[50], [60]], [null, null], [5, 5], ['a', 'a']]) assert.equal(sameShape(a, b), false, JSON.stringify([a, b]));
});
