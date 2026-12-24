// Public API of the renderer for a host application that builds its own bundle (package.json `exports`):
//   import { mount } from "@tinoleaf/renderer";
//   import "@tinoleaf/renderer/styles.css";
//   mount({ blocks: { "support.inbox": lazy(() => import("./inbox")) } });
// Components come from "@tinoleaf/renderer/tino-ui", the Vite preset from "@tinoleaf/renderer/vite".
export { mount, type MountOptions } from "./mount";
export type { AppBlockProps, AppBlocks } from "./app-blocks";
export { useLocation, useRouter, type Location, type Router } from "./router";
export { useLeaveGuard, type LeaveGuardOptions } from "./form/use-leave-guard";
export type { UnsavedGuardController } from "./form/use-unsaved-guard";
export type { HostSearch } from "./shell/use-global-search";
export { TabRowActions } from "./shell/tab-row-actions";
export { refreshNavigation } from "./shell/refresh-navigation";
export type * from "./schema";
