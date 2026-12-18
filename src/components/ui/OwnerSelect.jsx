// OwnerSelect — the one member picker of a record's owner (state §0.366; B12c-f of docs/design/rep-deals/DESIGN.md;
// OPEN_ITEMS "Left by §0.365" (a), (h), (j)): the deal window's Sales Rep, the task rail's Assigned To and the contact
// rail's Assign Rep; since §0.368 the account rail's Owner, each held while the team is not read (`disabled`), and the
// SPIFF claim window's member (spiffClaims.js claimRepOptionsOf, §0.367) — tests/owner-picks.test.mjs names every one. A select of members BY ID (src/utils/ownerPicks.js — ownerOptionsOf / taskOwnerOptionsOf), as the
// house's other by-id member pickers are (Pipeline's Rep box, Accounts' Owner, a member's manager): no free text, so no
// name nobody holds can be typed, and no popover.
//
// What it holds that its options leave out is drawn as itself, disabled (state §0.320; heldOwnerOption): seen, never
// picked anew, and an untouched save keeps it (react-dom matches a controlled select's value before it reads
// `disabled`). A value of '' with no blank offered — a Sales Rep's unassigned record, a viewer not known yet — is drawn
// as the disabled placeholder (CRITIQUE A1): a select whose value matches no option shows its first, which read as a
// member chosen while the form held none.
import React from 'react';
import { T } from '../../tokens.js';

export const OWNER_PLACEHOLDER = '— Choose —';

const selectStyle = (invalid, disabled) => ({
    width: '100%', boxSizing: 'border-box', padding: '7px 10px', fontSize: 13, fontFamily: T.sans,
    color: T.ink, background: disabled ? T.surface2 : T.surface,
    border: `1px solid ${invalid ? T.danger : T.border}`, borderRadius: T.r, outline: 'none',
    cursor: disabled ? 'default' : 'pointer',
});

// options: [{ value: app id, label }]; value: the picked id, '' for none, or a held value; held: { value, label } | null;
// blank: the words of an offered none (Unassigned) — none offered when null; style: the screen's own, over the house one.
export default function OwnerSelect({ options, value, held = null, blank = null, onChange, invalid = false, disabled = false, ariaLabel, style }) {
    const v = value ?? '';
    const placeholder = v === '' && blank == null;
    return (
        <select value={v} disabled={disabled} aria-label={ariaLabel} aria-invalid={invalid || undefined}
            onChange={(e) => onChange(e.target.value)} style={{ ...selectStyle(invalid, disabled), ...(style || {}) }}>
            {placeholder && <option value="" disabled>{OWNER_PLACEHOLDER}</option>}
            {blank != null && <option value="">{blank}</option>}
            {held && <option value={held.value} disabled>{held.label}</option>}
            {(options || []).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
    );
}
