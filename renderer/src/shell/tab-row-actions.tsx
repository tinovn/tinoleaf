// Buttons of the open page at the end of the row of page tabs above it (cluster-tabs.tsx). For components of the host
// application, exported from "@tinoleaf/renderer".
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** The place at the end of the row: undefined when no row is drawn, null until it is on the page. */
export const TabRowSlotContext = createContext<HTMLElement | null | undefined>(undefined);

/**
 * Draws its children at the end of the row of tabs above the open page, after the last tab, and where it stands when the
 * page has no such row. They stay part of the component that draws them: they keep its state and leave with it.
 */
export function TabRowActions({ children }: { children: ReactNode }) {
  const slot = useContext(TabRowSlotContext);
  if (slot === undefined) return <>{children}</>;
  return slot && createPortal(children, slot);
}
