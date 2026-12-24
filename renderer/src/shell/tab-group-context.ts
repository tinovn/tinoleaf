// What the open page tells the row of page tabs above it (cluster-tabs.tsx): inside the group a table drops its own
// title, and its number of records stands beside the open tab. Null outside a tab group.
import { createContext } from "react";

/** Sets the count of the open page, named by its slug. */
export type SetTabCount = (page: string, count: number) => void;

export const TabGroupContext = createContext<SetTabCount | null>(null);
