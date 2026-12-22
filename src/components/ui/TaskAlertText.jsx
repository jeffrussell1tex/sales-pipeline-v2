// src/components/ui/TaskAlertText.jsx
// What a task popup says of its task (state §0.405): the account it names, by its id, and its own words. The popups read
// `.account` and `.notes`, which no task has, and never said either. The words take a few lines at most and scroll in
// their box: a long one would push Dismiss off a phone, which has no Escape key.
import React from 'react';
import { T } from '../../tokens.js';
import { keptRecord } from '../../utils/pickLink.js';

export default function TaskAlertText({ task, accounts }) {
    const account = task.accountId ? keptRecord(task.accountId, accounts) : null;
    return (<>
        {account && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.75rem', color: T.inkMid, width: '60px', flexShrink: 0 }}>Account:</span>
                <span style={{ fontSize: '0.8125rem', fontWeight: 600, color: T.ink }}>{account.name}</span>
            </div>
        )}
        {task.description && (
            <div style={{ marginTop: '0.375rem', maxHeight: 110, overflowY: 'auto', whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '0.8125rem', color: T.inkMid, background: T.surface2, borderRadius: T.rMd, padding: '0.5rem 0.625rem', border: `1px solid ${T.border}`, lineHeight: 1.45 }}>
                {task.description}
            </div>
        )}
    </>);
}
