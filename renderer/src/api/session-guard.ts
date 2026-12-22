// Who is signed in, as first seen from `_me`. Any later `_me` with another id means the session now belongs to
// someone else (signed out and in again in another tab): reload the whole page instead of retrying anything, so
// no data of the previous user stays on screen and no write of theirs is sent as the new user.
// A 401 goes to the login page, unless a form with unsaved input holds the page: then the form keeps what was
// typed and says so; the user signs in again in another tab and presses Save (still checked against the user).
// When a held form supplies `onUserChanged`, a different user signing in locks the form with an explicit account-switch
// banner and reload action instead of silently discarding the screen.
import type { Me } from "../schema";

export interface SessionHoldHooks {
  onUnauthenticated?: () => void;
  onUserChanged?: (nextMe: Me) => void;
}

export interface SessionGuard {
  /** Records the user of a `_me` answer. Returns false (and reloads or notifies held forms) when the user changed. */
  accept(me: Me): boolean;
  /** 401: go to the login page, remembering where the user was — unless the page is held. */
  unauthenticated(): void;
  /** Keep the page on a 401 while something unsaved is on it. Returns the release. */
  hold(hooks?: SessionHoldHooks): () => void;
  /** Forget the user (after sign-out). */
  reset(): void;
}

export function createSessionGuard(hooks: { reload: () => void; toLogin: () => void }): SessionGuard {
  let userId: string | null = null;
  const activeHolds = new Set<SessionHoldHooks>();
  return {
    accept(me) {
      if (userId !== null && userId !== me.id) {
        let handledByForm = false;
        for (const h of [...activeHolds]) {
          if (h.onUserChanged) {
            handledByForm = true;
            h.onUserChanged(me);
          }
        }
        if (!handledByForm) {
          hooks.reload();
        }
        return false;
      }
      userId = me.id;
      return true;
    },
    unauthenticated() {
      if (activeHolds.size > 0) {
        for (const h of [...activeHolds]) {
          h.onUnauthenticated?.();
        }
        return;
      }
      // Whoever signs in next starts fresh (the login page clears the cache too).
      userId = null;
      hooks.toLogin();
    },
    hold(holdHooks = {}) {
      const entry: SessionHoldHooks = holdHooks;
      activeHolds.add(entry);
      return () => {
        activeHolds.delete(entry);
      };
    },
    reset() {
      userId = null;
    },
  };
}
