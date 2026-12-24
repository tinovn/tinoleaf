// A window of a given width for media queries in px, which jsdom does not answer. `vi.unstubAllGlobals()` ends it.
import { vi } from "vitest";

export function windowOf(width: number) {
  const listeners = new Set<() => void>();
  const bound = (media: string, name: string) => Number(new RegExp(`${name}: ([\\d.]+)px`).exec(media)?.[1] ?? NaN);
  vi.stubGlobal("innerWidth", width);
  vi.stubGlobal("matchMedia", (media: string) => ({
    media,
    get matches() {
      const min = bound(media, "min-width");
      const max = bound(media, "max-width");
      if (Number.isNaN(min) && Number.isNaN(max)) return false;
      return !(width < min) && !(width > max);
    },
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    resize(next: number) {
      width = next;
      vi.stubGlobal("innerWidth", next);
      for (const listener of listeners) listener();
    },
  };
}
