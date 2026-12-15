// PanelSwitcher unit tests and PanelShell integration: visible only with >= 2 panels, rendered via TopbarPicker
// in Topbar.left (never in AccountMenu), and navigates via full-page load rather than SPA routing.
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { clearBrandColor } from "../brand/brand-tokens";
import { TextProvider } from "../i18n";
import type { PanelLink } from "../schema";
import { fixture, json, renderPanel, type Route } from "../test-utils/render-panel";
import { TinoUIProvider } from "../tino-ui";
import { PanelSwitcher } from "./panel-switcher";

const TWO_PANELS: PanelLink[] = [
  { id: "admin", name: "Tiệm bánh Lá", path: "/admin", current: true },
  { id: "warehouse", name: "Bếp & Kho", path: "/warehouse" },
];

function renderSwitcher(panels: readonly PanelLink[] | undefined, onNavigate?: (path: string) => void) {
  return render(
    <TextProvider locale="vi">
      <TinoUIProvider>
        <PanelSwitcher panels={panels} currentId="admin" onNavigate={onNavigate} />
      </TinoUIProvider>
    </TextProvider>,
  );
}

afterEach(() => {
  window.localStorage.clear();
  delete document.documentElement.dataset.theme;
  document.documentElement.lang = "";
  clearBrandColor();
});

describe("PanelSwitcher", () => {
  it("renders nothing when panels is absent, empty or has only one panel", () => {
    const first = renderSwitcher(undefined);
    expect(first.container.firstChild).toBeNull();
    first.unmount();

    const second = renderSwitcher([]);
    expect(second.container.firstChild).toBeNull();
    second.unmount();

    const third = renderSwitcher([TWO_PANELS[0]!]);
    expect(third.container.firstChild).toBeNull();
  });

  it("shows TopbarPicker with the current panel and navigates by full page load on change", async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    renderSwitcher(TWO_PANELS, navigate);

    const trigger = screen.getByRole("button", { name: /Chuyển khu quản trị/ });
    expect(trigger.textContent).toContain("Tiệm bánh Lá");
    expect(trigger.textContent).toContain("/admin");

    await user.click(trigger);
    const listbox = screen.getByRole("listbox", { name: "Chuyển khu quản trị" });
    const options = within(listbox).getAllByRole("option");
    expect(options).toHaveLength(2);
    expect(options[0]!.getAttribute("aria-selected")).toBe("true");
    expect(options[1]!.getAttribute("aria-selected")).toBe("false");

    // Re-selecting the active panel does not trigger a reload.
    await user.click(options[0]!);
    expect(navigate).not.toHaveBeenCalled();

    // Selecting another panel calls full-page navigation with the target panel path.
    await user.click(trigger);
    await user.click(within(screen.getByRole("listbox", { name: "Chuyển khu quản trị" })).getByRole("option", { name: /Bếp & Kho/ }));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith("/warehouse");
  });

  it("ignores unsafe target panel paths", async () => {
    const user = userEvent.setup();
    const navigate = vi.fn();
    renderSwitcher(
      [
        { id: "admin", name: "Admin", path: "/admin", current: true },
        { id: "evil", name: "Evil", path: "//evil.test/admin" },
      ],
      navigate,
    );
    await user.click(screen.getByRole("button", { name: /Chuyển khu quản trị/ }));
    await user.click(screen.getByRole("option", { name: /Evil/ }));
    expect(navigate).not.toHaveBeenCalled();
  });
});

describe("PanelShell with multi-panel schema", () => {
  it("hides the panel switcher when _schema has no panels list", async () => {
    renderPanel("/admin");
    await screen.findByRole("navigation");
    expect(screen.queryByRole("button", { name: /Chuyển khu quản trị/ })).toBeNull();
  });

  it("mounts TopbarPicker in Topbar.left and not inside AccountMenu when _schema returns >= 2 panels", async () => {
    const user = userEvent.setup();
    const multiSchema: Route = (req) =>
      req.url.pathname === "/admin/_schema" ? json(fixture("page.multi-panel")) : undefined;
    renderPanel("/admin", [multiSchema]);

    const header = await screen.findByRole("banner");
    const picker = await within(header).findByRole("button", { name: /Chuyển khu quản trị/ });
    expect(picker.textContent).toContain("Tiệm bánh Lá");

    // AccountMenu has only sign-out (no panel list).
    await user.click(within(header).getByRole("button", { name: /Tài khoản/ }));
    const accountMenu = screen.getByRole("menu");
    expect(within(accountMenu).queryByText("Bếp & Kho")).toBeNull();

    // Opening the TopbarPicker lists both panels.
    await user.click(picker);
    const listbox = screen.getByRole("listbox", { name: "Chuyển khu quản trị" });
    expect(within(listbox).getByRole("option", { name: /Tiệm bánh Lá/ }).getAttribute("aria-selected")).toBe("true");
    expect(within(listbox).getByRole("option", { name: /Bếp & Kho/ })).toBeTruthy();

    // Switching language updates the picker label to English.
    await user.keyboard("{Escape}");
    const langTabs = within(header).getByRole("tablist", { name: "Ngôn ngữ" });
    await user.click(within(langTabs).getByRole("tab", { name: "English" }));
    expect(await within(header).findByRole("button", { name: /Switch panel/ })).toBeTruthy();
  });
});
