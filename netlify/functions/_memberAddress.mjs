// _memberAddress.mjs — the address a member may hold (state §0.406). One member an address of the org, whatever its
// capitals (the unique index reads them apart); and none at an address a completed erasure of the org covers (Jeff, 15 Dec,
// Q48: "A"), as Mark complete refuses an erasure an active member holds (export-dsr.mjs): an active member's records are
// never left out of a backup or an export. Both sides are read by the erasure rule (backupRestore.js, §0.341). A read that
// fails throws.
import { db } from '../../db/index.js';
import { users, dsrQueue } from '../../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { membersAt } from './_lib.mjs';
import { erasedEmailsOf, activeAddressesOf } from '../../src/utils/backupRestore.js';
import { erasedMemberWords } from '../../src/utils/dsrRules.js';
import { oneAddress, addressesRefused } from '../../src/utils/orgIdentity.js';

export const EMAIL_TAKEN = 'A user with that email address already exists in this organization. Please use a different email.';
// One the app can mail them at (state §0.430; orgIdentity.js oneAddress).
export const NOT_AN_ADDRESS = 'That is not one email address that reaches someone. Type one, like name@company.com.';
// A joined member's address is the one they sign in with, changed in Clerk alone (state §0.407; Jeff, 15 Dec, Q52: "A").
export const EMAIL_IS_SIGN_IN = 'Your email address is the one you sign in with, so it is not changed here. Reload the page, then press “Change sign-in email” in your profile.';
export const EMAIL_IS_THEIRS = 'This member signs in with their email address, so only they can change it: in their profile, with “Change sign-in email”.';
// Whether a save names an address other than the one the row holds, its capitals aside.
export const namesNewEmail = (data, held) => 'email' in data && String(data.email ?? '').trim().toLowerCase() !== String(held ?? '').trim().toLowerCase();

export const erasedAddresses = async (orgId) => erasedEmailsOf(await db
    .select({ type: dsrQueue.type, status: dsrQueue.status, subject: dsrQueue.subject }).from(dsrQueue)
    .where(and(eq(dsrQueue.orgId, orgId), eq(dsrQueue.type, 'erasure'), eq(dsrQueue.status, 'completed'))));

const addressesOf = ({ email, personalEmail } = {}) => activeAddressesOf([{ email, profile: { personalEmail }, active: true }]);

/**
 * A member's create or save refused in words, else null: { error, field }. An address the row (`id`, in the org) holds
 * already is never asked again; a Reactivate (`turnedOn`) names none, and is asked both the row holds against the erasures. One that is
 * Clerk's own answer (`clerks`) is where they are, whatever its shape: stored, so no mail goes on to the address they left.
 */
export async function addressRefusal(orgId, data, id = null, turnedOn = false, clerks = false) {
    const names = 'email' in data || 'personalEmail' in data;
    if (!names && !turnedOn) return null;
    const [row] = id ? await db.select({ email: users.email, profile: users.profile }).from(users)
        .where(and(eq(users.id, id), eq(users.orgId, orgId))) : [];
    const at = String(data.email ?? '').trim().toLowerCase();
    const anew = at && at !== row?.email?.toLowerCase();   // the address the row holds is never asked again
    if (anew && !clerks && !oneAddress(at)) return { error: NOT_AN_ADDRESS, field: 'email' };
    const personal = addressesRefused(data, [['personalEmail', 'Personal email']], { personalEmail: row?.profile?.personalEmail });
    if (personal) return personal;
    if (anew && (await membersAt(orgId, at)).some((r) => r.id !== id)) return { error: EMAIL_TAKEN, field: 'email' };
    const stored = addressesOf({ email: row?.email, personalEmail: row?.profile?.personalEmail });
    const asked = names ? [...addressesOf(data)].filter((a) => !stored.has(a)) : [...stored];
    if (!asked.length) return null;
    const erased = await erasedAddresses(orgId);
    const address = asked.find((a) => erased.has(a));
    return address ? { error: erasedMemberWords(address), field: names && !addressesOf({ email: data.email }).has(address) ? 'personalEmail' : 'email' } : null;
}
