// Unit tests for LeafScene fallback rules (no WebGL, reduced motion, hidden mobile box, runtime failure,
// context loss, unmount cleanup) and live tino-ui CSS token resolution.
import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyChromeColor, chromeLeafPalettes, clearChromeColor } from "./chrome-tokens";
import { parseCssRgb, resolveLeafScenePalette } from "./leaf-scene-theme";

const mockDispose = vi.fn();
const mockMount = vi.fn();

vi.mock("./leaf-scene-engine", () => ({
  mountLeafScene: (...args: unknown[]) => mockMount(...args),
}));

import { LeafScene } from "./leaf-scene";

interface MockMediaQuery {
  matches: boolean;
  media: string;
  addEventListener: ReturnType<typeof vi.fn>;
  removeEventListener: ReturnType<typeof vi.fn>;
  trigger: (matches: boolean) => void;
}

function createMatchMedia(initialMatches: boolean): MockMediaQuery {
  const listeners = new Set<(event: MediaQueryListEvent) => void>();
  const mq: MockMediaQuery = {
    matches: initialMatches,
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: vi.fn((_type: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_type: string, cb: (event: MediaQueryListEvent) => void) => {
      listeners.delete(cb);
    }),
    trigger(next: boolean) {
      mq.matches = next;
      const event = { matches: next, media: mq.media } as MediaQueryListEvent;
      for (const cb of listeners) cb(event);
    },
  };
  return mq;
}

let resizeCallbacks: Array<() => void> = [];
let mockRect = { width: 680, height: 860 };

class FakeResizeObserver {
  private cb: () => void;
  constructor(cb: ResizeObserverCallback) {
    this.cb = () => cb([], this as unknown as ResizeObserver);
    resizeCallbacks.push(this.cb);
  }
  observe() {}
  unobserve() {}
  disconnect() {
    resizeCallbacks = resizeCallbacks.filter((item) => item !== this.cb);
  }
}

function stubVisibleRect(width: number, height: number) {
  mockRect = { width, height };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
    () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: mockRect.width,
        bottom: mockRect.height,
        width: mockRect.width,
        height: mockRect.height,
        toJSON: () => ({}),
      }) as DOMRect,
  );
}

function stubWebGL(available: boolean) {
  const loseContext = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((kind: string) => {
    if (!available) return null;
    if (kind === "webgl2" || kind === "webgl") {
      return { getExtension: () => ({ loseContext }) } as unknown as WebGLRenderingContext;
    }
    return null;
  }) as typeof HTMLCanvasElement.prototype.getContext);
  return { loseContext };
}

beforeEach(() => {
  resizeCallbacks = [];
  mockDispose.mockReset();
  mockMount.mockReset();
  mockMount.mockImplementation((host: HTMLElement) => {
    const canvas = document.createElement("canvas");
    host.appendChild(canvas);
    return {
      dispose: () => {
        mockDispose();
        canvas.remove();
      },
    };
  });
  vi.stubGlobal("ResizeObserver", FakeResizeObserver);
  stubVisibleRect(680, 860);
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
  document.documentElement.style.cssText = "";
  clearChromeColor();
});

describe("leaf-scene-theme", () => {
  it("parses hex, comma rgb/rgba, and CSS Color 4 space-separated rgb strings", () => {
    const hash = String.fromCharCode(35);
    expect(parseCssRgb(`${hash}0fc259`)).toEqual([15, 194, 89]);
    expect(parseCssRgb(`${hash}fff`)).toEqual([255, 255, 255]);
    expect(parseCssRgb("rgb(52, 226, 124)")).toEqual([52, 226, 124]);
    expect(parseCssRgb("rgba(13, 143, 132, 0.8)")).toEqual([13, 143, 132]);
    expect(parseCssRgb("rgb(231 238 234 / 0.9)")).toEqual([231, 238, 234]);
    expect(parseCssRgb("")).toBeNull();
    expect(parseCssRgb("not-a-color")).toBeNull();
  });

  it("reads live tino-ui CSS variables and updates when data-theme toggles", () => {
    document.documentElement.style.setProperty("--color-brand", "rgb(15, 194, 89)");
    document.documentElement.style.setProperty("--color-auth-hero-ink", "rgb(231, 238, 234)");
    document.documentElement.style.setProperty("--color-brand-ink", "rgb(10, 128, 59)");

    const light = resolveLeafScenePalette(document.documentElement);
    expect(light.dark).toBe(false);
    expect(light.brand).toEqual([15, 194, 89]);
    expect(light.heroInk).toEqual([231, 238, 234]);
    expect(light.brandInk).toEqual([10, 128, 59]);

    document.documentElement.dataset.theme = "dark";
    document.documentElement.style.setProperty("--color-brand-ink", "rgb(61, 220, 132)");
    const dark = resolveLeafScenePalette(document.documentElement);
    expect(dark.dark).toBe(true);
    expect(dark.brandInk).toEqual([61, 220, 132]);
  });

  it("derives neon, deep and forest from chrome_color when set and keeps default greens when absent", () => {
    const hash = String.fromCharCode(35);
    const defaultPalette = resolveLeafScenePalette(document.documentElement);
    // Default fallback palette stays green (G > B).
    expect(defaultPalette.neon[1]).toBeGreaterThan(defaultPalette.neon[2]);
    expect(defaultPalette.deep[1]).toBeGreaterThan(defaultPalette.deep[2]);
    expect(defaultPalette.forest[1]).toBeGreaterThan(defaultPalette.forest[2]);

    // A blue chrome_color switches neon, deep and forest to blue shades (B > G).
    const blue = `${hash}0f2a6e`;
    const bluePalette = resolveLeafScenePalette(document.documentElement, chromeLeafPalettes(blue));
    expect(bluePalette.neon[2]).toBeGreaterThan(bluePalette.neon[1]);
    expect(bluePalette.deep[2]).toBeGreaterThan(bluePalette.deep[1]);
    expect(bluePalette.forest[2]).toBeGreaterThan(bluePalette.forest[1]);
    expect(bluePalette.neon).not.toEqual(defaultPalette.neon);
    expect(bluePalette.deep).not.toEqual(defaultPalette.deep);
    expect(bluePalette.forest).not.toEqual(defaultPalette.forest);

    // The palette comes only from the argument: an applied chrome sheet alone changes nothing.
    applyChromeColor(blue, "light");
    expect(resolveLeafScenePalette(document.documentElement)).toEqual(defaultPalette);
    clearChromeColor();
    const explicitRed = resolveLeafScenePalette(document.documentElement, chromeLeafPalettes(`${hash}b42318`));
    expect(explicitRed.neon[0]).toBeGreaterThan(explicitRed.neon[1]);
    expect(explicitRed.deep[0]).toBeGreaterThan(explicitRed.deep[1]);
    expect(explicitRed.forest[0]).toBeGreaterThan(explicitRed.forest[1]);
  });
});

describe("LeafScene", () => {
  it("falls back to LoginArt SVG when WebGL is unavailable", async () => {
    const mq = createMatchMedia(false);
    vi.stubGlobal("matchMedia", vi.fn(() => mq));
    stubWebGL(false);

    const { container } = render(<LeafScene className="custom-leaf" />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockMount).not.toHaveBeenCalled();
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.querySelector("canvas")).toBeNull();
    expect(container.firstElementChild?.className).toContain("custom-leaf");
  });

  it("renders LoginArt SVG and skips Three.js when prefers-reduced-motion is enabled", async () => {
    const mq = createMatchMedia(true);
    vi.stubGlobal("matchMedia", vi.fn(() => mq));
    stubWebGL(true);

    const { container } = render(<LeafScene />);
    await act(async () => {
      await Promise.resolve();
    });

    expect(mockMount).not.toHaveBeenCalled();
    expect(container.querySelector("svg")).not.toBeNull();
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("does not initialise Three.js while hidden (0x0 on mobile), then mounts once visible", async () => {
    const mq = createMatchMedia(false);
    vi.stubGlobal("matchMedia", vi.fn(() => mq));
    stubWebGL(true);
    stubVisibleRect(0, 0);

    const { container } = render(<LeafScene />);
    await act(async () => {
      await Promise.resolve();
    });
    expect(mockMount).not.toHaveBeenCalled();
    expect(container.querySelector("svg")).not.toBeNull();

    // Simulate resizing up to desktop where AuthHero becomes visible.
    mockRect = { width: 700, height: 860 };
    act(() => {
      for (const cb of [...resizeCallbacks]) cb();
    });

    // The fallback SVG goes once the scene reports ready, a render after mount.
    await waitFor(() => {
      expect(mockMount).toHaveBeenCalledTimes(1);
      expect(container.querySelector("svg")).toBeNull();
    });
    expect(container.querySelector("canvas")).not.toBeNull();
  });

  it("mounts the 3D scene when WebGL is available and disposes everything on unmount", async () => {
    const mq = createMatchMedia(false);
    vi.stubGlobal("matchMedia", vi.fn(() => mq));
    const { loseContext } = stubWebGL(true);

    const { container, unmount } = render(<LeafScene />);
    await waitFor(() => {
      expect(mockMount).toHaveBeenCalledTimes(1);
      expect(container.querySelector("svg")).toBeNull();
    });

    // Probe context was released immediately after capability check.
    expect(loseContext).toHaveBeenCalledTimes(1);
    expect(container.querySelector("canvas")).not.toBeNull();

    unmount();
    expect(mockDispose).toHaveBeenCalledTimes(1);
    expect(mq.removeEventListener).toHaveBeenCalledTimes(1);
  });

  it("falls back to LoginArt SVG when WebGL setup throws or loses context", async () => {
    const mq = createMatchMedia(false);
    vi.stubGlobal("matchMedia", vi.fn(() => mq));
    stubWebGL(true);

    mockMount.mockImplementationOnce(() => {
      throw new Error("WebGL context creation failed");
    });

    const first = render(<LeafScene />);
    await waitFor(() => expect(mockMount).toHaveBeenCalledTimes(1));
    expect(first.container.querySelector("svg")).not.toBeNull();
    first.unmount();

    // Now test runtime context loss fallback.
    let triggerLost: (() => void) | undefined;
    mockMount.mockImplementationOnce((host: HTMLElement, opts: { onContextLost?: () => void }) => {
      const canvas = document.createElement("canvas");
      host.appendChild(canvas);
      triggerLost = opts.onContextLost;
      return {
        dispose: () => {
          mockDispose();
          canvas.remove();
        },
      };
    });

    const second = render(<LeafScene />);
    await waitFor(() => expect(second.container.querySelector("canvas")).not.toBeNull());
    act(() => {
      triggerLost?.();
    });
    expect(mockDispose).toHaveBeenCalledTimes(1);
    expect(second.container.querySelector("canvas")).toBeNull();
    expect(second.container.querySelector("svg")).not.toBeNull();
    second.unmount();
  });

  it("disposes Three.js and falls back to LoginArt when reduced motion turns on dynamically", async () => {
    const mq = createMatchMedia(false);
    vi.stubGlobal("matchMedia", vi.fn(() => mq));
    stubWebGL(true);

    const { container } = render(<LeafScene />);
    await waitFor(() => expect(container.querySelector("canvas")).not.toBeNull());

    act(() => {
      mq.trigger(true);
    });

    await waitFor(() => expect(container.querySelector("svg")).not.toBeNull());
    expect(mockDispose).toHaveBeenCalledTimes(1);
    expect(container.querySelector("canvas")).toBeNull();
  });
});
