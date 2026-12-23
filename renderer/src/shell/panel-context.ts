// The panel the user is in, for hooks of host application components (useLeaveGuard) that do not get the page schema.
import { createContext } from "react";
import type { Page } from "../schema";

export const PanelContext = createContext<Page["panel"] | null>(null);
