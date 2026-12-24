// Width of the window. Below 768 px (`md`) tables become cards and toolbars fold into round buttons.
import { useSyncExternalStore } from "react";

function mediaHook(media: string, fallback: (width: number) => boolean): () => boolean {
  const subscribe = (onChange: () => void) => {
    const query = window.matchMedia?.(media);
    query?.addEventListener("change", onChange);
    return () => query?.removeEventListener("change", onChange);
  };
  const matches = () => window.matchMedia?.(media).matches ?? fallback(window.innerWidth);
  return () => useSyncExternalStore(subscribe, matches);
}

/** Whether the window is at least 768 px wide. */
export const useWideScreen = mediaHook("(min-width: 768px)", (width) => width >= 768);

/** Whether tables are drawn as tables in a window narrower than 1280 px, where `hide_below: "xl"` leaves columns out. */
export const useNarrowTables = mediaHook(
  "(min-width: 768px) and (max-width: 1279.98px)",
  (width) => width >= 768 && width < 1280,
);
