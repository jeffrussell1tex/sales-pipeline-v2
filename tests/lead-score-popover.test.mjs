// tests/lead-score-popover.test.mjs
//
// The lead score's "Why this score" popover (state §0.128). Jeff, 13 Sep: "When I
// click on a lead score the review gets truncated ... and a side slider is added
// to the window ... only ... in these single line categories (call today, needs
// first touch, and working)." Those rows scroll sideways (overflow: auto); the
// popover was position: absolute under the badge, so the row clipped it and grew
// a scrollbar to hold it. Now: the popover rule — a fixed popover placed from the
// badge's rect by the pure popoverPlacement, closed by an outside click, a scroll
// or a resize (a fixed box does not follow the page). And rendered through a
// portal to document.body: the Triage card lifts on hover (transform:
// translateY(-1px)), and a transformed ancestor is the containing block for a
// fixed box — as a child of the card the fixed popover was still inside the
// strip whenever a real pointer hovered the card (Jeff, after the first cut:
// "nothing pops up except a scroll bar on the right"; synthetic clicks never
// hover, which is how the pane pass missed it).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { popoverPlacement } from '../src/utils/popoverPlacement.js';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const count = (hay, needle) => hay.split(needle).length - 1;
const vp = { width: 1200, height: 800 };

test('popoverPlacement: below the trigger when it fits, above it otherwise; left-aligned and kept inside the viewport', () => {
    assert.deepEqual(popoverPlacement({ top: 100, bottom: 126, left: 80, right: 116 }, { width: 232, height: 300, viewport: vp }), { left: 80, top: 132 }, 'below, 6 px gap');
    assert.deepEqual(popoverPlacement({ top: 600, bottom: 626, left: 80, right: 116 }, { width: 232, height: 300, viewport: vp }), { left: 80, bottom: 206 }, 'no room below: above the trigger (800 - 600 + 6)');
    assert.deepEqual(popoverPlacement({ top: 100, bottom: 126, left: 2, right: 38 }, { width: 232, height: 300, viewport: vp }), { left: 8, top: 132 }, 'never off the left edge');
    assert.deepEqual(popoverPlacement({ top: 100, bottom: 126, left: 1100, right: 1136 }, { width: 232, height: 300, viewport: vp }), { left: 960, top: 132 }, 'never off the right edge (1200 - 232 - 8)');
    assert.deepEqual(popoverPlacement({ top: 4, bottom: 30, left: 80, right: 116 }, { width: 232, height: 900, viewport: vp }), { left: 80, top: 8 }, 'fits neither way and taller than the viewport: pinned to the top margin — its head shows, not its feet');
    assert.deepEqual(popoverPlacement({ top: 300, bottom: 326, left: 80, right: 116 }, { width: 232, height: 600, viewport: vp }), { left: 80, top: 192 }, 'fits neither way: as high as needed for the bottom edge to stay on screen (800 - 600 - 8)');
    assert.deepEqual(popoverPlacement({ top: 700, bottom: 726, left: 80, right: 116 }, { width: 232, height: 300, viewport: vp }), { left: 80, bottom: 106 }, 'room above only: above');
    assert.deepEqual(popoverPlacement(null, { width: 232, height: 300, viewport: vp }), { left: 8, top: 6 }, 'a missing rect is the origin, not a throw');
    assert.deepEqual(popoverPlacement({ top: 100, bottom: 126, left: 80, right: 116 }, { width: 232, height: 300, gap: 10, margin: 20, viewport: vp }), { left: 80, top: 136 }, 'gap and margin are parameters');
    // A picker being typed in stays open on a scroll: it slid off the screen with its button.
    assert.deepEqual(popoverPlacement({ top: -320, bottom: -300, left: 80, right: 116 }, { width: 232, height: 300, viewport: vp }), { left: 80, top: 6 }, 'its button scrolled off the top: it stops at the edge');
    assert.deepEqual(popoverPlacement({ top: 1100, bottom: 1120, left: 80, right: 116 }, { width: 232, height: 300, viewport: vp }), { left: 80, bottom: 6 }, 'and off the foot');
});

test('LeadScore: the card is the app\'s one menu, hung from the badge — out of the lifted Triage card, placed by its own height', () => {
    const s = read('src/Tabs/LeadsTab.jsx');
    const start = s.indexOf('const LeadScore = ({ lead, score, size = ');
    const block = s.slice(start, s.indexOf('const LeadStatusPill', start));
    assert.ok(block.includes('<AnchoredMenu anchor={badgeRef.current} onClose={() => setOpen(false)}'), 'REGRESSION: absolute under the badge is clipped by the Triage rows and grows their scrollbar');
    assert.ok(block.includes('onClick={canExplain ? toggle : undefined}'));
});
