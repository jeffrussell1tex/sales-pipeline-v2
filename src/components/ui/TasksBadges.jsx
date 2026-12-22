import React from 'react';
import { T } from '../../tokens.js';

const pill = { position: 'absolute', right: 4, color: '#fff', borderRadius: '999px', fontSize: 8, fontWeight: 800, minWidth: 14, height: 14, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: '0 3px', lineHeight: 1 };
const shown = (n) => (n > 99 ? '99+' : n);

// The Tasks tab's two counts, in the desktop header and the phone's bar alike (state §0.405, Q44 A).
export default function TasksBadges({ overdue, mentions }) {
    return (<>
        {overdue > 0 && <span title={`${overdue} overdue`} style={{ ...pill, top: 3, background: T.danger }}>{shown(overdue)}</span>}
        {mentions > 0 && <span title={`${mentions} unread mention${mentions === 1 ? '' : 's'} — listed in the bell`} style={{ ...pill, bottom: 3, background: T.info }}>@{shown(mentions)}</span>}
    </>);
}
