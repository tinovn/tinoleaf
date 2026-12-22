// Loads the lunar calendar maths (./vi-lunar) on first use, as its own chunk: a panel without a `lunar` date never
// downloads it. Until it arrives, or when it cannot be fetched, dates show without their lunar line.
import { useEffect, useState } from "react";

type LunarModule = typeof import("./vi-lunar");

let loaded: LunarModule | undefined;
let loading: Promise<LunarModule> | undefined;

function loadLunar(): Promise<LunarModule> {
  loading ??= import("./vi-lunar").then(
    (module) => (loaded = module),
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

/** The lunar calendar functions once loaded; `undefined` while loading and when `enabled` is not set. */
export function useLunar(enabled: boolean | undefined): LunarModule | undefined {
  const [lunar, setLunar] = useState(loaded);
  useEffect(() => {
    if (!enabled || lunar) return;
    let current = true;
    loadLunar().then(
      (module) => {
        if (current) setLunar(module);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [enabled, lunar]);
  return enabled ? lunar : undefined;
}
