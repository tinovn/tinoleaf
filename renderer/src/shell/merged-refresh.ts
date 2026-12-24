// One kind of "load it again" that the mounted shell knows how to do and anyone may ask for.
type Refresher = () => Promise<unknown>;

export interface MergedRefresh {
  /** Registers the mounted shell. Returns the release. */
  set(next: Refresher): () => void;
  /**
   * Calls made while one is running are merged into a single extra run, so no change is missed. Does nothing while no
   * shell is mounted, such as on the sign-in page.
   */
  run(): Promise<void>;
}

export function mergedRefresh(): MergedRefresh {
  let refresher: Refresher | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  return {
    set(next) {
      refresher = next;
      return () => {
        if (refresher === next) refresher = null;
      };
    },
    run() {
      if (running) {
        again = true;
        return running;
      }
      const work = async () => {
        try {
          do {
            again = false;
            await refresher?.();
          } while (again);
        } finally {
          running = null;
        }
      };
      running = work();
      return running;
    },
  };
}
