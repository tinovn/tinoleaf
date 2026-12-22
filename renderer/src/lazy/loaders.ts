// Shared singleton LazyLoaders for grouped on-demand renderer chunks (each >= 3 KB gzip).
import { createLazyLoader } from "./chunk-loader";

export const listOverlaysLoader = createLazyLoader(() => import("./list-overlays"));
export const accountViewsLoader = createLazyLoader(() => import("./account-views"));
export const formExtrasLoader = createLazyLoader(() => import("./form-extras"));
