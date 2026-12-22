// Unit and integration tests for panel appearance (schema/v1 1.18):
// - Default panels omit the "Giao diện" menu item, set no `data-font` / `data-corner`, and render no non-Inter font elements.
// - Panels with `appearance` defaults apply them; unknown keys and corrupt/blocked storage fall back gracefully.
// - Panels with `user_choice` open the "Giao diện" drawer from the account menu, update mode/palette/font/corners live
//   without reload, persist only changed keys in `tinoleaf.appearance.<panel id>`, revert to panel defaults on auth
//   pages (login / forgot-password / reset-password), react immediately to OS color-scheme changes in "Theo máy" mode,
//   pass keyboard navigation and axe-core accessibility checks, and reset cleanly via "Về mặc định".
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getActiveChromeColor } from "../brand/chrome-tokens";
import { TextProvider } from "../i18n";
import type { Boot, Page, PanelInfo } from "../schema";
import { THEME_STORAGE_KEY, useTheme } from "../shell/use-theme";
import { boot, fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { appearanceStorageKey, clearAppearance, readStoredAppearance, useAppearance } from "./appearance";
import { AppearanceSections } from "./appearance-drawer";

interface AxeViolation {
  id: string;
  impact?: string | null;
  help: string;
  nodes: Array<{ target: string[] }>;
}

interface AxeRunner {
  run(
    context: Document | Element,
    options?: { runOnly?: { type: "tag"; values: string[] }; rules?: Record<string, { enabled: boolean }> },
  ): Promise<{ violations: AxeViolation[] }>;
}

const HASH = String.fromCharCode(35);
const hex = (digits: string) => `${HASH}${digits}`;
const req = createRequire(resolve(process.cwd(), "package.json"));
const axe = createRequire(req.resolve("@axe-core/playwright"))("axe-core") as AxeRunner;
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

function bootWithAppearance(appearance: Boot["panel"]["appearance"], extras?: Partial<Boot["panel"]>): Boot {
  return {
    ...boot,
    password_reset: true,
    panel: {
      ...boot.panel,
      ...extras,
      appearance,
    },
  };
}

function schemaRoute(panel: Boot["panel"]): Route {
  return (req) => {
    if (req.url.pathname !== `${panel.path}/_schema`) return undefined;
    const page = fixture("page.shop-products-list") as Page;
    return json({ ...page, panel });
  };
}

let origMatchMedia: typeof window.matchMedia | undefined;

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
  clearAppearance();
  if (origMatchMedia !== undefined) {
    Object.defineProperty(window, "matchMedia", { writable: true, configurable: true, value: origMatchMedia });
    origMatchMedia = undefined;
  }
  vi.restoreAllMocks();
});

describe("panel appearance", () => {
  it("keeps default panel identical: no Giao diện menu item, no data-font or data-corner, no extra font elements", async () => {
    const user = userEvent.setup();
    renderPanel("/admin/products");
    await screen.findByRole("navigation");

    expect(document.documentElement.dataset.font).toBeUndefined();
    expect(document.documentElement.dataset.corner).toBeUndefined();
    expect(document.querySelectorAll("[data-font]")).toHaveLength(0);
    expect(getActiveChromeColor()).toBeUndefined();

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    expect(screen.queryByRole("menuitem", { name: "Giao diện" })).toBeNull();
  });

  it("applies panel defaults without user_choice and ignores stored localStorage overrides", async () => {
    window.localStorage.setItem(
      appearanceStorageKey("admin"),
      JSON.stringify({ palette: "violet", font: "plex", corners: "round" }),
    );
    const customBoot = bootWithAppearance({ palette: "ocean", font: "nunito", corners: "soft" });
    const user = userEvent.setup();
    renderPanel("/admin/products", [schemaRoute(customBoot.panel)], customBoot);
    await screen.findByRole("navigation");

    expect(document.documentElement.dataset.font).toBe("nunito");
    expect(document.documentElement.dataset.corner).toBe("soft");
    expect(getActiveChromeColor()).toBe(hex("0f2a6e"));

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    expect(screen.queryByRole("menuitem", { name: "Giao diện" })).toBeNull();
  });

  it("falls back cleanly on unknown server keys, corrupt localStorage JSON, or blocked storage", async () => {
    window.localStorage.setItem(appearanceStorageKey("admin"), "{corrupt-json");
    expect(readStoredAppearance("admin")).toEqual({});

    const badBoot = bootWithAppearance({
      palette: "crimson" as never,
      font: "lexend" as never,
      corners: "sharp" as never,
      user_choice: true,
    });
    renderPanel("/admin/products", [schemaRoute(badBoot.panel)], badBoot);
    await screen.findByRole("navigation");

    expect(document.documentElement.dataset.font).toBeUndefined();
    expect(document.documentElement.dataset.corner).toBeUndefined();
    expect(getActiveChromeColor()).toBeUndefined();

    const spy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    expect(readStoredAppearance("admin")).toEqual({});
    spy.mockRestore();
  });

  it("lets signed-in users customize mode, palette, font, and corners live, persists per panel, and resets to default", async () => {
    const user = userEvent.setup();
    const customBoot = bootWithAppearance({ user_choice: true }, { has_profile: true });
    const { router } = renderPanel("/admin/products", [schemaRoute(customBoot.panel)], customBoot);

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    const profileItem = screen.getByRole("menuitem", { name: /Hồ sơ/ });
    const appearanceItem = screen.getByRole("menuitem", { name: "Giao diện" });
    expect(profileItem.compareDocumentPosition(appearanceItem) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();

    await user.click(appearanceItem);
    await screen.findByRole("button", { name: "Nút chính" });
    const dialog = screen.getByRole("dialog", { name: "Giao diện" });

    // Preview box is inert and shows real primary button, status badges, and sample order line.
    const previewButton = within(dialog).getByRole("button", { name: "Nút chính" });
    expect(previewButton.closest("[inert]")).not.toBeNull();
    expect(within(dialog).getByText("Hoàn tất")).toBeTruthy();
    expect(within(dialog).getByText("Đơn 10482 · 1.250.000 đ")).toBeTruthy();

    // Each font option renders in its own font via data-font + font-sans.
    const fontGroup = within(dialog).getByRole("radiogroup", { name: "Phông chữ" });
    for (const [key, label] of [
      ["inter", /Inter/],
      ["nunito", /Nunito \(nét tròn\)/],
      ["plex", /IBM Plex Sans \(kỹ thuật\)/],
      ["source", /Source Sans 3 \(gọn\)/],
      ["system", /Phông của máy/],
    ] as const) {
      const radio = within(fontGroup).getByRole("radio", { name: label });
      expect(radio.getAttribute("data-font")).toBe(key);
      expect(radio.className).toContain("font-sans");
    }

    // Select Ocean palette, Nunito font, Soft corners, Dark mode.
    const paletteGroup = within(dialog).getByRole("radiogroup", { name: "Bộ màu" });
    await user.click(within(paletteGroup).getByRole("radio", { name: "Xanh biển" }));
    await user.click(within(fontGroup).getByRole("radio", { name: /Nunito/ }));
    const cornersGroup = within(dialog).getByRole("tablist", { name: "Kiểu góc" });
    await user.click(within(cornersGroup).getByRole("tab", { name: "Gọn" }));
    const modeGroup = within(dialog).getByRole("tablist", { name: "Chế độ" });
    await user.click(within(modeGroup).getByRole("tab", { name: "Tối" }));

    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(document.documentElement.dataset.font).toBe("nunito");
    expect(document.documentElement.dataset.corner).toBe("soft");
    expect(getActiveChromeColor()).toBe(hex("0f2a6e"));
    expect(JSON.parse(window.localStorage.getItem(appearanceStorageKey("admin")) ?? "{}")).toEqual({
      palette: "ocean",
      font: "nunito",
      corners: "soft",
    });

    // Keyboard arrow navigation inside palette radiogroup moves to Indigo.
    const oceanRadio = within(paletteGroup).getByRole("radio", { name: "Xanh biển" });
    oceanRadio.focus();
    await user.keyboard("{ArrowRight}");
    expect(within(paletteGroup).getByRole("radio", { name: "Chàm" }).getAttribute("aria-checked")).toBe("true");
    expect(getActiveChromeColor()).toBe(hex("1e1b4b"));

    // Axe accessibility check on the open drawer.
    const results = await axe.run(dialog, {
      runOnly: { type: "tag", values: WCAG_TAGS },
      rules: { "color-contrast": { enabled: false } },
    });
    expect(results.violations).toEqual([]);

    // Auth routes (login, forgot-password, reset-password) revert to panel defaults.
    await user.keyboard("{Escape}");
    act(() => router.navigate("/admin/login"));
    await waitFor(() => expect(document.documentElement.dataset.font).toBeUndefined());
    expect(document.documentElement.dataset.corner).toBeUndefined();
    expect(getActiveChromeColor()).toBeUndefined();

    act(() => router.navigate("/admin/forgot-password"));
    await waitFor(() => expect(document.documentElement.dataset.font).toBeUndefined());
    expect(getActiveChromeColor()).toBeUndefined();

    act(() => router.navigate("/admin/reset-password?token=abc&email=a%40b.c"));
    await waitFor(() => expect(document.documentElement.dataset.font).toBeUndefined());
    expect(getActiveChromeColor()).toBeUndefined();

    // Returning to signed-in page restores saved user choices, then "Về mặc định" clears them.
    act(() => router.navigate("/admin/products"));
    await waitFor(() => expect(document.documentElement.dataset.font).toBe("nunito"));
    expect(document.documentElement.dataset.corner).toBe("soft");

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Giao diện" }));
    const reopened = await screen.findByRole("dialog", { name: "Giao diện" });
    await user.click(within(reopened).getByRole("button", { name: "Về mặc định" }));

    expect(window.localStorage.getItem(appearanceStorageKey("admin"))).toBeNull();
    expect(window.localStorage.getItem("tinoleaf.theme")).toBeNull();
    expect(document.documentElement.dataset.font).toBeUndefined();
    expect(document.documentElement.dataset.corner).toBeUndefined();
    expect(getActiveChromeColor()).toBeUndefined();
  });

  it("removes tinoleaf.theme in system mode and reacts immediately when OS color scheme changes", async () => {
    let dark = false;
    const listeners = new Set<(event: MediaQueryListEvent) => void>();
    origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: (query: string) => ({
        matches: query === "(prefers-color-scheme: dark)" ? dark : false,
        media: query,
        onchange: null,
        addEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === "function") listeners.add(cb as (event: MediaQueryListEvent) => void);
        },
        removeEventListener: (_type: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === "function") listeners.delete(cb as (event: MediaQueryListEvent) => void);
        },
        addListener: () => {},
        removeListener: () => {},
        dispatchEvent: () => true,
      }),
    });

    window.localStorage.setItem("tinoleaf.theme", "dark");
    const user = userEvent.setup();
    const customBoot = bootWithAppearance({ user_choice: true });
    renderPanel("/admin/products", [schemaRoute(customBoot.panel)], customBoot);
    await screen.findByRole("navigation");
    expect(document.documentElement.dataset.theme).toBe("dark");

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Giao diện" }));
    await screen.findByRole("tablist", { name: "Chế độ" });
    const dialog = screen.getByRole("dialog", { name: "Giao diện" });
    const modeGroup = within(dialog).getByRole("tablist", { name: "Chế độ" });
    await user.click(within(modeGroup).getByRole("tab", { name: "Theo máy" }));

    expect(window.localStorage.getItem("tinoleaf.theme")).toBeNull();
    expect(document.documentElement.dataset.theme).toBeUndefined();

    // Simulate OS switching to dark mode.
    act(() => {
      dark = true;
      for (const cb of listeners) cb({ matches: true } as MediaQueryListEvent);
    });
    expect(document.documentElement.dataset.theme).toBe("dark");

    // Simulate OS switching back to light mode.
    act(() => {
      dark = false;
      for (const cb of listeners) cb({ matches: false } as MediaQueryListEvent);
    });
    expect(document.documentElement.dataset.theme).toBeUndefined();
  });

  it("hides the duplicate palette matching the panel default and maps stored hidden palette to Default", async () => {
    // 1. Panel with no custom brand/chrome colours -> default IS leaf -> hide "Xanh lá", map stored leaf -> "Màu mặc định".
    window.localStorage.setItem(appearanceStorageKey("admin"), JSON.stringify({ palette: "leaf" }));
    const user = userEvent.setup();
    const defaultBoot = bootWithAppearance({ user_choice: true });
    const first = renderPanel("/admin/products", [schemaRoute(defaultBoot.panel)], defaultBoot);

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Giao diện" }));
    const dialog1 = await screen.findByRole("dialog", { name: "Giao diện" });
    const group1 = within(dialog1).getByRole("radiogroup", { name: "Bộ màu" });
    expect(within(group1).queryByRole("radio", { name: "Xanh lá" })).toBeNull();
    expect(within(group1).getByRole("radio", { name: "Màu mặc định" }).getAttribute("aria-checked")).toBe("true");
    first.unmount();

    // 2. Panel declaring palette: "ocean" -> hide "Xanh biển", map stored ocean -> "Màu mặc định", keep "Xanh lá".
    window.localStorage.setItem(appearanceStorageKey("admin"), JSON.stringify({ palette: "ocean" }));
    const oceanBoot = bootWithAppearance({ palette: "ocean", user_choice: true });
    const second = renderPanel("/admin/products", [schemaRoute(oceanBoot.panel)], oceanBoot);

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Giao diện" }));
    const dialog2 = await screen.findByRole("dialog", { name: "Giao diện" });
    const group2 = within(dialog2).getByRole("radiogroup", { name: "Bộ màu" });
    expect(within(group2).queryByRole("radio", { name: "Xanh biển" })).toBeNull();
    expect(within(group2).getByRole("radio", { name: "Xanh lá" })).toBeTruthy();
    expect(within(group2).getByRole("radio", { name: "Màu mặc định" }).getAttribute("aria-checked")).toBe("true");
    second.unmount();

    // 3. Panel with custom brand_color -> all 8 built-in palettes (including "Xanh lá") remain visible.
    window.localStorage.clear();
    const brandedBoot = bootWithAppearance(
      { user_choice: true },
      { brand: { name: "Bếp & Kho", color: hex("0f766e"), chrome_color: hex("134e4a") } },
    );
    renderPanel("/admin/products", [schemaRoute(brandedBoot.panel)], brandedBoot);

    await user.click(await screen.findByRole("button", { name: /Tài khoản/ }));
    await user.click(screen.getByRole("menuitem", { name: "Giao diện" }));
    const dialog3 = await screen.findByRole("dialog", { name: "Giao diện" });
    const group3 = within(dialog3).getByRole("radiogroup", { name: "Bộ màu" });
    expect(within(group3).getAllByRole("radio")).toHaveLength(9);
    expect(within(group3).getByRole("radio", { name: "Xanh lá" })).toBeTruthy();
  });

  it("synchronizes AppearanceSections and useTheme two-way across two React trees on the same page via storage events", async () => {
    const user = userEvent.setup();
    const panel: PanelInfo = {
      ...boot.panel,
      id: "demo-sync",
      appearance: { palette: "teal", font: "inter", corners: "round", user_choice: true },
    };

    function TreeHarness({ label }: { label: string }) {
      const { theme, mode, setMode, toggle } = useTheme();
      const appearance = useAppearance(panel, theme, false);
      return (
        <TextProvider locale="vi">
          <div data-testid={label} data-mode={mode} data-palette={appearance.selectedPalette} data-font={appearance.resolved.font}>
            <button type="button" onClick={toggle}>
              {`toggle-${label}`}
            </button>
            <AppearanceSections
              active
              panel={panel}
              theme={theme}
              mode={mode}
              onModeChange={setMode}
              appearance={appearance}
              showPreview={false}
            />
          </div>
        </TextProvider>
      );
    }

    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const errSpy = vi.spyOn(console, "error");
    const warnSpy = vi.spyOn(console, "warn");

    const treeA = render(
      <StrictMode>
        <TreeHarness label="tree-a" />
      </StrictMode>,
    );
    const treeB = render(
      <StrictMode>
        <TreeHarness label="tree-b" />
      </StrictMode>,
    );

    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");

    // Change palette and mode in Tree B -> Tree A updates immediately without ping-pong writes or React warnings.
    const rootB = screen.getByTestId("tree-b");
    const rootA = screen.getByTestId("tree-a");
    await user.click(within(rootB).getByRole("radio", { name: "Chàm" }));
    expect(rootA.getAttribute("data-palette")).toBe("indigo");
    expect(rootB.getAttribute("data-palette")).toBe("indigo");
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    setItemSpy.mockClear();
    await user.click(within(rootB).getByRole("tab", { name: "Tối" }));
    expect(rootA.getAttribute("data-mode")).toBe("dark");
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(setItemSpy).toHaveBeenCalledTimes(1);

    // Reverse direction: Tree A toggles theme and picks font -> Tree B updates immediately without StrictMode render warnings.
    await user.click(within(rootA).getByRole("button", { name: "toggle-tree-a" }));
    expect(rootB.getAttribute("data-mode")).toBe("light");
    expect(document.documentElement.dataset.theme).toBeUndefined();

    await user.click(within(rootA).getByRole("radio", { name: /Nunito/ }));
    expect(rootB.getAttribute("data-font")).toBe("nunito");
    expect(document.documentElement.dataset.font).toBe("nunito");
    expect(errSpy).not.toHaveBeenCalled();
    expect(warnSpy).not.toHaveBeenCalled();

    // Foreign storage keys are ignored.
    setItemSpy.mockClear();
    act(() => {
      window.localStorage.setItem("unrelated.key", "123");
      window.dispatchEvent(new StorageEvent("storage", { key: "unrelated.key" }));
      window.localStorage.setItem(appearanceStorageKey("other-panel"), JSON.stringify({ palette: "lotus" }));
      window.dispatchEvent(new StorageEvent("storage", { key: appearanceStorageKey("other-panel") }));
    });
    expect(rootA.getAttribute("data-palette")).toBe("indigo");
    expect(rootB.getAttribute("data-palette")).toBe("indigo");

    // Corrupt values in localStorage fall back safely without throwing or looping.
    act(() => {
      window.localStorage.setItem(appearanceStorageKey("demo-sync"), "{bad-json");
      window.dispatchEvent(new StorageEvent("storage", { key: appearanceStorageKey("demo-sync") }));
      window.localStorage.setItem(THEME_STORAGE_KEY, "invalid-theme");
      window.dispatchEvent(new StorageEvent("storage", { key: THEME_STORAGE_KEY }));
    });
    expect(rootA.getAttribute("data-palette")).toBe("default");
    expect(rootB.getAttribute("data-palette")).toBe("default");
    expect(rootA.getAttribute("data-mode")).toBe("system");
    expect(rootB.getAttribute("data-mode")).toBe("system");

    // Panels without user_choice still ignore storage events.
    const lockedPanel: PanelInfo = { ...panel, id: "locked", appearance: { palette: "ocean" } };
    function LockedHarness() {
      const { theme } = useTheme();
      const appearance = useAppearance(lockedPanel, theme, false);
      return <div data-testid="locked" data-resolved={appearance.resolved.palette ?? ""} />;
    }
    const lockedTree = render(<LockedHarness />);
    act(() => {
      window.localStorage.setItem(appearanceStorageKey("locked"), JSON.stringify({ palette: "lotus" }));
      window.dispatchEvent(new StorageEvent("storage", { key: appearanceStorageKey("locked") }));
    });
    expect(screen.getByTestId("locked").getAttribute("data-resolved")).toBe("ocean");

    // Unmount cleans up every storage listener added by the mounted trees.
    const storageAdded = addSpy.mock.calls.filter(([event]) => event === "storage").length;
    treeA.unmount();
    treeB.unmount();
    lockedTree.unmount();
    const storageRemoved = removeSpy.mock.calls.filter(([event]) => event === "storage").length;
    expect(storageRemoved).toBeGreaterThanOrEqual(storageAdded);
  });
});
