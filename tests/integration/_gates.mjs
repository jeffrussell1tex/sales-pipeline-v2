// Every role rule auth.mjs hands an endpoint, the app's own (state §0.438; guide §18b252). A suite fakes who is signed in and
// nothing else: mock.module replaces auth.mjs whole, so each suite wrote its own copies of the rest — one that let a Dispatcher
// write, two that let everyone. `namedExports: { verifyAuth: …, ...GATES }`. Pure: no Clerk, no database.
import { APP_ROLES, isAppRole, isAdmin, isManager, canSeeAll, isReadOnly, isTechnician, isDispatcher } from '../../src/utils/roles.js';
import { requireWrite, requireRole } from '../../netlify/functions/_roleGate.mjs';

export const GATES = Object.freeze({ APP_ROLES, isAppRole, isAdmin, isManager, canSeeAll, isReadOnly, isTechnician, isDispatcher, requireWrite, requireRole });
