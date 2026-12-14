// Who is signed in, as first seen from `_me`. Any later `_me` with another id means the session now belongs to
// someone else (signed out and in again in another tab): reload the whole page instead of retrying anything, so
// no data of the previous user stays on screen and no write of theirs is sent as the new user.
import type { Me } from "../schema";

export interface SessionGuard {
  /** Records the user of a `_me` answer. Returns false (and reloads the page) when the user changed. */
  accept(me: Me): boolean;
  /** 401: go to the login page, remembering where the user was. */
  unauthenticated(): void;
  /** Forget the user (after sign-out). */
  reset(): void;
}

export function createSessionGuard(hooks: { reload: () => void; toLogin: () => void }): SessionGuard {
  let userId: string | null = null;
  return {
    accept(me) {
      if (userId !== null && userId !== me.id) {
        hooks.reload();
        return false;
      }
      userId = me.id;
      return true;
    },
    unauthenticated: () => hooks.toLogin(),
    reset() {
      userId = null;
    },
  };
}
