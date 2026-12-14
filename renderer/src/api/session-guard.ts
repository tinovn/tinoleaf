// Who is signed in, as first seen from `_me`. Any later `_me` with another id means the session now belongs to
// someone else (signed out and in again in another tab): reload the whole page instead of retrying anything, so
// no data of the previous user stays on screen and no write of theirs is sent as the new user.
// A 401 goes to the login page, unless a form with unsaved input holds the page: then the form keeps what was
// typed and says so; the user signs in again in another tab and presses Save (still checked against the user).
import type { Me } from "../schema";

export interface SessionGuard {
  /** Records the user of a `_me` answer. Returns false (and reloads the page) when the user changed. */
  accept(me: Me): boolean;
  /** 401: go to the login page, remembering where the user was — unless the page is held. */
  unauthenticated(): void;
  /** Keep the page on a 401 while something unsaved is on it. Returns the release. */
  hold(): () => void;
  /** Forget the user (after sign-out). */
  reset(): void;
}

export function createSessionGuard(hooks: { reload: () => void; toLogin: () => void }): SessionGuard {
  let userId: string | null = null;
  let holds = 0;
  return {
    accept(me) {
      if (userId !== null && userId !== me.id) {
        hooks.reload();
        return false;
      }
      userId = me.id;
      return true;
    },
    unauthenticated() {
      if (holds > 0) return;
      // Whoever signs in next starts fresh (the login page clears the cache too).
      userId = null;
      hooks.toLogin();
    },
    hold() {
      holds += 1;
      let released = false;
      return () => {
        if (released) return;
        released = true;
        holds -= 1;
      };
    },
    reset() {
      userId = null;
    },
  };
}
