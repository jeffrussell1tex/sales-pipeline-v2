// tests/history-feed.test.mjs
//
// Audit batch 7 (0.68 tier 2): the Activity History tab read fields no writer
// sets and linked rows to accounts and contacts by name fields that do not
// exist. The helpers read real columns; the scan pins the wiring and the rest
// of the tier-2 label / escaping items that rode the same commit.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { escapeHtml, taskDay, linkedToContact, touchTier, monthsSpanned } from '../src/utils/historyFeed.js';
import { todayLocal } from '../src/utils/dateLocal.js';
import { accountLinks, belongsToAccount } from '../src/utils/accountRecords.js';

test('escapeHtml neutralises every markup-significant character', () => {
    assert.equal(escapeHtml(`<img onerror="x('y')">&`), '&lt;img onerror=&quot;x(&#39;y&#39;)&quot;&gt;&amp;');
    assert.equal(escapeHtml(null), '');
    assert.equal(escapeHtml('plain — text'), 'plain — text');
});

test('taskDay reads completedDate (the column) of a task done by its status, then due, then created', () => {
    assert.equal(taskDay({ status: 'Completed', completedDate: '2026-08-30', dueDate: '2026-09-01' }), '2026-08-30');
    assert.equal(taskDay({ status: 'Open', completed: true, completedDate: '2026-08-30', dueDate: '2026-09-01' }), '2026-09-01', 'REGRESSION (state §0.363): a reopened task stood on the day it had been done');
    assert.equal(taskDay({ status: 'In progress', completedDate: '2026-08-30', createdAt: '2026-08-01' }), '2026-08-01');
    assert.equal(taskDay({ completed: true, completedDate: '2026-08-30', dueDate: '2026-09-01', createdAt: '2026-08-01T10:00:00Z' }), '2026-08-30');
    assert.equal(taskDay({ dueDate: '2026-09-01', createdAt: '2026-08-01T10:00:00Z' }), '2026-09-01');
    assert.equal(taskDay({ createdAt: '2026-08-01T10:00:00Z' }), '2026-08-01T10:00:00Z');
    assert.equal(taskDay({ completedAt: '2026-08-30' }), '', 'completedAt is not a column');
});

test('rows link to an account through a deal, their own accountId or a contact of it, never a name field (accountRecords.js, state §0.339)', () => {
    const links = accountLinks({ accounts: [{ id: 'acc_1', name: 'Beacon' }, { id: 'acc_2', name: 'Other' }],
        deals: [{ id: 'opp_9', accountId: 'acc_1' }], contacts: [{ id: 'con_1', accountId: 'acc_1' }] });
    assert.equal(belongsToAccount({ opportunityId: 'opp_9' }, 'acc_1', links), true);
    assert.equal(belongsToAccount({ accountId: 'acc_1' }, 'acc_1', links), true, 'logged on the account, no deal');
    assert.equal(belongsToAccount({ contactId: 'con_1' }, 'acc_1', links), true, 'a call to one of its contacts, no deal (linkedToAccount left it out)');
    assert.equal(belongsToAccount({ companyName: 'Beacon' }, 'acc_1', links), false, 'companyName is not a column');
    assert.equal(belongsToAccount({ accountId: 'acc_2' }, 'acc_1', links), false);
    assert.equal(belongsToAccount({ accountId: undefined }, undefined, links), false, 'no id on either side never matches');
});

test('rows link to a contact through a deal, contactId, contactIds, or a task contacts list', () => {
    const oppIds = new Set(['opp_9']);
    assert.equal(linkedToContact({ opportunityId: 'opp_9' }, 'c1', oppIds), true);
    assert.equal(linkedToContact({ contactId: 'c1' }, 'c1', oppIds), true);
    assert.equal(linkedToContact({ contactIds: ['c0', 'c1'] }, 'c1', oppIds), true);
    assert.equal(linkedToContact({ contacts: [{ id: 'c1', name: 'Ann' }] }, 'c1', oppIds), true, 'task contacts as objects');
    assert.equal(linkedToContact({ contacts: ['c1'] }, 'c1', oppIds), true, 'task contacts as ids');
    assert.equal(linkedToContact({ contactName: 'Ann Lee' }, 'c1', oppIds), false, 'contactName is not a column');
    assert.equal(linkedToContact({ contactId: 'c1' }, '', oppIds), false);
});

// The last touch and the count are dealCommittee's since §0.364 (tests/deal-engagement.test.mjs; drawn in
// tests/history-screen.test.mjs), a merged record's touches among them; the tier is read off its day.
test('touchTier: a recency tier from the day of the last touch, each step at its last day', () => {
    const on = (last, today) => touchTier(last, today);
    assert.deepEqual(['2026-09-02', '2026-09-06', '2026-09-07', '2026-09-29', '2026-09-30', '2026-11-28', '2026-11-29', '2027-01-20'].map((d) => on('2026-08-30', d)),
        ['hot', 'hot', 'warm', 'warm', 'cool', 'cool', 'stale', 'stale']);
    for (const none of ['', null, undefined]) assert.equal(on(none, '2026-09-02'), 'none');
    assert.equal(on('2026-08-30', '2026-08-30'), 'hot');
    assert.equal(touchTier(todayLocal()), 'hot', "today is the member's day");
});

test('monthsSpanned is the period length, or the span of the events for all time, never under 1', () => {
    assert.equal(monthsSpanned([], '1month'), 1);
    assert.equal(monthsSpanned([], '6months'), 6);
    assert.equal(monthsSpanned([], '1year'), 12);
    assert.equal(monthsSpanned([], 'all', '2026-09-02'), 1);
    assert.equal(monthsSpanned([{ date: '2026-08-20' }], 'all', '2026-09-02'), 1, 'a two-week-old account is not divided by 12');
    assert.equal(monthsSpanned([{ date: '2024-09-02' }, { date: '2026-08-01' }], 'all', '2026-09-02'), 24);
});

test('ReportsTab: the History tab reads real columns; PDF export escapes; labels are honest', () => {
    const src = readFileSync(new URL('../src/Tabs/ReportsTab.jsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
    for (const phantom of ['t.completedAt', 't.notes', 'a.companyName', 't.companyName', 'a.contactName', 't.contactName', 'c.engagement', 'c.lastTouch', 'account.warmthStatus', 'account.status', 'account.employees', '__accountsRef', 'o.verticalMarket']) {
        assert.ok(!src.includes(phantom), `${phantom} is not a column`);
    }
    assert.ok(!src.includes('Active customer'), 'an invented status');
    assert.ok(!src.includes("'still open'"), 'a Tasks Done card captioned "still open"');
    assert.ok(!src.includes('Showing {totalCount} of {totalCount}'));
    assert.ok(src.includes('Showing {shown} of {total} events'));
    // Since §0.363 one bar drawn before the empty words, whatever matches (RENDERED: tests/history-screen.test.mjs).
    assert.ok(src.includes('<HistoryFilterBar shown={filtered.length} total={events.length} showFilter={showFilter} setShowFilter={setShowFilter}/>\n            {filtered.length === 0 && ('), 'an empty filter keeps the bar (the way back to All)');
    assert.ok(src.includes("`No ${showFilter} in this period — ${events.length} under All.`"), 'an empty filter names the filter, not "no events"');
    assert.ok(src.includes('/ mo avg over ${monthsSpanned('), 'the monthly average divides by the real span');
    assert.ok(!src.includes("period==='1year'?12:12"), 'all-time divided by 12');
    // PDF export: every interpolated user value passes through esc()
    const pdfRows = src.match(/return `<tr><td[^\n]*<\/tr>`;/g) || [];
    assert.equal(pdfRows.length, 2, 'two PDF row builders');
    for (const row of pdfRows) {
        const raw = [...row.matchAll(/\$\{([^}]*)\}/g)].map(m => m[1]).filter(x => /\be\.(label|sub|rep|ts|title|who)\b/.test(x));
        assert.ok(raw.length >= 3, 'the row interpolates event text');
        for (const x of raw) assert.match(x, /^esc\(/, `unescaped interpolation: ${x}`);
    }
    assert.ok(src.includes('<h1>${esc(title)}</h1>'), 'the PDF title is escaped');
    assert.equal((src.match(/<h1>\$\{esc\(title\)\}<\/h1>/g) || []).length, 2, 'both PDF writers');
    assert.ok(src.includes('${esc(opp.stage||\'—\')}'), 'the deal PDF escapes the stage');
    // territory template: a deal's own territory column wins; industry from the accounts prop
    assert.ok(src.includes("const territoriesOf = (o) => { const own = String(o.territory||'').trim(); return own ? [own] : (standsIn.get(ownerIdOf(o)) || []); };"));
    assert.ok(src.includes("const ind = o.vertical || accountOfDeal(o, accounts)?.verticalMarket || 'Other';"), 'its account by its link (state §0.210)');
    assert.match(src, /<SavedReportsTab\s+showConfirm=\{showConfirm\}\s+accounts=\{accounts\}\s+reportData=/, 'SavedReportsTab receives accounts');
    // forecast-vs-actual says quota where it reads quota
    assert.ok(src.includes('Current quarter quota</div>'));
    assert.ok(!src.includes('% of forecast · '));
    assert.ok(!src.includes('to hit forecast · '));
    // the AI builder no longer claims to have interpreted the prompt — and since
    // §0.139 it reads it for real (tests/report-prompt.test.mjs); the old
    // admission and the old claim are both gone
    assert.ok(!src.includes('I built a <strong>horizontal bar chart'));
    assert.ok(!src.includes('does not interpret prompts yet'));
    assert.ok(src.includes("import { interpretPrompt, understoodFor, PROMPT_STARTERS } from '../utils/reportPrompt.js';"));
    // dead state gone
    assert.ok(!src.includes('actPeriod') && !src.includes('commissionReportFilter'));
    // helper wiring
    assert.ok(src.includes("from '../utils/historyFeed'"));
    assert.ok(src.includes('date: taskDay(t),'));
    assert.ok(src.includes('sub: t.description || \'\','));
    assert.ok(src.includes('if (!belongsToAccount(a, selectedAccount.id, links)) return;'));
    assert.ok(src.includes('if (!belongsToAccount(t, selectedAccount.id, links)) return;'));
    // the contact and every contact merged into it (state §0.209; tests/merged-away-cleanup.test.mjs C4)
    // — one rule with the report saved from it since §0.363 (contactLogs; the two compared in tests/history-report.test.mjs)
    assert.ok(src.includes('const onThem = contactLogs(selectedContact.id, { contacts, deals: linkDeals });'));
    assert.ok(src.includes('if (!onThem(a)) return;') && src.includes('if (!onThem(t)) return;'));
});
