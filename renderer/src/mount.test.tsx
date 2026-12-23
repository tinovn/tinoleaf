// mount(): the panel from data-boot, and the options a host application passes.
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { mount, type MountOptions } from "./index";
import { boot, fixture, json } from "./test-utils/render-panel";

const roots = vi.hoisted((): Root[] => []);
vi.mock("react-dom/client", async (original) => {
  const actual = await original<typeof import("react-dom/client")>();
  return {
    ...actual,
    createRoot: (...args: Parameters<typeof actual.createRoot>) => {
      const root = actual.createRoot(...args);
      roots.push(root);
      return root;
    },
  };
});

let signedIn = true;

async function answer(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const url = new URL(String(input), "http://panel.test");
  const path = url.pathname.replace(/^\/admin\//, "");
  if (path === "_login" && init?.method === "POST") {
    signedIn = true;
    return new Response(null, { status: 204 });
  }
  if (path === "_logout") {
    signedIn = false;
    return new Response(null, { status: 204 });
  }
  if (!signedIn) return json({ message: "Unauthenticated." }, 401);
  if (path === "_me") return json(fixture("me.admin"));
  if (path === "_schema") {
    const page = url.searchParams.get("page");
    if (page === "shift-ops") return json(fixture("page.app"));
    return json(fixture(page === "products" ? "page.shop-products-list" : "page.shop-dashboard"));
  }
  if (path === "_rows/products") return json(fixture("rows.shop-products"));
  if (path === "_widgets/tong-quan") return json(fixture("stats-data.shop"));
  if (path === "_widgets/don-moi-nhat") return json(fixture("table-widget-data.shop-orders"));
  return json({ message: "Not Found" }, 404);
}

function start(path: string, options?: MountOptions) {
  window.history.replaceState(null, "", path);
  const root = document.createElement("div");
  root.id = "tinoleaf";
  root.dataset.boot = JSON.stringify(boot);
  document.body.append(root);
  act(() => mount(options));
  return root;
}

const accountButton = () => document.querySelector<HTMLButtonElement>('header button[aria-haspopup="menu"]')!;

beforeEach(() => {
  signedIn = true;
  vi.stubGlobal("fetch", vi.fn(answer));
});

afterEach(() => {
  act(() => roots.splice(0).forEach((root) => root.unmount()));
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe("mount", () => {
  it("draws the panel with nothing added", async () => {
    const root = start("/admin", {});
    expect(await screen.findByRole("heading", { level: 1 })).toBeTruthy();
    expect(root.dataset.mounts).toBe("1");
  });

  it("writes one plain line when data-boot is missing", () => {
    const root = document.createElement("div");
    root.id = "tinoleaf";
    document.body.append(root);
    expect(() => mount()).toThrow("no data-boot");
    expect(root.textContent).toContain("no data-boot");
  });

  it("draws the registered blocks", async () => {
    start("/admin/shift-ops", { blocks: { "support.inbox": () => <p>Khối của ứng dụng</p> } });
    expect(await screen.findByText("Khối của ứng dụng")).toBeTruthy();
  });

  it("shows the search box of the application", async () => {
    start("/admin", { search: { placeholder: "Tìm khách", load: () => Promise.resolve([]) } });
    await waitFor(() => expect(document.querySelector('[aria-keyshortcuts="Meta+K Control+K"]')?.textContent).toContain("Tìm khách"));
  });

  it("puts topbarEnd right before the account button", async () => {
    start("/admin", { topbarEnd: <button type="button">Vào ca</button> });
    const extra = await screen.findByRole("button", { name: "Vào ca" });
    const buttons = [...extra.closest("header")!.querySelectorAll("button")];
    expect(buttons.at(-1)).toBe(accountButton());
    expect(buttons.at(-2)).toBe(extra);
  });

  it("keeps one instance of overlays while pages change", async () => {
    const user = userEvent.setup();
    start("/admin", { overlays: <input aria-label="Tin nổi" /> });
    const overlay = await screen.findByRole<HTMLInputElement>("textbox", { name: "Tin nổi" });
    await user.type(overlay, "đang gõ");
    await user.click(await screen.findByRole("link", { name: "Sản phẩm" }));
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    expect(screen.getByRole("textbox", { name: "Tin nổi" })).toBe(overlay);
    expect(overlay.value).toBe("đang gõ");
  });

  it("calls onSignedIn once for a live session, however many pages are opened", async () => {
    const onSignedIn = vi.fn();
    const onSignedOut = vi.fn();
    start("/admin", { onSignedIn, onSignedOut });
    await waitFor(() => expect(onSignedIn).toHaveBeenCalledTimes(1));
    expect(onSignedIn).toHaveBeenCalledWith(fixture("me.admin"));
    await userEvent.click(await screen.findByRole("link", { name: "Sản phẩm" }));
    await screen.findByRole("heading", { level: 1, name: "Sản phẩm" });
    expect(onSignedIn).toHaveBeenCalledTimes(1);
    expect(onSignedOut).not.toHaveBeenCalled();
  });

  it("shows nothing of the host before signing in, then calls onSignedIn and onSignedOut around the session", async () => {
    signedIn = false;
    const user = userEvent.setup();
    const onSignedIn = vi.fn();
    const onSignedOut = vi.fn();
    start("/admin", { topbarEnd: <i data-testid="end" />, overlays: <i data-testid="over" />, onSignedIn, onSignedOut });
    await user.type(await screen.findByLabelText("Email"), "admin@example.com");
    await user.type(screen.getByLabelText("Mật khẩu"), "password");
    expect(screen.queryByTestId("end")).toBeNull();
    expect(screen.queryByTestId("over")).toBeNull();
    expect(onSignedIn).not.toHaveBeenCalled();
    expect(onSignedOut).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Đăng nhập" }));
    await screen.findByTestId("over");
    expect(screen.getByTestId("end")).toBeTruthy();
    expect(onSignedIn).toHaveBeenCalledTimes(1);

    await user.click(accountButton());
    await user.click(await screen.findByRole("menuitem", { name: "Đăng xuất" }));
    await screen.findByLabelText("Email");
    expect(onSignedOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("over")).toBeNull();
  });

  it("calls onSignedOut when the session expires, and a callback that throws does not break the panel", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const onSignedOut = vi.fn();
    start("/admin", {
      onSignedIn: () => {
        throw new Error("host");
      },
      onSignedOut,
    });
    const products = await screen.findByRole("link", { name: "Sản phẩm" });
    expect(logged).toHaveBeenCalledWith(expect.objectContaining({ message: "host" }));
    signedIn = false;
    await userEvent.click(products);
    await screen.findByLabelText("Email");
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
});
