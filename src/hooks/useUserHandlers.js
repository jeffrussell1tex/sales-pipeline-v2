import { useState } from 'react';
import { dbFetch, requestOrg, stillOrg } from '../utils/storage';
import { readRefusal, failureWords, maybeSaid, writeRefusal } from '../utils/refusalWords.js';

export function useUserHandlers({ setSettings, showConfirm, showModal, setLastCreatedRepId, setShowUserModal }) {
    const [userModalError, setUserModalError] = useState(null);
    // The field a refusal names (`body.field`), beside its words (state §0.366's rider): Work Email was drawn red for any
    // refusal — a role or a team refused read as the address. Read only while an error stands.
    const [userModalErrorField, setUserModalErrorField] = useState(null);
    // Whether that answer proved nothing, so the member may have been saved (state §0.406; Jeff, 15 Dec, Q51 A): the box's title.
    const [userModalErrorUnknown, setUserModalErrorUnknown] = useState(false);
    const [userModalSaving, setUserModalSaving] = useState(false);

    const handleSaveUser = async (userData) => {
        const askedOrg = requestOrg();   // after an org switch its answer changes nothing (state §0.175)
        setUserModalError(null);
        setUserModalErrorField(null);
        setUserModalErrorUnknown(true);   // until the server's own refusal says nothing was written
        setUserModalSaving(true);
        // The server mints the id (state §0.166): the member is the row it
        // answers with. An id sent from here was adopted as given.
        const { id: _noClientId, ...fields } = userData;
        const payload = { ...fields, email: userData.email || '' };
        try {
            const res = await dbFetch('/.netlify/functions/users', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
            });
            // Only a 4xx in the server's words wrote nothing (§0.248, §0.261). The member's id is the server's, so a second
            // press after one that may have landed is not the same member — but the roster refuses a second of one email
            // (users.mjs, 409 field email).
            if (!res.ok) {
                const body = await res.json().catch(() => null);
                if (!stillOrg(askedOrg)) return;
                const refused = writeRefusal(res, body, 'The member');
                setUserModalError(refused.words);
                setUserModalErrorUnknown(refused.unknown);
                setUserModalErrorField(typeof body?.field === 'string' ? body.field : null);
                setUserModalSaving(false);
                return;
            }
            // The server mints the member's id: a landed answer that cannot be read is said (failureWords, below), never
            // "not saved" — the member may be on the server, and is not shown until a reload.
            const data = await res.json();
            if (!stillOrg(askedOrg)) return;
            const savedUser = data.user;
            if (!savedUser || !savedUser.id) {
                // Landed (a 2xx) with no member in its answer: saved, not shown (state §0.261) — never "not saved".
                setUserModalError('The member was saved, but its answer could not be read — reload the page to see them.');
                setUserModalSaving(false);
                return;
            }
            setSettings(prev => ({
                ...prev,
                users: [...(prev.users || []), savedUser]
            }));
            if (showModal) {
                setLastCreatedRepId(savedUser.id);   // by id (state §0.366): a namesake is never picked in their place
            }
            setShowUserModal(false);
            setUserModalError(null);
        } catch (err) {
            if (!stillOrg(askedOrg)) return;
            console.error('Failed to create user:', err);
            setUserModalError(maybeSaid('The member', 'saved', failureWords(err)));   // a throw proves nothing (§0.261)
        } finally {
            setUserModalSaving(false);
        }
    };

    return {
        userModalError, setUserModalError,
        userModalErrorField, userModalErrorUnknown,
        userModalSaving, setUserModalSaving,
        handleSaveUser,
    };
}
