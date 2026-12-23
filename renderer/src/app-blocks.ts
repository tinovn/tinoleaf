// React components of the host application, by the name the server sends as `component` (schema/v1 1.21: `app`
// blocks of a custom page and `app` entries of a record page). Passed to mount({ blocks }); empty in the bundle
// the servers embed.
import { createContext, type ComponentType, type LazyExoticComponent } from "react";
import type { PageMeta } from "./schema";

/** What a registered component receives. `P` is the shape its server code sends; the panel does not check it. */
export interface AppBlockProps<P = unknown> {
  /** JSON the server built for the current user. */
  props: P;
  /** The page the component is on (`record_key` and `resource` on a record page). */
  page: PageMeta;
}

/**
 * Component name -> component, normally `React.lazy(() => import("./inbox"))` so its code loads with the page that
 * uses it. `AppBlockProps<never>` accepts components that declare their own shape of `props`.
 */
export type AppBlocks = Readonly<
  Record<string, ComponentType<AppBlockProps<never>> | LazyExoticComponent<ComponentType<AppBlockProps<never>>>>
>;

export const AppBlocksContext = createContext<AppBlocks>({});
