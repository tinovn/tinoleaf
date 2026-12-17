// The tino-ui calendar panels, bundled with the entry instead of a lazy chunk: renderer/vite.config.ts
// (eagerCalendar) puts this file in place of tino-ui's datetime-panels-loader.ts. A lazy chunk would import
// shared modules from ../tinoleaf.js, which the shell loads with a cache-busting query, so the app would
// mount twice (scripts/build-embed.mjs refuses such a chunk).
import * as panels from "./tino-ui/components/datetime-popover-panels";

const loaded = Promise.resolve(panels);

/** Same contract as tino-ui's loadDateTimePanels: the calendar module, here already loaded. */
export function loadDateTimePanels(): Promise<typeof panels> {
  return loaded;
}
