// settings/company/fiscalAreas.js — what the Fiscal year page says follows the start month (state §0.413, guide §18b227).
// Each is a reader of fiscalStartOf (src/utils/quarters.js); a new reader is named here (tests/settings-words.test.mjs).
// The page said "6 areas" over a typed list: no automation or leaderboard reads the fiscal year, and a saved report moves
// with it.
export const FOLLOWS_START = Object.freeze([
    { name: 'Pipeline', words: 'The List view’s quarters, the quarter and year filters, and the desktop board’s Closed Won column under “All open”.' },
    { name: 'Deal window', words: 'The quarter shown beside Close Date.' },
    { name: 'Home', words: 'The quarter and week under the greeting, the quota card, and the deals closing this quarter.' },
    { name: 'Sales Manager', words: 'The quarter the forecast, pace and rep health are counted in, and the fiscal year on the quota board.' },
    { name: 'Reports', words: 'The FY and Q1–Q4 periods, the period they are compared with, and the quota figures.' },
    { name: 'Saved reports', words: 'Any saved on This fiscal year or Q1–Q4: in Reports, pinned to Home, and in scheduled deliveries.' },
    { name: 'Monday team digest', words: 'The quarter its attainment and pace are counted in.' },
    { name: 'Users and Teams in Settings', words: 'This quarter’s quota attainment and pace.' },
    { name: 'Quota plans and forecast calls', words: 'Each is kept by fiscal year or quarter, so a new start changes the months it covers.' },
]);
