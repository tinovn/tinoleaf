// The leave protection of the built-in forms (use-unsaved-guard), for screens of the host application.
import { useContext } from "react";
import { PanelContext } from "../shell/panel-context";
import { useUnsavedGuard, type UnsavedGuardController, type UseUnsavedGuardOptions } from "./use-unsaved-guard";

export type LeaveGuardOptions = Omit<UseUnsavedGuardOptions, "panel">;

/**
 * Asks before leaving while `dirty`: links, Back/Forward, sign-out, closing the tab. The caller draws `leaveDialog`
 * (the question) and `sessionBanner` (session ended or another user signed in while typing), and calls
 * `bypassLeaveGuard()` right before navigating after a save.
 */
export function useLeaveGuard(options: LeaveGuardOptions): UnsavedGuardController {
  const panel = useContext(PanelContext);
  if (!panel) throw new Error("useLeaveGuard works only inside a mounted Tinoleaf panel");
  return useUnsavedGuard({ ...options, panel });
}
