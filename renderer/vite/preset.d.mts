import type { UserConfig } from "vite";

export interface TinoleafViteOptions {
  /** Entry module that calls `mount(…)`, relative to `root`, such as "src/main.tsx". Other modules never import it. */
  entry: string;
  /** Where the bundle goes, relative to `root`. Default "dist"; emptied on every build. */
  outDir?: string;
  /** Folder of the host application. Default: the working directory. */
  root?: string;
}

/** Vite config of a panel bundle: `tinoleaf.js`, `tinoleaf.css`, `chunks/`, `fonts/`. Extend it with `mergeConfig`. */
export function tinoleafVite(options: TinoleafViteOptions): UserConfig;
