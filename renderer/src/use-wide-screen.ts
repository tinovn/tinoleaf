// Whether the window is at least 768 px wide (`md`): below it tables become cards and toolbars fold into round buttons.
import { useSyncExternalStore } from "react";

const WIDE = "(min-width: 768px)";

const subscribe = (onChange: () => void) => {
  const query = window.matchMedia?.(WIDE);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
};
const isWide = () => window.matchMedia?.(WIDE).matches ?? window.innerWidth >= 768;

export const useWideScreen = (): boolean => useSyncExternalStore(subscribe, isWide);
