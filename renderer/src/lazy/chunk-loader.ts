// Deduplicated on-demand ES module loader with automatic one-shot retry, synchronous cache inspection, and failure
// recovery so transient network drops recover on the next click while stale post-upgrade 404 chunks surface cleanly.

const DEFAULT_RETRY_DELAY_MS = 150;

let retryDelayOverride: number | null = null;
let customPageReloader: (() => void) | null = null;

/** Overrides the automatic retry delay in unit tests so failure assertions do not wait on wall-clock timers. */
export function setChunkRetryDelayForTests(ms: number | null): void {
  retryDelayOverride = ms;
}

/** Overrides `window.location.reload()` in unit tests where jsdom does not implement navigation reload. */
export function setPageReloaderForTests(reloader: (() => void) | null): void {
  customPageReloader = reloader;
}

/** Reloads the current document to pick up a newly deployed renderer bundle after a stale chunk 404. */
export function reloadCurrentPage(): void {
  if (customPageReloader) {
    customPageReloader();
    return;
  }
  window.location.reload();
}

export interface LazyLoader<T> {
  /** Loads the module once (retrying automatically once on failure); concurrent callers share one in-flight request. */
  load(): Promise<T>;
  /** Returns the resolved module synchronously after it has loaded, or `undefined` before first load. */
  peek(): T | undefined;
  /** Clears cached or failed state (used by unit tests). */
  reset(): void;
}

export function createLazyLoader<T>(
  importer: () => Promise<T>,
  options?: { retryDelayMs?: number },
): LazyLoader<T> {
  let cached: T | undefined;
  let inflight: Promise<T> | undefined;

  return {
    peek() {
      return cached;
    },
    load() {
      if (cached !== undefined) return Promise.resolve(cached);
      if (inflight !== undefined) return inflight;

      const delay = options?.retryDelayMs ?? retryDelayOverride ?? DEFAULT_RETRY_DELAY_MS;
      inflight = importer()
        .catch(async () => {
          if (delay > 0) {
            await new Promise<void>((resolve) => {
              setTimeout(resolve, delay);
            });
          }
          return importer();
        })
        .then(
          (mod) => {
            cached = mod;
            inflight = undefined;
            return mod;
          },
          (error: unknown) => {
            // Reset so clicking again once connectivity returns issues a fresh dynamic import.
            inflight = undefined;
            throw error;
          },
        );

      return inflight;
    },
    reset() {
      cached = undefined;
      inflight = undefined;
    },
  };
}
