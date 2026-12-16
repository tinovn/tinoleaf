// Interactive 3D Three.js hero scene for AuthHero.canvas. Lazily loads Three.js only when the container is visible,
// WebGL is available, and prefers-reduced-motion is not enabled; otherwise renders the static LoginArt SVG.
import { useEffect, useRef, useState } from "react";
import { cx } from "../tino-ui";
import { chromeLeafPalettes } from "./chrome-tokens";
import { LoginArt } from "./login-art";
import type { LeafSceneHandle } from "./leaf-scene-engine";

export interface LeafSceneProps {
  className?: string;
  chromeColor?: string;
}

const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

function readReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** Checks whether the browser can create a WebGL context, releasing the probe context right away. */
function supportsWebGL(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const probe = document.createElement("canvas");
    const gl = probe.getContext("webgl2") ?? probe.getContext("webgl");
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return true;
  } catch {
    return false;
  }
}

function hasVisibleBox(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
}

export function LeafScene({ className, chromeColor }: LeafSceneProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [reducedMotion, setReducedMotion] = useState(readReducedMotion);
  const [mode, setMode] = useState<"idle" | "ready" | "fallback">(() => (readReducedMotion() ? "fallback" : "idle"));

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(REDUCED_MOTION_QUERY);
    const onChange = (event: MediaQueryListEvent) => {
      setReducedMotion(event.matches);
      setMode(event.matches ? "fallback" : "idle");
    };
    media.addEventListener("change", onChange);
    return () => {
      media.removeEventListener("change", onChange);
    };
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const host = hostRef.current;
    if (!host) return;

    let cancelled = false;
    let started = false;
    let handle: LeafSceneHandle | null = null;
    let visibilityObserver: ResizeObserver | null = null;

    const start = () => {
      if (cancelled || started) return;
      if (!hasVisibleBox(host)) return;
      started = true;
      visibilityObserver?.disconnect();
      visibilityObserver = null;

      if (!supportsWebGL()) {
        return;
      }

      void import("./leaf-scene-engine")
        .then(({ mountLeafScene }) => {
          if (cancelled) return;
          handle = mountLeafScene(host, {
            chromeLeaf: chromeLeafPalettes(chromeColor),
            onContextLost: () => {
              if (cancelled) return;
              handle?.dispose();
              handle = null;
              setMode("fallback");
            },
          });
          setMode("ready");
        })
        .catch(() => {
          if (!cancelled) setMode("fallback");
        });
    };

    // AuthHero hides itself on narrow screens (max-desk:hidden): skip Three.js until the host has non-zero size.
    if (hasVisibleBox(host)) {
      start();
    } else if (typeof ResizeObserver !== "undefined") {
      visibilityObserver = new ResizeObserver(() => {
        start();
      });
      visibilityObserver.observe(host);
    }

    return () => {
      cancelled = true;
      visibilityObserver?.disconnect();
      visibilityObserver = null;
      handle?.dispose();
      handle = null;
    };
  }, [reducedMotion, chromeColor]);

  return (
    <div ref={hostRef} aria-hidden="true" className={cx("relative size-full overflow-hidden", className)}>
      {mode !== "ready" && <LoginArt />}
    </div>
  );
}
